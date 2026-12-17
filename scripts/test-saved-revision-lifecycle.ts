import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { Worker } from 'node:worker_threads';
import { mock } from 'bun:test';
import {
  createSavedRevisionLifecycle,
  type SavedRevisionFileAdapter,
  type SavedRevisionFileReadResult,
  type SavedRevisionRefreshTimer
} from '../src/application/savedRevisionLifecycle';

let vscodeRead: () => Promise<Uint8Array> = async () => new Uint8Array();
let vscodeStat: () => Promise<{ size: number }> = async () => ({ size: 0 });
mock.module('vscode', () => ({
  env: {},
  workspace: { fs: { readFile: () => vscodeRead(), stat: () => vscodeStat() } }
}));
const { createVscodeSavedRevisionFileAdapter } = await import('../src/host/vscodeSavedRevisionFileAdapter');

const nonFile = createVscodeSavedRevisionFileAdapter({ scheme: 'untitled' } as never);
assert.deepEqual(await nonFile.read(), { ok: false, reason: 'not-file' });

const file = createVscodeSavedRevisionFileAdapter({ scheme: 'file' } as never);
let oversizedReadCalls = 0;
vscodeStat = async () => ({ size: 1024 * 1024 + 1 });
vscodeRead = async () => {
  oversizedReadCalls += 1;
  return new Uint8Array(1024 * 1024 + 1);
};
assert.deepEqual(await file.read(), { ok: false, reason: 'too-large' });
assert.equal(oversizedReadCalls, 0, 'a known oversized file must not be read into memory for a diff baseline');
vscodeStat = async () => ({ size: 0 });
vscodeRead = async () => new Uint8Array(1024 * 1024 + 1);
assert.deepEqual(await file.read(), { ok: false, reason: 'too-large' },
  'a file that grows after stat must still stay outside the comparison budget');
vscodeRead = async () => new Uint8Array([65, 0, 66]);
assert.deepEqual(await file.read(), { ok: false, reason: 'binary' });
vscodeRead = async () => new TextEncoder().encode('\ufeffsaved');
assert.deepEqual(await file.read(), { ok: true, text: 'saved' });
vscodeStat = async () => { throw new Error('stat unavailable'); };
vscodeRead = async () => new TextEncoder().encode('stat fallback');
assert.deepEqual(await file.read(), { ok: true, text: 'stat fallback' },
  'a stat failure must not hide a readable Saved Revision');
vscodeStat = async () => ({ size: 0 });
vscodeRead = async () => { throw new Error('read failed'); };
assert.deepEqual(await file.read(), { ok: false, reason: 'error' });

const workerPath = path.resolve(import.meta.dir, '../src/host/openingSavedRevisionWorker.ts');
const directory = fs.mkdtempSync(path.join(tmpdir(), 'meo-baseline-'));
const diskPath = path.join(directory, '本地.md');
try {
  fs.writeFileSync(diskPath, '\ufeff第一行\r\nSecond line');
  const uri = { scheme: 'file', authority: '', fsPath: diskPath } as never;
  let providerReads = 0;
  vscodeRead = async () => { providerReads++; return new TextEncoder().encode('later revision'); };
  const local = createVscodeSavedRevisionFileAdapter(uri, { workerPath, textLength: 3 });
  assert.deepEqual(await local.read(), { ok: true, text: '第一行\r\nSecond line' });
  assert.equal(providerReads, 0, 'cold startup should read the actual disk bytes independently of the host queue');
  assert.deepEqual(await local.read(), { ok: true, text: 'later revision' });
  assert.deepEqual(await createVscodeSavedRevisionFileAdapter(uri, { workerPath, textLength: 1 }).read(),
    { ok: true, text: 'later revision' }, 'subsequent panels should not start another worker');
  assert.equal(providerReads, 2);

  const readWorker = (limit: number) => new Promise<unknown>((resolve, reject) => {
    const worker = new Worker(workerPath, { workerData: { path: diskPath, limit } });
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => resolve(undefined));
  });
  assert.equal(await readWorker(1), 'too-large', 'the disk size is authoritative even if the editor text is tiny');
  fs.writeFileSync(diskPath, new Uint8Array([65, 0, 66]));
  assert.deepEqual(await readWorker(3), new Uint8Array([65, 0, 66]), 'retain NUL for the common binary guard');
  fs.writeFileSync(diskPath, '');
  assert.deepEqual(await readWorker(0), new Uint8Array());
} finally {
  fs.unlinkSync(diskPath);
  fs.rmdirSync(directory);
}

