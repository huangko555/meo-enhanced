export type CodexSelectionRequest = {
  readonly type: 'requestCodexSelection';
  readonly requestId: string;
};

export type CodexSelectionResponse = {
  readonly type: 'codexSelectionResult';
  readonly requestId: string;
  readonly text: string | null;
};

export function decodeCodexSelectionRequest(value: unknown): CodexSelectionRequest | null {
  if (typeof value !== 'object' || value === null || !('type' in value)
    || value.type !== 'requestCodexSelection' || !('requestId' in value)
    || typeof value.requestId !== 'string' || !value.requestId) return null;
  return { type: value.type, requestId: value.requestId };
}

export function decodeCodexSelectionResponse(value: unknown): CodexSelectionResponse | null {
  if (typeof value !== 'object' || value === null || !('type' in value)
    || value.type !== 'codexSelectionResult' || !('requestId' in value)
    || typeof value.requestId !== 'string' || !value.requestId || !('text' in value)
    || (value.text !== null && (typeof value.text !== 'string' || !value.text))) return null;
  return { type: value.type, requestId: value.requestId, text: value.text };
}
