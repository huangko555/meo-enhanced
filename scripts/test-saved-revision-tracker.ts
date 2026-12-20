import { SavedRevisionTracker } from '../src/diff/savedRevisionTracker';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

const timed = new SavedRevisionTracker();
timed.initialize('first');
timed.noteDiskRevision('first', 1000, 300);
timed.noteDiskRevision('second', 2000, 1500);
timed.noteDiskRevision('third', 3000, 2400);
assert(timed.getRecentSaveBaseline()?.modifiedAt === 300, 'A batch retains the pre-edit file time');
assert(timed.getCurrentEditBaseline()?.modifiedAt === 2400, 'A disk version carries its own modification time');
timed.noteExplicitSave('fourth', timed.getCurrentEditBaseline(), 3200);
assert(timed.getRecentSaveBaseline()?.modifiedAt === 2400, 'Explicit saves keep the previous disk timestamp');
assert(timed.getCurrentEditBaseline()?.modifiedAt === 3200, 'An explicit save can supply a new disk timestamp');

const tracker = new SavedRevisionTracker({ mergeWindowMs: 10_000 });
tracker.initialize('A');

assert(tracker.getCurrentEditBaseline()?.text === 'A', 'initial disk text should be the current-edit baseline');
assert(tracker.getDiffBaseline('current-edit')?.text === 'A', 'current-edit mode should use the opened disk revision');
assert(tracker.getRecentSaveBaseline() === null, 'opening a document should not invent recent-save history');
assert(tracker.getDiffBaseline('recent-save')?.text === 'A', 'recent-save mode should fall back to the opened disk revision');

assert(tracker.noteDiskRevision('B', 1_000) === true, 'first changed disk revision should be accepted');
assert(tracker.getCurrentEditBaseline()?.text === 'B', 'current-edit baseline should advance on every disk revision');
assert(tracker.getRecentSaveBaseline()?.text === 'A', 'first save should expose the version before the save');
assert(tracker.getDiffBaseline('recent-save')?.text === 'A', 'recent-save mode should prefer actual save history after the first save');

assert(tracker.noteDiskRevision('B', 1_100) === false, 'duplicate save and watcher events should be ignored');
assert(tracker.noteDiskRevision('C', 5_000) === true, 'changed content inside the merge window should be accepted');
assert(tracker.getRecentSaveBaseline()?.text === 'A', 'saves inside a batch should keep the original baseline');

assert(tracker.noteDiskRevision('D', 16_001) === true, 'a later save should start a new batch');
assert(tracker.getCurrentEditBaseline()?.text === 'D', 'latest disk revision should always advance');
assert(tracker.getRecentSaveBaseline()?.text === 'C', 'new batch should compare against the preceding disk revision');

const generation = tracker.getGeneration();
tracker.initialize('D');
assert(tracker.getGeneration() === generation, 'reinitializing identical content should not create a revision');

const reloadTracker = new SavedRevisionTracker({ mergeWindowMs: 10_000 });
reloadTracker.initialize('disk A');
reloadTracker.noteDiskRevision('disk B', 1_000);
assert(reloadTracker.getRecentSaveBaseline()?.text === 'disk A', 'setup should expose a natural save baseline');
assert(reloadTracker.acceptDiskReload('disk B') === true, 'accepting a disk reload should clear natural save history');
assert(reloadTracker.getCurrentEditBaseline()?.text === 'disk B', 'disk reload should retain the presented disk text');
assert(reloadTracker.getRecentSaveBaseline() === null, 'disk reload should remove the natural save baseline');
assert(reloadTracker.getDiffBaseline('recent-save')?.text === 'disk B', 'recent-save mode should become neutral after reload');

reloadTracker.pinLatestSavedBaseline();
reloadTracker.noteDiskRevision('disk C', 20_000);
reloadTracker.acceptDiskReload('disk C');
assert(reloadTracker.getPinnedBaseline()?.text === 'disk B', 'disk reload must preserve a manually pinned baseline');

const explicitSaveTracker = new SavedRevisionTracker({ mergeWindowMs: 10_000 });
explicitSaveTracker.initialize('A');
let explicitPreSaveRevision = explicitSaveTracker.getCurrentEditBaseline();
assert(explicitSaveTracker.noteExplicitSave('B', explicitPreSaveRevision) === true, 'an explicit changed save should create a revision');
assert(explicitSaveTracker.getCurrentEditBaseline()?.text === 'B', 'an explicit changed save should advance the disk revision');
assert(explicitSaveTracker.getRecentSaveBaseline()?.text === 'A', 'the first explicit save should compare against its preceding revision');
explicitPreSaveRevision = explicitSaveTracker.getCurrentEditBaseline();
assert(explicitSaveTracker.noteExplicitSave('B', explicitPreSaveRevision) === true, 're-saving unchanged content should advance the explicit checkpoint');
assert(explicitSaveTracker.getRecentSaveBaseline()?.text === 'B', 'the second explicit save should clear recent-save changes');
explicitPreSaveRevision = explicitSaveTracker.getCurrentEditBaseline();
assert(explicitSaveTracker.noteExplicitSave('B', explicitPreSaveRevision) === false, 'an already-cleared explicit checkpoint should be stable');

const interleavedSaveTracker = new SavedRevisionTracker({ mergeWindowMs: 10_000 });
interleavedSaveTracker.initialize('A');
const capturedPreSaveRevision = interleavedSaveTracker.getCurrentEditBaseline();
interleavedSaveTracker.noteDiskRevision('B', 1_000);
interleavedSaveTracker.noteExplicitSave('B', capturedPreSaveRevision);
assert(interleavedSaveTracker.getRecentSaveBaseline()?.text === 'A', 'an automatic save event must not turn the first explicit save into a repeated save');

const fixedBaselineTracker = new SavedRevisionTracker({ mergeWindowMs: 10_000 });
assert(fixedBaselineTracker.pinLatestSavedBaseline() === null, 'pinning should fail before a saved disk revision exists');
fixedBaselineTracker.initialize('A');
assert(fixedBaselineTracker.pinLatestSavedBaseline(1_000)?.text === 'A', 'pinning should capture the latest saved disk revision');
assert(fixedBaselineTracker.getPinnedBaselineUpdatedAt() === 1_000, 'pinning should record when the snapshot was created');
fixedBaselineTracker.noteDiskRevision('B', 1_000);
fixedBaselineTracker.noteDiskRevision('C', 20_000);
assert(fixedBaselineTracker.getPinnedBaseline()?.text === 'A', 'later saves must not advance a pinned baseline');
assert(fixedBaselineTracker.releasePinnedBaseline() === true, 'releasing an active pinned baseline should report a change');
assert(fixedBaselineTracker.getPinnedBaseline() === null, 'releasing should restore normal baseline resolution');
assert(fixedBaselineTracker.getPinnedBaselineUpdatedAt() === null, 'releasing should clear the snapshot timestamp');
assert(fixedBaselineTracker.releasePinnedBaseline() === false, 'releasing an inactive pinned baseline should be stable');
assert(fixedBaselineTracker.pinLatestSavedBaseline(2_000)?.text === 'C', 'pinning again should capture the newest saved revision');
assert(fixedBaselineTracker.getPinnedBaselineUpdatedAt() === 2_000, 'replacing the snapshot should refresh its timestamp');

console.log('saved revision tracker checks passed');
