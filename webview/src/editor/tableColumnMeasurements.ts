export { readTypicalTableColumnWidths } from '../adapters/measureTableColumns';
import type { TableColumnWidthMeasurements } from '../../../src/foundation/tableColumnWidthSamples';

export const windowedTableColumnWidths = new WeakMap<HTMLTableElement, TableColumnWidthMeasurements & {
  readonly layoutKey: string;
  remeasure(): void;
}>();
