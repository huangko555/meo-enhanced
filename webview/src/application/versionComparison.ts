import type { DocumentDiff } from '../../../src/foundation/documentDiff';

// The editable gutter treats an emptied document as a modified editor line.
// History counts only the deleted content lines and skips the trailing editor placeholder.
export function compareToEmptyVersion(text: string, lines: number): DocumentDiff {
  const removed = !text ? 0 : lines - Number(text.endsWith('\n'));
  return {
    lineChanges: [], deletedGaps: removed ? [{ boundary: 0, baselineFromLine: 1, baselineToLine: removed }] : [],
    currentToBaselineLine: new Int32Array(1), hitTimeout: false, failed: false
  };
}

// Project the worker's right-hand changes onto both documents. A replacement
// reports the same original range once per new line, so consume that range once.
export function versionComparison(diff: DocumentDiff, leftLines: number, rightLines: number) {
  const left = new Uint8Array(leftLines + 1);
  const right = new Uint8Array(rightLines + 1);
  const toRight = new Int32Array(left.length);
  const toLeft = new Int32Array(right.length);
  const stops: { left: number; right: number }[] = [];
  let removed = 0;
  let added = 0;
  let original = 1;
  let change = 0;
  let gap = 0;
  let changing = false;
  for (let line = 1; line <= rightLines + 1; line++) {
    const deletion = diff.deletedGaps[gap];
    if (deletion?.boundary === line - 1) {
      stops.push({ left: deletion.baselineFromLine, right: line });
      while (original <= deletion.baselineToLine) {
        left[original] = 1;
        toRight[original++] = line;
        removed++;
      }
      gap++;
    }
    if (line > rightLines) break;
    const entry = diff.lineChanges[change];
    if (entry?.line === line) {
      if (!changing) stops.push({ left: original, right: line });
      changing = true;
      right[line] = 1;
      added++;
      change++;
      if (entry.baselineFromLine && entry.baselineToLine) {
        while (original <= entry.baselineToLine) {
          left[original] = 1;
          toRight[original++] = line;
          removed++;
        }
      }
      toLeft[line] = diff.currentToBaselineLine[line] || entry.baselineToLine || original;
      if (diff.currentToBaselineLine[line]) toRight[toLeft[line]] = line;
    } else {
      changing = false;
      toLeft[line] = original;
      toRight[original++] = line;
    }
  }
  return { left, right, toLeft, toRight, stops, added, removed };
}
