export type SavedRevisionUnavailableReason = 'not-file' | 'too-large' | 'binary' | 'error';

export type SavedRevisionFileReadResult =
  | { readonly ok: true; readonly text: string; readonly modifiedAt?: number }
  | { readonly ok: false; readonly reason: SavedRevisionUnavailableReason };

export type SavedRevisionFileAdapter = {
  read(): Promise<SavedRevisionFileReadResult>;
};

export type SavedRevisionRefreshTimer = {
  schedule(delayMs: number, run: () => void): { cancel(): void };
};

export type SavedRevisionRefreshObservation = {
  readonly result: SavedRevisionFileReadResult;
  readonly previousUnavailableReason: SavedRevisionUnavailableReason | null;
  readonly recoveredFromUnavailable: boolean;
};

export type SavedRevisionAssociation = {
  readonly text: string;
  readonly version: number | null;
};

export type SavedRevisionExpectedDocument = {
  readonly version: number;
  readonly text: string;
};

export type SavedRevisionReadBackResult =
  // A null baseline means the native save exceeded the comparison budget.
  | { readonly ok: true; readonly text: string | null; readonly modifiedAt?: number; readonly cleanedRevision?: SavedRevisionExpectedDocument }
  | { readonly ok: false; readonly reason: 'save-rejected' | 'read-failed' | 'text-mismatch' };

export type SavedRevisionLifecycle = {
  readInitial(): Promise<SavedRevisionAssociation | null>;
  refreshNow(): Promise<void>;
  scheduleRefresh(delayMs?: number): void;
  saveAndReadBack(expected: SavedRevisionExpectedDocument): Promise<SavedRevisionReadBackResult>;
  markUnavailable(reason: SavedRevisionUnavailableReason): Promise<void>;
  getUnavailableReason(): SavedRevisionUnavailableReason | null;
  dispose(): void;
};

export type SavedRevisionLifecycleDependencies = {
  readonly file: SavedRevisionFileAdapter;
  readonly timer: SavedRevisionRefreshTimer;
  readonly readDocumentRevision: () => { readonly version: number; readonly text: string };
  readonly readDocumentVersion: () => number;
  readonly saveDocument: () => Promise<boolean>;
  readonly readSaveWhitespaceSettings?: () => SaveWhitespaceSettings | undefined;
  readonly onRefresh: (observation: SavedRevisionRefreshObservation) => Promise<void>;
  readonly defaultRefreshDelayMs?: number;
};

const normalizeLineEndings = (text: string): string => text.replace(/\r\n/g, '\n');

type SaveWhitespaceSettings = {
  readonly trimTrailingWhitespace?: boolean;
  readonly trimTrailingWhitespaceInRegexAndStrings?: boolean;
  readonly insertFinalNewline?: boolean;
  readonly trimFinalNewlines?: boolean;
};

function applySaveWhitespace(text: string, settings: SaveWhitespaceSettings, actual: string): string {
  // Start only at the beginning of each run to keep long indented lines linear.
  if (settings.trimTrailingWhitespace) {
    const trailing = /(?<![ \t])[ \t]+(?=\n|$)/g;
    if (settings.trimTrailingWhitespaceInRegexAndStrings === false) {
      // Only VS Code knows which lines have protected or unavailable tokens.
      // Each run must be preserved verbatim or removed in full.
      let removed = 0;
      text = text.replace(trailing, (run, offset: number) => {
        if (actual.startsWith(run, offset - removed)) return run;
        removed += run.length;
        return '';
      });
    } else text = text.replace(trailing, '');
  }
  if (settings.insertFinalNewline && /[^ \t\n][ \t]*$/.test(text)) text += '\n';
  if (settings.trimFinalNewlines && text.endsWith('\n')) {
    let end = text.length;
    while (end && text[end - 1] === '\n') end--;
    return text.slice(0, end ? end + 1 : 0);
  }
  return text;
}

