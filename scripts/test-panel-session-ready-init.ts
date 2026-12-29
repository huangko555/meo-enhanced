import assert from 'node:assert/strict';
import { mock } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiffBaselineProtocolAdapter } from '../src/host/diffBaselineProtocolAdapter';
import { decodeDocumentVersionsResult, decodeSnapshotResponse } from '../src/protocol/documentVersions';
import { createDocumentSnapshots } from '../src/host/documentSnapshots';
import { createOpeningTextReceiver, decodeInitMessage } from '../src/protocol/readyInit';
import { decodePreviewRenderRequest } from '../src/protocol/previewRender';
import type { EditorWhitespace, WhitespacePreference } from '../src/foundation/editorWhitespace';
import type { UiColors } from '../src/foundation/uiColors';
import {
  createPanelSessionControllerParams,
  createPanelSessionTestDocument,
  createPanelSessionTestUri,
  createPanelSessionVscodeMock,
  panelSessionDisposable
} from './panel-session-test-helper';

const document = createPanelSessionTestDocument(
  createPanelSessionTestUri('C:/preview-startup.md'),
  '# Preview startup\r\n\r\nBody'
);
const snapshotRoot = await mkdtemp(join(tmpdir(), 'meo-history-'));
let warningCount = 0;
const pageId = 'page_panel_ready';
let emitSaveStateChange: () => void = () => undefined;
let emitSave: () => void = () => undefined;
let latexSetting = false, failLatexWrite = false, folderLatexOverride = false;
let preferSource = false;
const comparisonDefaults = new Map<string, unknown>();
const latexWrites: unknown[] = [];
const workbenchCommands: string[] = [];
const previewSources: string[] = [];
mock.module('vscode', () => {
const mocked = createPanelSessionVscodeMock(document, {
  async executeCommand(command) {
    workbenchCommands.push(command);
  },
  onDidChangeTextDocument(listener) {
    emitSaveStateChange = () => listener({ document, contentChanges: [] } as never);
    return panelSessionDisposable();
  },
  onDidSaveTextDocument(listener) {
    emitSave = () => listener(document as never);
    return panelSessionDisposable();
  }
});
Object.assign(mocked.window, {
  showWarningMessage: async () => { warningCount++; },
  showErrorMessage: async () => undefined
});
Object.assign(mocked.ConfigurationTarget, { Workspace: 2, WorkspaceFolder: 3 });
Object.assign(mocked.workspace, {
  workspaceFolders: [{}],
  getConfiguration: (_section: string, _resource: unknown) => ({
    get: <T>(key: string, fallback: T): unknown => key === 'math.latexDelimiters' ? latexSetting
      : key === 'performance.preferSourceForLargeDocuments' ? preferSource : comparisonDefaults.get(key) ?? fallback,
    inspect: (key: string) => comparisonDefaults.has(key) ? { globalValue: comparisonDefaults.get(key) }
      : key === 'math.latexDelimiters' && folderLatexOverride ? { workspaceFolderValue: latexSetting } : undefined,
    update: async (key: string, value: boolean | string, target: number) => {
      if (key === 'changes.baseline' || key === 'gitChanges.visible') {
        assert.equal(target, mocked.ConfigurationTarget.Global);
        comparisonDefaults.set(key, value);
        return;
      }
      if (key !== 'math.latexDelimiters') return;
      if (failLatexWrite) throw new Error('fixture math syntax write failure');
      assert.ok(typeof value === 'boolean');
      latexWrites.push({ key, value, target }); latexSetting = value;
    }
  })
});
return mocked;
});

const [{ createPanelSessionController }, { createPendingDraftRecovery }] = await Promise.all([
  import('../src/extension/panelSession'),
  import('../src/application/pendingDraftRecovery')
]);