type Scheduled = { cancelled: boolean; delayMs: number; run: () => void };
const scheduled: Scheduled[] = [];
const timer: SavedRevisionRefreshTimer = {
  schedule(delayMs, run) {
    const task = { cancelled: false, delayMs, run };
    scheduled.push(task);
    return { cancel: () => { task.cancelled = true; } };
  }
};

const reads: Array<() => Promise<SavedRevisionFileReadResult>> = [];
const observations: SavedRevisionFileReadResult[] = [];
let documentRevision = { version: 7, text: 'disk' };
let saveAccepted = true;
const lifecycle = createSavedRevisionLifecycle({
  file: { read: () => reads.shift()?.() ?? Promise.resolve({ ok: false, reason: 'error' }) },
  timer,
  readDocumentRevision: () => documentRevision,
  readDocumentVersion: () => documentRevision.version,
  saveDocument: async () => saveAccepted,
  onRefresh: async (observation) => { observations.push(observation.result); }
});

reads.push(async () => ({ ok: true, text: 'disk' }));
assert.deepEqual(await lifecycle.readInitial(), { text: 'disk', version: 7 });
documentRevision = { version: 8, text: 'edited' };
reads.push(async () => ({ ok: true, text: 'disk' }));
assert.deepEqual(await lifecycle.readInitial(), { text: 'disk', version: null });

let resolveFirst!: (value: SavedRevisionFileReadResult) => void;
reads.push(() => new Promise((resolve) => { resolveFirst = resolve; }));
reads.push(async () => ({ ok: true, text: 'newest' }));
void lifecycle.refreshNow();
await Promise.resolve();
void lifecycle.refreshNow();
resolveFirst({ ok: true, text: 'stale' });
for (let index = 0; index < 8; index += 1) await Promise.resolve();
assert.deepEqual(observations, [{ ok: true, text: 'newest' }], 'late generation must be ignored');

lifecycle.scheduleRefresh(150);
lifecycle.scheduleRefresh(150);
assert.equal(scheduled.at(-2)?.cancelled, true, 'watcher refresh must replace the older timer');
assert.equal(scheduled.at(-1)?.delayMs, 150, 'watcher refresh must preserve the requested delay');
reads.push(async () => ({ ok: false, reason: 'binary' }));
scheduled.at(-1)?.run();
for (let index = 0; index < 8; index += 1) await Promise.resolve();
assert.deepEqual(observations.at(-1), { ok: false, reason: 'binary' });

let transientReadCount = 0;
const transientObservations: SavedRevisionFileReadResult[] = [];
const transient = createSavedRevisionLifecycle({
  file: { read: async () => ++transientReadCount === 1
    ? { ok: false, reason: 'error' }
    : { ok: true, text: 'disk' } },
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'disk' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => true,
  onRefresh: async ({ result }) => { transientObservations.push(result); }
});
await transient.refreshNow();
assert.equal(transientReadCount, 2);
assert.deepEqual(transientObservations, [{ ok: true, text: 'disk' }],
  'a one-off disk read error must recover before raising a file warning');
transient.dispose();

for (const event of ['unchanged', 'edited', 'watcher', 'deleted', 'saved', 'retry', 'error'] as const) {
  let version = 1, count = 0;
  const startup = createSavedRevisionLifecycle({
    file: { read: async () => {
      count++;
      if (event === 'error' && count <= 2) return { ok: false, reason: 'error' };
      return count === 1 ? { ok: false, reason: 'too-large' } : { ok: true, text: 'small' };
    } },
    timer,
    readDocumentRevision: () => ({ version, text: 'small' }),
    readDocumentVersion: () => version,
    saveDocument: async () => true,
    onRefresh: async () => undefined
  });
  await startup.refreshNow();
  if (event === 'edited') version++;
  if (event === 'watcher') startup.scheduleRefresh();
  if (event === 'deleted') await startup.markUnavailable('error');
  if (event === 'saved') assert.deepEqual(await startup.saveAndReadBack({ version, text: 'small' }), { ok: true, text: 'small' });
  if (event === 'retry') await startup.refreshNow();
  if (event === 'unchanged') {
    assert.equal(await startup.readInitial(), null);
    assert.equal(count, 1, 'ready must reuse the startup size check for a known oversized file');
    assert.equal(startup.getUnavailableReason(), 'too-large');
  }
  assert.deepEqual(await startup.readInitial(), { version, text: 'small' }, event);
  startup.dispose();
}

