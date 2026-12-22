import { createElement, MoveHorizontal, RotateCcw, X, type IconNode } from 'lucide';
import type { ColumnWidth } from '../../../src/foundation/tableLayouts';
import { overlayScrollbar } from '../adapters/overlayScrollbar';
import type { TableLayouts } from '../application/tableLayouts';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';

export const menuIcon = (icon: IconNode) => createElement(icon, {
  width: 16, height: 16, 'stroke-width': 1.75, 'aria-hidden': 'true'
});

const expandMatching: IconNode = [
  ['path', { d: 'M6 8l-4 4 4 4M2 12h15M13 8l4 4-4 4M18 8l4 4-4 4' }]
];

export function action(label: string, run: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = run;
  return button;
}

function showPriority(button: HTMLButtonElement, language: UiLanguage, state: 'all' | 'some') {
  if (state === 'all') button.prepend(menuIcon(X));
  const status = document.createElement('span');
  status.className = 'meo-column-status';
  const zh = language === 'zh-CN';
  status.textContent = state === 'some' ? (zh ? '部分优先' : 'Partial') : (zh ? '已优先' : 'Prioritized');
  button.append(' ', status);
}

export function priorityButtons(language: UiLanguage, enable: boolean, count: number, apply: (all: boolean) => void) {
  const zh = language === 'zh-CN';
  const buttons = [action(enable
    ? zh ? '优先展开此列' : 'Prioritize this column'
    : zh ? '取消此列优先' : 'Remove priority', () => apply(false))];
  buttons[0].dataset.widthAction = 'priority';
  if (enable) buttons[0].prepend(menuIcon(MoveHorizontal));
  else showPriority(buttons[0], language, 'all');
  if (count > 1) {
    const batch = action(enable
      ? zh ? '优先展开同名列' : 'Prioritize matching columns'
      : zh ? '取消同名列优先' : 'Remove priority from matching columns',
    () => apply(true));
    batch.dataset.widthAction = 'matching';
    batch.prepend(menuIcon(enable ? expandMatching : X));
    const total = document.createElement('span');
    total.className = 'meo-column-count';
    total.textContent = zh ? `共 ${count} 列` : `${count} total`;
    batch.append(' ', total);
    buttons.push(batch);
  }
  return buttons;
}

export type ColumnMenuSource = {
  layouts: TableLayouts | undefined;
  // Hover reads the displayed layout without synchronizing the document for an action.
  columnsFor(table: HTMLTableElement): readonly ColumnWidth[] | undefined;
  lineFor(table: HTMLTableElement): number;
  isCurrent(): boolean;
};

function prioritized(columns: readonly ColumnWidth[] | undefined, first: number, last: number) {
  for (let i = first; i <= last; i++) if (columns?.[i] !== 'expand') return false;
  return true;
}

export function updateColumnMarker(marker: HTMLButtonElement, columns: readonly ColumnWidth[] | undefined,
  first: number, last: number, language: UiLanguage) {
  const active = prioritized(columns, first, last);
  marker.classList.toggle('is-priority', active);
  const description = active ? (language === 'zh-CN' ? '已优先展开' : 'Prioritized') : null;
  if (marker.ariaDescription !== description) marker.ariaDescription = description;
}

export function columnPriorityActions(layouts: TableLayouts | undefined, line: number, first: number, last: number,
  language: UiLanguage, run: (apply: () => void) => void) {
  const zh = language === 'zh-CN';
  if (!layouts) return [];
  const matches = layouts.columnTargets(line, first, last);
  if (!matches.length) return [];
  const columns = layouts.get(line);
  const enable = !prioritized(columns, first, last);
  const apply = (all: boolean) => run(() => layouts.applyPriority(matches[0], enable, all));
  if (first === last) {
    return priorityButtons(language, enable, matches.length, apply);
  } else {
    const label = enable
      ? zh ? '优先展开所选列' : 'Prioritize selected columns'
      : zh ? '取消所选列优先展开' : 'Remove priority from selected columns';
    const priority = action(label, () => apply(false));
    priority.dataset.widthAction = 'priority';
    if (!enable) showPriority(priority, language, 'all');
    else {
      priority.prepend(menuIcon(MoveHorizontal));
      if (columns?.slice(first, last + 1).includes('expand')) showPriority(priority, language, 'some');
    }
    return [priority];
  }
}