const messages: Array<Record<string, unknown>> = [];
const stored = new Map<string, unknown>([['documentCheckGroup', 'obsolete']]);
const groupChanges: string[] = [];
const globalState = {
  get: (key: string, fallback?: unknown) => stored.get(key) ?? fallback,
  update: async (key: string, value: unknown) => { stored.set(key, value); }
};
let receiveMessage: ((value: unknown) => void) | undefined;
let colors: UiColors = { light: {}, dark: { accent: '#2277CC' } };
let failColors = false;
let whitespace: EditorWhitespace = { preference: 'follow', vscode: 'boundary', live: false };
let lineHeight = 1.8;
let concurrentColors: UiColors | undefined;
let releaseDiskRead: (() => void) | undefined;
let releaseImageHeaders!: () => void;
const imageHeaders = new Promise<void>(resolve => { releaseImageHeaders = resolve; });
let imageHeadersDisposed = false;
const dimensions = [{ src: 'picture.png', width: 640, height: 360 }];
const diskRead = new Promise<void>((resolve) => { releaseDiskRead = resolve; });
const panel = {
  active: true,
  webview: {
    postMessage: async (message: Record<string, unknown>) => {
      messages.push(message);
      return true;
    },
    onDidReceiveMessage: (receive: (value: unknown) => void) => { receiveMessage = receive; return panelSessionDisposable(); }
  },
  onDidChangeViewState: () => panelSessionDisposable(),
  onDidDispose: () => panelSessionDisposable()
};
const controller = createPanelSessionController(createPanelSessionControllerParams({
  panel,
  document,
  pendingDraftRecovery: createPendingDraftRecovery({
    readCurrentRevision: () => ({ version: document.version, text: document.text }),
    applyDraft: async () => true,
    preserveConflict: async () => false
  }),
  readDiskText: () => document.text,
  overrides: {
    renderPreview: async ({ markdownText }: { markdownText: string }) => {
      previewSources.push(markdownText);
      return { html: '<p>Preview</p>', hasMermaid: false, styles: { light: '', dark: '' } };
    },
    sidebarOutline: {
      setReady: (ready: boolean) => { messages.push({ type: 'sidebarReadiness', ready }); },
      update() {},
      dispose() {}
    },
    imageDimensions: { snapshot: () => dimensions, ready: imageHeaders, dispose: () => { imageHeadersDisposed = true; } },
    getEditorWhitespace: () => whitespace,
    setRenderWhitespace: async (preference: WhitespacePreference) => { whitespace = { ...whitespace, preference }; },
    setLiveWhitespace: async (live: boolean) => { whitespace = { ...whitespace, live }; },
    getEditorLineHeight: () => lineHeight,
    setEditorLineHeight: async (value: number) => { lineHeight = value; },
    getUiColors: () => colors,
    setUiColors: async (next: UiColors) => {
      if (failColors) throw new Error('fixture color write failure');
      colors = concurrentColors ?? next; return next;
    },
    diffBaselineOutput: createDiffBaselineProtocolAdapter({
      readDocumentVersion: () => document.version,
      post: panel.webview.postMessage
    }),
    context: { globalStorageUri: { fsPath: snapshotRoot }, globalState: { ...globalState, get: (key: string, fallback?: unknown) =>
      key === 'editorMode' ? 'preview' : globalState.get(key, fallback) } },
    onDocumentCheckGroupChanged: (group: string) => groupChanges.push(group),
    savedRevisionFile: {
      read: async () => {
        await diskRead;
        return { ok: true, text: document.text, modifiedAt: 1700000000000 };
      }
    }
  }
}) as never);

const readyMessages = [
  controller.handleMessage({ type: 'ready', pageId }),
  controller.handleMessage({ type: 'ready', pageId }),
  controller.handleMessage({ type: 'ready', pageId })
];
assert.equal(messages.some(message => message.type === 'sidebarReadiness' && message.ready), false,
  'outline subscription remains gated while the real init is waiting on disk');
releaseDiskRead?.();
await Promise.all(readyMessages);
await controller.handleMessage({ type: 'openFileTree' });
await controller.handleMessage({ type: 'resetWindowZoom' });
assert.deepEqual(workbenchCommands.filter(command => command.startsWith('workbench.')), ['workbench.view.explorer', 'workbench.action.zoomReset']);
panel.active = false;
await controller.handleMessage({ type: 'openFileTree' });
await controller.handleMessage({ type: 'resetWindowZoom' });
assert.equal(workbenchCommands.filter(command => command.startsWith('workbench.')).length, 2, 'An inactive panel cannot change the workbench');
panel.active = true;
assert.ok(messages.findIndex(message => message.type === 'sidebarReadiness' && message.ready)
  > messages.findIndex(message => message.type === 'init'), 'Panel Session enables the outline only after init delivery');
assert.equal(messages.filter((message) => message.type === 'init').length, 1,
  'concurrent ready messages must share one pending init');
assert.ok(messages.some(message => message.type === 'documentSaveStateChanged'
  && message.isDirty === document.isDirty));
document.isDirty = false;
emitSaveStateChange();
await Bun.sleep(0);
assert.deepEqual(messages.filter(message => message.type === 'documentSaveStateChanged').at(-1), {
  type: 'documentSaveStateChanged', isDirty: false
}, 'a dirty-only transition (including undo) must publish without text edits');
document.isDirty = true;
emitSaveStateChange();
await Bun.sleep(0);
assert.equal(messages.filter(message => message.type === 'documentSaveStateChanged').at(-1)?.isDirty, true);
document.isDirty = false;
emitSave();
await Bun.sleep(0);
assert.equal(messages.filter(message => message.type === 'documentSaveStateChanged').at(-1)?.isDirty, false,
  'native saves must publish their actual dirty flag');
