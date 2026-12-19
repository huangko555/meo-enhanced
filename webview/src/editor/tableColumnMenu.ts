import { ArrowUp, createElement } from 'lucide';
import { overlayScrollbar } from '../adapters/overlayScrollbar';
import type { TableLayouts } from '../application/tableLayouts';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';

function action(label: string, run: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.onclick = run;
  return button;
}

export function priorityButtons(language: UiLanguage, enable: boolean, count: number, apply: (all: boolean) => void) {
  const zh = language === 'zh-CN';
  const buttons = [action(enable
    ? zh ? '优先展开此列' : 'Prioritize this column'
    : zh ? '取消此列优先' : 'Remove priority', () => apply(false))];
  if (count > 1) {
    const batch = action(enable
      ? zh ? '优先展开同名列' : 'Prioritize matching columns'
      : zh ? '取消同名列优先' : 'Remove priority from matching columns',
    () => apply(true));
    const total = document.createElement('span');
    total.className = 'meo-column-count';
    total.textContent = zh ? `共 ${count} 列` : `${count} total`;
    batch.append(' ', total);
    buttons.push(batch);
  }
  return buttons;
}

export type ColumnMenuSource = {
  layouts: TableLayouts;
  lineFor(table: HTMLTableElement): number;
  isCurrent(): boolean;
};

// Live pads the reading layer, Preview pads the cell. Ignore extra lines in either.
export function columnMenuDotCenter(content: Element, rect: DOMRect, visibleTop = -Infinity) {
  const style = content.ownerDocument.defaultView!.getComputedStyle(content);
  const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
  const first = parseFloat(style.paddingTop) + line / 2;
  return Math.max(visibleTop + 10, rect.top + Math.min(rect.height / 2, first));
}

const menuOffset = 12; // 8px radius plus a 4px gap.

