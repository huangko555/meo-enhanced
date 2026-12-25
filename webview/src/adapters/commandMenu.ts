import { overlayScrollbar } from './overlayScrollbar';

/** Reveal a row without scrolling its editor, iframe or parent flyout. */
export function revealMenuItem(menu: HTMLElement, item: Element) {
  if (menu.scrollHeight <= menu.clientHeight) return;
  const row = item.getBoundingClientRect();
  const bounds = menu.getBoundingClientRect();
  const style = getComputedStyle(menu);
  const top = bounds.top + menu.clientTop + parseFloat(style.paddingTop);
  const bottom = bounds.top + menu.clientTop + menu.clientHeight - parseFloat(style.paddingBottom);
  // Wrapped labels have fractional heights. Round outward to keep the
  // focus ring inside the list, with the same inset as the first row.
  if (row.top < top) menu.scrollTop += Math.floor(row.top - top);
  else if (row.bottom > bottom) menu.scrollTop += Math.ceil(Math.min(row.top - top, row.bottom - bottom));
}

export function focusMenuItem(menu: HTMLElement, item: HTMLElement | null | undefined) {
  if (!item) return;
  item.focus({ preventScroll: true });
  revealMenuItem(menu, item);
}

export function revealMenuFocus(menu: HTMLElement) {
  const item = menu.querySelector(':focus');
  if (item) revealMenuItem(menu, item);
}

export function navigateMenu(event: KeyboardEvent, menu: HTMLElement, choices: () => HTMLElement[]) {
  if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  const items = choices();
  const index = items.findIndex(item => item === menu.ownerDocument.activeElement);
  if (event.key === 'Home') focusMenuItem(menu, items[0]);
  else if (event.key === 'End') focusMenuItem(menu, items.at(-1));
  else if (event.key === 'ArrowDown') focusMenuItem(menu, items[index + 1] ?? items[0]);
  else focusMenuItem(menu, items[index - 1] ?? items.at(-1));
}

export function bindCommandMenu(menu: HTMLElement) {
  const commands = () => Array.from(menu.querySelectorAll<HTMLElement>(
    '[role=menuitem]:not([hidden],:disabled,[aria-disabled=true])'
  ));
  menu.addEventListener('keydown', event => navigateMenu(event, menu, commands), true);

  let initialized = false;
  return (start?: 'first' | 'last') => {
    // Most document blocks never open their menus. Observe only those that do.
    if (!initialized) {
      overlayScrollbar(menu);
      initialized = true;
    }
    menu.scrollTop = 0;
    if (start) focusMenuItem(menu, commands().at(start === 'first' ? 0 : -1));
  };
}
