import assert from 'node:assert/strict';
import { mock } from 'bun:test';

let enabled = true;
mock.module('vscode', () => ({
  workspace: {
    getWorkspaceFolder: () => undefined,
    getConfiguration: () => ({ get: (_key: string, fallback: unknown) => enabled ?? fallback })
  }
}));

const {
  createVscodeTableLayoutMemory,
  createVscodeHeadingFoldMemory,
  createVscodeReadingPositionAdapter,
  READING_POSITION_WORKSPACE_STATE_KEY
} = await import('../src/host/vscodeReadingPositionAdapter');

type FakeUri = {
  readonly scheme: string;
  readonly fragment: string;
  readonly query: string;
  with(changes: { fragment?: string; query?: string }): FakeUri;
  toString(): string;
};
const createUri = (scheme: string, path: string, fragment = '', query = ''): FakeUri => ({
  scheme,
  fragment,
  query,
  with(changes) {
    return createUri(scheme, path, changes.fragment ?? fragment, changes.query ?? query);
  },
  toString() {
    return `${scheme}://${path}${query ? `?${query}` : ''}${fragment ? `#${fragment}` : ''}`;
  }
});

const state = new Map<string, unknown>([[
  READING_POSITION_WORKSPACE_STATE_KEY,
  { 'file://notes/readme.md': { line: 80, lineOffset: 4, updatedAt: 1 } }
]]);
let updates = 0;
const context = {
  workspaceState: {
    get: (key: string) => state.get(key),
    update: async (key: string, value: unknown) => {
      updates += 1;
      state.set(key, value);
    }
  }
};

const layouts = (path: string) => createVscodeTableLayoutMemory({ globalState: context.workspaceState } as never,
  { isUntitled: false, uri: createUri('file', path) } as never);
const stored = { remember: true, layouts: [{
  line: 1, headers: ['0123456789abcdef', '1234567890abcdef'], body: '0123456789abcdef', section: '1123456789abcdef',
  siblings: 1, columns: [25, 75]
}] };
await layouts('one.md').remember(stored, false);
assert.deepEqual(layouts('one.md').readInitial(), stored);
assert.deepEqual(layouts('other.md').readInitial().layouts, []);
await layouts('other.md').remember({ ...stored, remember: false }, false);
assert.deepEqual(layouts('one.md').readInitial().layouts, []);
await layouts('other.md').remember(stored, false);
assert.deepEqual(layouts('one.md').readInitial(), stored, 'Turning memory off does not clear saved documents');
assert.deepEqual(layouts('other.md').readInitial(), stored);
const openDocument = layouts('one.md');
let openState = openDocument.readInitial();
const unsubscribe = openDocument.subscribe(({ remember, clear }) => {
  openState = { remember, layouts: clear ? [] : openState.layouts };
});
await layouts('other.md').remember({ ...stored, layouts: [] }, true);
unsubscribe();
assert.deepEqual(openState, { remember: true, layouts: [] }, 'Clear reaches other open documents');
assert.deepEqual(layouts('one.md').readInitial().layouts, []);
assert.deepEqual(layouts('other.md').readInitial().layouts, [], 'Cleared widths stay cleared after reopening both documents');
assert.doesNotMatch(JSON.stringify([...state.values()]), /one\.md|other\.md/);
updates = 0;

const file = createVscodeReadingPositionAdapter(context as never, {
  isUntitled: false,
  lineCount: 50,
  uri: createUri('file', 'notes/readme.md', 'heading', 'view=1')
} as never, () => enabled);
assert.deepEqual(file.readInitial(), { line: 50, lineOffset: 4 });
await file.remember({ line: 20, lineOffset: 1.5 });
assert.equal(updates, 1);
const saved = (state.get(READING_POSITION_WORKSPACE_STATE_KEY) as Record<string, any>)['file://notes/readme.md'];
assert.deepEqual({ line: saved.line, lineOffset: saved.lineOffset }, { line: 20, lineOffset: 1.5 });
assert.equal(typeof saved.updatedAt, 'number');

