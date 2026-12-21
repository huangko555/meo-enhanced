import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { mock } from 'bun:test';

type FakeUri = { scheme: string; path: string; fsPath: string; toString(): string };
const uri = (name: string): FakeUri => ({
  scheme: 'mem',
  path: '/C:/docs/' + name,
  fsPath: 'C:/docs/' + name,
  toString() { return this.scheme + '://' + this.path; }
});
const source = uri('notes.md');
let selected: FakeUri | undefined;
let dialogCount = 0;
let sourceReadCount = 0;
let createDuringStat = false;
let writeFailure = false;
let readFailure = false;
let corruptRead = false;
const files = new Map<string, Uint8Array>();

mock.module('vscode', () => ({
  Uri: {
    joinPath(_source: FakeUri, _parent: string, name: string) {
      return uri(path.posix.basename(name));
    }
  },
  window: {
    async showSaveDialog() {
      dialogCount += 1;
      return selected;
    }
  },
  workspace: {
    fs: {
      async stat(destination: FakeUri) {
        if (createDuringStat) {
          if (destination.scheme === 'file') await writeFile(destination.fsPath, 'other writer', { flag: 'wx' });
          else files.set(destination.fsPath, new TextEncoder().encode('other writer'));
          throw { code: 'FileNotFound' };
        }
        if (!files.has(destination.fsPath)) throw { code: 'FileNotFound' };
        return { type: 1 };
      },
      async writeFile(destination: FakeUri, bytes: Uint8Array) {
        files.set(destination.fsPath, bytes);
        if (writeFailure) throw new Error('write refused');
      },
      async rename(from: FakeUri, to: FakeUri, options: { overwrite: boolean }) {
        assert.equal(options.overwrite, false);
        if (files.has(to.fsPath)) throw { code: 'FileExists' };
        files.set(to.fsPath, files.get(from.fsPath)!);
        files.delete(from.fsPath);
      },
      async delete(destination: FakeUri) { files.delete(destination.fsPath); },
      async readFile(destination: FakeUri) {
        if (destination.scheme === 'file') return readFile(destination.fsPath);
        if (destination.fsPath === source.fsPath) {
          sourceReadCount += 1;
          throw new Error('source disk is unavailable');
        }
        if (readFailure) throw new Error('copy readback refused');
        const bytes = files.get(destination.fsPath);
        if (!bytes) throw new Error('missing copy');
        return corruptRead ? new Uint8Array([0]) : bytes;
      }
    }
  }
}));

const { createVscodeDocumentCopyAdapter } = await import('../src/host/vscodeDocumentCopyAdapter');
const saved: string[] = [];
const failed: string[] = [];
const adapter = createVscodeDocumentCopyAdapter(source as never, {
  getUiLanguage: () => 'en',
  onSaved: (target) => saved.push(target.fsPath),
  onFailure: (message) => failed.push(message)
});
const request = (requestId: string, text: string) => ({
  type: 'saveDocumentCopy' as const, requestId, text
});

selected = uri('notes-copy.md');
const unicode = '# 草稿\n本地内容';
const success = await adapter.handle(request('copy-1', unicode));
assert.deepEqual(success.result, { ok: true, value: { status: 'saved' } });
assert.equal(new TextDecoder().decode(files.get(selected.fsPath)), unicode);
assert.equal(sourceReadCount, 0, 'saving a copy must never require reading the original disk file');
assert.deepEqual(saved, [selected.fsPath]);
assert.deepEqual(await adapter.handle(request('copy-1', unicode)), success, 'duplicate request must be idempotent');
assert.equal(dialogCount, 1);

selected = uri('empty-copy.md');
assert.deepEqual((await adapter.handle(request('copy-2', ''))).result, {
  ok: true, value: { status: 'saved' }
});
assert.equal(files.get(selected.fsPath)?.length, 0, 'an empty document is still a valid copy');

selected = undefined;
assert.deepEqual((await adapter.handle(request('copy-3', unicode))).result, {
  ok: true, value: { status: 'cancelled' }
});

selected = source;
assert.match(
  String((await adapter.handle(request('copy-4', unicode))).result.ok === false && failed.at(-1)),
  /cannot replace the current document/
);
assert.equal(files.has(source.fsPath), false);

selected = uri('existing.md');
files.set(selected.fsPath, new TextEncoder().encode('keep me'));
assert.equal((await adapter.handle(request('copy-5', unicode))).result.ok, false);
assert.equal(new TextDecoder().decode(files.get(selected.fsPath)), 'keep me');

selected = uri('write-fails.md');
const filesBeforeWriteFailure = files.size;
writeFailure = true;
assert.equal((await adapter.handle(request('copy-6', unicode))).result.ok, false);
writeFailure = false;
assert.equal(files.size, filesBeforeWriteFailure, 'Failed writes cannot leave the draft in a provider staging file');
assert.equal(files.has(selected.fsPath), false);

selected = uri('readback-fails.md');
readFailure = true;
assert.equal((await adapter.handle(request('copy-7', unicode))).result.ok, false);
readFailure = false;
assert.equal(new TextDecoder().decode(files.get(selected.fsPath)), unicode,
  'a readback failure must report uncertainty without touching the current editor');

selected = uri('corrupt-copy.md');
corruptRead = true;
assert.equal((await adapter.handle(request('copy-8', unicode))).result.ok, false);
corruptRead = false;
assert.ok(failed.at(-1)?.includes('did not match'));
createDuringStat = true;
selected = uri('provider-race.md');
const previous = files.size;
assert.equal((await adapter.handle(request('provider-race', unicode))).result.ok, false);
assert.equal(new TextDecoder().decode(files.get(selected.fsPath)), 'other writer');
assert.equal(files.size, previous + 1, 'Failed provider publication must clean up its own staging file');
const root = await mkdtemp(path.join(tmpdir(), 'meo-copy-'));
try {
  const local = (name: string) => ({ ...uri(name), scheme: 'file', fsPath: path.join(root, name) });
  selected = local('race.md');
  assert.equal((await adapter.handle(request('local-race', unicode))).result.ok, false);
  assert.equal(await readFile(selected.fsPath, 'utf8'), 'other writer');
  createDuringStat = false;
  selected = local('new.md');
  assert.equal((await adapter.handle(request('local-copy', unicode))).result.ok, true);
  assert.equal(await readFile(selected.fsPath, 'utf8'), unicode);
} finally {
  await rm(root, { recursive: true, force: true });
}
adapter.dispose();

console.log('VS Code document copy adapter checks passed');