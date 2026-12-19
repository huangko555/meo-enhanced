import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import type { TableSizing } from '../../../src/foundation/tableLayouts';
import { draggedTableSizing, tableColumnWidthPolicy } from './tableColumnWidthPolicy';
import { createTooltip } from '../adapters/tooltip';
import { columnMenuDotCenter, trackColumnMenu, type ColumnMenuSource } from './tableColumnMenu';

export const dividerDragThreshold = 3;
const dividerRadius = 3;

// Pointer capture keeps event.target on the original cell even when a width
// limit, wrapping or scrolling has moved the divider away from the pointer.
export function targetAfterResize(doc: Document, event?: PointerEvent) {
  if (!event || event.pointerType === 'touch' || event.buttons
    || (event.type !== 'pointerup' && event.type !== 'pointermove')) return null;
  return doc.elementFromPoint(event.clientX, event.clientY);
}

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

type DividerActions = {
  columnMenu?: ColumnMenuSource;
  language(): UiLanguage;
  enabled(table: HTMLTableElement): boolean;
  isCurrent?(): boolean;
  adjusted(table: HTMLTableElement): boolean;
  available(table: HTMLTableElement): number;
  render(table: HTMLTableElement, sizing?: TableSizing): void;
  apply(table: HTMLTableElement, sizing?: TableSizing): void;
};

export function minimumColumnWidth(cell: HTMLElement) {
  const view = cell.ownerDocument.defaultView!;
  const border = view.getComputedStyle(cell);
  const content = cell.querySelector('.meo-md-html-table-cell-preview, .meo-layout-header');
  const style = content ? view.getComputedStyle(content) : border;
  const px = (value: string) => Number.parseFloat(value) || 0;
  return px(style.fontSize) + px(style.paddingLeft) + px(style.paddingRight)
    + px(border.borderLeftWidth) + px(border.borderRightWidth);
}

/** Always project from the pressed geometry, never from an already rounded frame. */
export function beginColumnDrag(table: HTMLTableElement, column: number, available: number) {
  const cells = Array.from(table.tHead!.rows[0].cells);
  const widths = cells.map(cell => cell.getBoundingClientRect().width);
  const total = widths.reduce((a, b) => a + b, 0);
  const centered = table.ownerDocument.defaultView!.getComputedStyle(table)
    .getPropertyValue('--meo-table-margin-inline').trim() === 'auto';
  const minimumWidths = cells.map((cell, i) => Math.min(widths[i], Math.max(24, minimumColumnWidth(cell))));
  const state = total >= available - 1
    ? { elastic: true, tracksAvailableWidth: true } as const
    : { elastic: false, tracksAvailableWidth: false } as const;
  return (delta: number) => {
    // A centered table grows on both sides until it fills the available space.
    const requestedDelta = centered ? delta + Math.min(delta, Math.max(0, available - total) / 2) : delta;
    const result = tableColumnWidthPolicy.resize({
      column, widths, minimumWidths, maximumTotalWidth: available, requestedDelta, ...state
    });
    if (result.widths.every((width, i) => Math.abs(width - widths[i]) < 0.05)) return;
    return draggedTableSizing(result.widths, available);
  };
}

