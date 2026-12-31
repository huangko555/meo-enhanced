import { TableLayouts } from '../webview/src/application/tableLayouts';
import { validColumnWidths, validTableLayoutState, type TableLayoutState } from '../src/foundation/tableLayouts';
import assert from 'node:assert/strict';
import { planPreviewTableWidths } from '../webview/src/helpers/previewTableLayout';
import { createTableTextSample, tableCellText } from '../src/foundation/tableColumnWidthSamples';

const dominant = (rows: string[][]) => {
  const sample = createTableTextSample(rows[0].length, rows.length);
  for (const index of sample.rows) sample.add(rows[index], tableCellText);
  return sample.dominant;
};
const long = '文'.repeat(40);
const prose = ['![image](' + 'a'.repeat(300) + ')', long, '短'.repeat(20)];
const balanced = ['A', long, '文'.repeat(21)];
assert.equal(dominant([prose, prose]), 1, 'Two consistent rows at the threshold count');
assert.equal(dominant(Array(2).fill(['![chart](data:image/png;base64,' + 'a'.repeat(32768) + ')', long, 'OK'])), 1);
assert.equal(dominant([prose]), undefined);
assert.equal(dominant([prose, prose, prose, balanced]), 1);
assert.equal(dominant([prose, prose, balanced]), undefined);
assert.equal(dominant([balanced, balanced]), undefined);
assert.equal(dominant([prose, [long, 'A', 'B']]), undefined);
assert.equal(dominant(Array(4).fill([long, 'A'])), undefined);
assert.equal(dominant(Array(4).fill([long, 'A', 'B', 'C', 'D'])), undefined);
assert.equal(dominant(Array(4).fill(['a'.repeat(72), 'A', 'B'])), undefined);
assert.equal(dominant(Array(4).fill(['a'.repeat(73), 'A', 'B', 'C'])), 0);
assert.equal(dominant(Array(4).fill(['a' + ' '.repeat(100) + 'b', 'A', 'B'])), undefined);
const sampled = createTableTextSample(3, 50000);
assert.equal(sampled.rows.length, 24);
assert.equal(sampled.rows[0], 0);
assert.equal(sampled.rows.at(-1), 49999);
for (const count of [25, 46, 47, 48, 93, 520, 50000]) {
  const { rows } = createTableTextSample(3, count);
  assert.equal(rows.length, 24);
  assert.equal(rows[0], 0);
  assert.equal(rows.at(-1), count - 1);
  assert.ok(rows.every((row, i) => !i || row > rows[i - 1]!));
  assert.equal(dominant(Array.from({ length: count }, (_, i) => i % 2 ? ['A', long, 'B'] : [long, 'A', 'B'])),
    undefined, 'Alternating rows must not select one column at ' + count + ' rows');
}
assert.notEqual(dominant(Array.from({ length: 93 }, (_, i) => i % 4 ? ['A', long, 'B'] : [long, 'A', 'B'])), 0);
const oversized = createTableTextSample(3, 2);
for (const _ of oversized.rows) oversized.add(['['.repeat(262144), 'B', 'C'], raw => {
  assert.ok(raw.length <= 2048, 'Bound the raw input before Markdown cleanup, even for a malformed link');
  return tableCellText(raw);
});

const priority = ['auto', 'expand', 'auto'] as const;
assert.deepEqual(planPreviewTableWidths([57, 5000, 64], 1093, 90, undefined, priority).widths, [57, 972, 64]);
const differentGrowthRates = (width: number) => planPreviewTableWidths([1855, 1129, 459], width, 90, [719, 846, 458], priority);
assert.ok(differentGrowthRates(2030).widths[2] >= differentGrowthRates(2025).widths[2],
  'When only the first two columns grow, the third must not give up any more space');