/** Owns Saved Revision read lifecycle; history and comparison projections remain outside. */
export function createSavedRevisionLifecycle(
  dependencies: SavedRevisionLifecycleDependencies
): SavedRevisionLifecycle {
  let unavailableReason: SavedRevisionUnavailableReason | null = null;
  let generation = 0;
  let oversizedRefresh: { generation: number; version: number } | undefined;
  let refreshPending = false;
  let refreshRunning: Promise<void> | null = null;
  let scheduled: { cancel(): void } | null = null;
  let disposed = false;

  const noteResult = (result: SavedRevisionFileReadResult): boolean => {
    const recoveredFromUnavailable = unavailableReason !== null && result.ok;
    unavailableReason = result.ok ? null : result.reason;
    return recoveredFromUnavailable;
  };

  const readWithRecovery = async (): Promise<SavedRevisionFileReadResult> => {
    const result = await dependencies.file.read();
    return result.ok || result.reason !== 'error' ? result : dependencies.file.read();
  };

  const runRefreshes = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (refreshRunning) return refreshRunning;
    const running = (async () => {
      while (refreshPending && !disposed) {
        refreshPending = false;
        const readGeneration = generation;
        const version = dependencies.readDocumentVersion();
        const result = await readWithRecovery();
        if (disposed) return;
        if (readGeneration !== generation) continue;
        oversizedRefresh = !result.ok && result.reason === 'too-large'
          ? { generation: readGeneration, version } : undefined;
        const previousUnavailableReason = unavailableReason;
        const recoveredFromUnavailable = noteResult(result);
        await dependencies.onRefresh({ result, previousUnavailableReason, recoveredFromUnavailable });
      }
    })().finally(() => {
      if (refreshRunning === running) refreshRunning = null;
      if (refreshPending && !disposed) void runRefreshes();
    });
    refreshRunning = running;
    return running;
  };

  const refreshNow = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    generation += 1;
    refreshPending = true;
    return runRefreshes();
  };

  return {
    async readInitial() {
      // A startup refresh populates the tracker for readable files. Oversized
      // files have no tracker entry, but the same size check is still valid
      // until a watcher, save, explicit refresh or document edit intervenes.
      const checked = oversizedRefresh;
      oversizedRefresh = undefined;
      if (checked?.generation === generation && checked.version === dependencies.readDocumentVersion()) return null;
      const result = await readWithRecovery();
      if (disposed) return null;
      noteResult(result);
      if (!result.ok) return null;
      const current = dependencies.readDocumentRevision();
      return {
        text: result.text,
        version: result.text === current.text ? current.version : null
      };
    },
    refreshNow,
    scheduleRefresh(delayMs = dependencies.defaultRefreshDelayMs ?? 150) {
      if (disposed) return;
      generation += 1;
      scheduled?.cancel();
      scheduled = dependencies.timer.schedule(Math.max(0, delayMs), () => {
        scheduled = null;
        void refreshNow();
      });
    },
    async saveAndReadBack(expected) {
      if (disposed || !await dependencies.saveDocument()) {
        return { ok: false, reason: 'save-rejected' };
      }
      // Only a changed version needs a second snapshot. Reproduce the enabled
      // save participants in order, without ignoring arbitrary Markdown whitespace.
      const version = dependencies.readDocumentVersion();
      let cleanedRevision: SavedRevisionExpectedDocument | undefined;
      if (version !== expected.version) {
        const settings = dependencies.readSaveWhitespaceSettings?.();
        if (version < expected.version || !settings
          || !(settings.trimTrailingWhitespace || settings.insertFinalNewline || settings.trimFinalNewlines)) {
          return { ok: false, reason: 'text-mismatch' };
        }
        const text = normalizeLineEndings(dependencies.readDocumentRevision().text);
        if (text === expected.text || applySaveWhitespace(expected.text, settings, text) !== text) {
          return { ok: false, reason: 'text-mismatch' };
        }
        cleanedRevision = { version, text };
      }
      generation += 1;
      const result = await readWithRecovery();
      if (disposed) return { ok: false, reason: 'read-failed' };
      noteResult(result);
      // A successful TextDocument.save is the persistence acknowledgement.
      // Saved Revision is only an optional, bounded comparison baseline.
      if (!result.ok && result.reason !== 'too-large') return { ok: false, reason: 'read-failed' };
      if (result.ok && normalizeLineEndings(result.text) !== (cleanedRevision ?? expected).text) {
        return { ok: false, reason: 'text-mismatch' };
      }
      return { ok: true, text: result.ok ? result.text : null,
        ...(result.ok && result.modifiedAt && { modifiedAt: result.modifiedAt }), ...(cleanedRevision && { cleanedRevision }) };
    },
    async markUnavailable(reason) {
      if (disposed) return;
      generation += 1;
      const previousUnavailableReason = unavailableReason;
      unavailableReason = reason;
      await dependencies.onRefresh({
        result: { ok: false, reason },
        previousUnavailableReason,
        recoveredFromUnavailable: false
      });
    },
    getUnavailableReason() {
      return unavailableReason;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      generation += 1;
      refreshPending = false;
      scheduled?.cancel();
      scheduled = null;
    }
  };
}
