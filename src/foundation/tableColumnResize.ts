import type { TableSizing } from './tableLayouts';

export type TableColumnWidthPolicyState =
  | { readonly elastic: false; readonly tracksAvailableWidth: false }
  | { readonly elastic: true; readonly tracksAvailableWidth: boolean };

export type TableColumnResizeRequest = {
  readonly widths: readonly number[];
  readonly minimumWidths: readonly number[];
  readonly column: number;
  readonly requestedDelta: number;
  readonly maximumTotalWidth: number;
} & TableColumnWidthPolicyState;

export type TableColumnWidthResult = {
  readonly widths: readonly number[];
  readonly totalWidth: number;
  readonly reachedAvailableWidth: boolean;
} & TableColumnWidthPolicyState;

/** Self-contained so standalone HTML and the editor use the same drag constraints. */
export function createTableColumnResize() {
  /** Store the table against its container, and each column against the table. */
  function draggedTableSizing(widths: readonly number[], available: number): TableSizing {
    const width = total(widths);
    return {
      columns: widths.map(value => ({ share: 100 * value / width })),
      widthPercent: width < available - 0.5 ? 100 * width / available : 100
    };
  }

  function total(widths: readonly number[]): number {
    return widths.reduce((sum, width) => sum + width, 0);
  }

  function compressColumns(
    widths: number[],
    minimumWidths: readonly number[],
    from: number,
    to: number,
    requestedCompression: number
  ): number {
    const indexes = Array.from({ length: Math.max(0, to - from) }, (_, offset) => from + offset);
    const capacity = indexes.reduce((sum, index) => (
      sum + Math.max(0, widths[index] - minimumWidths[index])
    ), 0);
    const compression = Math.min(Math.max(0, requestedCompression), capacity);
    if (compression <= 0 || indexes.length === 0) return 0;
    const targetTotal = indexes.reduce((sum, index) => sum + widths[index], 0) - compression;
    let low = 0;
    let high = 1;
    for (let iteration = 0; iteration < 32; iteration += 1) {
      const scale = (low + high) / 2;
      const scaledTotal = indexes.reduce((sum, index) => (
        sum + Math.max(minimumWidths[index], widths[index] * scale)
      ), 0);
      if (scaledTotal > targetTotal) high = scale;
      else low = scale;
    }
    for (const index of indexes) {
      widths[index] = Math.max(minimumWidths[index], widths[index] * low);
    }
    return compression;
  }

  function requirePolicyState(request: {
    readonly elastic: boolean;
    readonly tracksAvailableWidth: boolean;
  }): void {
    if (typeof request.elastic !== 'boolean' || typeof request.tracksAvailableWidth !== 'boolean') {
      throw new TypeError('elastic and tracksAvailableWidth must be explicit booleans');
    }
    if (!request.elastic && request.tracksAvailableWidth) {
      throw new TypeError('a fixed width cannot track the available container width');
    }
  }

  function policyState(elastic: boolean, tracksAvailableWidth: boolean): TableColumnWidthPolicyState {
    if (!elastic) return { elastic: false, tracksAvailableWidth: false };
    return { elastic: true, tracksAvailableWidth };
  }

  function resize(request: TableColumnResizeRequest): TableColumnWidthResult {
    requirePolicyState(request);
    const maximumTotalWidth = Math.max(0, request.maximumTotalWidth);
    const minimumTotalWidth = total(request.minimumWidths);
    const infeasibleMaximum = maximumTotalWidth < minimumTotalWidth;
    const startTotalWidth = total(request.widths);
    const baseScale = !infeasibleMaximum && startTotalWidth > maximumTotalWidth && maximumTotalWidth > 0
      ? maximumTotalWidth / startTotalWidth
      : 1;
    const baseWidths = request.widths.map((width, index) => (
      Math.max(infeasibleMaximum ? request.minimumWidths[index] : 0, width * baseScale)
    ));
    const baseTotalWidth = total(baseWidths);
    const baseColumnWidth = baseWidths[request.column];
    const minimumColumnWidth = request.minimumWidths[request.column];
    const minimumDelta = minimumColumnWidth - baseColumnWidth;
    const availableTotalGrowth = Math.max(0, maximumTotalWidth - baseTotalWidth);
    const rightWidths = baseWidths.slice(request.column + 1);
    const rightMinimumWidths = request.minimumWidths.slice(request.column + 1);
    const availableRightCompression = rightWidths.reduce((sum, width, index) => (
      sum + Math.max(0, width - rightMinimumWidths[index])
    ), 0);
    const maximumDelta = infeasibleMaximum
      ? Number.POSITIVE_INFINITY
      : availableTotalGrowth + availableRightCompression;
    const delta = Math.min(maximumDelta, Math.max(minimumDelta, request.requestedDelta));
    const widths = [...baseWidths];
    widths[request.column] = baseColumnWidth + delta;

    const continuedLeftCompression = request.requestedDelta < minimumDelta
      ? minimumDelta - request.requestedDelta
      : 0;
    if (continuedLeftCompression > 0 && request.column > 0) {
      compressColumns(widths, request.minimumWidths, 0, request.column, continuedLeftCompression);
    }

    const compression = infeasibleMaximum ? 0 : Math.max(0, delta - availableTotalGrowth);
    if (compression > 0 && rightWidths.length) {
      compressColumns(widths, request.minimumWidths, request.column + 1, widths.length, compression);
    }

    const totalWidth = total(widths);
    const reachedAvailableWidth = maximumTotalWidth > 0 && totalWidth >= maximumTotalWidth - 1;
    const activeWidthDelta = widths[request.column] - request.widths[request.column];
    const enteredAvailableWidth = activeWidthDelta > 1
      && reachedAvailableWidth
      && startTotalWidth <= maximumTotalWidth + 1;
    const remainsConstrained = reachedAvailableWidth && (request.elastic || infeasibleMaximum);
    const nextTracksAvailableWidth = activeWidthDelta < -1 && !remainsConstrained
      ? false
      : request.tracksAvailableWidth || enteredAvailableWidth || remainsConstrained;
    const nextElastic = activeWidthDelta < -1 && !remainsConstrained
      ? false
      : request.elastic || infeasibleMaximum || (activeWidthDelta > 1 && reachedAvailableWidth);
    return {
      widths,
      totalWidth,
      reachedAvailableWidth,
      ...policyState(nextElastic, nextTracksAvailableWidth)
    };
  }

  return { resize, draggedTableSizing, total, compressColumns, requirePolicyState, policyState };
}