for (const preferred of [[57, 5000, 64], [220, 2100, 390], [600, 340, 570], [160, 200, 150]]) {
  let previous: readonly number[] = preferred.map(() => 0);
  for (let available = 1; available <= 3000; available++) {
    const base = planPreviewTableWidths(preferred, available);
    const manual = planPreviewTableWidths(preferred, available, 90, undefined, priority);
    const auto = planPreviewTableWidths(preferred, available, 90, undefined, undefined, undefined, 1);
    assert.deepEqual(auto, manual);
    assert.ok(auto.widths[1] >= base.widths[1]);
    assert.ok(auto.widths.every((width, i) => width >= previous[i] - 1e-7));
    assert.ok(Math.abs(auto.widths.reduce((sum, n) => sum + n, 0) - base.totalWidth) < 1e-6);
    previous = auto.widths;
  }
}
for (const manual of [['expand', 'auto', 'auto'], [{ share: 25 }, { share: 25 }, { share: 50 }]] as const) {
  const preferred = [500, 2000, 400];
  assert.deepEqual(planPreviewTableWidths(preferred, 900, 90, undefined, manual, undefined, 1),
    planPreviewTableWidths(preferred, 900, 90, undefined, manual), 'Saved layout overrides the inferred column');
}

const contentAware = planPreviewTableWidths([110, 760, 150], 720);
assert.equal(Math.round(contentAware.widths.reduce((sum, width) => sum + width, 0)), 720);
assert.ok(contentAware.widths.every((width) => width >= 90));
assert.ok(contentAware.widths[1] > contentAware.widths[0] * 2, JSON.stringify(contentAware));
assert.ok(contentAware.widths[1] > contentAware.widths[2] * 2, JSON.stringify(contentAware));
assert.equal(contentAware.overflows, false);

const tightlyFitted = planPreviewTableWidths([110, 760, 150], 220);
assert.equal(Math.round(tightlyFitted.widths.reduce((sum, width) => sum + width, 0)), 220);
assert.ok(tightlyFitted.widths.every((width) => width > 0));
assert.ok(tightlyFitted.widths[1] > tightlyFitted.widths[0], JSON.stringify(tightlyFitted));
assert.ok(tightlyFitted.widths[1] > tightlyFitted.widths[2], JSON.stringify(tightlyFitted));
assert.equal(tightlyFitted.totalWidth, 220);
assert.equal(tightlyFitted.overflows, false);

const spareSpace = planPreviewTableWidths([100, 100], 500);
assert.equal(spareSpace.totalWidth, 200);
assert.deepEqual(spareSpace.widths, [100, 100]);
assert.deepEqual(planPreviewTableWidths([40, 120], 500).widths, [90, 120]);
assert.deepEqual(planPreviewTableWidths([40, 120], 500, 90, undefined, ['expand', 'auto']).widths, [90, 120],
  'Priority does not stretch a table or disturb readable columns');
assert.deepEqual(planPreviewTableWidths([40, 120], 500, 90, undefined, ['auto', 'expand'], 100).totalWidth, 500);
for (const percent of [100, undefined]) {
  assert.deepEqual(planPreviewTableWidths([40, 120], 500, 90, undefined, [{ share: 30 }, { share: 70 }], percent)
    .widths, [150, 350], 'Explicit and legacy full-width drags both survive reflow');
}

const compactColumns = planPreviewTableWidths([40, 65, 900], 600);
assert.deepEqual(compactColumns.widths.map(Math.round), [40, 65, 495],
  'short columns should fit their contents while a wrapping description uses the remaining space');
const longDescription = planPreviewTableWidths([110, 760, 150], 720);
assert.deepEqual(longDescription.widths.map(Math.round), [110, 460, 150],
  'space above the long-content demand cap should go to content that still wraps');
const narrowCompact = planPreviewTableWidths([40, 760, 150], 180);
assert.equal(Math.round(narrowCompact.widths[0]), 40,
  'a short column that fits an equal share should remain unwrapped in a narrow table');
assert.equal(Math.round(narrowCompact.totalWidth), 180);
assert.equal(narrowCompact.overflows, false);

const narrowDense = planPreviewTableWidths([...Array(11).fill(110), 900], 486);
assert.ok(narrowDense.widths[11] >= 80 && narrowDense.widths.slice(0, 11).every(width => width >= 30),
  `the shared space in a dense table must preserve content differences: ${JSON.stringify(narrowDense.widths)}`);

