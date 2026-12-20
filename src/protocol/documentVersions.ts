import { decodeRequestResult, type RequestResult } from './requestResult';

export type SnapshotInfo = { updatedAt: number; kind: 'manual' | 'recovery' };
export type SnapshotAction = { action: 'list' } | { action: 'create'; text: string }
  | { action: 'validateRestore'; text: string }
  | { action: 'read' | 'select' | 'delete'; updatedAt: number };
export type SnapshotRequest = { type: 'snapshotRequest'; requestId: string } & SnapshotAction;
export type SnapshotResponse = { type: 'snapshotResult'; requestId: string; result: RequestResult<SnapshotValue> };
export type SnapshotValue = { snapshots: SnapshotInfo[]; text?: string; cancelled?: boolean };

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
}
function isList(value: unknown): value is SnapshotInfo[] {
  return Array.isArray(value) && value.every(v => v && isTime(v.updatedAt) && (v.kind === 'manual' || v.kind === 'recovery'));
}

export function decodeSnapshotRequest(value: unknown): SnapshotRequest | null {
  if (!value || typeof value !== 'object') return null;
  const req = value as Partial<SnapshotRequest>;
  if (req.type !== 'snapshotRequest' || typeof req.requestId !== 'string' || !req.requestId) return null;
  const { type, requestId, action } = req;
  if (action === 'list') return { type, requestId, action };
  if ((action === 'create' || action === 'validateRestore') && typeof req.text === 'string')
    return { type, requestId, action, text: req.text };
  if ((action === 'select' || action === 'read' || action === 'delete') && isTime(req.updatedAt))
    return { type, requestId, action, updatedAt: req.updatedAt };
  return null;
}

export function decodeSnapshotResponse(value: unknown): SnapshotResponse | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Partial<SnapshotResponse>;
  if (data.type !== 'snapshotResult' || typeof data.requestId !== 'string' || !data.requestId) return null;
  const result = decodeRequestResult(data.result, raw => {
    const item = raw as Partial<SnapshotValue> | null;
    if (!item || !isList(item.snapshots) || (item.text !== undefined && typeof item.text !== 'string')
      || (item.cancelled !== undefined && typeof item.cancelled !== 'boolean')) return null;
    return item as SnapshotValue;
  });
  return result && { type: data.type, requestId: data.requestId, result };
}

export type DocumentVersionsRequest = { type: 'documentVersionsRequest'; requestId: string };
export type DocumentVersionsResult = {
  type: 'documentVersionsResult';
  requestId: string;
  snapshots?: SnapshotInfo[];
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
    || (data.snapshots !== undefined && !isList(data.snapshots))
    || !isSavedVersion(data.saved) || !isSavedVersion(data.beforeEdits)
    || (snapshot !== null && (!snapshot || typeof snapshot.text !== 'string'
      || !Number.isFinite(snapshot.updatedAt) || snapshot.updatedAt < 0))) return null;
  return data as DocumentVersionsResult;
}