const saveTrace: string[] = [];
const explicitFile: SavedRevisionFileAdapter = {
  read: async () => { saveTrace.push('read'); return { ok: true, text: 'saved text' }; }
};
const explicit = createSavedRevisionLifecycle({
  file: explicitFile,
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'saved text' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => { saveTrace.push('save'); return true; },
  onRefresh: async () => undefined
});
assert.deepEqual(await explicit.saveAndReadBack({ version: 1, text: 'saved text' }), { ok: true, text: 'saved text' });
assert.deepEqual(saveTrace, ['save', 'read'], 'explicit save must complete before read-back');
const oversizedSave = createSavedRevisionLifecycle({
  file: { read: async () => ({ ok: false, reason: 'too-large' }) },
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'large text' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => true,
  onRefresh: async () => undefined
});
assert.deepEqual(
  await oversizedSave.saveAndReadBack({ version: 1, text: 'large text' }),
  { ok: true, text: null },
  'a host-confirmed save must not fail only because the optional diff baseline exceeds its budget'
);
assert.equal(oversizedSave.getUnavailableReason(), 'too-large');
const large = ' '.repeat(1_050_000) + 'text';
const cleanedLarge = createSavedRevisionLifecycle({
  file: { read: async () => ({ ok: false, reason: 'too-large' }) },
  timer,
  readDocumentRevision: () => ({ version: 2, text: large + '\n' }),
  readDocumentVersion: () => 2,
  readSaveWhitespaceSettings: () => ({ trimTrailingWhitespace: true, insertFinalNewline: true }),
  saveDocument: async () => true,
  onRefresh: async () => undefined
});
assert.deepEqual(await cleanedLarge.saveAndReadBack({ version: 1, text: large + ' ' }),
  { ok: true, text: null, cleanedRevision: { version: 2, text: large + '\n' } });
let rewrittenDocumentVersion = 1;
let rewrittenReadCalls = 0;
let rewrittenRevisionReads = 0;
const rewrittenDuringSave = createSavedRevisionLifecycle({
  file: { read: async () => { rewrittenReadCalls += 1; return { ok: false, reason: 'too-large' }; } },
  timer,
  readDocumentRevision: () => {
    rewrittenRevisionReads += 1;
    return { version: rewrittenDocumentVersion, text: 'formatted text' };
  },
  readDocumentVersion: () => rewrittenDocumentVersion,
  saveDocument: async () => { rewrittenDocumentVersion = 2; return true; },
  onRefresh: async () => undefined
});
assert.deepEqual(
  await rewrittenDuringSave.saveAndReadBack({ version: 1, text: 'large text' }),
  { ok: false, reason: 'text-mismatch' },
  'a formatter or another save participant must not turn a different large document Revision into success'
);
assert.equal(rewrittenReadCalls, 0, 'the authoritative TextDocument version check must reject before optional disk read-back');
assert.equal(rewrittenRevisionReads, 0, 'post-save verification must not materialize the full TextDocument');
for (const [before, after, settings, disk = after, accepted = true] of [
  ['abc', 'abc\n', { insertFinalNewline: true }],
  ['abc\n\n\n', 'abc\n', { trimFinalNewlines: true }],
  ['abc \t\ndef  ', 'abc\ndef', { trimTrailingWhitespace: true }],
  ['a  \nb\t\nc  ', 'a\nb\t\nc\n', {
    trimTrailingWhitespace: true, trimTrailingWhitespaceInRegexAndStrings: false, insertFinalNewline: true
  }],
  ['a  \nb\t', 'a\nb\t', {
    trimTrailingWhitespace: true, trimTrailingWhitespaceInRegexAndStrings: true
  }, 'a\nb\t', false],
  ['a  \nb\t', 'a \nb', {
    trimTrailingWhitespace: true, trimTrailingWhitespaceInRegexAndStrings: false
  }, 'a \nb', false],
  ['a  \nb\t', 'a\nB\t', {
    trimTrailingWhitespace: true, trimTrailingWhitespaceInRegexAndStrings: false
  }, 'a\nB\t', false],
  ['abc  \n\ndef \t\n\n', 'abc\n\ndef\n', {
    insertFinalNewline: true, trimFinalNewlines: true, trimTrailingWhitespace: true
  }, 'abc\r\n\r\ndef\r\n'],
  ['abc  \ndef', 'abc\ndef', {}, 'abc\ndef', false],
  ['  abc  ', 'abc', { trimTrailingWhitespace: true }, 'abc', false],
  ['abc', 'abc\n', { insertFinalNewline: true }, 'abc', false],
  ['abc', 'abc', { insertFinalNewline: true }, 'abc', false]
] as const) {
  const cleanup = createSavedRevisionLifecycle({
    file: { read: async () => ({ ok: true, text: disk }) },
    timer,
    readDocumentRevision: () => ({ version: 2, text: after }),
    readDocumentVersion: () => 2,
    saveDocument: async () => true,
    readSaveWhitespaceSettings: () => settings,
    onRefresh: async () => undefined
  });
  assert.deepEqual(await cleanup.saveAndReadBack({ version: 1, text: before }), accepted
    ? { ok: true, text: disk, cleanedRevision: { version: 2, text: after } }
    : { ok: false, reason: 'text-mismatch' }, JSON.stringify({ before, after, settings, disk }));
}
const mismatch = createSavedRevisionLifecycle({
  file: { read: async () => ({ ok: true, text: 'different' }) },
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'expected' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => true,
  onRefresh: async () => undefined
});
assert.deepEqual(await mismatch.saveAndReadBack({ version: 1, text: 'expected' }), { ok: false, reason: 'text-mismatch' });
const unreadable = createSavedRevisionLifecycle({
  file: { read: async () => ({ ok: false, reason: 'error' }) },
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'expected' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => true,
  onRefresh: async () => undefined
});
assert.deepEqual(await unreadable.saveAndReadBack({ version: 1, text: 'expected' }), { ok: false, reason: 'read-failed' });
saveAccepted = false;
assert.deepEqual(await lifecycle.saveAndReadBack({ version: 8, text: 'ignored' }), { ok: false, reason: 'save-rejected' });