const dateAndDescription = planPreviewTableWidths([40, 85, 53, 1500], 240);
assert.ok(dateAndDescription.widths[3] >= 90,
  `fitting a short date must leave a usable width for wrapping text: ${JSON.stringify(dateAndDescription.widths)}`);

const unusuallyLongValue = planPreviewTableWidths([40, 2000, 500], 460, 90, [40, 60, 500]);
assert.ok(unusuallyLongValue.widths[0] >= 39 && unusuallyLongValue.widths[1] >= 90 && unusuallyLongValue.widths[2] >= 275,
  `a lone wide cell needs room to wrap without dominating ordinary content: ${JSON.stringify(unusuallyLongValue.widths)}`);
const roomForLongValue = planPreviewTableWidths([40, 2000, 500], 800, 90, [40, 60, 500]);
assert.deepEqual(roomForLongValue.widths.map(Math.round), [40, 260, 500],
  'once typical content fits, give useful space to the exceptionally wide cell');

for (const { preferred, typical } of [
  { preferred: [40, 150, 900] },
  { preferred: [85, 120, 800, 65] },
  { preferred: [...Array(11).fill(110), 900] },
  { preferred: [40, 2000, 500], typical: [40, 60, 500] },
  { preferred: Array(24).fill(80) },
  { preferred: [30, 30] }
]) {
  let previous = planPreviewTableWidths(preferred, 0, 90, typical).widths;
  for (let available = 1; available <= 1_200; available += 1) {
    const { widths, totalWidth } = planPreviewTableWidths(preferred, available, 90, typical);
    const natural = preferred.reduce((sum, width) => sum + Math.max(90, width), 0);
    assert.equal(totalWidth, Math.min(available, natural));
    assert.ok(Math.abs(widths.reduce((sum, width) => sum + width, 0) - totalWidth) < 1e-6);
    assert.ok(widths.every((width, column) => width >= previous[column] - 1e-6 && width > 0),
      `A wider container must not shrink a column: ${JSON.stringify({ preferred, available, previous, widths })}`);
    previous = widths;
  }
}