export function tableWidthActions(layouts: TableLayouts | undefined, line: number, language: UiLanguage,
  anchor: HTMLElement, run: (apply: () => void) => void) {
  if (!layouts) return;
  const manage = action(getUiStrings(language).manageTableWidths + '…', () => run(() => {
    anchor.dispatchEvent(new CustomEvent('meo-manage-table-widths', { bubbles: true, detail: { line } }));
  }));
  manage.dataset.widthAction = 'manage';
  if (!layouts.get(line)) return [manage];
  const reset = action(language === 'zh-CN' ? '重置整表列宽' : 'Reset all widths in this table', () => run(() => layouts.resetTable(line)));
  reset.dataset.widthAction = 'reset';
  reset.prepend(menuIcon(RotateCcw));
  return [reset, manage];
}

export const headerApproach = 20;
const previewInset = 6;

// Only touch mounted cells. The sticky header is a separate copy and gap rows
// stand in for unmounted content, not for a real cell in column zero.
export function markMenuScope(table: HTMLTableElement, edge: 'row' | 'column', first: number, last: number) {
  for (const row of table.rows) {
    if (row.classList.contains('meo-table-row-gap')) continue;
    if (edge === 'row') {
      const index = Number(row.cells[0]?.dataset.tableRow);
      if (!(index >= first && index <= last)) continue;
      for (const cell of row.cells) cell.dataset.meoMenuScope = '';
    } else {
      for (let i = first; i <= last && i < row.cells.length; i++) row.cells[i].dataset.meoMenuScope = '';
    }
  }
  // A header rebuilt for a content change may have copied the marker.
  return () => {
    for (const cell of table.querySelectorAll('[data-meo-menu-scope]')) cell.removeAttribute('data-meo-menu-scope');
  };
}

export function positionTableMenu(panel: HTMLElement, button: HTMLElement, edge: 'row' | 'column',
  other?: HTMLElement, minTop = 8) {
  const anchor = button.getBoundingClientRect();
  const sibling = other?.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const row = edge === 'row';
  const gap = row ? 5 : 4;
  const below = anchor.bottom + gap;
  const after = anchor.right + 5;
  const before = anchor.left - 5 - width;
  const maxX = window.innerWidth - 8 - width;
  const rightX = Math.min(after, maxX);
  const minHeight = 44;
  let aboveEnd = anchor.top - gap;
  // When the row menu flips, leave the column button reachable as well.
  if (row && sibling && sibling.left < rightX + width && sibling.right > rightX) {
    if (aboveEnd - sibling.bottom >= minHeight + 4) minTop = Math.max(minTop, sibling.bottom + 4);
    else aboveEnd = Math.min(aboveEnd, sibling.top - 4);
  }
  const spaceBelow = window.innerHeight - 8 - below;
  const spaceAbove = aboveEnd - minTop;
  const above = spaceBelow < height && spaceAbove > spaceBelow;
  panel.classList.toggle('is-above', above);
  panel.style.maxHeight = Math.max(minHeight, above ? spaceAbove : spaceBelow) + 'px';
  const top = above ? aboveEnd - panel.offsetHeight : below;
  const minX = !row && sibling && sibling.bottom > top && sibling.top < top + panel.offsetHeight
    ? sibling.right + 5 : 8;
  // Prefer the right. If neither side fits, keep the smaller overlap.
  const useLeft = !row && after > maxX && minX - before < after - maxX;
  panel.style.left = Math.max(8, Math.min(maxX, Math.max(minX, useLeft ? before : after))) + 'px';
  panel.style.top = Math.max(minTop, Math.min(window.innerHeight - 8 - panel.offsetHeight, top)) + 'px';
}

