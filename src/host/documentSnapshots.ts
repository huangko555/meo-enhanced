import { createHash } from 'node:crypto';
import { mkdir, open, readdir, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import type { SnapshotInfo, SnapshotRequest, SnapshotResponse } from '../protocol/documentVersions';

// One directory per document. Listing never loads document bodies into the extension host.
export function createDocumentSnapshots(root: string, documentKey: string) {
  const directory = join(root, 'document-snapshots', createHash('sha256').update(documentKey).digest('hex'));
  const file = (item: SnapshotInfo) => join(directory, item.updatedAt + '-' + item.kind + '.md');
  async function list(): Promise<SnapshotInfo[]> {
    const names = await readdir(directory).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const items: SnapshotInfo[] = [];
    for (const name of names) {
      const match = /^(\d{13})-(manual|recovery)\.md$/.exec(name);
      if (match) items.push({ updatedAt: Number(match[1]), kind: match[2] === 'manual' ? 'manual' : 'recovery' });
    }
    return items.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function save(kind: SnapshotInfo['kind'], text: string) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const newest = (await list())[0];
    const item = { kind, updatedAt: Math.max(Date.now(), (newest?.updatedAt ?? 0) + 1) };
    // Reserve the ID across panels and extension hosts. Only the verified, renamed file is visible.
    for (;; item.updatedAt++) {
      const temporary = join(directory, item.updatedAt + '.tmp');
      const handle = await open(temporary, 'wx', 0o600).catch(error => {
        if (error.code === 'EEXIST') return null;
        throw error;
      });
      if (!handle) continue;
      let published = false;
      try {
        try {
          // Another writer may have published between our initial listing and the reservation.
          if ((await list()).some(entry => entry.updatedAt === item.updatedAt)) continue;
          await handle.writeFile(text);
        } finally {
          await handle.close();
        }
        if (await readFile(temporary, 'utf8') !== text) throw new Error('Snapshot verification failed');
        await rename(temporary, file(item));
        published = true;
        break;
      } finally {
        if (!published) await unlink(temporary).catch(() => undefined);
      }
    }
    // Recovery copies have their own budget and never displace a manual snapshot.
    const limit = kind === 'manual' ? 10 : 3;
    for (const older of (await list()).filter(entry => entry.kind === kind).slice(limit)) {
      await unlink(file(older)).catch(() => undefined);
    }
    return item;
  }

  return {
    list, save,
    read: (item: SnapshotInfo) => readFile(file(item), 'utf8'),
    remove: (item: SnapshotInfo) => unlink(file(item))
  };
}

// Cache mutation receipts per panel. Never retain a draft or a snapshot body in the cache.
export function createSnapshotRequestHandler(
  execute: (request: SnapshotRequest) => Promise<SnapshotResponse['result']>,
  conflict: () => string
) {
  type Receipt = { key: string; result: Promise<SnapshotResponse['result']> };
  const pending = new Map<string, Receipt>();
  const completed = new Map<string, Receipt>();
  return async (request: SnapshotRequest): Promise<SnapshotResponse['result']> => {
    const { requestId, action } = request;
    if (action !== 'create' && action !== 'select' && action !== 'delete') return execute(request);
    const key = action === 'create' ? 'create:' + createHash('sha256').update(request.text, 'utf16le').digest('hex')
      : action + ':' + request.updatedAt;
    const existing = pending.get(requestId) ?? completed.get(requestId);
    if (existing) return existing.key === key ? existing.result
      : { ok: false, error: { code: 'operation-failed', message: conflict() } };
    const receipt = { key, result: execute(request) };
    pending.set(requestId, receipt);
    try {
      const result = await receipt.result;
      completed.set(requestId, receipt);
      if (completed.size > 16) completed.delete(completed.keys().next().value!);
      return result;
    } finally {
      pending.delete(requestId);
    }
  };
}