const equalPriority = planPreviewTableWidths([60, 300, 150], 400, 90, undefined, ['expand', 'expand', 'expand']);
assert.deepEqual(equalPriority, planPreviewTableWidths([60, 300, 150], 400));
const multiple = planPreviewTableWidths([260, 260, 260], 500, 90, undefined, ['expand', 'auto', 'expand']);
assert.ok(multiple.widths[0] > multiple.widths[1] && multiple.widths[0] === multiple.widths[2]);
const mixed = planPreviewTableWidths([80, 120, 120, 120], 600, 90, undefined, [12, 'expand', 'auto', 'compact']);
assert.equal(mixed.widths[0], 72);
const withLabel = planPreviewTableWidths([70, 700, 55], 650, 90, undefined, ['auto', 'expand', 'narrow']);
assert.ok(withLabel.widths[0]! >= 70, 'An expanded description should leave room for a short automatic value');
assert.ok(mixed.widths[1]! > mixed.widths[2]! && mixed.widths[2]! > mixed.widths[3]!);
assert.ok(Math.abs(mixed.widths.reduce((sum, width) => sum + width, 0) - 600) < 1e-6);
for (const invalid of [[0, 'auto'], [NaN], [101], [60, 40, 'auto'], ['unknown'], [12, 70]]) {
  assert.equal(validColumnWidths(invalid), false);
}
const first = '| A | B | C |\n|---|---|---|\n| 1 | main | 3 |';
const examples = [
  '---\nexample: |\n  | A | B |\n  |---|---|\n---',
  first.replace(/^/gm, '    '), '<!--\n' + first + '\n-->', '<pre>\n' + first + '\n</pre>',
  'Chapter one\n===========', first.replace(/^/gm, '> '),
  'Chapter two\n-----------', '- Item\n\n' + first.replace(/^/gm, '    ')
].join('\n\n');
const visible = new TableLayouts().describe(examples.replaceAll('\n', '\r\n'));
assert.deepEqual(visible.map(table => [table.title, table.rows[0]]), [
  ['Chapter one', ['A', 'B', 'C']], ['Chapter two', ['A', 'B', 'C']]
], 'Ignore metadata, indented code, comments and HTML examples without hiding tables inside quotes or lists');
const next = first.replace('main', 'other');
const source = [first, next, '```md\n' + first + '\n```'].join('\n\n');
const owner = new TableLayouts();
const history: TableLayoutState[] = [];
owner.start(undefined, state => history.push(state));
owner.sync(source);
assert.equal(owner.matches(1).length, 1);
owner.apply(5, [30, 'wide', 'auto']);
owner.apply(1, [12, 60, 28], 'untouched');
assert.deepEqual(owner.get(5), [30, 'wide', 'auto']);
owner.apply(1, [12, 60, 28], 'all');
assert.deepEqual(owner.get(5), [12, 60, 28]);
owner.undo();
assert.deepEqual(owner.get(5), [30, 'wide', 'auto']);
assert.ok(validTableLayoutState(history.at(-1)));
assert.doesNotMatch(JSON.stringify(history), /main|other/);
const reopened = new TableLayouts();
reopened.start(history.at(-1), () => {});
reopened.sync('# Added\n\n' + next + '\n\n' + first);
assert.deepEqual(reopened.get(3), [30, 'wide', 'auto']);
assert.deepEqual(reopened.get(7), [12, 60, 28]);
assert.deepEqual(owner.output(source)?.find(item => item.line === 1)?.columns, owner.get(1));
assert.deepEqual(owner.describe(source).map(item => item.line), [1, 5]);
const compact = new TableLayouts();
compact.start(undefined, state => history.push(state));
const sample = '| A | B |\n|:--|--:|\n|1|2|\n|3|4|\n|5|6|';
const moved = new TableLayouts();
const identicalHeaders = sample.replace('B', 'A');
const reordered = identicalHeaders.replace('|1|2|', '|2|1|').replace('|3|4|', '|4|3|').replace('|5|6|', '|6|5|');
moved.sync(identicalHeaders);
moved.applySizing(1, { columns: [25, 75], widthPercent: 80 });
moved.applyPriority(moved.columnTargets(1, 0)[0]!, true, false);
moved.remapColumns(1, 2, [1, 0]);
assert.deepEqual(moved.output(reordered), [{ line: 1, columns: [{ share: 75 }, 'expand'], widthPercent: 80 }]);
moved.sync(reordered);
moved.undo();
assert.deepEqual(moved.get(1), [75, 25], 'Undoing the last width action retains the new column order');
const inserted = new TableLayouts();
inserted.sync(identicalHeaders);
inserted.applySizing(1, { columns: [25, 75], widthPercent: 80 });
inserted.applyPriority(inserted.columnTargets(1, 1)[0]!, true, false);
inserted.remapColumns(1, 2, [0, -1, 1]);
const withBlank = '| A |  | A |\n|:--|---|--:|\n|1||2|\n|3||4|\n|5||6|';
inserted.sync(withBlank);
assert.deepEqual(inserted.output(withBlank), [{ line: 1, columns: [{ share: 25 }, 'auto', 'expand'], widthPercent: 80 }]);
inserted.undo();
const priorWidths = inserted.get(1)!;
assert.ok(validColumnWidths(priorWidths));
assert.equal(priorWidths[1], 'auto');
assert.ok(Math.abs(Number(priorWidths[0]) * 3 - Number(priorWidths[2])) < 0.00001);
inserted.remapColumns(1, 3, [0, 2]);
inserted.sync(identicalHeaders);
assert.ok(inserted.get(1)!.every((width, i) => Math.abs(Number(width) - [25, 75][i]!) < 0.00001));
const batch = new TableLayouts();
batch.start(undefined, state => history.push(state));
batch.sync([sample, sample, sample, sample].join('\n\n'));
const opened = batch.columnTargets(1, 0);
assert.equal(opened.length, 4);
batch.sync([sample, sample.replace('A', 'C'), sample.replace('B', 'A'), sample.replace('A | B', 'B | A')].join('\n\n'));
batch.applyPriority(opened[0], true, true);
assert.deepEqual(history.at(-1)!.layouts.map(({ line, columns }) => [line, columns]),
  [[1, ['expand', 'auto']], [19, ['auto', 'expand']]], 'Recheck unique matching headers at the time of the action');
