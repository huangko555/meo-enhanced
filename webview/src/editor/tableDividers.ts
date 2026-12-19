import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { createTableDividers, type DividerActions } from '../adapters/tableDividers';
import { tableColumnResize } from './tableColumnWidthPolicy';
import { createTooltip } from '../adapters/tooltip';
import { columnMenuDotCenter, trackColumnMenu, type ColumnMenuSource } from './tableColumnMenu';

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
  const menu = actions.columnMenu && trackColumnMenu(actions.columnMenu, actions.language);
  const dots = doc.createElement('div');
  if (menu) {
    dots.className = 'meo-column-dots';
    dots.style.cssText = 'position:absolute;left:-2px;width:6px;height:15px;border-radius:3px;'
      + 'background:radial-gradient(circle,white 1px,transparent 1.25px) center/6px 5px #316dca';
  }
  let markerY = 0;
  return dividers.bindTableDividers(owner, actions, {
    position(bar, header, top, height, cell) {
      if (!menu) return;
      markerY = columnMenuDotCenter(cell, header, top);
      dots.hidden = height < 18;
      dots.style.top = markerY - top - 7.5 + 'px';
      if (!dots.parentElement) {
        bar.style.opacity = 'var(--meo-table-resize-column-opacity, 1)';
        bar.append(dots);
      }
    },
    hover(table, cell, index, header, event) {
      if (menu) {
        if (dots.hidden) menu.leave();
        else if (menu.hover(table, table.tHead!.rows[0].cells[index], dots.parentElement!, event, header.right, markerY)) {
          hint.hide();
          return;
        }
        if (event.clientY >= header.top && event.clientY <= header.bottom) { hint.hide(); return; }
      }
      hint.schedule(cell, event, () => actions.adjusted(table));
    },
    press: hint.hide,
    leave() { hint.hide(); menu?.leave(); },
    dispose() { menu?.hide(); }
  });
}
