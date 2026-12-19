import { bindTableDividers } from '../editor/tableDividers';
import { validColumnWidths } from '../../../src/foundation/tableLayouts';
import { planAutomaticTableWidths, type AutomaticTableWidthPlan } from '../../../src/foundation/automaticTableWidths';
import { observeReadingViewport } from '../editor/readingViewportObserver';
import { createPreviewTableColumnPreferences } from './previewTableColumns';
import { readTypicalTableColumnWidths } from '../editor/tableColumnMeasurements';
import { canFitReadingTable, createReadingTableLayout } from '../../../src/shared/readingTableLayout';

export type PreviewTableWidthPlan = AutomaticTableWidthPlan;
export const planPreviewTableWidths = planAutomaticTableWidths;

export type PreviewTableLayoutController = {
  refresh(): void;
  refreshFor(elements: Iterable<Element>): void;
  dispose(): void;
};

const budgets = new WeakMap<HTMLTableElement, number>();
const layoutTables = createReadingTableLayout(planAutomaticTableWidths, readTypicalTableColumnWidths,
  validColumnWidths, (table, width) => budgets.set(table, width));

/** Mount after attachment and dispose with the reading document or rendered HTML widget. */
export function createPreviewTableLayoutController(
  frameDocument: Document,
  root: Document | HTMLElement = frameDocument,
  preferences = createPreviewTableColumnPreferences(),
  layouts?: import('../application/tableLayouts').TableLayouts,
  text = '',
  language: () => import('../application/uiLanguage').UiLanguage = () => 'en',
  isCurrent = () => true
): PreviewTableLayoutController {
  let disposed = false;
  let frame: number | null = null;
  const observedWidths = new WeakMap<Element, number>();
  const tables = () => Array.from(root.querySelectorAll<HTMLTableElement>(
    '.meo-table-scroll > table, .meo-export-html-block table, .meo-md-html-content table'
  ));
  const resolve = () => new Map(layouts?.output(text)?.map(entry => [entry.line, entry]));
  let widths = resolve();
  const lineFor = (table: HTMLTableElement) => Number(table.dataset.meoPreviewTableOrigin ?? table.dataset.sourceLine);
  const fit = (items: HTMLTableElement[]) => {
    const selected = items.filter(table => {
      if (!table.parentElement?.classList.contains('meo-table-scroll')) {
        return canFitReadingTable(table);
      }
      const layout = widths.get(lineFor(table));
      if (layout) table.dataset.meoColumnLayout = JSON.stringify(layout.columns);
      else if (table.hasAttribute('data-meo-column-layout')) delete table.dataset.meoColumnLayout;
      if (layout?.widthPercent) table.dataset.meoTableWidth = String(layout.widthPercent);
      else if (table.hasAttribute('data-meo-table-width')) delete table.dataset.meoTableWidth;
      return true;
    });
    if (selected.length) layoutTables(selected, preferences.read);
  };
  const frameWindow = frameDocument.defaultView;
  const deferOffscreen = root === frameDocument
    && frameDocument.documentElement.dataset.meoPreviewLargeDocument === 'true'
    // A logical document window already bounds these tables. Fit the mounted
    // band before paint instead of replacing its widths in a later callback.
    && frameDocument.documentElement.dataset.meoPreviewWindowed !== 'true'
    && !!frameWindow?.IntersectionObserver;
  const nearbyTables = new Set<HTMLTableElement>();
  const refresh = () => {
    if (disposed) return;
    const currentTables = deferOffscreen ? [...nearbyTables].filter(table => table.isConnected) : tables();
    fit(currentTables);
  };
  const scheduleRefresh = () => {
    if (disposed || frame !== null) return;
    frame = frameDocument.defaultView?.requestAnimationFrame(() => {
      frame = null;
      refresh();
    }) ?? null;
  };
  const FrameResizeObserver = frameDocument.defaultView
    ? (frameDocument.defaultView as unknown as Pick<typeof globalThis, 'ResizeObserver'>).ResizeObserver
    : null;
  const observer = FrameResizeObserver ? new FrameResizeObserver((entries) => {
    const widthChanged = entries.some((entry) => {
      const previous = observedWidths.get(entry.target);
      const width = entry.contentRect.width;
      observedWidths.set(entry.target, width);
      return previous === undefined || Math.abs(previous - width) > 0.5;
    });
    if (widthChanged) scheduleRefresh();
  }) : null;
  const widthOwner = (table: HTMLTableElement) => table.parentElement;
  const observeWidth = (table: HTMLTableElement, visible: boolean) => {
    const wrapper = widthOwner(table);
    if (wrapper) {
      if (visible) {
        observedWidths.set(wrapper, wrapper.clientWidth);
        observer?.observe(wrapper);
      } else if (![...nearbyTables].some(nearby => widthOwner(nearby) === wrapper)) observer?.unobserve(wrapper);
    }
  };
  // Intrinsic column measurement forces layout. Limit it to tables approaching
  // the viewport; revisiting a table still reuses its measured font/content key.
  const visibilityObserver = deferOffscreen ? observeReadingViewport(frameDocument, entries => {
    if (disposed) return;
    for (const entry of entries) {
      const table = entry.target as HTMLTableElement;
      if (entry.isIntersecting) nearbyTables.add(table);
      else nearbyTables.delete(table);
      observeWidth(table, entry.isIntersecting);
    }
    scheduleRefresh();
  }) : null;
  const trackedTables = new Set<HTMLTableElement>();
  const synchronizeTables = () => {
    const current = new Set(tables());
    for (const table of trackedTables) if (!current.has(table)) {
      trackedTables.delete(table); nearbyTables.delete(table);
      visibilityObserver?.unobserve(table); observeWidth(table, false);
    }
    for (const table of current) if (!trackedTables.has(table)) {
      trackedTables.add(table);
      if (visibilityObserver) visibilityObserver.observe(table);
      else observeWidth(table, true);
    }
  };
  const unbind = layouts && root === frameDocument ? bindTableDividers(frameDocument.body, {
    language, isCurrent,
    columnMenu: { layouts, isCurrent, lineFor(table) { layouts.sync(text); return lineFor(table); } },
    enabled: table => trackedTables.has(table) && table.parentElement?.classList.contains('meo-table-scroll') === true
      && lineFor(table) > 0,
    adjusted: table => widths.has(lineFor(table)),
    available: table => budgets.get(table) ?? 0,
    render(table, sizing) {
      if (!sizing) { fit([table]); return; }
      const { columns, widthPercent = 100 } = sizing;
      const tracks = table.querySelectorAll<HTMLElement>(':scope > colgroup[data-meo-preview-columns] > col');
      // The fitting pass sets the budget for the columns in CSS pixels. A rendered
      // table's bounding box also includes collapsed borders. Feeding that box
      // back into the columns would grow the table on every pointer move.
      const total = (budgets.get(table) ?? 0) * widthPercent / 100;
      if (tracks.length === columns.length && total > 0) {
        table.style.width = total + 'px';
        columns.forEach((column, index) => {
          if (typeof column === 'object') tracks[index].style.width = total * column.share / 100 + 'px';
        });
      } else fit([table]);
    },
    apply(table, sizing) {
      layouts.sync(text);
      if (sizing) layouts.applySizing(lineFor(table), sizing);
      else layouts.resetTable(lineFor(table));
    }
  }) : undefined;
  const unsubscribe = layouts?.subscribe(lines => {
    widths = resolve();
    if (lines?.size) fit(tables().filter(table => lines.has(lineFor(table))));
    else refresh();
  });
  synchronizeTables();
  root.addEventListener('toggle', scheduleRefresh, true);
  refresh();
  return {
    refresh() { synchronizeTables(); refresh(); },
    refreshFor(elements) {
      if (disposed) return;
      const active = deferOffscreen ? nearbyTables : trackedTables;
      const outerTables = new Set<HTMLTableElement>();
      for (const element of elements) {
        if (!element.isConnected) continue;
        let outer: HTMLTableElement | undefined;
        for (let table = element.closest('table'); table; table = table.parentElement?.closest('table') ?? null) {
          if (active.has(table)) outer = table;
        }
        if (outer) outerTables.add(outer);
      }
      const affected = new Set(outerTables);
      for (const table of outerTables) {
        for (const nested of table.querySelectorAll('table')) if (active.has(nested)) affected.add(nested);
      }
      if (affected.size) fit([...affected]);
    },
    dispose() {
      disposed = true;
      unbind?.();
      unsubscribe?.();
      observer?.disconnect();
      visibilityObserver?.disconnect();
      nearbyTables.clear();
      trackedTables.clear();
      root.removeEventListener('toggle', scheduleRefresh, true);
      if (frame !== null) frameDocument.defaultView?.cancelAnimationFrame(frame);
      frame = null;
    }
  };
}