batch.reset();
batch.sync(sample.replace('A', 'C'));
batch.applyPriority(opened[0], true, false);
assert.equal(batch.get(1), undefined, 'Do not prioritize a renamed source column');
const range = new TableLayouts();
const writes: TableLayoutState[] = [];
range.start(undefined, state => writes.push(state));
range.sync(source);
range.applySizing(1, { columns: [20, 30, 50], widthPercent: 80 });
const selected = range.columnTargets(1, 0, 1);
assert.equal(selected.length, 1, 'Multi-column actions never target matching headers in other tables');
range.applyPriority(selected[0]!, true, false);
assert.deepEqual(range.get(1), ['expand', 'expand', { share: 50 }]);
assert.equal(range.get(5), undefined);
assert.equal(range.widthPercent(1), 80);
assert.equal(writes.length, 2, 'One save for the entire selection after the initial sizing');
range.undo();
assert.deepEqual(range.get(1), [20, 30, 50]);
assert.equal(range.canUndo, false);
range.sync(source.replace('| B |', '| Renamed |'));
range.applyPriority(selected[0]!, true, false);
assert.equal(writes.length, 3, 'A renamed second header invalidates the open selection');
const wide = new TableLayouts();
const count = 8000;
wide.sync(['header', '---', 'value'].map(value => '|' + (value + '|').repeat(count)).join('\n'));
const allColumns = wide.columnTargets(1, 0, count - 1)[0]!;
wide.applyPriority(allColumns, true, false);
assert.deepEqual(wide.get(1), Array(count).fill('expand'));
wide.applyPriority(allColumns, false, false);
assert.equal(wide.get(1), undefined);
const excerpt = compact.describe(sample)[0]!;
assert.deepEqual([excerpt.rowCount, excerpt.rows.length, excerpt.alignment], [3, 3, ['left', 'right']]);
assert.deepEqual([...excerpt.remainingRows()], [['5', '6']]);
compact.applyChanges(new Map([[1, ['auto', 'auto']]]), new Map([[1, 42]]));
assert.ok(validTableLayoutState(history.at(-1)));
assert.equal(compact.output('# Title\n' + sample)?.[0]?.widthPercent, 42);
compact.apply(1, [40, 60]);
assert.equal(compact.widthPercent(1), 42, 'Inner dividers preserve the outer edge');
for (const widthPercent of [-1, 0, 101, '50', NaN, Infinity]) {
  assert.equal(validTableLayoutState({ remember: true, layouts: [{ ...history.at(-1)!.layouts[0], widthPercent }] }), false);
}
const refreshed: number[] = [];
const stopRefresh = compact.subscribe((lines, resetLines) => {
  for (const line of resetLines ?? []) if (lines?.has(line)) refreshed.push(line);
});
compact.resetTable(1);
assert.equal(compact.output(sample), undefined);
const afterManualReset = history.length;
compact.resetTable(1);
assert.equal(history.length, afterManualReset, 'Refreshing an automatic table does not save a preference');
assert.deepEqual(refreshed, [1, 1], 'Both reset paths request a fresh measurement of this table');
stopRefresh();
compact.undo();
assert.equal(compact.widthPercent(1), 42, 'An automatic refresh preserves the prior undo entry');
owner.applyChanges(new Map([[1, ['expand', 'auto', 'auto']], [5, ['auto', 'expand', 'auto']]]));
owner.resetTable(1);
assert.equal(owner.get(1), undefined);
assert.deepEqual(owner.get(5), ['auto', 'expand', 'auto']);
owner.undo();
assert.deepEqual(owner.get(1), ['expand', 'auto', 'auto']);
const resets: number[][] = [];
const stopBatch = owner.subscribe((_, resetLines) => resets.push([...(resetLines ?? [])]));
owner.applyChanges(new Map([[1, ['auto', 'auto', 'auto']], [5, ['auto', 'auto', 'auto']]]));
assert.deepEqual(resets, [[1, 5]], 'A panel reset of both tables requests one fresh measurement batch');
owner.undo();
assert.deepEqual(owner.get(1), ['expand', 'auto', 'auto']);
assert.deepEqual(owner.get(5), ['auto', 'expand', 'auto']);
owner.applyChanges(new Map([[1, ['auto', 'auto', 'auto']], [5, ['auto', 'auto', 'expand']]]));
assert.deepEqual(resets.at(-1), [1], 'Changing a priority in another table does not reset it');
stopBatch();
owner.undo();
owner.reset();
owner.sync(first);
owner.apply(1, [20, 'expand', 'narrow']);
assert.deepEqual(owner.output(first.replace('A | B', 'B | A'))?.[0]?.columns, ['expand', 20, 'narrow']);
assert.deepEqual(owner.output(first.replace('A | B', 'A | New | B').replace('---|', '---|---|'))?.[0]?.columns, [20, 'auto', 'expand', 'narrow']);
assert.deepEqual(owner.output(first.replace('B | ', '').replace('---|', ''))?.[0]?.columns, [20, 'narrow']);
assert.deepEqual(owner.output(first.replace('main', 'edited').replace('A |', 'AA |'))?.[0]?.columns, [20, 'expand', 'narrow']);
assert.deepEqual(owner.output(first + '\n\n' + first), [], 'Do not guess between identical new copies');

