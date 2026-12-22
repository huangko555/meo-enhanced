import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createDiffBaselineSelection,
  type DiffBaselineSelection
} from '../src/application/diffBaselineSelection';
import type { DiffBaselineMode } from '../src/foundation/diffBaselineMode';
import { createDiffBaselineProtocolAdapter } from '../src/host/diffBaselineProtocolAdapter';

type GitProjection = { readonly oid?: string; readonly available: boolean; readonly reason?: string };

let currentText: string | null = 'current-A';
let recentText: string | null = 'recent-A';
let pinnedText: string | null = null;
let pinnedUpdatedAt: number | null = null;
let ready = true;
let savedUnavailableReason: 'binary' | 'error' | 'no-baseline' | null = null;
const gitForces: boolean[] = [];
let resolveGit: (forceReload: boolean) => Promise<GitProjection> = async () => ({ oid: 'head-A', available: true });
const published: Array<{ selection: DiffBaselineSelection<GitProjection>; generation: number }> = [];
const fixedStates: Array<{ pinned: boolean; active: boolean; updatedAt: number | null }> = [];
const refreshes: Array<{ forcePost?: boolean; forceReload?: boolean; delayMs?: number }> = [];
let warnings = 0;

const openSelection = (initialMode: DiffBaselineMode) => createDiffBaselineSelection<GitProjection>({
  initialMode,
  initialEnabled: true,
  canPublish: () => ready,
  saved: {
    getPinned: () => pinnedText === null ? null : { text: pinnedText },
    getPinnedUpdatedAt: () => pinnedUpdatedAt,
    releasePinned: () => { pinnedText = null; pinnedUpdatedAt = null; },
    resolve: async (mode) => {
      if (savedUnavailableReason) return { ok: false, reason: savedUnavailableReason };
      const text = mode === 'current-edit' ? currentText : (recentText ?? currentText);
      return text === null ? { ok: false, reason: 'no-baseline' } : { ok: true, text };
    }
  },
  git: { resolve: async (forceReload) => { gitForces.push(forceReload); return resolveGit(forceReload); } },
  output: {
    hash: (value) => JSON.stringify(value),
    publish: async (value, generation) => {
      published.push({ selection: value, generation });
      return true;
    },
    publishFixedState: async (state) => { fixedStates.push(state); }
  },
  warnNoSnapshot: () => { warnings += 1; },
  requestRefresh: (options) => { refreshes.push(options); }
});

const selection = openSelection('current-edit');
assert.deepEqual(selection.getState(), {
  enabled: true,
  mode: 'current-edit',
  fixedPinned: false,
  fixedActive: false,
  fixedUpdatedAt: null
});
assert.equal(await selection.publish(), true);
assert.deepEqual(published.at(-1), {
  selection: { kind: 'saved', mode: 'current-edit', text: 'current-A' },
  generation: 1
});
const firstPublishCount = published.length;
assert.equal(await selection.publish(), true);
assert.equal(published.length, firstPublishCount, 'equal payloads must be deduplicated');
assert.equal(await selection.publish({ forcePost: true }), true);
assert.equal(published.length, firstPublishCount + 1, 'forcePost must bypass payload hash deduplication');
assert.equal(published.at(-1)?.generation, 2);

await selection.setMode('recent-save');
assert.equal(selection.getState().mode, 'recent-save');
assert.deepEqual(fixedStates.at(-1), { pinned: false, active: false, updatedAt: null });
assert.deepEqual(refreshes.at(-1), { forcePost: true, forceReload: false });
assert.equal(await selection.publish(), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'saved', mode: 'recent-save', text: 'recent-A' });

await selection.setMode('git-head');
assert.deepEqual(refreshes.at(-1), { forcePost: true, forceReload: true });
assert.equal(await selection.publish({ forceReload: true }), true);
assert.equal(gitForces.at(-1), true);
assert.deepEqual(published.at(-1)?.selection, {
  kind: 'git-head',
  value: { oid: 'head-A', available: true }
});

