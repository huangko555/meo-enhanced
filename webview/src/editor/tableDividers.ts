import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { createTableDividers, type DividerActions } from '../adapters/tableDividers';
import { tableColumnResize } from './tableColumnWidthPolicy';
import { createTooltip } from '../adapters/tooltip';
import { trackColumnMenu, type ColumnMenuSource } from './tableColumnMenu';

const dividers = createTableDividers(tableColumnResize);
export const { beginColumnDrag, minimumColumnWidth, dividerDragThreshold, targetAfterResize, renderTableDrag, createDividerDwell } = dividers;

/** Wait for a stationary pointer before offering reset, even during a tooltip hover sequence. */
export function trackDividerHover(doc: Document, language: () => UiLanguage) {
  const view = doc.defaultView!;
  let timer: number | undefined;
  let tooltip: ReturnType<typeof createTooltip> | undefined;
  let events: AbortController | undefined;
  const hide = () => {
    window.clearTimeout(timer);
    events?.abort();
    events = undefined;
    tooltip?.dispose();
    tooltip = undefined;
  };
  const schedule = (anchor: HTMLElement, event: PointerEvent, adjusted: () => boolean) => {
    if (event.buttons || event.pointerType === 'touch') { hide(); return; }
    if (tooltip) hide();
    window.clearTimeout(timer);
    if (!events) {
      events = new view.AbortController();
      const options = { capture: true, signal: events.signal };
      view.addEventListener('blur', hide, options);
      view.addEventListener('scroll', hide, options);
      view.addEventListener('keydown', hide, options);
    }
    const point = { x: event.clientX, y: event.clientY };
    // The sandboxed preview cannot run timers. Schedule in the host, but anchor in the source document.
    timer = window.setTimeout(() => {
      if (!anchor.isConnected || !adjusted()) { hide(); return; }
      const text = language() === 'zh-CN' ? '双击恢复整表自动列宽' : 'Double-click to reset all widths in this table';
      tooltip = createTooltip(anchor, { content: { text }, positioning: 'pointer', manual: true, immediate: true });
      tooltip.show(point);
    }, 1000);
  };
  return { schedule, hide };
}

export function bindTableDividers(owner: HTMLElement, actions: DividerActions & {
  columnMenu?: ColumnMenuSource;
  language(): UiLanguage;
}) {
  const doc = owner.ownerDocument;
  const hint = trackDividerHover(doc, actions.language);
  const disposeMenu = actions.columnMenu && trackColumnMenu(owner, actions.columnMenu, actions.language, cell => {
    const table = cell.closest('table');
    return table && table.tHead?.rows[0] === cell.parentElement && actions.enabled(table) ? table : null;
  });
  return dividers.bindTableDividers(owner, actions, {
    hover(table, cell, event) {
      hint.schedule(cell, event, () => actions.adjusted(table));
    },
    press: hint.hide,
    leave: hint.hide,
    dispose() { disposeMenu?.(); }
  });
}
