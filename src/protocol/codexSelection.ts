export type CodexSelectionRequest = {
  readonly type: 'requestCodexSelection';
  readonly requestId: string;
};

export type CodexSelectionResponse = {
  readonly type: 'codexSelectionResult';
  readonly requestId: string;
  readonly selection: CodexSelection | null;
};

export type CodexSourceRange = {
  readonly start: { readonly line: number; readonly character: number };
  readonly end: { readonly line: number; readonly character: number };
};

export type CodexSelection = { readonly text: string; readonly source: CodexSourceRange };

function isPosition(value: unknown): value is CodexSourceRange['start'] {
  return typeof value === 'object' && value !== null
    && 'line' in value && typeof value.line === 'number' && Number.isSafeInteger(value.line) && value.line >= 0
    && 'character' in value && typeof value.character === 'number' && Number.isSafeInteger(value.character) && value.character >= 0;
}

function decodeSourceRange(value: unknown): CodexSourceRange | null {
  if (typeof value !== 'object' || value === null || !('start' in value) || !isPosition(value.start)
    || !('end' in value) || !isPosition(value.end)
    || value.start.line > value.end.line
    || (value.start.line === value.end.line && value.start.character >= value.end.character)) return null;
  return { start: value.start, end: value.end };
}

export function decodeCodexSelectionRequest(value: unknown): CodexSelectionRequest | null {
  if (typeof value !== 'object' || value === null || !('type' in value)
    || value.type !== 'requestCodexSelection' || !('requestId' in value)
    || typeof value.requestId !== 'string' || !value.requestId) return null;
  return { type: value.type, requestId: value.requestId };
}

export function decodeCodexSelectionResponse(value: unknown): CodexSelectionResponse | null {
  if (typeof value !== 'object' || value === null || !('type' in value)
    || value.type !== 'codexSelectionResult' || !('requestId' in value)
    || typeof value.requestId !== 'string' || !value.requestId || !('selection' in value)) return null;
  const { type, requestId, selection } = value;
  if (selection === null) return { type, requestId, selection };
  if (typeof selection !== 'object' || !('text' in selection) || typeof selection.text !== 'string' || !selection.text) return null;
  const source = 'source' in selection ? decodeSourceRange(selection.source) : null;
  return source ? { type, requestId, selection: { text: selection.text, source } } : null;
}
