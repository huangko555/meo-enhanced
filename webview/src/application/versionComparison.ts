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

// Map the two boundaries of a line, not just its number. A gap has identical
// boundaries, so its counterpart stays still instead of replaying one line.
export function comparisonScrollPosition(boundaries: Float64Array, line: number, fraction: number) {
  const start = line === 1 ? 1 : boundaries[line];
  const end = boundaries[line + 1];
  const position = start + (end - start) * Math.max(0, Math.min(1, fraction));
  const target = Math.floor(position);
  return { line: target, fraction: position - target };
}

// Project the worker's right-hand changes onto both documents. A replacement
// reports the same original range once per new line, so consume that range once.
export function versionComparison(diff: DocumentDiff, leftLines: number, rightLines: number) {
  const left = new Uint8Array(leftLines + 1);
  const right = new Uint8Array(rightLines + 1);
  const toRight = new Float64Array(left.length + 1);
  const toLeft = new Float64Array(right.length + 1);
  const stops: { left: number; right: number }[] = [];
  let removed = 0;
  let added = 0;
  let original = 1;
  let change = 0;
  let gap = 0;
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
      stops.push({ left: original, right: line });
      let inserted = 1;
      while (diff.lineChanges[change + inserted]?.line === line + inserted) inserted++;
      change += inserted;
      const replaced = entry.baselineToLine ? entry.baselineToLine - original + 1 : 0;
      // Interpolate the entire replacement in both directions, including
      // unequal lengths. Individual diff pairings can go backwards here.
      for (let i = 0; i < replaced; i++) {
        left[original + i] = 1;
        toRight[original + i] = line + i * inserted / replaced;
      }
      for (let i = 0; i < inserted; i++) {
        right[line + i] = 1;
        toLeft[line + i] = original + i * replaced / inserted;
      }
      original += replaced;
      line += inserted - 1;
      added += inserted;
      removed += replaced;
    } else {
      toLeft[line] = original;
      toRight[original++] = line;
    }
  }
  // A terminal newline can leave a visual placeholder outside the diff.
  toLeft[rightLines + 1] = leftLines + 1;
  toRight.fill(rightLines + 1, Math.min(original, leftLines + 1));
  return { left, right, toLeft, toRight, stops, added, removed };
}
