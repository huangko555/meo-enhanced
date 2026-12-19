import { createTableColumnResize, type TableColumnResizeRequest, type TableColumnWidthPolicyState,
  type TableColumnWidthResult } from '../../../src/foundation/tableColumnResize';
export type { TableColumnResizeRequest, TableColumnWidthPolicyState, TableColumnWidthResult } from '../../../src/foundation/tableColumnResize';

export type TableColumnWidthProjectionRequest = {
  readonly widths: readonly number[];
  readonly minimumWidths: readonly number[];
  readonly initialTotalWidth: number;
  readonly defaultWidthWasCapped: boolean;
  readonly availableWidth: number;
  readonly preserveWidthIntent: boolean;
  readonly maximumTrackedWidth?: number;
} & TableColumnWidthPolicyState;

export type TableColumnWidthPolicy = {
  resize(request: TableColumnResizeRequest): TableColumnWidthResult;
  project(request: TableColumnWidthProjectionRequest): TableColumnWidthResult;
};

export const tableColumnResize = createTableColumnResize();
const { resize, total, compressColumns, requirePolicyState, policyState } = tableColumnResize;
export const { draggedTableSizing } = tableColumnResize;

function project(request: TableColumnWidthProjectionRequest): TableColumnWidthResult {
  requirePolicyState(request);
  if (request.minimumWidths.length !== request.widths.length) {
    throw new RangeError('minimumWidths must have the same length as widths');
  }
  if (request.minimumWidths.some((width) => !Number.isFinite(width) || width < 0)) {
    throw new TypeError('minimumWidths must contain only finite non-negative values');
  }
  if (request.preserveWidthIntent) {
    const widths = request.widths.map((width, index) => Math.max(width, request.minimumWidths[index]));
    const totalWidth = total(widths);
    const availableWidth = Math.max(0, request.availableWidth);
    return {
      widths,
      totalWidth,
      reachedAvailableWidth: availableWidth > 0 && totalWidth >= availableWidth - 1,
      ...policyState(request.elastic, request.tracksAvailableWidth)
    };
  }
  const requestedWidths = request.widths.map((width, index) => (
    Math.max(width, request.minimumWidths[index])
  ));
  const requestedTotalWidth = total(requestedWidths);
  const minimumTotalWidth = total(request.minimumWidths);
  const availableWidth = Math.max(0, request.availableWidth);
  const preferredTotalWidth = Math.max(0, request.maximumTrackedWidth
    ?? Math.max(requestedTotalWidth, request.initialTotalWidth));
  const fixedWidthReachedContainer = !request.elastic
    && availableWidth > 0
    && minimumTotalWidth <= availableWidth + 0.5
    && requestedTotalWidth > availableWidth + 0.5;
  const responsive = request.elastic || fixedWidthReachedContainer;
  const targetTotalWidth = responsive
    ? Math.min(availableWidth || preferredTotalWidth, preferredTotalWidth)
    : requestedTotalWidth;
  const constrainedTargetWidth = Math.max(targetTotalWidth, minimumTotalWidth);
  const widths = [...requestedWidths];
  if (requestedTotalWidth > constrainedTargetWidth) {
    compressColumns(
      widths,
      request.minimumWidths,
      0,
      widths.length,
      requestedTotalWidth - constrainedTargetWidth
    );
  } else if (requestedTotalWidth < constrainedTargetWidth) {
    const scale = requestedTotalWidth > 0 ? constrainedTargetWidth / requestedTotalWidth : 0;
    for (let index = 0; index < widths.length; index += 1) {
      widths[index] = requestedTotalWidth > 0
        ? widths[index] * scale
        : constrainedTargetWidth / Math.max(1, widths.length);
    }
  }
  const totalWidth = total(widths);
  const restoredPreferredWidth = request.tracksAvailableWidth
    && availableWidth >= preferredTotalWidth - 0.5
    && totalWidth >= preferredTotalWidth - 0.5;
  const nextState = restoredPreferredWidth
    ? policyState(false, false)
    : fixedWidthReachedContainer
      ? policyState(true, true)
      : policyState(request.elastic, request.tracksAvailableWidth);
  return {
    widths,
    totalWidth,
    reachedAvailableWidth: availableWidth > 0 && totalWidth >= availableWidth - 1,
    ...nextState
  };
}

export const tableColumnWidthPolicy: TableColumnWidthPolicy = { resize, project };