await selection.setMode('current-edit');
pinnedText = 'draft-A';
pinnedUpdatedAt = 1_000;
await selection.setFixed(true);
assert.deepEqual(selection.getState(), {
  enabled: true,
  mode: 'current-edit',
  fixedPinned: true,
  fixedActive: true,
  fixedUpdatedAt: 1_000
});
assert.equal(await selection.publish(), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'fixed', text: 'draft-A' });
currentText = 'current-B';
assert.equal(await selection.publish({ forcePost: true }), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'fixed', text: 'draft-A' }, 'later saves must not advance fixed');
pinnedText = 'draft-B';
pinnedUpdatedAt = 2_000;
await selection.setFixed(true);
assert.deepEqual(selection.getState(), {
  enabled: true,
  mode: 'current-edit',
  fixedPinned: true,
  fixedActive: true,
  fixedUpdatedAt: 2_000
});
assert.equal(await selection.publish(), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'fixed', text: 'draft-B' }, 'updating must replace the manual snapshot');

await selection.setFixed(false);
assert.deepEqual(selection.getState(), {
  enabled: true,
  mode: 'current-edit',
  fixedPinned: true,
  fixedActive: false,
  fixedUpdatedAt: 2_000
});
await selection.setFixed(true);
assert.equal(await selection.publish(), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'fixed', text: 'draft-B' }, 're-entry must reuse the updated snapshot');
assert.equal(warnings, 0);

await selection.releaseFixed();
currentText = null;
recentText = null;
savedUnavailableReason = 'binary';
assert.equal(await selection.publish({ forcePost: true }), true);
assert.deepEqual(published.at(-1)?.selection, {
  kind: 'unavailable',
  mode: 'current-edit',
  reason: 'binary'
});
savedUnavailableReason = null;

await selection.setFixed(true);
assert.deepEqual(selection.getState(), {
  enabled: true,
  mode: 'current-edit',
  fixedPinned: false,
  fixedActive: false,
  fixedUpdatedAt: null
});
assert.equal(warnings, 1, 'selecting without a snapshot must keep fixed inactive and warn');

selection.setEnabled(false);
assert.equal(await selection.publish({ forcePost: true }), true);
assert.deepEqual(published.at(-1)?.selection, { kind: 'disabled' });
selection.setEnabled(true);

ready = false;
const beforeNotReady = published.length;
assert.equal(await selection.publish({ forcePost: true }), false);
assert.equal(published.length, beforeNotReady, 'Init/ready must precede publication');
ready = true;
assert.equal(await selection.publish({ forcePost: true }), true);

currentText = 'current-C';
selection.savedRevisionChanged();
assert.deepEqual(refreshes.at(-1), { forcePost: true });
await selection.setMode('git-head');
const historical = { available: true, oid: 'history' };
const beforeHistory = gitForces.length;
selection.setEnabled(false);
await selection.selectGitCommit(historical);
assert.equal(selection.getState().enabled, true, 'picking a commit re-enables only this comparison');
await selection.publish({ forceReload: true });
assert.deepEqual(published.at(-1)?.selection, { kind: 'git-head', value: historical });
await selection.setMode('recent-save');
await selection.setMode('git-head');
await selection.publish({ forceReload: true });
assert.deepEqual(published.at(-1)?.selection, { kind: 'git-head', value: historical });
assert.equal(gitForces.length, beforeHistory, 'HEAD refreshes must not replace a selected commit');
const reopened = openSelection('git-head');
await reopened.publish();
assert.deepEqual(published.at(-1)?.selection, { kind: 'git-head', value: { available: true, oid: 'head-A' } },
  'a new document session must follow HEAD even when the previous session pinned a commit');
