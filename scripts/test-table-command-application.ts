import assert from 'node:assert/strict';
import {
  canRunTableAction,
  createTableCommandApplication,
  tableCommands,
  type TableCommandEffect,
  type TableCommandTarget
} from '../webview/src/application/tableCommand';

assert.deepEqual(tableCommands, [
  'insert-row-above',
  'insert-row-below',
  'move-row-up',
  'move-row-down',
  'delete-row',
  'insert-column-left',
  'insert-column-right',
  'move-column-left',
  'move-column-right',
  'delete-column',
  'delete-table',
  'align-left',
  'align-center',
  'align-right',
  'sort-ascending',
  'sort-descending'
], 'the public Table Command boundary must expose only retained product commands');

const target: TableCommandTarget = { tableId: 'table-1', row: 1, column: 0, selection: null };
const header = { ...target, row: 0 };
assert.equal(canRunTableAction('insert-row-above', header, 3, 3), false);
assert.equal(canRunTableAction('insert-row-below', header, 3, 3), true);
assert.equal(canRunTableAction('move-row-down', header, 3, 3), false);
assert.equal(canRunTableAction('delete-row', header, 3, 3), false);
assert.equal(canRunTableAction('sort-ascending', target, 1, 3), false);
const range = { ...target, selection: { fromRow: 0, toRow: 2, fromColumn: 0, toColumn: 1 } };
for (const command of ['delete-row', 'delete-column', 'move-row-down', 'move-column-right'] as const) {
  assert.equal(canRunTableAction(command, range, 2, 2), false, command);
  assert.equal(canRunTableAction(command, range, 3, 3), true, command);
}

const types = (effects: readonly TableCommandEffect[]) => effects.map((effect) => effect.type);

const structural = createTableCommandApplication();
const structuralRequest = structural.dispatch({
  type: 'request',
  command: 'insert-row-below',
  target,
  enabled: true
});
assert.deepEqual(types(structuralRequest), ['executeCommand']);
assert.deepEqual(structuralRequest[0], {
  type: 'executeCommand',
  commandId: 1,
  command: 'insert-row-below',
  target
});
const structuralId = structural.getState().activeCommandId;
assert.ok(structuralId);
assert.deepEqual(
  types(structural.dispatch({ type: 'commandCompleted', commandId: structuralId, outcome: 'changed' })),
  ['restoreInteraction']
);
assert.equal(structural.getState().phase, 'idle');

const disabled = createTableCommandApplication();
assert.deepEqual(disabled.dispatch({
  type: 'request', command: 'delete-column', target, enabled: false
}), []);
assert.equal(disabled.getState().phase, 'idle');

const noOp = createTableCommandApplication();
noOp.dispatch({ type: 'request', command: 'align-left', target, enabled: true });
const noOpId = noOp.getState().activeCommandId;
assert.ok(noOpId);
assert.deepEqual(noOp.dispatch({ type: 'commandCompleted', commandId: noOpId, outcome: 'no-op' }), []);
assert.equal(noOp.getState().phase, 'idle');

const ordered = createTableCommandApplication();
ordered.dispatch({ type: 'request', command: 'insert-row-above', target, enabled: true });
const firstId = ordered.getState().activeCommandId;
assert.ok(firstId);
assert.deepEqual(
  ordered.dispatch({ type: 'request', command: 'delete-row', target, enabled: true }),
  [],
  'the coordinator must not start a second command while one is active'
);
assert.deepEqual(ordered.dispatch({ type: 'commandCompleted', commandId: firstId + 1, outcome: 'changed' }), []);
assert.equal(ordered.getState().activeCommandId, firstId, 'late or unrelated completion must not replace the active command');

const failed = createTableCommandApplication();
failed.dispatch({ type: 'request', command: 'delete-row', target, enabled: true });
const failedId = failed.getState().activeCommandId;
assert.ok(failedId);
assert.deepEqual(
  types(failed.dispatch({ type: 'commandFailed', commandId: failedId })),
  ['restoreInteraction']
);
assert.equal(failed.getState().phase, 'idle');

const disposed = createTableCommandApplication();
disposed.dispatch({ type: 'request', command: 'delete-column', target, enabled: true });
const disposedId = disposed.getState().activeCommandId;
assert.ok(disposedId);
assert.deepEqual(disposed.dispatch({ type: 'dispose' }), []);
assert.equal(disposed.getState().phase, 'disposed');
assert.deepEqual(disposed.dispatch({ type: 'commandCompleted', commandId: disposedId, outcome: 'changed' }), []);
assert.deepEqual(disposed.dispatch({ type: 'request', command: 'insert-column-left', target, enabled: true }), []);

const invalidated = createTableCommandApplication();
invalidated.dispatch({ type: 'request', command: 'delete-row', target, enabled: true });
assert.equal(invalidated.getState().phase, 'executing');
assert.deepEqual(invalidated.dispatch({ type: 'externalDocumentPresented' }), []);
assert.deepEqual(invalidated.getState(), { phase: 'idle', activeCommandId: null });
assert.equal(invalidated.dispatch({
  type: 'request', command: 'insert-column-right', target, enabled: true
})[0]?.type, 'executeCommand');

console.log('table command application contracts passed');