await controller.handleMessage({ type: 'ready', pageId });
const initMessages = messages.filter((message) => message.type === 'init');
assert.equal(initMessages.length, 2, 'a later ready must retry an init lost during Webview startup');
assert.equal(initMessages[0]?.mode, 'preview');
assert.equal(initMessages[0]?.documentCheckGroup, undefined, 'unknown stored groups fall back to automatic selection');
await controller.handleMessage({ type: 'setDocumentCheckGroup', group: 'writing' });
await controller.handleMessage({ type: 'setDocumentCheckGroup', group: 'writing' });
assert.deepEqual(groupChanges, ['writing'], 'only a changed preference is broadcast to other editors');
assert.deepEqual(initMessages[0]?.imageIntrinsicSizes, dimensions, 'available headers travel with Init without waiting for the catalog');
releaseImageHeaders();
await Bun.sleep(0);
assert.ok(messages.some(message => message.type === 'imageIntrinsicSizes' && message.documentId === document.uri.toString()),
  'completed headers must publish after Init with document correlation');
assert.deepEqual(initMessages[0]?.editorWhitespace, whitespace);
await controller.handleMessage({ type: 'setRenderWhitespace', value: 'trailing' });
await controller.handleMessage({ type: 'setLiveWhitespace', enabled: true });
assert.deepEqual(whitespace, { preference: 'trailing', vscode: 'boundary', live: true });
assert.equal(initMessages[0]?.editorLineHeight, 1.8);
assert.equal(decodeInitMessage({...initMessages[0], editorLineHeight: 0.8}), null);
await controller.handleMessage({type: 'setEditorLineHeight', value: 1.9});
assert.equal(lineHeight, 1.9, 'validated line spacing reaches the Host owner');
assert.deepEqual(initMessages[0]?.uiColors, colors, 'initial handshake includes saved UI color profiles');
assert.equal(initMessages[0]?.text, '# Preview startup\n\nBody', 'initial Markdown must use the Webview editor line endings');
for (const message of initMessages) {
  const decoded = decodeInitMessage(message);
  assert.notEqual(decoded, null, 'the first and retried CRLF init must cross the actual Protocol decoder');
  assert.deepEqual(decoded?.savedRevision, { version: document.version, text: '# Preview startup\n\nBody' });
}
const previewRequest = { type: 'requestPreviewRender', requestId: 'preview-revision', uiLanguage: 'en', environment: { previewFontFamily: '' } };
const revision = { documentId: document.uri.toString(), version: document.version };
for (const source of [{}, { revision, text: '' }, { revision: { ...revision, version: -1 } }]) {
  assert.equal(decodePreviewRenderRequest({ ...previewRequest, ...source }), null, 'exactly one valid Preview source is required');
}
await controller.handleMessage(decodePreviewRenderRequest({ ...previewRequest, revision })!);
assert.deepEqual(previewSources, ['# Preview startup\n\nBody'], 'the accepted Host revision uses the same LF source as Init');
for (const stale of [{ ...revision, version: revision.version + 1 }, { ...revision, documentId: 'file:///other.md' }]) {
  await controller.handleMessage(decodePreviewRenderRequest({ ...previewRequest, revision: stale })!);
  assert.equal((messages.at(-1)?.result as any)?.error?.code, 'stale-revision');
}
assert.equal(previewSources.length, 1, 'unavailable revisions never reach the renderer');
await controller.handleMessage(decodePreviewRenderRequest({ ...previewRequest, text: '# Unsaved' })!);
assert.deepEqual(previewSources, ['# Preview startup\n\nBody', '# Unsaved'], 'fallback renders the exact requested Draft');
const requestedColors: UiColors = { light: { surface: '#F8F8F8' }, dark: { textEmphasis: '#99CCAA' } };
assert.equal(decodeInitMessage(initMessages[0])?.latexDelimiters, false, 'new profiles preserve Markdown escapes');
await controller.handleMessage({ type: 'setLatexDelimiters', enabled: true });
assert.deepEqual(latexWrites.at(-1), { key: 'math.latexDelimiters', value: true, target: 2 }, 'the floating switch writes the workspace setting');
assert.deepEqual(messages.at(-1), { type: 'latexDelimitersChanged', enabled: true });
failLatexWrite = true;
await assert.rejects(controller.handleMessage({ type: 'setLatexDelimiters', enabled: false }), /fixture math syntax write failure/);
assert.deepEqual(messages.at(-1), { type: 'latexDelimitersChanged', enabled: true }, 'failed writes restore the authoritative setting');
failLatexWrite = false; folderLatexOverride = true;
await controller.handleMessage({ type: 'setLatexDelimiters', enabled: true });
assert.equal((latexWrites.at(-1) as { target: number }).target, 3, 'an existing folder override remains the setting owner');
await controller.handleMessage({ type: 'updateUiColors', requestId: 'color-save', colors: requestedColors });
assert.deepEqual(messages.at(-2), { type: 'uiColorsChanged', colors: requestedColors });
assert.deepEqual(messages.at(-1), { type: 'uiColorsResult', requestId: 'color-save', result: { ok: true, value: requestedColors } });
const beforeInvalidColors = messages.length;
receiveMessage?.({ type: 'updateUiColors', requestId: 'invalid', colors: { dark: { text: 'red' } } });
assert.equal(messages.length, beforeInvalidColors, 'invalid color input is rejected before the owner');
failColors = true;
await controller.handleMessage({ type: 'updateUiColors', requestId: 'color-failure', colors: { light: {}, dark: {} } });
assert.deepEqual(messages.at(-1), { type: 'uiColorsResult', requestId: 'color-failure', result: { ok: false, error: { code: 'operation-failed', message: 'fixture color write failure' } } });
assert.deepEqual(colors, requestedColors, 'failed persistence does not change the current snapshot');
failColors = false; concurrentColors = { light: {}, dark: { accent: '#5588CC' } };
await controller.handleMessage({ type: 'updateUiColors', requestId: 'color-concurrent', colors: requestedColors });
assert.deepEqual(messages.at(-2), { type: 'uiColorsChanged', colors: concurrentColors }, 'delivery reads the latest owner snapshot instead of an earlier save result');
await controller.handleMessage({ type: 'documentVersionsRequest', requestId: 'history-initial' });
assert.deepEqual(messages.find(m => m.type === 'documentVersionsResult'), {
  type: 'documentVersionsResult', requestId: 'history-initial',
  saved: { text: document.text.replaceAll('\r\n', '\n'), modifiedAt: 1700000000000 }, beforeEdits: null, snapshot: null
}, 'History reads the actual disk snapshot without inventing a previous version');
try {
  const key = document.uri.toString();
  const files = createDocumentSnapshots(snapshotRoot, key);
  const original = { text: document.text, version: document.version, dirty: document.isDirty };
  const draft = 'Unsaved editor draft\nincluding the latest input';
  const create = { type: 'snapshotRequest', action: 'create', requestId: 'first', text: draft } as const;
  await Promise.all([
    controller.handleMessage(create),
    controller.handleMessage({ type: 'snapshotRequest', action: 'list', requestId: 'list-after-create' }),
    controller.handleMessage({ type: 'documentVersionsRequest', requestId: 'history-after-create' }),
    controller.handleMessage(create)
  ]);
  const created = decodeSnapshotResponse(messages.find(m => m.requestId === 'first'))?.result;
  assert.ok(created?.ok);
  assert.equal(created.value.snapshots.length, 1);
  assert.deepEqual(messages.find(m => m.requestId === 'list-after-create')?.result, created, 'List follows pending creation');
  assert.equal(decodeDocumentVersionsResult(messages.find(m => m.requestId === 'history-after-create'))?.snapshot?.text, draft, 'History follows pending creation');
  await controller.handleMessage(create);
  assert.deepEqual(messages.filter(m => m.requestId === 'first').map(m => m.result), [created, created, created]);
  await controller.handleMessage({ ...create, text: 'another draft' });
  assert.equal(decodeSnapshotResponse(messages.at(-1))?.result.ok, false, 'Conflicting reuse of a mutation ID is rejected');
  await controller.handleMessage({ type: 'snapshotRequest', action: 'create', requestId: 'second', text: '' });
  assert.deepEqual({ text: document.text, version: document.version, dirty: document.isDirty }, original);
  await controller.handleMessage({ type: 'documentVersionsRequest', requestId: 'after-snapshots' });
  const history = messages.find(m => m.requestId === 'after-snapshots');
  assert.deepEqual(history?.saved, { text: original.text.replaceAll('\r\n', '\n'), modifiedAt: 1700000000000 });
  assert.equal(history?.beforeEdits, null);
  const manual = await files.list();
  assert.equal(manual.length, 2);
  assert.ok(manual[0]!.updatedAt > manual[1]!.updatedAt);
  assert.equal(await files.read(manual[0]!), '', 'An empty draft is a valid snapshot');
  assert.equal(await files.read(manual[1]!), draft);
  assert.deepEqual(history?.snapshot, { text: '', updatedAt: manual[0]!.updatedAt });
  const older = manual[1]!.updatedAt;
  await controller.handleMessage({ type: 'snapshotRequest', action: 'select', requestId: 'choose', updatedAt: older });
  assert.equal(messages.filter(m => m.type === 'fixedBaselineChanged').at(-1)?.updatedAt, older);
  await controller.handleMessage({ type: 'snapshotRequest', action: 'read', requestId: 'read', updatedAt: older });
  assert.deepEqual(messages.find(m => m.requestId === 'read')?.result, {
    ok: true, value: { text: draft, snapshots: [] }
  });
  const check = { type: 'snapshotRequest', action: 'validateRestore',
    text: document.text.replaceAll('\r\n', '\n'), requestId: 'confirmed' } as const;
  const warnings = warningCount;
  await controller.handleMessage({ ...check, requestId: 'stale', text: 'different draft' });
  assert.deepEqual(messages.find(m => m.requestId === 'stale')?.result, {
    ok: false, error: { code: 'stale-revision', message: 'Document changed. Reopen version history.' }
  });
  await controller.handleMessage(check);
  assert.deepEqual(messages.find(m => m.requestId === 'confirmed')?.result, { ok: true, value: { snapshots: [] } });
  assert.equal(warningCount, warnings, 'Webview confirms restores without a second native prompt');
  assert.deepEqual(await files.list(), manual, 'Restore validation must not create a backup');
  // Backups from earlier versions must remain readable.
  await files.save('recovery', check.text);
  const reopened = createDocumentSnapshots(snapshotRoot, key);
  assert.equal((await reopened.list())[0]?.kind, 'recovery');
  assert.equal(await reopened.read((await reopened.list())[0]!), check.text);
  assert.deepEqual(await createDocumentSnapshots(snapshotRoot, key + '.different').list(), []);
  const remove = { type: 'snapshotRequest', action: 'delete', requestId: 'remove', updatedAt: older } as const;
  const beforeRemove = warningCount;
  await Promise.all([controller.handleMessage(remove), controller.handleMessage(remove)]);
  await controller.handleMessage(remove);
  assert.equal(warningCount, beforeRemove, 'Deletion is confirmed inline without a native prompt');
  const replies = messages.filter(m => m.requestId === 'remove').map(m => decodeSnapshotResponse(m)?.result);
  assert.ok(replies[0]?.ok);
  assert.deepEqual(replies, [replies[0], replies[0], replies[0]]);
  assert.equal(messages.filter(m => m.type === 'fixedBaselineChanged').at(-1)?.pinned, false);
  assert.equal((await files.list()).length, 2);
  assert.ok(!(await files.list()).some(item => item.updatedAt === older));
  for (let n = 0; n < 11; n++) await files.save('manual', 'draft ' + n);
  for (let n = 0; n < 4; n++) await files.save('recovery', 'restore ' + n);
  const kept = await reopened.list();
  assert.equal(kept.filter(item => item.kind === 'manual').length, 10);
  assert.equal(kept.filter(item => item.kind === 'recovery').length, 3);
  assert.equal(await reopened.read(kept[0]!), 'restore 3');
  assert.equal(await reopened.read(kept.at(-1)!), 'draft 1');

  // Multiple editors of the same file can snapshot different drafts within one clock tick.
  const concurrent = createDocumentSnapshots(snapshotRoot, key + '.concurrent');
  const now = Date.now;
  try {
    Date.now = () => 1797800000000;
    const drafts = Array.from({ length: 8 }, (_, i) => 'draft ' + i);
    const snapshots = await Promise.all(drafts.map(text =>
      createDocumentSnapshots(snapshotRoot, key + '.concurrent').save('manual', text)));
    assert.equal(new Set(snapshots.map(item => item.updatedAt)).size, drafts.length, 'Concurrent snapshots must have distinct IDs');
    assert.deepEqual(await Promise.all(snapshots.map(item => concurrent.read(item))), drafts);
    await Promise.all(drafts.map(text => concurrent.save('manual', 'extra ' + text)));
    assert.equal((await concurrent.list()).length, 10, 'Concurrent saves must honor retention');
  } finally {
    Date.now = now;
  }
} finally {
  await rm(snapshotRoot, { recursive: true, force: true });
}
controller.dispose();
assert.equal(imageHeadersDisposed, true, 'disposing the panel must retire pending header reads');

