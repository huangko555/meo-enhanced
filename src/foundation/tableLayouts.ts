export const columnModes = ['compact', 'narrow', 'auto', 'wide', 'expand'] as const;
/** Numbers are explicit percentages. A dragged track can yield space when a sibling is edited. */
export type ColumnWidth = typeof columnModes[number] | number | { readonly share: number };
/** Table width is relative to the content area. Column shares are relative to the table. */
export type TableSizing = { readonly columns: readonly ColumnWidth[]; readonly widthPercent?: number };
export type TableLayout = TableSizing & { readonly line: number };
export function validTableWidth(value: unknown): value is number {
  return typeof value === 'number' && value > 0 && value <= 100;
}
export type TableAnchor = {
  readonly line: number;
  readonly headers: readonly string[];
  readonly section: string;
  readonly body: string;
  readonly siblings: number;
};
export type RememberedLayout = TableAnchor & TableLayout;
export type TableLayoutSettings = { remember: boolean };
export type TableLayoutState = TableLayoutSettings & { layouts: readonly RememberedLayout[] };

export function validColumnWidths(value: unknown, modes: readonly string[] = columnModes): value is ColumnWidth[] {
  if (!Array.isArray(value) || !value.length || value.length > 10000) return false;
  let sum = 0, fixed = 0;
  for (const column of value) {
    if (typeof column === 'number' && column > 0 && column <= 100) {
      fixed++;
      sum += column;
    } else if (column && typeof column === 'object') {
      if (typeof column.share !== 'number' || !(column.share > 0 && column.share <= 100) || Object.keys(column).length !== 1) return false;
    } else if (!modes.includes(column)) return false;
  }
  return fixed === value.length ? Math.abs(sum - 100) < 0.00001 : sum < 100;
}

export function validTableLayouts(value: unknown): value is TableLayout[] {
  return Array.isArray(value) && value.length <= 4096 && value.every(entry =>
    Number.isSafeInteger(entry?.line) && entry.line > 0 && validColumnWidths(entry.columns)
    && (entry.widthPercent === undefined || validTableWidth(entry.widthPercent)));
}

export function validTableLayoutState(value: unknown): value is TableLayoutState {
  const state = value as TableLayoutState;
  const digest = (key: unknown) => typeof key === 'string' && /^[0-9a-f]{16}$/.test(key);
  return typeof state?.remember === 'boolean'
    && validTableLayouts(state.layouts) && state.layouts.every(entry =>
      Array.isArray(entry.headers) && entry.headers.length === entry.columns.length && entry.headers.every(digest)
      && digest(entry.body) && digest(entry.section) && Number.isSafeInteger(entry.siblings) && entry.siblings > 0);
}