lifecycle.scheduleRefresh(150);
const disposeTimer = scheduled.at(-1);
lifecycle.dispose();
assert.equal(disposeTimer?.cancelled, true);
disposeTimer?.run();
for (let index = 0; index < 4; index += 1) await Promise.resolve();
assert.notDeepEqual(observations.at(-1), { ok: true, text: 'after-dispose' });

let resolveLate!: (value: SavedRevisionFileReadResult) => void;
const lateObservations: SavedRevisionFileReadResult[] = [];
const late = createSavedRevisionLifecycle({
  file: { read: () => new Promise((resolve) => { resolveLate = resolve; }) },
  timer,
  readDocumentRevision: () => ({ version: 1, text: 'old' }),
  readDocumentVersion: () => 1,
  saveDocument: async () => true,
  onRefresh: async (observation) => { lateObservations.push(observation.result); }
});
void late.refreshNow();
await Promise.resolve();
late.dispose();
resolveLate({ ok: true, text: 'late' });
for (let index = 0; index < 4; index += 1) await Promise.resolve();
assert.deepEqual(lateObservations, [], 'dispose must ignore an in-flight read result');

const repoRoot = path.resolve(import.meta.dir, '..');
const panelSession = fs.readFileSync(path.join(repoRoot, 'src/extension/panelSession.ts'), 'utf8');
const hostBootstrap = fs.readFileSync(path.join(repoRoot, 'src/extension.ts'), 'utf8');
for (const legacyIdentifier of [
  'readSavedDiskText',
  'savedRevisionReadPromise',
  'savedRevisionRefreshPending',
  'pendingSavedRevisionTimer',
  'savedRevisionInitialized',
  'savedRevisionUnavailableReason',
  'SAVED_REVISION_MAX_BYTES'
]) {
  assert.equal(panelSession.includes(legacyIdentifier), false, `Legacy Saved Revision state returned: ${legacyIdentifier}`);
}
assert.equal((panelSession.match(/createSavedRevisionLifecycle\s*\(/g) ?? []).length, 1);
assert.equal((hostBootstrap.match(/createVscodeSavedRevisionFileAdapter\s*\(/g) ?? []).length, 1);
assert.equal((hostBootstrap.match(/createSavedRevisionRefreshTimerAdapter\s*\(/g) ?? []).length, 1);
assert.match(panelSession, /savedRevisionLifecycle\.dispose\(\)/);

console.log('Saved Revision lifecycle checks passed');