reopened.dispose();
const beforeResume = gitForces.length;
await selection.selectGitCommit(null);
await selection.publish({ forceReload: true });
assert.equal(gitForces.length, beforeResume + 1, 'selecting HEAD resumes dynamic comparisons');
const refreshCountInGitMode = refreshes.length;
selection.savedRevisionChanged();
assert.equal(refreshes.length, refreshCountInGitMode, 'Saved Revision changes must not refresh git-head mode');

let resolveLateGit!: (value: GitProjection) => void;
resolveGit = () => new Promise((resolve) => { resolveLateGit = resolve; });
const beforeLateGit = published.length;
const disabledPublish = selection.publish({ forceReload: true });
await Promise.resolve();
selection.setEnabled(false);
resolveLateGit({ oid: 'stale-disabled', available: true });
assert.equal(await disabledPublish, false, 'disabling comparison retires in-flight Git results');
selection.setEnabled(true);
const latePublish = selection.publish({ forceReload: true });
await Promise.resolve();
await selection.setMode('current-edit');
resolveLateGit({ oid: 'stale-head', available: true });
assert.equal(await latePublish, false);
assert.equal(published.length, beforeLateGit, 'a late Git result must not publish after a mode change');
resolveGit = async () => ({ oid: 'head-B', available: true });

let releaseFirstFixedState!: () => void;
let fixedStateCalls = 0;
const transitionRefreshes: Array<{ forcePost?: boolean; forceReload?: boolean }> = [];
const transitionSelection = createDiffBaselineSelection<GitProjection>({
  initialMode: 'current-edit',
  initialEnabled: true,
  canPublish: () => true,
  saved: {
    getPinned: () => null,
    getPinnedUpdatedAt: () => null,
    releasePinned: () => undefined,
    resolve: async () => ({ ok: true, text: 'transition' })
  },
  git: { resolve: async () => ({ available: false }) },
  output: {
    hash: (value) => JSON.stringify(value),
    publish: async () => true,
    publishFixedState: async () => {
      fixedStateCalls += 1;
      if (fixedStateCalls === 1) await new Promise<void>((resolve) => { releaseFirstFixedState = resolve; });
    }
  },
  warnNoSnapshot: () => undefined,
  requestRefresh: (options) => { transitionRefreshes.push(options); }
});
const firstModeChange = transitionSelection.setMode('git-head');
await Promise.resolve();
const secondModeChange = transitionSelection.setMode('recent-save');
await secondModeChange;
releaseFirstFixedState();
await firstModeChange;
assert.deepEqual(transitionRefreshes, [{ forcePost: true, forceReload: false }]);
assert.equal(transitionSelection.getState().mode, 'recent-save');

currentText = 'retry';
let rejectNextPost = true;
const retrySelection = createDiffBaselineSelection<GitProjection>({
  initialMode: 'current-edit',
  initialEnabled: true,
  canPublish: () => true,
  saved: {
    getPinned: () => null,
    getPinnedUpdatedAt: () => null,
    releasePinned: () => undefined,
    resolve: async () => ({ ok: true, text: 'retry' })
  },
  git: { resolve: async () => ({ available: false, reason: 'error' }) },
  output: {
    hash: (value) => JSON.stringify(value),
    publish: async (value, generation) => {
      published.push({ selection: value, generation });
      if (rejectNextPost) { rejectNextPost = false; return false; }
      return true;
    },
    publishFixedState: async () => undefined
  },
  warnNoSnapshot: () => undefined,
  requestRefresh: () => undefined
});
const retryStart = published.length;
assert.equal(await retrySelection.publish(), false);
assert.equal(await retrySelection.publish(), true);
assert.equal(published.length, retryStart + 2, 'a failed post must not poison hash deduplication');
assert.deepEqual(published.slice(retryStart).map((entry) => entry.generation), [1, 2]);

