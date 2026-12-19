import type { TableSizing } from '../../../src/foundation/tableLayouts';
import type { createTableColumnResize } from '../../../src/foundation/tableColumnResize';

export type DividerActions = {
  enabled(table: HTMLTableElement): boolean;
  isCurrent?(): boolean;
  adjusted(table: HTMLTableElement): boolean;
  available(table: HTMLTableElement): number;
  render(table: HTMLTableElement, sizing?: TableSizing): void;
  apply(table: HTMLTableElement, sizing?: TableSizing): void;
};

type DividerFeedback = {
  position(bar: HTMLElement, header: DOMRect, top: number, height: number, cell: HTMLTableCellElement): void;
  hover(table: HTMLTableElement, cell: HTMLElement, index: number, header: DOMRect, event: PointerEvent): void;
  press(): void;
  leave(): void;
  dispose(): void;
};

/** Serialized into enhanced HTML without the editor menu or tooltip dependencies. */
export function createTableDividers(policy: ReturnType<typeof createTableColumnResize>) {
  const dividerDragThreshold = 3;
  const dividerRadius = 3;
  const holdRadius = 5;

  // Use the host clock even when the table lives in a script-disabled preview frame.
  // Moving along one divider must not restart the delay.
  function createDividerDwell() {
    let timer: number | undefined;
    const cancel = () => {
      window.clearTimeout(timer);
      timer = undefined;
    };
    const schedule = (show: () => void) => {
      timer ??= window.setTimeout(() => {
        timer = undefined;
        show();
      }, 60);
    };
    return { schedule, cancel };
  }

  // Pointer capture keeps event.target on the original cell even when a width
  // limit, wrapping or scrolling has moved the divider away from the pointer.
  function targetAfterResize(doc: Document, event?: PointerEvent) {
    if (!event || event.pointerType === 'touch' || event.buttons
      || (event.type !== 'pointerup' && event.type !== 'pointermove')) return null;
    return doc.elementFromPoint(event.clientX, event.clientY);
  }

  function minimumColumnWidth(cell: HTMLElement) {
    const view = cell.ownerDocument.defaultView!;
    const border = view.getComputedStyle(cell);
    const content = cell.querySelector('.meo-md-html-table-cell-preview, .meo-layout-header');
    const style = content ? view.getComputedStyle(content) : border;
    const px = (value: string) => Number.parseFloat(value) || 0;
    return px(style.fontSize) + px(style.paddingLeft) + px(style.paddingRight)
      + px(border.borderLeftWidth) + px(border.borderRightWidth);
  }

  /** Always project from the pressed geometry, never from an already rounded frame. */
  function beginColumnDrag(table: HTMLTableElement, column: number, available: number) {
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
      const result = policy.resize({
        column, widths, minimumWidths, maximumTotalWidth: available, requestedDelta, ...state
      });
      if (result.widths.every((width, i) => Math.abs(width - widths[i]) < 0.05)) return;
      return policy.draggedTableSizing(result.widths, available);
    };
  }

  /** Delegated hit testing also covers windowed preview tables mounted after startup. */
  function bindTableDividers(owner: HTMLElement, actions: DividerActions, feedback?: DividerFeedback) {
    const doc = owner.ownerDocument;
    const win = doc.defaultView!;
    const events = new win.AbortController();
    const options = { signal: events.signal, capture: true };
    const bar = doc.createElement('div');
    bar.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;width:2px;background:#316dca';
    const dwell = createDividerDwell();
    let guide: { table: HTMLTableElement; index: number } | undefined;
    let hovered: HTMLElement | undefined;
    let cursor = '';
    let dragged = false;
    let drag: { table: HTMLTableElement; cell: HTMLElement; pointer: number; index: number; start: number;
      resize: ReturnType<typeof beginColumnDrag>; sizing?: TableSizing } | undefined;
    const clear = () => {
      dwell.cancel();
      guide = undefined;
      if (hovered) hovered.style.cursor = cursor;
      hovered = undefined;
      bar.remove();
      feedback?.leave();
    };
    const radius = (table: HTMLTableElement, index: number) =>
      bar.isConnected && guide?.table === table && guide.index === index ? holdRadius : dividerRadius;
    const hit = (event: MouseEvent, target = event.target) => {
      const edge = target as HTMLElement | null;
      if (edge?.matches?.('.meo-layout-edge, .meo-layout-sample, .meo-table-scroll') && owner.contains(edge)) {
        // A compact sample has blank space just beyond its 6px outer handle.
        const container = edge.classList.contains('meo-layout-edge') ? edge.parentElement
          : edge.classList.contains('meo-layout-sample') ? edge.querySelector('.meo-layout-grid') : edge;
        const outer = container?.querySelector<HTMLTableElement>(':scope > table');
        if (outer?.tHead && actions.enabled(outer)) {
          const rect = outer.getBoundingClientRect();
          const index = outer.tHead.rows[0].cells.length - 1;
          if (Math.abs(event.clientX - rect.right) <= radius(outer, index) && event.clientY >= rect.top && event.clientY <= rect.bottom)
            return { cell: edge, table: outer, index };
        }
      }
      const cell = (target as Element)?.closest?.<HTMLTableCellElement>('th,td');
      const table = cell?.closest('table');
      if (!cell || !table || !owner.contains(table) || cell.closest('tfoot')) return;
      const rect = cell.getBoundingClientRect();
      const index = Math.abs(event.clientX - rect.right) <= radius(table, cell.cellIndex) ? cell.cellIndex
        : Math.abs(event.clientX - rect.left) <= radius(table, cell.cellIndex - 1) ? cell.cellIndex - 1 : -1;
      if (index >= 0 && table.tHead?.rows[0]?.cells[index] && actions.enabled(table)) return { cell, table, index };
    };
    const show = () => {
      if (guide?.table.isConnected && actions.isCurrent?.() !== false) owner.append(bar);
    };
    const highlight = (table: HTMLTableElement, index: number, immediate: boolean) => {
      if (guide?.table !== table || guide.index !== index) {
        if (guide) clear();
        guide = { table, index };
      }
      const bounds = table.getBoundingClientRect();
      const cell = table.tHead!.rows[0].cells[index];
      const header = cell.getBoundingClientRect();
      bar.style.left = header.right - 1 + 'px';
      const viewport = table.closest('.meo-layout-list')?.getBoundingClientRect();
      const top = Math.max(bounds.top, viewport?.top ?? 0);
      bar.style.top = top + 'px';
      const height = Math.max(0, Math.min(bounds.bottom, viewport?.bottom ?? win.innerHeight) - top);
      bar.style.height = height + 'px';
      feedback?.position(bar, header, top, height, cell);
      if (!bar.isConnected) {
        if (immediate) { dwell.cancel(); show(); }
        else dwell.schedule(show);
      }
      return header;
    };
    const hover = (event: PointerEvent, target = event.target) => {
      const divider = !event.buttons && hit(event, target);
      if (!divider) { if (guide) clear(); return; }
      const { cell, table, index } = divider;
      const header = highlight(table, index, event.type === 'pointerup');
      const surface = cell.querySelector<HTMLElement>(':scope > .meo-layout-header') ?? cell;
      if (surface !== hovered) {
        if (hovered) hovered.style.cursor = cursor;
        hovered = surface;
        cursor = surface.style.cursor;
        surface.style.cursor = 'col-resize';
      }
      if (event.type === 'pointermove') feedback?.hover(table, cell, index, header, event);
    };
    doc.addEventListener('pointermove', event => {
      if (!drag) { hover(event); return; }
      if (event.pointerId !== drag.pointer) return;
      const { table, start, index } = drag;
      if (!dragged && Math.abs(event.clientX - start) < dividerDragThreshold) return;
      dragged = true;
      drag.sizing = drag.resize(event.clientX - start);
      actions.render(table, drag.sizing);
      highlight(table, index, true);
    }, options);
    doc.addEventListener('pointerdown', event => {
      feedback?.press();
      if (drag || event.button !== 0) return;
      const target = hit(event);
      if (!target || actions.isCurrent?.() === false) return;
      event.preventDefault();
      event.stopPropagation();
      dragged = false;
      const available = actions.available(target.table);
      if (available <= 0) return;
      const resize = beginColumnDrag(target.table, target.index, available);
      highlight(target.table, target.index, true);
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
    return () => { events.abort(); clear(); feedback?.dispose(); };
  }

  function renderTableDrag(table: HTMLTableElement, sizing: TableSizing, available: number) {
    const { columns, widthPercent = 100 } = sizing;
    const tracks = table.querySelectorAll<HTMLElement>(':scope > colgroup[data-meo-preview-columns] > col');
    // The fitting pass sets the budget for the columns in CSS pixels. A rendered
    // table's bounding box also includes collapsed borders. Feeding that box
    // back into the columns would grow the table on every pointer move.
    const total = available * widthPercent / 100;
    if (tracks.length === columns.length && total > 0) {
      table.style.width = total + 'px';
      columns.forEach((column, index) => {
        if (typeof column === 'object') tracks[index].style.width = total * column.share / 100 + 'px';
      });
      return true;
    }
    return false;
  }

  return { bindTableDividers, beginColumnDrag, minimumColumnWidth, dividerDragThreshold, targetAfterResize, renderTableDrag, createDividerDwell };
}
