import { decodeOpeningText, type OpeningTextBytes } from '../foundation/repeatedText';

export type EditorMode = 'live' | 'source' | 'preview';

export function isEditorMode(value: unknown): value is EditorMode {
  return value === 'live' || value === 'source' || value === 'preview';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** An opening buffer may precede the first init. A receipt names only the
 * bytes, never a revision. Only the page-specific init can publish them. */
export function createOpeningTextReceiver(id: string | undefined, pageId: string,
  prepare: (text: string, binary: OpeningTextBytes, mode: EditorMode, latex: boolean) => void,
  discard: () => void) {
  let text: string | undefined;
  return (value: unknown): unknown => {
    if (!id || !isRecord(value)) return value;
    if (value.type === 'openingText') {
      if (value.id !== id || text !== undefined || !(value.bytes instanceof ArrayBuffer)
        || (value.encoding !== 'utf-8' && value.encoding !== 'utf-16le')
        || typeof value.textLength !== 'number' || !Number.isSafeInteger(value.textLength)
        || !isEditorMode(value.mode) || typeof value.latexDelimiters !== 'boolean') return;
      const binary = { bytes: value.bytes, encoding: value.encoding, repeat: value.repeat } satisfies OpeningTextBytes;
      try { text = decodeOpeningText(binary, value.textLength); } catch { return; }
      prepare(text, binary, value.mode, value.latexDelimiters);
      return;
    }
    if (value.type !== 'init' || value.pageId !== pageId) return value;
    const staged = text, expectedId = id;
    id = text = undefined;
    if (staged === undefined) return value;
    const { openingTextId, textLength, ...header } = value;
    if (openingTextId === expectedId && textLength === staged.length
      && !('utf8' in header || 'utf16le' in header || 'text' in header)) return { ...header, text: staged };
    discard();
    return value;
  };
}