let resolveDisposedGit!: (value: GitProjection) => void;
resolveGit = () => new Promise((resolve) => { resolveDisposedGit = resolve; });
await selection.setMode('git-head');
const beforeDispose = published.length;
const refreshesBeforeDispose = refreshes.length;
assert.equal(refreshesBeforeDispose, refreshCountInGitMode + 4, 'two visibility and two mode changes request refreshes');
const disposedPublish = selection.publish();
await Promise.resolve();
selection.dispose();
resolveDisposedGit({ oid: 'after-dispose', available: true });
assert.equal(await disposedPublish, false);
assert.equal(published.length, beforeDispose, 'dispose must ignore late source results');
selection.requestRefresh({ forcePost: true });
assert.equal(refreshes.length, refreshesBeforeDispose, 'dispose must reject later refresh requests');

const protocolMessages: unknown[] = [];
const protocolOutput = createDiffBaselineProtocolAdapter({
  readDocumentVersion: () => 17,
  post: async (message) => { protocolMessages.push(message); return true; }
});
await protocolOutput.publish({ kind: 'saved', mode: 'recent-save', text: 'saved' }, 4);
assert.deepEqual(protocolMessages.at(-1), {
  type: 'gitBaselineChanged',
  version: 17,
  payload: {
    available: true,
    tracked: true,
    headOid: null,
    baseText: 'saved',
    mode: 'recent-save',
    generation: 4
  }
});
await protocolOutput.publish({ kind: 'unavailable', mode: 'current-edit', reason: 'binary' }, 5);
assert.deepEqual(protocolMessages.at(-1), {
  type: 'gitBaselineChanged',
  version: 17,
  payload: {
    available: false,
    tracked: false,
    baseText: null,
    mode: 'current-edit',
    reason: 'binary',
    generation: 5
  }
});
await protocolOutput.publish({
  kind: 'git-head',
  value: { available: false, tracked: false, baseText: null, reason: 'not-repo' }
}, 6);
assert.deepEqual(protocolMessages.at(-1), {
  type: 'gitBaselineChanged',
  version: 17,
  payload: {
    available: false,
    tracked: false,
    baseText: null,
    reason: 'not-repo',
    mode: 'git-head',
    generation: 6
  }
});
await protocolOutput.publishFixedState({ pinned: true, active: false, updatedAt: 2_000 });
assert.deepEqual(protocolMessages.at(-1), {
  type: 'fixedBaselineChanged', pinned: true, active: false, updatedAt: 2_000
});
assert.equal(
  protocolOutput.hash({ kind: 'fixed', text: 'same' }),
  protocolOutput.hash({ kind: 'fixed', text: 'same' }),
  'Protocol hash must be stable and exclude publish generation'
);

const panelSessionSource = readFileSync(new URL('../src/extension/panelSession.ts', import.meta.url), 'utf8');
const extensionSource = readFileSync(new URL('../src/extension.ts', import.meta.url), 'utf8');
const gitTypesSource = readFileSync(new URL('../src/git/types.ts', import.meta.url), 'utf8');
for (const legacyPattern of [
  /let diffBaselineMode/,
  /let fixedBaselineSelected/,
  /lastSentDiffBaselineHash/,
  /diffBaselineGeneration/,
  /sendGitBaselineChanged/,
  /hashGitBaselinePayload/
]) {
  assert.doesNotMatch(panelSessionSource, legacyPattern, `panelSession must not retain ${legacyPattern.source}`);
}
assert.equal(
  panelSessionSource.match(/createDiffBaselineSelection<GitBaselinePayload>/g)?.length,
  1,
  'panelSession must create exactly one baseline selection owner'
);
assert.equal(
  extensionSource.match(/createDiffBaselineProtocolAdapter\(/g)?.length,
  1,
  'Host Bootstrap must create exactly one baseline Protocol output adapter'
);
assert.equal(
  gitTypesSource.includes('GitBaselinePayload as ProtocolGitBaselinePayload'),
  false,
  'the Git baseline model must not alias the Protocol DTO'
);
assert.match(panelSessionSource, /diffBaselineSelection\.dispose\(\)/);

console.log('diff baseline selection checks passed');
