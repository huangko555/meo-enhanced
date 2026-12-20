import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SnapshotInfo } from '../protocol/documentVersions';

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
    const items = await list();
    const item = { kind, updatedAt: Math.max(Date.now(), (items[0]?.updatedAt ?? 0) + 1) };
    const temporary = join(directory, randomUUID() + '.tmp');
    try {
      await writeFile(temporary, text, { mode: 0o600, flag: 'wx' });
      if (await readFile(temporary, 'utf8') !== text) throw new Error('Snapshot verification failed');
      await rename(temporary, file(item));
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      throw error;
    }
    // Recovery copies have their own budget and never displace a manual snapshot.
    const limit = kind === 'manual' ? 10 : 3;
    for (const older of items.filter(entry => entry.kind === kind).slice(limit - 1)) {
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