const refreshedMessages: Array<Record<string, unknown>> = [];
let finishOpeningRead!: () => void;
const openingRead = new Promise<void>(resolve => { finishOpeningRead = resolve; });
let diskReads = 0;
const refreshedController = createPanelSessionController(createPanelSessionControllerParams({
  panel: {
    ...panel,
    webview: {
      ...panel.webview,
      postMessage: async (message: Record<string, unknown>) => { refreshedMessages.push(message); return true; }
    }
  },
  document,
  pendingDraftRecovery: createPendingDraftRecovery({
    readCurrentRevision: () => ({ version: document.version, text: document.text }),
    applyDraft: async () => true,
    preserveConflict: async () => false
  }),
  readDiskText: () => document.text,
  overrides: {
    context: { globalState },
    savedRevisionFile: { read: async () => {
      diskReads++;
      await openingRead;
      return { ok: true, text: document.text };
    } }
  }
}) as never);
assert.equal(diskReads, 1, 'startup must begin reading before the first ready message');
const openingReady = refreshedController.handleMessage({ type: 'ready', pageId });
await Bun.sleep(0);
assert.equal(diskReads, 1, 'ready must join the pending disk read');
assert.ok(!refreshedMessages.some(message => message.type === 'init'));
finishOpeningRead();
await openingReady;
assert.equal(diskReads, 1, 'refresh-first init must reuse the populated Saved Revision tracker');
const refreshedInit = refreshedMessages.find(message => message.type === 'init');
assert.ok(refreshedInit);
const decodedRefreshedInit = decodeInitMessage(refreshedInit);
assert.equal(decodedRefreshedInit?.documentCheckGroup, 'writing', 'a new editor restores the chosen group from global state');
assert.equal(decodedRefreshedInit?.latexDelimiters, true, 'reopened editors read the saved syntax preference');
assert.notEqual(decodedRefreshedInit, null, 'refresh-first CRLF init must cross the actual Protocol decoder');
assert.deepEqual(decodedRefreshedInit?.savedRevision, { version: document.version, text: '# Preview startup\n\nBody' });
assert.equal(document.text, '# Preview startup\r\n\r\nBody', 'Protocol projection must preserve physical document text');
await refreshedController.handleMessage({ type: 'setDiffBaselineMode', mode: 'recent-save' });
await refreshedController.handleMessage({ type: 'setGitChangesGutter', visible: false });
assert.equal(comparisonDefaults.size, 0, 'toolbar choices must leave opening defaults alone');
const openComparisonPanel = (name: string) => {
  const doc = createPanelSessionTestDocument(createPanelSessionTestUri('C:/' + name + '.md'), 'Body');
  const sent: Array<Record<string, unknown>> = [];
  const session = createPanelSessionController(createPanelSessionControllerParams({
    panel: { ...panel, webview: { ...panel.webview,
      postMessage: async (message: Record<string, unknown>) => { sent.push(message); return true; }
    } },
    document: doc,
    pendingDraftRecovery: createPendingDraftRecovery({
      readCurrentRevision: () => ({ version: doc.version, text: doc.text }),
      applyDraft: async () => true, preserveConflict: async () => false
    }),
    readDiskText: () => doc.text, overrides: { context: { globalState } }
  }) as never);
  return { session, async ready(pageId: string) {
    await session.handleMessage({ type: 'ready', pageId });
    const init = decodeInitMessage(sent.findLast(m => m.type === 'init'));
    assert.ok(init);
    return [init.gitChangesGutter, init.diffBaselineMode, sent.findLast(m => m.type === 'defaultComparisonChanged')?.mode];
  } };
};
const second = openComparisonPanel('second');
assert.deepEqual(await second.ready('second_page'), [true, 'current-edit', 'current-edit']);
await second.session.handleMessage({ type: 'setDefaultComparison', mode: 'none' });
assert.deepEqual(await second.ready('second_reloaded'), [true, 'current-edit', 'none']);
const third = openComparisonPanel('third');
assert.deepEqual(await third.ready('third_page'), [false, 'current-edit', 'none']);
await second.session.handleMessage({ type: 'setDefaultComparison', mode: 'git-head' });
assert.deepEqual(await third.ready('third_reloaded'), [false, 'current-edit', 'git-head']);
await refreshedController.handleMessage({ type: 'ready', pageId: 'first_reloaded' });
const preserved = decodeInitMessage(refreshedMessages.findLast(m => m.type === 'init'));
assert.deepEqual([preserved?.gitChangesGutter, preserved?.diffBaselineMode], [false, 'recent-save']);
refreshedController.dispose();
second.session.dispose();
third.session.dispose();
const reopenedComparison = openComparisonPanel('preview-startup');
assert.deepEqual(await reopenedComparison.ready('first_reopened'), [true, 'git-head', 'git-head']);
await reopenedComparison.session.handleMessage({ type: 'setDefaultComparison', mode: 'current-edit' });
reopenedComparison.session.dispose();
comparisonDefaults.clear();