const columnOwner = new TableLayouts();
const sheet = (headers: string) => '| ' + headers + ' |\n|' + '---|'.repeat(headers.split('|').length) + '\n| ' + headers + ' |';
const batchSource = [sheet('ID | Notes | Date'), sheet('Notes | Team'), sheet('Cost | Owner | Notes | Status'),
  sheet('Notes | Notes'), sheet('notes | ID'), sheet(' | ID'), sheet('ID |  '), sheet('ID | Notes | Date'),
  '```md\n' + sheet('Notes | Ignored') + '\n```'].join('\n\n');
const batches: TableLayoutState[] = [];
columnOwner.start(undefined, state => batches.push(state));
columnOwner.sync(batchSource);
columnOwner.apply(5, ['auto', 'compact']);
columnOwner.apply(9, ['narrow', 20, 'wide', 'auto']);
const plan = columnOwner.columnMatches(1, 1, 'expand');
assert.deepEqual(plan.targets.map(item => [item.table.line, item.adjusted]), [[5, false], [9, true], [29, false]]);
assert.equal(columnOwner.columnMatches(13, 0, 'wide').targets.length, 0, 'Ambiguous source headers are skipped');
assert.equal(columnOwner.columnMatches(21, 0, 'wide').targets.length, 0, 'Empty headers never match');
columnOwner.apply(1, ['compact', 'expand', 'auto'], { column: 1, overwrite: false });
assert.deepEqual(columnOwner.get(5), ['expand', 'compact']);
assert.deepEqual(columnOwner.get(9), ['narrow', 20, 'wide', 'auto']);
assert.deepEqual(columnOwner.get(29), ['auto', 'expand', 'auto'], 'Even identical headers receive just the selected column');
assert.equal(batches.length, 3, 'A column batch emits one change');
columnOwner.undo();
assert.deepEqual(columnOwner.get(5), ['auto', 'compact']);
assert.equal(columnOwner.get(29), undefined);
assert.equal(columnOwner.get(1), undefined);
columnOwner.apply(1, ['auto', 30, 'auto'], { column: 1, overwrite: true });
assert.deepEqual(columnOwner.get(9), ['narrow', 20, 30, 'auto']);
assert.equal(columnOwner.columnMatches(1, 1, 90).incompatible, 1);
columnOwner.apply(1, ['auto', { share: 90 }, 'auto'], { column: 1, overwrite: true });
assert.deepEqual(columnOwner.get(9), ['narrow', 20, 30, 'auto'], 'Conflicting fixed percentages are left untouched');
assert.deepEqual(columnOwner.get(5), [90, 'compact']);
assert.ok(validTableLayoutState(batches.at(-1)));
assert.doesNotMatch(JSON.stringify(batches), /Notes|Team|Status/);
console.log('Preview table width planning checks passed');
