export type GitBaselinePayload = {
  readonly available: boolean;
  readonly mode?: 'current-edit' | 'recent-save' | 'git-head' | 'fixed';
  readonly generation?: number;
  readonly repoRoot?: string;
  readonly headOid?: string | null;
  readonly commit?: { readonly author: string; readonly date: string; readonly subject: string };
  readonly tracked: boolean;
  readonly gitPath?: string;
  readonly baseText?: string | null;
  readonly reason?: 'not-file' | 'git-unavailable' | 'not-repo' | 'ignored' | 'too-large' | 'binary' | 'error' | 'no-baseline';
  readonly maxBytesExceeded?: boolean;
};

export type GitBaselineChangedEvent = {
  readonly type: 'gitBaselineChanged';
  readonly version: number;
  readonly payload: GitBaselinePayload;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function decodeGitBaselineChangedEvent(value: unknown): GitBaselineChangedEvent | null {
  if (!isRecord(value)
    || value.type !== 'gitBaselineChanged'
    || !isNonNegativeInteger(value.version)
    || !isRecord(value.payload)
    || typeof value.payload.available !== 'boolean'
    || typeof value.payload.tracked !== 'boolean') return null;
  const payload = value.payload;
  const commit = payload.commit;
  if (commit !== undefined && (!isRecord(commit) || payload.mode !== 'git-head'
    || !isCommitId(payload.headOid)
    || typeof commit.author !== 'string' || typeof commit.date !== 'string' || typeof commit.subject !== 'string')) return null;
  const modes = ['current-edit', 'recent-save', 'git-head', 'fixed'];
  const reasons = ['not-file', 'git-unavailable', 'not-repo', 'ignored', 'too-large', 'binary', 'error', 'no-baseline'];
  if ((payload.mode !== undefined && !modes.includes(payload.mode as string))
    || (payload.generation !== undefined && !isNonNegativeInteger(payload.generation))
    || (payload.repoRoot !== undefined && typeof payload.repoRoot !== 'string')
    || (payload.headOid !== undefined && payload.headOid !== null && typeof payload.headOid !== 'string')
    || (payload.gitPath !== undefined && typeof payload.gitPath !== 'string')
    || (payload.baseText !== undefined && payload.baseText !== null && typeof payload.baseText !== 'string')
    || (payload.reason !== undefined && !reasons.includes(payload.reason as string))
    || (payload.maxBytesExceeded !== undefined && typeof payload.maxBytesExceeded !== 'boolean')) return null;
  return value as GitBaselineChangedEvent;
}

export type GitHistoryEntry = { oid: string; subject: string; author: string; date: string };
export type GitHistoryRequest = { type: 'gitHistoryRequest'; requestId: string } & (
  | { action: 'list'; offset: number }
  | { action: 'select'; oid: string | null }
  | { action: 'read'; oid: string }
);
export type GitHistoryResult = { type: 'gitHistoryResult'; requestId: string } & (
  | { kind: 'page'; entries: GitHistoryEntry[]; more: boolean }
  | { kind: 'selected' }
  | { kind: 'text'; text: string }
  | { kind: 'error'; reason: 'error' | 'too-large' | 'binary' | 'not-repo' | 'git-unavailable' }
);

function isCommitId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(value);
}

export function decodeGitHistoryRequest(value: unknown): GitHistoryRequest | null {
  if (!isRecord(value) || value.type !== 'gitHistoryRequest' || typeof value.requestId !== 'string' || !value.requestId) return null;
  if (value.action === 'list' && isNonNegativeInteger(value.offset)) return value as GitHistoryRequest;
  if (value.action === 'read' && isCommitId(value.oid)) return value as GitHistoryRequest;
  if (value.action === 'select' && (value.oid === null || isCommitId(value.oid))) return value as GitHistoryRequest;
  return null;
}

export function decodeGitHistoryResult(value: unknown): GitHistoryResult | null {
  if (!isRecord(value) || value.type !== 'gitHistoryResult' || typeof value.requestId !== 'string' || !value.requestId) return null;
  if (value.kind === 'text' && typeof value.text === 'string') return value as GitHistoryResult;
  if (value.kind === 'selected') return value as GitHistoryResult;
  if (value.kind === 'error' && ['error', 'too-large', 'binary', 'not-repo', 'git-unavailable'].includes(value.reason as string)) {
    return value as GitHistoryResult;
  }
  return value.kind === 'page' && typeof value.more === 'boolean' && Array.isArray(value.entries)
    && value.entries.every(entry => isRecord(entry) && isCommitId(entry.oid)
      && typeof entry.author === 'string' && typeof entry.subject === 'string' && typeof entry.date === 'string')
    ? value as GitHistoryResult : null;
}
