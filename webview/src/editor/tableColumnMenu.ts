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

// The 15px marker sits 2.5px above the bottom of the live resize handle.
export function columnMenuDotCenter(bottom: number, visibleTop = -Infinity) {
  return Math.max(visibleTop + 10, bottom - 10);
}

/** Keep the controls in the editor document, including for sandboxed preview frames. */
export function trackColumnMenu(source: ColumnMenuSource, language: () => UiLanguage) {
  let active: { cell: HTMLTableCellElement; above: boolean; close(): void; leave(): void; stay(): void } | undefined;
  const hide = () => active?.close();
  const leave = () => active?.leave();
  const hover = (table: HTMLTableElement, cell: HTMLTableCellElement, event: PointerEvent, markerX: number, markerY: number) => {
    if (event.buttons || event.pointerType === 'touch') { hide(); return false; }
    // The wider guide retention area must not start a menu outside the 6px marker.
    if (active?.cell !== cell && Math.abs(event.clientX - markerX) > 3) { leave(); return false; }
    // Once open, allow travel up a tall divider to a menu that flipped above.
    const crossing = active?.cell === cell && active.above && event.clientY < markerY;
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
      active = undefined;
    };
    const depart = () => {
      if (!menu) { close(); return; }
      // Allow the pointer to cross the gap, including the iframe boundary.
      closing ??= window.setTimeout(close, 100);
    };
    const pending = { cell, above: false, close, leave: depart, stay };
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
      const title = document.createElement('div');
      title.className = 'meo-actions-group';
      title.textContent = zh ? '调整此列宽度' : 'Adjust this column’s width';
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
      menu.replaceChildren(title, actions);
      menu.onpointerenter = stay;
      menu.onpointerleave = depart;
      menu.onmousedown = e => e.preventDefault();
      if (!menu.isConnected) document.body.append(menu);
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
      // Preview pins the dots to the viewport when the header scrolls away.
      const top = originY + rect.top;
      const below = originY + Math.max(rect.bottom, markerY + 8);
      const above = window.innerHeight - below < menu.offsetHeight + 9
        && top - originY > window.innerHeight - below;
      pending.above = above;
      const edge = above ? top : below;
      const space = (above ? edge - originY : window.innerHeight - edge) - 9;
      menu.classList.toggle('is-above', above);
      menu.style.maxHeight = Math.max(42, space) + 'px';
      menu.style.left = left + 'px';
      menu.style.top = (above ? edge - menu.offsetHeight - 1 : edge + 1) + 'px';
      // Leave 17px beyond the 7px half-width of the arrow on either side.
      // A long caption can move independently without pulling the arrow off target.
      const tipInset = Math.min(24, width / 2);
      const tip = Math.max(tipInset, Math.min(center - left, width - tipInset));
      const travel = Math.max(0, (actions.getBoundingClientRect().width - title.getBoundingClientRect().width) / 2);
      const shift = Math.max(-travel, Math.min(travel, tip - width / 2));
      menu.style.setProperty('--target-tip', (tip - menu.clientLeft) + 'px');
      title.style.transform = 'translateX(' + shift + 'px)';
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