/** Keep the controls in the editor document, including for sandboxed preview frames. */
export function trackColumnMenu(source: ColumnMenuSource, language: () => UiLanguage) {
  let active: { cell: HTMLTableCellElement; direction: number; close(): void; leave(): void; stay(): void } | undefined;
  const hide = () => active?.close();
  const leave = () => active?.leave();
  const hover = (table: HTMLTableElement, cell: HTMLTableCellElement, guide: HTMLElement,
    event: PointerEvent, markerX: number, markerY: number) => {
    if (event.buttons || event.pointerType === 'touch') { hide(); return false; }
    // The wider guide retention area must not start a menu outside the 6px marker.
    if (active?.cell !== cell && Math.abs(event.clientX - markerX) > 3) { leave(); return false; }
    // Bridge the gap to the open menu without widening the initial trigger.
    const distance = active?.cell === cell ? active.direction * (event.clientY - markerY) : 0;
    const crossing = distance > 0 && distance <= menuOffset;
    if (!crossing && Math.abs(event.clientY - markerY) > 7.5) { leave(); return false; }
    if (active?.cell === cell) { active.stay(); return true; }
    hide();
    const doc = cell.ownerDocument;
    const frame = doc === document ? null : doc.defaultView!.frameElement as HTMLElement | null;
    const index = cell.cellIndex;
    const events = new AbortController();
    const options = { capture: true, signal: events.signal };
    let menu: HTMLElement | undefined;
    let closing: number | undefined;
    const stay = () => {
      window.clearTimeout(closing);
      closing = undefined;
    };
    const close = () => {
      stay();
      window.clearTimeout(opening);
      events.abort();
      menu?.remove();
      guide.style.removeProperty('--meo-table-resize-column-opacity');
      active = undefined;
    };
    const depart = () => {
      if (!menu) { close(); return; }
      // Allow the pointer to cross the gap, including the iframe boundary.
      closing ??= window.setTimeout(close, 100);
    };
    const pending = { cell, direction: 0, close, leave: depart, stay };
    active = pending;
    const current = () => cell.isConnected && table.isConnected && source.isCurrent();
    const render = () => {
      if (!current() || !cell.getClientRects().length) { close(); return; }
      const { layouts } = source;
      const line = source.lineFor(table);
      const matches = layouts.columnTargets(line, index);
      if (!matches.length) { close(); return; }
      const lang = language();
      const zh = lang === 'zh-CN';
      const enable = layouts.get(line)?.[index] !== 'expand';
      const run = (apply: () => void) => {
        close();
        if (current() && source.lineFor(table) === line) apply();
      };
      menu ??= document.createElement('div');
      menu.className = 'meo-layout-actions meo-column-menu';
      menu.style.removeProperty('max-height');
      menu.setAttribute('role', 'group');
      menu.setAttribute('aria-label', cell.innerText.trim() || (zh ? '第 ' + (index + 1) + ' 列' : 'Column ' + (index + 1)));
      const actions = document.createElement('div');
      actions.className = 'meo-column-actions';
      overlayScrollbar(actions);
      actions.append(...priorityButtons(lang, enable, matches.length, all => run(() => {
        layouts.applyPriority(matches[0], enable, all);
      })), document.createElement('hr'));
      if (layouts.get(line)) actions.append(action(zh ? '恢复整表自动列宽' : 'Reset all widths in this table',
        () => run(() => layouts.resetTable(line))));
      actions.append(action(getUiStrings(lang).manageTableWidths + '…', () => run(() => {
        (frame ?? table).dispatchEvent(new CustomEvent('meo-manage-table-widths', { bubbles: true, detail: { line } }));
      })));
      const arrow = createElement(ArrowUp, {
        class: 'meo-column-arrow', width: 16, height: 16, 'stroke-width': 2.625, 'aria-hidden': 'true'
      });
      menu.replaceChildren(arrow, actions);
      menu.onpointerenter = stay;
      menu.onpointerleave = depart;
      menu.onmousedown = e => e.preventDefault();
      if (!menu.isConnected) {
        // Leave the resize hit area intact while the menu owns the visible marker.
        guide.style.setProperty('--meo-table-resize-column-opacity', '0');
        document.body.append(menu);
      }
      // Point into the visible part of the column to the left of the divider.
      const rect = cell.getBoundingClientRect();
      const offset = frame?.getBoundingClientRect();
      const originY = (offset?.top ?? 0) + (frame?.clientTop ?? 0);
      const originX = (offset?.left ?? 0) + (frame?.clientLeft ?? 0);
      const clip = cell.closest('.meo-md-html-table-wrap, .meo-md-html-table-sticky-header, .meo-table-scroll');
      const bounds = clip?.getBoundingClientRect();
      const start = Math.max(0, originX + Math.max(rect.left, bounds?.left ?? 0));
      const end = Math.min(window.innerWidth, originX + Math.min(rect.right, bounds?.right ?? rect.right));
      if (end <= start) { close(); return; }
      const width = menu.getBoundingClientRect().width;
      const center = (start + end) / 2;
      const left = Math.max(8, Math.min(window.innerWidth - width - 8, Math.max(center - width / 2, end - width + 16)));
      const anchor = originY + markerY;
      const top = anchor - menuOffset;
      const below = anchor + menuOffset;
      const above = window.innerHeight - below < menu.offsetHeight + 9
        && top - originY > window.innerHeight - below;
      pending.direction = above ? -1 : 1;
      const edge = above ? top : below;
      const space = (above ? edge - originY : window.innerHeight - edge) - 9;
      menu.classList.toggle('is-above', above);
      menu.style.maxHeight = Math.max(42, space) + 'px';
      menu.style.left = left + 'px';
      menu.style.top = (above ? edge - menu.offsetHeight : edge) + 'px';
      menu.style.setProperty('--marker-x', (originX + markerX) + 'px');
      menu.style.setProperty('--marker-y', anchor + 'px');
      // Keep the arrow clear of the rounded corners on either side.
      const tipInset = Math.min(24, width / 2);
      const tip = Math.max(tipInset, Math.min(center - left, width - tipInset));
      menu.style.setProperty('--target-tip', (tip - menu.clientLeft) + 'px');
    };
    const opening = window.setTimeout(() => {
      render();
      if (!menu?.isConnected) return;
      const observer = new MutationObserver(render);
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      events.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    }, 250);
    for (const owner of new Set([document, doc])) {
      owner.addEventListener('pointerdown', e => {
        if (!menu?.contains(e.target as Node)) close();
      }, options);
      owner.addEventListener('scroll', e => { if (!menu?.contains(e.target as Node)) close(); }, options);
      owner.addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu) { e.preventDefault(); e.stopPropagation(); }
        close();
      }, options);
    }
    window.addEventListener('resize', close, options);
    window.addEventListener('blur', close, options);
    return true;
  };
  return { hover, hide, leave };
}
