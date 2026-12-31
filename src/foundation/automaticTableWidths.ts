import type { ColumnWidth } from './tableLayouts';

export type AutomaticTableWidthPlan = {
  readonly widths: readonly number[];
  readonly totalWidth: number;
  readonly overflows: false;
};

/**
 * Fit content within the container. Only a manual width can stretch a short table.
 * Each sizing stage only adds width, so more room never narrows a column.
 */
export function planAutomaticTableWidths(
  preferredWidths: readonly number[],
  availableWidth: number,
  minimumColumnWidth = 90,
  typicalWidths: readonly number[] = preferredWidths,
  columns?: readonly ColumnWidth[],
  widthPercent?: number,
  dominant?: number
): AutomaticTableWidthPlan {
  /** Fill columns at constant rates until they hit their own width targets. */
  function allocateReadableWidths(
    targets: readonly number[],
    available: number,
    compactWidth: number,
    hasOutlier: boolean
  ): number[] {
    if (targets.reduce((sum, width) => sum + width, 0) <= available) return [...targets];
    // Compact values get enough weight to fit early. The common share protects
    // all other columns without erasing their differences in a very narrow pane.
    const compactWeight = compactWidth * (1 + 1 / Math.max(2, targets.length - 1));
    const demands = targets.map(width => Math.max(width, compactWeight));
    // In a small table, a middle column often needs enough room for a heading
    // or a list. A dense table must reserve more of the budget for content.
    const sharedFraction = 0.2 + 0.6 / Math.max(1, targets.length - 2) ** 2;
    const equalFraction = hasOutlier ? Math.min(0.35, sharedFraction) : sharedFraction;
    const commonShare = demands.reduce((sum, demand) => sum + demand, 0) / demands.length * equalFraction;
    const rates = demands.map(demand => commonShare + demand * (1 - equalFraction));
    const stops = targets.map((target, column) => ({ column, time: target / rates[column] }))
      .sort((left, right) => left.time - right.time);
    let remaining = available;
    let activeRate = rates.reduce((sum, rate) => sum + rate, 0);
    for (const { column, time } of stops) {
      if (remaining / activeRate <= time) break;
      remaining -= targets[column];
      activeRate -= rates[column];
    }
    const time = remaining / activeRate;
    return targets.map((target, column) => Math.min(target, time * rates[column]));
  }

  if (!preferredWidths.length) return { widths: [], totalWidth: 0, overflows: false };
  const budgetWidth = Math.max(0, availableWidth);
  const minimum = Math.max(1, minimumColumnWidth);
  const preferred = preferredWidths.map(width => Math.max(1, Number.isFinite(width) ? width : minimum));
  const typical = preferred.map((width, index) => Math.min(width, Math.max(1,
    Number.isFinite(typicalWidths[index]) ? typicalWidths[index] : width)));
  if (columns?.length !== preferred.length) columns = undefined;
  // Older manual layouts omitted 100%. Priority alone never requests more space.
  const automatic = !columns || columns.every(column => column === 'auto' || column === 'expand');
  const defaults = preferred.map(width => Math.max(width, minimum));
  const natural = defaults.reduce((sum, width) => sum + width, 0);
  const available = widthPercent && widthPercent > 0 && widthPercent <= 100
    ? Math.min(budgetWidth, Math.max(24 * preferred.length, budgetWidth * widthPercent / 100))
    : automatic ? Math.min(natural, budgetWidth) : budgetWidth;
  const needsWrapping = preferred.reduce((sum, width) => sum + width, 0) > available;
  // This function is also serialized into standalone HTML. Keep all runtime
  // dependencies local. Reserve a glyph for each track before distributing space.
  const weights = { compact: 0.35, narrow: 0.65, auto: 1, wide: 1.6, expand: 2.6 };
  if (columns && !automatic) {
    const floor = Math.min(24, available / columns.length);
    const allDragged = columns.every(column => typeof column === 'object');
    const targets = columns.map(column => allDragged && typeof column === 'object' ? column.share : column);
    const flexible = targets.flatMap((column, index) => typeof column === 'number' ? [] : [index]);
    const widths = targets.map(column => typeof column === 'number' ? Math.max(floor, available * column / 100) : floor);
    const reserved = widths.reduce((sum, width) => sum + width, 0);
    if (reserved > available || !flexible.length) {
      const capacity = reserved - floor * columns.length;
      const scale = capacity > 0 ? (available - floor * columns.length) / capacity : 0;
      return { widths: widths.map(width => floor + (width - floor) * scale), totalWidth: available, overflows: false };
    }
    const budget = available - reserved + flexible.length * floor;
    const base = allocateReadableWidths(flexible.map(i => Math.min(minimum * 4,
      typical[i] + (Math.min(preferred[i], minimum * 4) - typical[i]) * 0.27)), budget, minimum, true);
    const rates = flexible.map((i, j) => {
      const mode = columns[i];
      return typeof mode === 'object' ? Math.max(1, available * mode.share / 100 - floor)
        : Math.max(1, base[j] - floor) * weights[typeof mode === 'string' ? mode : 'auto'];
    });
    // An expansion preference should not break a short automatic label when
    // its natural width fits. Allocate the remainder among the other tracks.
    let remaining = available - reserved;
    let total = rates.reduce((sum, rate) => sum + rate, 0);
    const labels = flexible.flatMap((i, j) => columns[i] === 'auto' && preferred[i] <= minimum * 1.5
      ? [{ i, j, need: Math.max(0, preferred[i] - floor) }] : []);
    const labelBudget = labels.reduce((sum, label) => sum + label.need, 0);
    if (labelBudget <= remaining * 0.6) {
      labels.sort((a, b) => b.need / rates[b.j] - a.need / rates[a.j]);
      for (const { i, j, need } of labels) {
        if (remaining * rates[j] >= need * total) break;
        widths[i] += need;
        remaining -= need;
        total -= rates[j];
        rates[j] = 0;
      }
    }
    if (total > 0) flexible.forEach((i, j) => { widths[i] += remaining * rates[j] / total; });
    return { widths, totalWidth: available, overflows: false };
  }
  const readableLimit = minimum * 4;
  const readableTargets = preferred.map((width, index) => {
    const ordinaryWidth = Math.min(typical[index], readableLimit);
    // An isolated long value can use some space to wrap even before every
    // ordinary cell fits. Bound its influence on the other columns.
    return ordinaryWidth + (Math.min(width, readableLimit) - ordinaryWidth) * 0.27;
  });
  const hasOutlier = typical.some((width, index) => preferred[index] - width > 1);
  const widths = allocateReadableWidths(readableTargets, available, minimum, hasOutlier);
  let remaining = available - widths.reduce((sum, width) => sum + width, 0);
  const growToward = (targets: readonly number[]) => {
    if (remaining <= 0) return;
    const demands = targets.map((target, index) => Math.max(0, target - widths[index]));
    const total = demands.reduce((sum, demand) => sum + demand, 0);
    if (total <= 0) return;
    const budget = Math.min(remaining, total);
    for (let index = 0; index < widths.length; index++) widths[index] += budget * demands[index] / total;
    remaining -= budget;
  };

  growToward(typical);
  growToward(preferred);
  // Priority transfers space from the fitted layout. Replacing the layout with
  // a second allocation can shrink an already generous column, even on resize.
  if (needsWrapping && (dominant !== undefined || columns?.includes('expand'))) {
    const manual = columns?.includes('expand') ? columns : undefined;
    const expand = (i: number) => manual ? manual[i] === 'expand' : i === dominant;
    const demand = readableTargets.map(width => Math.max(1, width - 24));
    const total = demand.reduce((sum, width) => sum + width, 0);
    const priority = demand.reduce((sum, width, i) => sum + (expand(i) ? width : 0), 0);
    const extra = (weights.expand - 1) * priority;
    const fraction = extra / (total + extra);
    // Keep short labels intact. Contributions stop growing at the readable
    // targets, before any surplus is distributed. This way a growing donor
    // cannot increase the amount taken from a different, stationary column.
    const offers = widths.map((width, i) => expand(i) || preferred[i] <= minimum * 1.5
      ? 0 : Math.max(0, Math.min(width, readableTargets[i]) - 24) * fraction);
    const pool = offers.reduce((sum, width) => sum + width, 0);
    if (pool > 0) {
      let used = 0;
      for (let i = 0; i < widths.length; i++) if (expand(i)) {
        // Count space already received beyond the readable target towards
        // the weighted share, so a wide pane releases the neighbouring columns.
        const surplus = Math.max(0, widths[i] - readableTargets[i]);
        const gain = Math.min(Math.max(0, preferred[i] - widths[i]),
          Math.max(0, pool * demand[i] / priority - (1 - fraction) * surplus));
        widths[i] += gain;
        used += gain;
      }
      for (let i = 0; i < widths.length; i++) widths[i] -= offers[i] * (used / pool);
    }
  }
  // Once content fits, give breathing room only to the short tracks.
  if (automatic) growToward(defaults);
  if (remaining > 0) {
    // Avoid generous gutters around short IDs when a paragraph column is present.
    const rates = typical.map(width => Math.min(minimum * 2, Math.max(minimum / 2, width)));
    const total = rates.reduce((sum, rate) => sum + rate, 0);
    for (let index = 0; index < widths.length; index++) widths[index] += remaining * rates[index] / total;
  }
  return { widths, totalWidth: available, overflows: false };
}