// Events above the scroller or Preview frame are delivered to the host.
// Observe them once per viewport, without adding a hit target over the toolbar.
export function trackHeaderAbove(viewport: HTMLElement, doc: Document, show: (cell: HTMLTableCellElement) => void) {
  const move = (event: PointerEvent) => {
    const target = event.target;
    if (event.buttons || event.pointerType === 'touch' || !(target instanceof Element) || viewport.contains(target)
      || target.closest('.meo-table-edge, .meo-column-marker, .meo-edge-menu, .meo-column-menu, [role="menu"]')) return;
    const { clientX: x, clientY: y } = event;
    const rect = viewport.getBoundingClientRect();
    const frame = doc !== document;
    const top = rect.top + viewport.clientTop;
    if (x < rect.left || x >= rect.right || y >= top || y < top + (frame ? previewInset : 0) - headerApproach) return;
    const hit = frame ? doc.elementFromPoint(x - rect.left - viewport.clientLeft, y + headerApproach - top)
      : doc.elementFromPoint(x, y + headerApproach);
    const cell = hit?.closest<HTMLTableCellElement>('thead th');
    if (cell) show(cell);
  };
  document.addEventListener('pointermove', move, true);
  return () => document.removeEventListener('pointermove', move, true);
}

// The trigger and popup live in the editor document, even over a sandboxed Preview.
type ColumnHandle = { owner: HTMLElement; cell: HTMLTableCellElement; marker: HTMLButtonElement; close(): void };
let shown: ColumnHandle | undefined;
let opened: ColumnHandle | undefined;

