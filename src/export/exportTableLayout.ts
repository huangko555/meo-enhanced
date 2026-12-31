import { validColumnWidths, columnModes } from '../foundation/tableLayouts';
import { planAutomaticTableWidths } from '../foundation/automaticTableWidths';
import { createTableColumnWidthSamples, createTableTextSample } from '../foundation/tableColumnWidthSamples';
import { canFitReadingTable, createReadingTableLayout } from '../shared/readingTableLayout';
import { createTableColumnResize } from '../foundation/tableColumnResize';
import { createTableDividers } from '../../webview/src/adapters/tableDividers';
import { createTableColumnMeasurer } from '../../webview/src/adapters/measureTableColumns';

/** A standalone export runs without the extension or an external script file. */
export function buildExportTableLayoutScript(resizable = false): string {
  const resize = resizable
    ? `const dividers = (${createTableDividers})((${createTableColumnResize})());
    (${enableReaderResizing})(tables, fit, budgets, dividers);` : '';
  return `(() => {
    const measure = (${createTableColumnMeasurer})(${createTableColumnWidthSamples}, ${createTableTextSample});
    const validate = value => (${validColumnWidths})(value, ${JSON.stringify(columnModes)});
    ${resizable ? 'const budgets = new WeakMap();' : ''}
    const fit = (${createReadingTableLayout})(${planAutomaticTableWidths}, measure, validate${resizable ? ', (table, width) => budgets.set(table, width)' : ''});
    const tables = (${mountExportTableLayout})(fit, ${canFitReadingTable});
    ${resize}
  })();`;
}

function enableReaderResizing(tables: HTMLTableElement[] | undefined, fit: ReturnType<typeof createReadingTableLayout>,
  budgets: WeakMap<HTMLTableElement, number>, dividers: ReturnType<typeof createTableDividers>) {
  const eligible = new Set(tables?.filter(table => table.parentElement?.classList.contains('meo-table-scroll')
    && table.tHead?.rows.length === 1 && !table.closest('.meo-export-html-block')));
  if (!eligible.size) return;
  // Keep the author's serialized layout intact until the first drag, including priority columns.
  const originals = new WeakMap<HTMLTableElement, { columns?: string; width?: string }>();
  dividers.bindTableDividers(document.body, {
    enabled: table => eligible.has(table),
    canReset: table => originals.has(table),
    available: table => budgets.get(table) ?? 0,
    render(table, sizing) {
      if (!sizing || !dividers.renderTableDrag(table, sizing, budgets.get(table) ?? 0)) fit([table]);
    },
    apply(table, sizing) {
      const data = table.dataset;
      if (sizing) {
        if (!originals.has(table)) originals.set(table, { columns: data.meoColumnLayout, width: data.meoTableWidth });
        data.meoColumnLayout = JSON.stringify(sizing.columns);
        data.meoTableWidth = String(sizing.widthPercent);
      } else {
        const original = originals.get(table);
        if (!original) return;
        if (original.columns === undefined) delete data.meoColumnLayout;
        else data.meoColumnLayout = original.columns;
        if (original.width === undefined) delete data.meoTableWidth;
        else data.meoTableWidth = original.width;
        originals.delete(table);
      }
      fit([table]);
    }
  });
}

function mountExportTableLayout(fit: ReturnType<typeof createReadingTableLayout>, canFit: typeof canFitReadingTable) {
  const root = document.getElementById('meo-export-root');
  if (!root) return;

  const tables = Array.from(root.querySelectorAll<HTMLTableElement>('.meo-table-scroll > table, .meo-export-html-block table'))
    .filter(canFit);
  if (!tables.length) return;

  const refresh = () => fit(tables);
  const host = window as Window & { __MEO_EXPORT_FIT_TABLES__?: () => void };
  host.__MEO_EXPORT_FIT_TABLES__ = refresh;
  if (document.documentElement.dataset.meoExportTarget !== 'html') return;

  let frame: number | undefined;
  const schedule = () => {
    if (frame !== undefined) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      refresh();
    });
  };
  refresh();
  if (typeof ResizeObserver === 'function') {
    const owners = new Set(tables.flatMap(table => table.parentElement ? [table.parentElement] : []));
    const initialWidths = new Map<Element, number>([...owners].map(owner => [owner, owner.clientWidth]));
    const widths = new WeakMap<Element, number>();
    const observer = new ResizeObserver(entries => {
      let changed = false;
      for (const { target, contentRect } of entries) {
        const previous = widths.get(target);
        // Fitting is synchronous. The observer's first notification only
        // needs work if the container changed since that fit.
        if (previous === undefined ? target.clientWidth !== initialWidths.get(target) : previous !== contentRect.width) changed = true;
        widths.set(target, contentRect.width);
        initialWidths.delete(target);
      }
      if (changed) schedule();
    });
    for (const owner of owners) observer.observe(owner);
  } else window.addEventListener('resize', schedule);

  root.addEventListener('toggle', schedule, true);
  root.addEventListener('load', event => {
    if (event.target instanceof HTMLImageElement && event.target.closest('table')) schedule();
  }, true);
  document.fonts?.addEventListener('loadingdone', schedule);
  return tables;
}
