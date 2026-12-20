export type DocumentVersionsRequest = { type: 'documentVersionsRequest'; requestId: string };
export type DocumentVersionsResult = {
  type: 'documentVersionsResult';
  requestId: string;
  saved: SavedVersion | null;
  beforeEdits: SavedVersion | null;
  snapshot: { text: string; updatedAt: number } | null;
};

type SavedVersion = { text: string; modifiedAt?: number };

function isSavedVersion(value: unknown): value is SavedVersion | null {
  return value === null || (!!value && typeof value === 'object' && 'text' in value && typeof value.text === 'string'
    && (!('modifiedAt' in value) || value.modifiedAt === undefined || (typeof value.modifiedAt === 'number'
      && Number.isFinite(value.modifiedAt) && value.modifiedAt > 0)));
}

export function decodeDocumentVersionsRequest(value: unknown): DocumentVersionsRequest | null {
  if (!value || typeof value !== 'object' || !('type' in value) || value.type !== 'documentVersionsRequest'
    || !('requestId' in value) || typeof value.requestId !== 'string' || !value.requestId) return null;
  return { type: value.type, requestId: value.requestId };
}

export function decodeDocumentVersionsResult(value: unknown): DocumentVersionsResult | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Partial<DocumentVersionsResult>;
  const snapshot = data.snapshot;
  if (data.type !== 'documentVersionsResult' || typeof data.requestId !== 'string' || !data.requestId
    || !isSavedVersion(data.saved) || !isSavedVersion(data.beforeEdits)
    || (snapshot !== null && (!snapshot || typeof snapshot.text !== 'string'
      || !Number.isFinite(snapshot.updatedAt) || snapshot.updatedAt < 0))) return null;
  return data as DocumentVersionsResult;
}
