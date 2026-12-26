import { createElement, Ellipsis, FileCode2, type IconNode } from 'lucide';
import { bindCommandMenu } from '../adapters/commandMenu';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { CODE_COPY_FAILED_EVENT } from './codeBlockControls';

// Popovers stay inside the widget for event ownership and move to the browser's
// top layer for painting, including in scrolling CodeMirror lines and iframes.
const menuStyles = `
.meo-block-menu[popover] {
  position: fixed; inset: auto; margin: 0; box-sizing: border-box; padding: 3px 0; width: max-content;
  max-width: calc(100vw - 12px); max-height: calc(100dvh - 12px);
  overflow: hidden auto; overscroll-behavior: contain;
  --menu-surface: var(--meo-ui-surface-raised, var(--meo-bg, var(--meo-background, Canvas)));
  color: var(--meo-ui-text, var(--meo-fg, var(--meo-foreground, CanvasText)));
  background: var(--menu-surface);
  background-color: rgb(from var(--menu-surface) r g b / 1);
  border: 0;
  border-radius: 9px; box-shadow: var(--meo-ui-shadow, 0 0 8px #0002, 0 0 24px -3px #0002, 0 6px 14px -5px #0003);
  font: 13px/1.4 var(--meo-ui-font-family, system-ui); text-align: left; text-indent: 0;
  white-space: nowrap; user-select: none; pointer-events: auto;
}
html body .meo-block-menu[popover] > [role=menuitem] {
  box-sizing: border-box; display: flex; position: static; justify-content: flex-start; align-items: center;
  width: 100%; min-height: 28px; height: auto; padding: 3px 12px;
  border: solid transparent; border-width: 1px 4px; border-radius: 10px / 7px; background-clip: padding-box !important;
  font: inherit; text-align: left; color: inherit; background: transparent; cursor: pointer; outline: none;
}
html body .meo-block-menu[popover] > [role=menuitem][hidden] { display: none; }
html body .meo-block-menu[popover] > [role=menuitem] > svg { display: none; }
.meo-block-menu [role=menuitem]::after { content: attr(aria-label); white-space: normal; overflow-wrap: anywhere; }
/* The row borders snap to device pixels. Size separators from the menu itself. */
.meo-block-menu[popover] > [role=separator] {
  display: block; margin: 3px 0;
  border-top: 1px solid var(--meo-ui-separator, color-mix(in srgb, currentColor 14%, transparent));
}
html[data-meo-ui-contrast=high] .meo-block-menu[popover] { border: 1px solid var(--meo-ui-border-float, currentColor); }
@media (forced-colors: active) {
  .meo-block-menu[popover] { border: 1px solid CanvasText; }
  html body .meo-block-menu[popover] > [role=menuitem] { border-color: Canvas; }
  html body .meo-block-menu[popover] > [role=menuitem]:is(:hover,:focus-visible):not(:disabled,[aria-disabled=true]) {
    outline: 2px solid Highlight !important; outline-offset: -2px;
  }
}
html body .meo-block-menu[popover] > [role=menuitem]:focus-visible {
  outline: 2px solid var(--meo-ui-focus, currentColor) !important; outline-offset: -2px;
}
html body .meo-block-menu[popover] > [role=menuitem]:is(:hover,:focus-visible) {
  background: var(--meo-ui-surface-hover, color-mix(in srgb, currentColor 6%, transparent));
}
html body .meo-block-menu[popover] > :is(:disabled,[aria-disabled=true]) { opacity: .45; cursor: default; }
html body :is(.meo-preview-code-actions,.meo-md-image-controls,.meo-code-block-actions,.meo-math-copy-actions,
  .meo-md-html-source-actions,.meo-mermaid-toolbar,.meo-latex-math-toolbar):has(> .meo-block-menu:popover-open) {
  opacity: 1; pointer-events: auto;
}`;

function actionIcon(owner: Document, icon: IconNode, size: number) {
  const svg = createElement(icon, { width: size, height: size, 'aria-hidden': 'true' });
  return svg.ownerDocument === owner ? svg : owner.importNode(svg, true);
}

export function blockAction(owner: Document, icon: IconNode, label: string, run: () => void): HTMLElement {
  const item = owner.createElement('button');
  item.type = 'button';
  item.setAttribute('aria-label', label);
  item.append(actionIcon(owner, icon, 15));
  item.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    if (item.getAttribute('aria-disabled') !== 'true') run();
  });
  return item;
}

export function copyMarkdown(owner: Document, language: UiLanguage, read: () => string | null): HTMLElement {
  const item = blockAction(owner, FileCode2, getUiStrings(language).copyMarkdown, () => {
    const value = read();
    if (value !== null) void copyBlockText(value);
  });
  item.className = 'meo-copy-markdown-btn';
  return item;
}

export async function copyBlockText(text: string): Promise<void> {
  try { await navigator.clipboard.writeText(text); }
  catch { document.dispatchEvent(new Event(CODE_COPY_FAILED_EVENT)); }
}