/** Delegated hit testing also covers windowed preview tables mounted after startup. */
export function bindTableDividers(owner: HTMLElement, actions: DividerActions) {
  const doc = owner.ownerDocument;
  const win = doc.defaultView!;
  const events = new win.AbortController();
  const options = { signal: events.signal, capture: true };
  const hint = trackDividerHover(doc, actions.language);
  const menu = actions.columnMenu && trackColumnMenu(actions.columnMenu, actions.language);
  const bar = doc.createElement('div');
  bar.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;width:2px;background:#316dca';
  // The preview frame has its own preset styles. Keep the marker on the
  // existing pointer-transparent line, outside the table's layout.
  const dots = doc.createElement('div');
  if (menu) {
    dots.className = 'meo-column-dots';
    dots.style.cssText = 'position:absolute;left:-2px;width:6px;height:15px;border-radius:3px;'
      + 'background:radial-gradient(circle,white 1px,transparent 1.25px) center/6px 5px #316dca';
    bar.append(dots);
  }
  let hovered: HTMLElement | undefined;
  let cursor = '';
  let dragged = false;
  let drag: { table: HTMLTableElement; cell: HTMLElement; pointer: number; index: number; start: number;
    resize: ReturnType<typeof beginColumnDrag>; sizing?: TableSizing } | undefined;
  const clear = () => {
    if (hovered) hovered.style.cursor = cursor;
    hovered = undefined;
    bar.remove();
    hint.hide();
    menu?.leave();
  };
  const hit = (event: MouseEvent, target = event.target) => {
    const edge = target as HTMLElement | null;
    if (edge?.matches?.('.meo-layout-edge, .meo-table-scroll') && owner.contains(edge)) {
      const container = edge.classList.contains('meo-layout-edge') ? edge.parentElement : edge;
      const outer = container?.querySelector<HTMLTableElement>(':scope > table');
      if (outer?.tHead && actions.enabled(outer)) {
        const rect = outer.getBoundingClientRect();
        if (Math.abs(event.clientX - rect.right) <= dividerRadius && event.clientY >= rect.top && event.clientY <= rect.bottom)
          return { cell: edge, table: outer, index: outer.tHead.rows[0].cells.length - 1 };
      }
    }
    const cell = (target as Element)?.closest?.<HTMLTableCellElement>('th,td');
    const table = cell?.closest('table');
    if (!cell || !table || !owner.contains(table) || cell.closest('tfoot')) return;
    const rect = cell.getBoundingClientRect();
    const index = Math.abs(event.clientX - rect.right) <= dividerRadius ? cell.cellIndex
      : Math.abs(event.clientX - rect.left) <= dividerRadius ? cell.cellIndex - 1 : -1;
    if (index >= 0 && table.tHead?.rows[0]?.cells[index] && actions.enabled(table)) return { cell, table, index };
  };
  const highlight = (table: HTMLTableElement, index: number) => {
    const bounds = table.getBoundingClientRect();
    const header = table.tHead!.rows[0].cells[index].getBoundingClientRect();
    bar.style.left = header.right - 1 + 'px';
    const viewport = table.closest('.meo-layout-list')?.getBoundingClientRect();
    const top = Math.max(bounds.top, viewport?.top ?? 0);
    bar.style.top = top + 'px';
    const height = Math.max(0, Math.min(bounds.bottom, viewport?.bottom ?? win.innerHeight) - top);
    bar.style.height = height + 'px';
    const markerY = columnMenuDotCenter(header.bottom, top);
    if (menu) {
      dots.hidden = height < 18;
      dots.style.top = markerY - top - 7.5 + 'px';
    }
    if (!bar.isConnected) owner.append(bar);
    return { header, markerY };
  };
  const hover = (event: PointerEvent, target = event.target) => {
    const divider = !event.buttons && hit(event, target);
    if (!divider) { if (hovered || bar.isConnected) clear(); return; }
    const { cell, table, index } = divider;
    const surface = cell.querySelector<HTMLElement>(':scope > .meo-layout-header') ?? cell;
    if (surface !== hovered) {
      clear();
      hovered = surface;
      cursor = surface.style.cursor;
      surface.style.cursor = 'col-resize';
    }
    const { header, markerY } = highlight(table, index);
    // Releasing leaves the divider ready for another drag without prompting a reset.
    if (event.type !== 'pointermove') return;
    if (menu) {
      if (dots.hidden) menu.leave();
      else if (menu.hover(table, table.tHead!.rows[0].cells[index], event, markerY)) {
        hint.hide();
        return;
      }
      if (event.clientY >= header.top && event.clientY <= header.bottom) { hint.hide(); return; }
    }
    hint.schedule(cell, event, () => actions.adjusted(table));
  };
  doc.addEventListener('pointermove', event => {
    if (!drag) { hover(event); return; }
    if (event.pointerId !== drag.pointer) return;
    const { table, start, index } = drag;
    if (!dragged && Math.abs(event.clientX - start) < dividerDragThreshold) return;
    dragged = true;
    drag.sizing = drag.resize(event.clientX - start);
    actions.render(table, drag.sizing);
    highlight(table, index);
  }, options);
  doc.addEventListener('pointerdown', event => {
    hint.hide();
    if (drag || event.button !== 0) return;
    const target = hit(event);
    if (!target || actions.isCurrent?.() === false) return;
    event.preventDefault();
    event.stopPropagation();
    dragged = false;
    const available = actions.available(target.table);
    if (available <= 0) return;
    const resize = beginColumnDrag(target.table, target.index, available);
    drag = { ...target, pointer: event.pointerId, start: event.clientX, resize };
    target.cell.setPointerCapture(event.pointerId);
  }, options);
  const end = (release?: PointerEvent) => {
    const current = drag;
    drag = undefined;
    if (!current) { clear(); return; }
    if (current.cell.hasPointerCapture(current.pointer)) current.cell.releasePointerCapture(current.pointer);
    if (current.sizing) {
      if (release && actions.isCurrent?.() !== false && actions.enabled(current.table)) actions.apply(current.table, current.sizing);
      else actions.render(current.table);
    }
    if (release) hover(release, targetAfterResize(doc, release));
    else clear();
  };
  doc.addEventListener('pointerup', event => { if (event.pointerId === drag?.pointer) end(event); }, options);
  doc.addEventListener('pointercancel', () => end(), options);
  doc.addEventListener('lostpointercapture', event => { if (event.pointerId === drag?.pointer) end(); }, options);
  doc.addEventListener('keydown', event => {
    if (drag && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); end(); }
  }, options);
  doc.addEventListener('dblclick', event => {
    const target = hit(event);
    if (!target || event.button !== 0 || actions.isCurrent?.() === false) return;
    event.preventDefault();
    event.stopPropagation();
    if (dragged) return;
    clear();
    if (actions.adjusted(target.table)) actions.apply(target.table);
  }, options);
  doc.addEventListener('scroll', () => { if (!drag) clear(); }, options);
  owner.addEventListener('pointerleave', () => { if (!drag) clear(); }, { signal: events.signal });
  win.addEventListener('blur', () => end(), { signal: events.signal });
  return () => { events.abort(); clear(); menu?.hide(); };
}
