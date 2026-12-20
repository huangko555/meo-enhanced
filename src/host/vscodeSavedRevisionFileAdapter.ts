import * as vscode from 'vscode';
import { isAbsolute } from 'node:path';
import { Worker } from 'node:worker_threads';
import type {
  SavedRevisionFileAdapter,
  SavedRevisionFileReadResult
} from '../application/savedRevisionLifecycle';

const SAVED_REVISION_MAX_BYTES = 1024 * 1024;

function decode(bytes: Uint8Array): SavedRevisionFileReadResult {
  if (bytes.byteLength > SAVED_REVISION_MAX_BYTES) return { ok: false, reason: 'too-large' };
  if (bytes.includes(0)) return { ok: false, reason: 'binary' };
  const text = Buffer.from(bytes).toString('utf8');
  return { ok: true, text: text.charCodeAt(0) === 0xfeff ? text.slice(1) : text };
}

// Only the cold extension startup benefits from overlapping activation.
// Restoring a group of tabs must never create a worker per panel.
let coldOpening = true;
async function readColdOpening(workerPath: string, path: string): Promise<SavedRevisionFileReadResult | undefined> {
  const worker = new Worker(workerPath, { workerData: { path, limit: SAVED_REVISION_MAX_BYTES } });
  const result = await new Promise<unknown>(resolve => {
    const timeout = setTimeout(() => { resolve(undefined); void worker.terminate(); }, 1000);
    worker.once('message', resolve);
    worker.once('error', () => resolve(undefined));
    worker.once('exit', () => { clearTimeout(timeout); resolve(undefined); });
  });
  if (result === 'too-large') return { ok: false, reason: 'too-large' };
  if (result instanceof Uint8Array) return decode(result);
}

/** Read the persisted bytes even when the editor has a different dirty revision. */
export function createVscodeSavedRevisionFileAdapter(documentUri: vscode.Uri,
  opening?: { workerPath: string; textLength: number }): SavedRevisionFileAdapter {
  return {
    async read(): Promise<SavedRevisionFileReadResult> {
      if (documentUri.scheme !== 'file') return { ok: false, reason: 'not-file' };
      if (coldOpening && opening) {
        coldOpening = false;
        if (opening.textLength <= SAVED_REVISION_MAX_BYTES && !vscode.env.remoteName
          && !documentUri.authority && isAbsolute(documentUri.fsPath)) {
          const result = await readColdOpening(opening.workerPath, documentUri.fsPath).catch(() => undefined);
          if (result) return result;
        }
      }
      let modifiedAt: number | undefined;
      try {
        const stat = await vscode.workspace.fs.stat(documentUri);
        if (Number.isFinite(stat.mtime) && stat.mtime > 0) modifiedAt = stat.mtime;
        if (stat.size > SAVED_REVISION_MAX_BYTES) return { ok: false, reason: 'too-large' };
      } catch {
        // Stat is only a fast-path budget check. readFile remains authoritative
        // for providers that cannot stat a file but can still read it.
      }
      try {
        const result = decode(await vscode.workspace.fs.readFile(documentUri));
        return result.ok && modifiedAt ? { ...result, modifiedAt } : result;
      } catch {
        return { ok: false, reason: 'error' };
      }
    }
  };
}