export function reportBlockFailure(actions: HTMLElement, message: string): void {
  actions.querySelector(':scope > [role=status]')?.remove();
  const status = actions.ownerDocument.createElement('span');
  status.className = 'meo-preview-action-status';
  status.setAttribute('role', 'status');
  status.textContent = message;
  actions.append(status);
  setTimeout(() => status.remove(), 4000);
}

function populateBlockMenu(menu: HTMLElement, groups: HTMLElement[][]): void {
  for (const group of groups) {
    if (!group.length) continue;
    if (menu.childElementCount) {
      const separator = menu.ownerDocument.createElement('span');
      separator.setAttribute('role', 'separator');
      menu.append(separator);
    }
    for (const item of group) {
      item.setAttribute('role', 'menuitem');
      item.tabIndex = -1;
      if (!item.dataset.tooltipCommand) item.removeAttribute('data-tooltip');
      menu.append(item);
    }
  }
}

export function addBlockMenu(actions: HTMLElement, language: UiLanguage,
  ...groups: [HTMLElement[], ...HTMLElement[][]] | [() => HTMLElement[][]]): void {
  const owner = actions.ownerDocument;
  if (!owner.head.querySelector('style[data-meo-block-menu]')) {
    const style = owner.createElement('style');
    style.dataset.meoBlockMenu = '';
    style.textContent = menuStyles;
    owner.head.append(style);
  }
  const label = getUiStrings(language).moreBlockActions;
  const trigger = owner.createElement('button');
  trigger.type = 'button';
  trigger.className = actions.classList.contains('meo-md-image-controls')
    ? 'meo-block-more meo-visual-control-btn meo-md-image-control-btn' : 'meo-block-more meo-code-block-pill';
  trigger.dataset.tooltip = label;
  trigger.setAttribute('role', 'button');
  trigger.setAttribute('aria-label', label);
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.append(actionIcon(owner, Ellipsis, 16));
  const menu = owner.createElement('span');
  menu.className = 'meo-block-menu';
  menu.popover = 'auto';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  trigger.popoverTargetElement = menu;
  // The trigger participates in Tab order immediately. Unopened image menus
  // need no command DOM until the first pointer or keyboard invocation.
  const [first, ...rest] = groups;
  if (typeof first === 'function') {
    menu.addEventListener('beforetoggle', () => populateBlockMenu(menu, first()), { once: true });
  } else populateBlockMenu(menu, [first, ...rest]);
  actions.append(trigger, menu);
  const openMenu = bindCommandMenu(menu);
  let events: AbortController | undefined;
  const close = () => { if (menu.matches(':popover-open')) menu.hidePopover(); };
  menu.addEventListener('beforetoggle', event => {
    const opening = (event as ToggleEvent).newState === 'open';
    trigger.setAttribute('aria-expanded', String(opening));
    events?.abort();
    if (!opening) return;
    events = new AbortController();
    const { signal } = events;
    owner.addEventListener('scroll', e => { if (e.target !== menu) close(); }, { capture: true, signal });
    owner.defaultView!.addEventListener('resize', close, { signal });
    owner.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        const restore = menu.contains(owner.activeElement);
        close();
        if (restore) trigger.focus({ preventScroll: true });
      } else if (e.key === 'Tab') close();
    }, { capture: true, signal });
    const observer = new MutationObserver(() => { if (!menu.isConnected) events?.abort(); });
    observer.observe(owner.body, { childList: true, subtree: true });
    signal.addEventListener('abort', () => observer.disconnect());
  });
  const open = (start?: 'first' | 'last') => {
    if (!menu.matches(':popover-open')) menu.showPopover();
    openMenu(start);
    const rect = trigger.getBoundingClientRect();
    const { clientWidth, clientHeight } = owner.documentElement;
    const below = rect.bottom + 4;
    menu.style.left = Math.max(6, Math.min(rect.right - menu.offsetWidth, clientWidth - menu.offsetWidth - 6)) + 'px';
    const space = clientHeight - menu.offsetHeight - 6;
    const above = rect.top - menu.offsetHeight - 4;
    menu.style.top = Math.max(6, below <= space ? below : above >= 6 ? above : space) + 'px';
  };
  for (const type of ['pointerdown', 'mousedown'] as const) actions.addEventListener(type, event => {
    // Keep the document's native middle-click scroll on the toolbar itself.
    // The open popover owns its own scroll and focus.
    if (event.button !== 1 || menu.contains(event.target as Node)) event.preventDefault();
    event.stopPropagation();
  });
  trigger.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    if (menu.matches(':popover-open')) close();
    else open(event.detail === 0 ? 'first' : undefined);
  });
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation(); open(event.key === 'ArrowUp' ? 'last' : 'first');
    }
  });
  menu.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); event.stopPropagation();
      (event.target as Element).closest<HTMLElement>('[role=menuitem]:not([hidden],:disabled,[aria-disabled=true])')?.click();
    }
  }, true);
  menu.addEventListener('click', event => {
    const item = (event.target as Element).closest<HTMLElement>('[role=menuitem]');
    if (!item || item.matches('[hidden],:disabled,[aria-disabled=true]')) { event.stopPropagation(); return; }
    const restore = menu.contains(owner.activeElement);
    close();
    if (restore) trigger.focus({ preventScroll: true });
  }, true);
}
