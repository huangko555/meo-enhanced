import type { ChangeDesc } from '@codemirror/state';

/** Map many independent positions through a single edit. The entries can be
 * unordered or overlap (diagnostics), so a forward-only cursor isn't enough.
 * Keep the index local to this projection, never on an undo history entry. */
export function batchChangeMapper(changes: ChangeDesc, count: number) {
  if (count < 4) return {
    mapPos: (pos: number, assoc: -1 | 1 = -1) => changes.mapPos(pos, assoc),
    touchesRange: (from: number, to: number) => changes.touchesRange(from, to)
  };
  const ranges: { from: number; to: number; nextFrom: number; nextTo: number }[] = [];
  changes.iterChangedRanges((from, to, nextFrom, nextTo) => {
    ranges.push({ from, to, nextFrom, nextTo });
  }, true);
  const last = ranges.at(-1);
  const shift = last ? last.nextTo - last.to : 0;
  function mapPos(pos: number, assoc: -1 | 1 = -1): number {
    // Match CodeMirror's default mapping. Only a pure insertion can keep
    // a left-associated position at its right boundary on the near side.
    let low = 0, high = ranges.length;
    while (low < high) {
      const mid = (low + high) >>> 1, range = ranges[mid]!;
      if (range.to > pos || (range.to === pos && range.from === pos && assoc < 0)) high = mid;
      else low = mid + 1;
    }
    const next = ranges[low];
    if (!next) return pos + shift;
    if (pos <= next.from) return pos + (next.nextFrom - next.from);
    return assoc < 0 ? next.nextFrom : next.nextTo;
  }
  function touchesRange(from: number, to: number) {
    // CodeMirror counts edits at either endpoint, including insertions.
    let low = 0, high = ranges.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (ranges[mid]!.to < from) low = mid + 1;
      else high = mid;
    }
    const first = ranges[low];
    if (!first || first.from > to) return false;
    return first.from < from && first.to > to ? 'cover' as const : true;
  }
  return { mapPos, touchesRange };
}