for (const document of [
  { isUntitled: true, lineCount: 10, uri: createUri('file', 'notes/draft.md') },
  { isUntitled: false, lineCount: 10, uri: createUri('untitled', 'draft.md') }
]) {
  const adapter = createVscodeReadingPositionAdapter(context as never, document as never, () => enabled);
  assert.equal(createVscodeHeadingFoldMemory(context as never, document as never), undefined);
  assert.equal(adapter.readInitial(), null);
  await adapter.remember({ line: 5, lineOffset: 0 });
}
assert.equal(updates, 1, 'untitled and non-file resources must not write');

enabled = false;
assert.equal(file.readInitial(), null);
await file.remember({ line: 30, lineOffset: 0 });
assert.equal(updates, 1);

enabled = true;
const concurrentState = new Map<string, unknown>();
const firstWriting = Promise.withResolvers<void>();
const firstWriteGate = Promise.withResolvers<void>();
let firstWrite = true;
const concurrentContext = {
  workspaceState: {
    get: (key: string) => concurrentState.get(key),
    update: async (key: string, value: unknown) => {
      if (firstWrite) {
        firstWrite = false;
        firstWriting.resolve();
        await firstWriteGate.promise;
      }
      concurrentState.set(key, value);
    }
  }
};
const firstDocument = createVscodeReadingPositionAdapter(concurrentContext as never, {
  isUntitled: false, lineCount: 20, uri: createUri('file', 'notes/first.md')
} as never, () => enabled);
const secondDocument = createVscodeReadingPositionAdapter(concurrentContext as never, {
  isUntitled: false, lineCount: 20, uri: createUri('file', 'notes/second.md')
} as never, () => enabled);
const firstPending = firstDocument.remember({ line: 8, lineOffset: 0 });
await firstWriting.promise;
const secondPending = secondDocument.remember({ line: 9, lineOffset: 0 });
firstWriteGate.resolve();
await Promise.all([firstPending, secondPending]);
assert.deepEqual(
  Object.keys(concurrentState.get(READING_POSITION_WORKSPACE_STATE_KEY) as Record<string, unknown>).sort(),
  ['file://notes/first.md', 'file://notes/second.md'],
  'concurrent panels must merge through one workspaceState write queue'
);

const memory = (name: string, fragment = '') => createVscodeHeadingFoldMemory(context as never, {
  isUntitled: false, uri: createUri('file', name, fragment)
} as never)!;
const keys = ['0123456789abcdef'];
enabled = false;
await Promise.all([memory('first').remember(keys), memory('second').remember(keys)]);
assert.deepEqual(memory('first', 'section').readInitial(), keys);
assert.deepEqual(memory('second').readInitial(), keys);
await memory('second').remember([]);
assert.deepEqual(memory('second').readInitial(), []);
assert.deepEqual(memory('first').readInitial(), keys);
assert.deepEqual(state.get(READING_POSITION_WORKSPACE_STATE_KEY), { 'file://notes/readme.md': saved });
for (let i = 0; i < 300; i++) await memory(String(i)).remember(keys);
assert.deepEqual(memory('first').readInitial(), []);
assert.deepEqual(memory('299').readInitial(), keys);
const bulk = Array.from({ length: 4096 }, (_, i) => i.toString(16).padStart(16, '0'));
for (let i = 0; i < 5; i++) await memory('bulk' + i).remember(bulk);
assert.deepEqual(memory('bulk0').readInitial(), []);
assert.deepEqual(memory('bulk1').readInitial(), bulk);
state.set('headingFoldMemory.v1', [{ uri: 'file://first', keys: ['# private'] }]);
assert.deepEqual(memory('first').readInitial(), []);
console.log('VS Code reading position and per-file fold memory adapter checks passed');