let unavailableReads = 0;
let unavailableReason: 'too-large' | null = 'too-large';
const unavailablePublications: Array<{ kind: string }> = [];
const unavailableController = createPanelSessionController(createPanelSessionControllerParams({
  panel, document,
  pendingDraftRecovery: createPendingDraftRecovery({
    readCurrentRevision: () => ({ version: document.version, text: document.text }),
    applyDraft: async () => true,
    preserveConflict: async () => false
  }),
  readDiskText: () => document.text,
  overrides: {
    savedRevisionFile: { read: async () => {
      unavailableReads++;
      // Bound the broken feedback loop so this contract fails without starving
      // the event loop when an unchanged unavailable read republishes itself.
      if (unavailableReads > 6) return new Promise(() => {});
      return unavailableReason ? { ok: false, reason: unavailableReason } : { ok: true, text: document.text };
    } },
    diffBaselineOutput: {
      hash: (selection: unknown) => JSON.stringify(selection),
      publish: async (selection: { kind: string }) => { unavailablePublications.push(selection); return true; },
      publishFixedState: async () => undefined
    }
  }
}) as never);
try {
  await unavailableController.handleMessage({ type: 'ready', pageId });
  unavailableController.session.refreshGitBaseline({ forcePost: true });
  for (let index = 0; index < 160; index++) await Promise.resolve();
  assert.ok(unavailableReads <= 2, 'an unavailable initial Saved Revision must not recursively refresh its own comparison');
  const beforeRetry = unavailableReads;
  unavailableController.session.refreshGitBaseline({ forcePost: true });
  for (let index = 0; index < 80; index++) await Promise.resolve();
  assert.equal(unavailableReads, beforeRetry + 1, 'an explicit retry still reads an unavailable baseline again');
  unavailableReason = null;
  unavailableController.session.refreshGitBaseline({ forcePost: true });
  for (let index = 0; index < 100; index++) await Promise.resolve();
  assert.ok(unavailablePublications.some(selection => selection.kind === 'saved'), 'a later readable file recovers comparison');
} finally { unavailableController.dispose(); }