export function trackColumnMenu(owner: HTMLElement, source: ColumnMenuSource, language: () => UiLanguage,
  resolve: (cell: HTMLTableCellElement) => HTMLTableElement | null) {
  const doc = owner.ownerDocument;
  const frame = doc === document ? null : doc.defaultView!.frameElement as HTMLElement | null;
  const show = (cell: HTMLTableCellElement) => {
    if (opened?.cell === cell || shown?.cell === cell || cell.style.cursor === 'col-resize') return;
    const table = resolve(cell);
    if (!table || !source.isCurrent()) return;
    const rect = cell.getBoundingClientRect();
    const clip = cell.closest('.meo-md-html-table-wrap, .meo-md-html-table-sticky-header, .meo-table-scroll');
    const bounds = clip?.getBoundingClientRect();
    const offset = frame?.getBoundingClientRect();
    const originY = (offset?.top ?? 0) + (frame?.clientTop ?? 0);
    const originX = (offset?.left ?? 0) + (frame?.clientLeft ?? 0);
    const start = Math.max(0, originX + Math.max(rect.left, bounds?.left ?? 0));
    const end = Math.min(window.innerWidth, originX + Math.min(rect.right, bounds?.right ?? rect.right));
    if (end <= start) return;
    const center = (start + end) / 2;
    const anchor = originY + Math.max(rect.top, frame ? previewInset : 0);
    const index = cell.cellIndex;
    const marker = document.createElement('button');
    marker.type = 'button';
    marker.className = 'meo-column-marker';
    marker.ariaExpanded = 'false';
    marker.style.left = center + 'px';
    marker.style.top = anchor + 'px';
    updateColumnMarker(marker, source.columnsFor(table), index, index, language());
    const label = () => {
      const zh = language() === 'zh-CN';
      const title = cell.innerText.trim() || (zh ? '第 ' + (index + 1) + ' 列' : 'Column ' + (index + 1));
      marker.setAttribute('aria-label', (zh ? '列宽菜单，' : 'Column width menu, ') + title);
      return title;
    };
    label();
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    let menu: HTMLElement | undefined;
    let clearScope: (() => void) | undefined;
    const close = () => {
      events.abort();
      clearScope?.();
      menu?.remove();
      marker.remove();
      if (shown?.marker === marker) shown = undefined;
      if (opened?.marker === marker) opened = undefined;
    };
    shown?.close();
    shown = { owner, cell, marker, close };
    const current = () => cell.isConnected && table.isConnected && source.isCurrent();
    const render = () => {
      if (!current() || !cell.getClientRects().length) { close(); return; }
      const { layouts } = source;
      const line = source.lineFor(table);
      const lang = language();
      const run = (apply: () => void) => {
        close();
        if (current() && source.lineFor(table) === line) apply();
      };
      menu ??= document.createElement('div');
      menu.className = 'meo-layout-actions meo-column-menu';
      menu.style.removeProperty('max-height');
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', label());
      const actions = document.createElement('div');
      actions.className = 'meo-column-actions';
      overlayScrollbar(actions);
      const priority = columnPriorityActions(layouts, line, index, index, lang, run);
      const widths = tableWidthActions(layouts, line, lang, frame ?? table, run);
      if (!priority.length || !widths) { close(); return; }
      actions.append(...priority, ...widths);
      menu.replaceChildren(actions);
      menu.onmousedown = e => e.preventDefault();
      if (!menu.isConnected) document.body.append(menu);
      positionTableMenu(menu, marker, 'column', undefined, originY + 8);
    };
    marker.onmousedown = e => e.preventDefault();
    marker.onclick = () => {
      if (menu) { close(); return; }
      if (shown?.marker !== marker) return;
      opened?.close();
      opened = shown;
      shown = undefined;
      marker.ariaExpanded = 'true';
      render();
      if (events.signal.aborted) return;
      // Preview is in a separate document and cannot inherit the editor's fill.
      table.style.setProperty('--meo-table-selection-fill', getComputedStyle(marker).getPropertyValue('--meo-table-selection-fill'));
      const unmark = markMenuScope(table, 'column', index, index);
      clearScope = () => { unmark(); table.style.removeProperty('--meo-table-selection-fill'); };
      const observer = new MutationObserver(render);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      events.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    };
    for (const root of new Set([document, doc])) {
      root.addEventListener('pointermove', e => {
        if (menu || marker.contains(e.target as Node)) return;
        // The pointer may cross from Preview into the toolbar above the frame.
        // Measure both events against the visible marker in editor coordinates.
        const x = e.clientX + (root === doc ? originX : 0);
        const y = e.clientY + (root === doc ? originY : 0);
        if (!e.buttons && e.pointerType !== 'touch' && y >= anchor - headerApproach && y < anchor
          && x >= start && x < end) return;
        const target = e.target as Element;
        if (cell.contains(target)) return;
        // Preview hits the neighbouring header on the far half of a divider.
        // Its resize cursor is set by the divider handler before this listener.
        const header = target.closest<HTMLTableCellElement>('thead th');
        if (header?.style.cursor === 'col-resize' && header.parentElement === cell.parentElement
          && Math.abs(header.cellIndex - index) === 1) return;
        close();
      }, options);
      root.addEventListener('pointerdown', e => {
        if (menu && shown?.marker.contains(e.target as Node)) return;
        if (!marker.contains(e.target as Node) && !menu?.contains(e.target as Node)) close();
      }, options);
      root.addEventListener('scroll', e => { if (!menu?.contains(e.target as Node)) close(); }, options);
      root.addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu) { e.preventDefault(); e.stopPropagation(); }
        close();
      }, options);
    }
    window.addEventListener('resize', close, options);
    window.addEventListener('blur', close, options);
    document.body.append(marker);
  };
  const hover = (event: PointerEvent) => {
    if (event.buttons || event.pointerType === 'touch') return;
    const target = event.target as Element;
    if (target.closest('[data-table-resize-column]')) return;
    const cell = target.closest<HTMLTableCellElement>('thead th')
      ?? (!target.closest('table, button') && doc.elementFromPoint(event.clientX, event.clientY + headerApproach)
        ?.closest<HTMLTableCellElement>('thead th'));
    if (cell) show(cell);
  };
  const stopAbove = frame && trackHeaderAbove(frame, doc, show);
  owner.addEventListener('pointermove', hover, true);
  return () => {
    stopAbove?.();
    owner.removeEventListener('pointermove', hover, true);
    if (shown?.owner === owner) shown.close();
    if (opened?.owner === owner) opened.close();
  };
}