// Speculative rendering is optional. Init must stay independent of its
// completion and must never attach content from an obsolete revision.
for (const outcome of ['ready', 'stale', 'pending', 'failure', 'wiki', 'style'] as const) {
  const first = 'Paragraph\n\n'.repeat(48);
  const book = createPanelSessionTestDocument(document.uri, first + '# Next\n' + 'tail '.repeat(200_000), 7, false);
  if (outcome === 'wiki') book.text += '\n[[unresolved]]';
  const sent: Record<string, unknown>[] = [];
  const sources: string[] = [];
  const indexed: string[] = [];
  const test = createPanelSessionController(createPanelSessionControllerParams({
    panel: { ...panel, webview: { ...panel.webview,
      postMessage: async (message: Record<string, unknown>) => { sent.push(message); return true; } } },
    document: book,
    pendingDraftRecovery: createPendingDraftRecovery({
      readCurrentRevision: () => ({ version: book.version, text: book.text }),
      applyDraft: async () => true, preserveConflict: async () => false
    }),
    readDiskText: () => book.text,
    overrides: {
      context: { globalState: { get: (name: string, fallback: unknown) => name === 'editorMode' ? 'preview' : fallback,
        update: async () => undefined } },
      previewHint: { options: { uiLanguage: 'en', environment: { previewFontFamily: '' },
        latexDelimiters: outcome === 'style' ? !latexSetting : latexSetting,
        layout: 'full', preset: 'default', contentWidth: 'responsive' } },
      preparePreviewWindow: async (text: string) => { indexed.push(text); },
      renderPreview: async ({ markdownText }: { markdownText: string }) => {
        sources.push(markdownText);
        if (outcome === 'pending') return new Promise(() => {});
        if (outcome === 'failure') throw new Error('preview busy');
        await new Promise(resolve => setTimeout(resolve, 0));
        return { html: '<p>First</p>', hasMermaid: false, styles: { light: '', dark: '' } };
      }
    }
  }) as never, { version: book.version, text: book.text });
  try {
    if (outcome === 'stale') { book.version++; book.text = 'Edited\n' + book.text; }
    if (outcome === 'ready') {
      for (let attempt = 0; attempt < 50 && !indexed.length; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
      assert.equal(indexed.length, 1, 'The idle worker can prepare the full index before the page handshake');
      assert.ok(!sent.some(message => message.type === 'init'));
    }
    await test.handleMessage({ type: 'ready', pageId });
    assert.deepEqual(sources, [first.slice(0, -1)]);
    const init = decodeInitMessage(sent.find(message => message.type === 'init'));
    assert.equal(init?.mode, 'preview');
    assert.equal(init?.text === book.text, true);
    assert.equal(!!init?.openingPreview?.result.ok, ['ready', 'wiki', 'style'].includes(outcome), outcome);
    assert.equal(indexed.length, outcome === 'ready' ? 1 : 0, outcome);
    if (indexed.length) assert.ok(indexed[0] === book.text);
    await test.handleMessage({ type: 'ready', pageId: 'page_reloaded' });
    const pages = sent.filter(message => message.type === 'init');
    assert.equal(pages.length, 2);
    assert.equal(decodeInitMessage(pages[1])?.openingPreview, undefined);
    assert.equal(indexed.length, outcome === 'ready' ? 1 : 0, 'reload must not reuse the earlier page');
  } finally { test.dispose(); }
}

// Production prepares only the first page. An equally long replacement
// between preparation and ready must invalidate the earlier text and bytes.
for (const variant of ['wide', 'ascii', 'stale', 'receipt', 'wrong-receipt'] as const) {
  preferSource = variant === 'receipt';
  const body = (variant === 'ascii' ? 'line' : '中文📚').repeat(1_050_000);
  const book = createPanelSessionTestDocument(document.uri, '# A\r\n' + body, 7, false);
  const pages: Record<string, unknown>[] = [];
  const buffers: Record<string, unknown>[] = [];
  const test = createPanelSessionController(createPanelSessionControllerParams({
    panel: { ...panel, webview: { ...panel.webview,
      postMessage: async (message: Record<string, unknown>) => {
        if (message.type === 'init') pages.push(message);
        if (message.type === 'openingText') buffers.push(message);
        return true;
      } } },
    document: book,
    pendingDraftRecovery: createPendingDraftRecovery({
      readCurrentRevision: () => ({ version: book.version, text: book.text }),
      applyDraft: async () => true, preserveConflict: async () => false
    }),
    readDiskText: () => book.text
  }) as never, { version: book.version, text: book.text });
  try {
    assert.equal(buffers.length, 0, 'the Host must be able to publish the HTML before encoding the document');
    await new Promise<void>(resolve => process.nextTick(resolve));
    assert.equal(buffers.length, 1, 'stage the document before unrelated extension activation can occupy the next turn');
    await new Promise<void>(resolve => setImmediate(resolve));
    assert.equal(buffers.length, 1);
    assert.ok(buffers[0]!.bytes instanceof ArrayBuffer);
    assert.equal(buffers[0]!.id, test.openingTextId);
    assert.equal(pages.length, 0, 'staging cannot initialize a page');
    let prepared = 0, discarded = 0;
    const receive = createOpeningTextReceiver(test.openingTextId, pageId, (text, binary) => {
      assert.equal(text === book.text.replace('\r\n', '\n'), true);
      prepared++;
      structuredClone(binary, { transfer: [binary.bytes] });
    }, () => { discarded++; });
    const delivered = structuredClone(buffers[0]!);
    assert.equal(receive({ ...delivered, id: 'wrong_receipt' }), undefined);
    assert.equal(receive({ ...delivered, textLength: 1 }), undefined);
    assert.equal(prepared, 0);
    assert.equal(receive(delivered), undefined);
    assert.equal(prepared, 1);
    receive({ type: 'init', pageId: 'page_previous' });
    assert.equal(discarded, 0);
    if (variant === 'stale') { book.version++; book.text = '# B\r\n' + body; }
    const openingTextId = variant === 'wrong-receipt' ? 'wrong_receipt'
      : variant === 'receipt' || variant === 'stale' ? test.openingTextId : undefined;
    await test.handleMessage({ type: 'ready', pageId, openingTextId });
    const first = pages[0]!;
    assert.equal(buffers[0]!.mode, preferSource ? 'source' : 'live', 'staging respects the current Source preference');
    assert.equal(first.mode, buffers[0]!.mode, 'init and staged text must agree on the opening mode');
    if (variant === 'receipt') {
      assert.equal(first.openingTextId, test.openingTextId);
      assert.equal(decodeInitMessage(first), null, 'unresolved byte references are never accepted');
      assert.ok(!('utf16le' in first || 'utf8' in first || 'text' in first));
    } else {
      const wide = variant !== 'ascii' && variant !== 'stale';
      assert.equal(first.utf16le instanceof ArrayBuffer, wide, variant);
      assert.equal(first.utf8 instanceof ArrayBuffer, !wide, variant);
    }
    assert.equal(decodeInitMessage(receive(first))?.text === book.text.replace('\r\n', '\n'), true);
    assert.equal(discarded, variant === 'receipt' ? 0 : 1);
    if (variant === 'receipt') assert.equal(decodeInitMessage(receive(first)), null, 'receipt is single use');
    book.version++;
    book.text = '# C\n' + body;
    await test.handleMessage({ type: 'ready', pageId: 'page_reloaded' });
    assert.equal(decodeInitMessage(pages[1])?.text === book.text, true, 'reload must use the current revision');
  } finally { test.dispose(); }
}

console.log('Panel Session ready/init single-flight checks passed');
