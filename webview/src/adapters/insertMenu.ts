import { ChevronRight, createElement } from 'lucide';
import { focusMenuItem, navigateMenu, revealMenuFocus, revealMenuItem } from './commandMenu';
import { trackHoverMenu } from './hoverMenu';

type Branch = { trigger: HTMLButtonElement; popup: HTMLElement; back: HTMLButtonElement };

/** Use the existing heading and table pickers both on the toolbar and inside its overflow. */
export function bindInsertMenu(panel: HTMLElement, branches: Branch[]) {
  let active: Branch | undefined;
  let openingScrollTop = 0;
  let stopTracking: (() => void) | undefined;
  const inMenu = () => !panel.hidden && panel.classList.contains('is-insert-menu');
  const submenuSpace = () => {
    if (!inMenu()) return 0;
    const available = innerWidth - panel.offsetWidth - 16;
    return Math.max(0, ...branches.filter(({ popup }) => panel.contains(popup))
      .map(({ popup }) => popup.offsetWidth).filter(width => width <= available));
  };
  const items = (container: HTMLElement) =>
    Array.from(container.querySelectorAll<HTMLButtonElement>(container === panel
      ? '.format-button:enabled' : 'button:enabled')).filter(item => item.getClientRects().length > 0);
  const close = () => {
    if (!active) return;
    stopTracking?.();
    stopTracking = undefined;
    active.trigger.setAttribute('aria-expanded', 'false');
    active.popup.classList.remove('is-open');
    panel.classList.remove('is-drilled-in');
    active = undefined;
  };
  const position = ({ trigger, popup, back }: Branch, menu: DOMRect, replace: boolean) => {
    const list = back.parentElement!;
    const row = trigger.getBoundingClientRect();
    const left = replace ? Math.max(8, Math.min(menu.left, innerWidth - popup.offsetWidth - 8)) : menu.right;
    const inset = list.clientTop + parseFloat(getComputedStyle(list).paddingTop);
    const top = Math.max(6, Math.min(replace ? menu.top : row.top - inset, innerHeight - popup.offsetHeight - 6));
    popup.style.setProperty('--submenu-left', left + 'px');
    popup.style.setProperty('--submenu-top', top + 'px');
  };
  const open = (branch: Branch, hover = false) => {
    if (active === branch || branch.trigger.disabled) return;
    close();
    const { trigger, popup } = branch;
    const menu = inMenu() ? panel.getBoundingClientRect() : null;
    const replace = !!menu && menu.right + popup.offsetWidth > innerWidth - 8;
    if (replace && hover) return;
    active = branch;
    openingScrollTop = panel.scrollTop;
    panel.classList.toggle('is-drilled-in', replace);
    branch.back.parentElement!.scrollTop = 0;
    if (menu) position(branch, menu, replace);
    popup.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    if (!replace) {
      const peers = menu ? panel : trigger.closest<HTMLElement>('.mode-toolbar')!;
      stopTracking = trackHoverMenu(trigger, popup, peers, close, { side: !!menu });
    }
  };
  const enterBranch = (branch: Branch, last = false) => {
    open(branch);
    const list = branch.back.parentElement!;
    focusMenuItem(list, items(list).filter(item => item !== branch.back).at(last ? -1 : 0));
  };
  for (const branch of branches) {
    const { trigger, popup, back } = branch;
    const list = back.parentElement!;
    if (list.matches('[role=menu]')) {
      list.addEventListener('keydown', event => navigateMenu(event, list, () => items(list)));
    }
    back.addEventListener('click', event => {
      event.stopPropagation();
      close();
      focusMenuItem(panel, trigger);
    });
    const arrow = createElement(ChevronRight, { width: 14, height: 14, 'aria-hidden': 'true' });
    arrow.classList.add('insert-branch-icon');
    trigger.append(arrow);
    trigger.setAttribute('aria-haspopup', 'true');
    popup.id = 'insert-' + trigger.dataset.action;
    trigger.setAttribute('aria-controls', popup.id);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('pointerenter', event => {
      if (event.buttons || event.pointerType === 'touch' || active?.popup.querySelector(':focus-visible')) return;
      open(branch, true);
    });
    trigger.addEventListener('click', () => open(branch));
    trigger.addEventListener('keydown', event => {
      if (inMenu() || event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return;
      event.preventDefault();
      enterBranch(branch, event.key === 'ArrowUp');
    });
  }
  document.addEventListener('keydown', event => {
    if (!active || inMenu() || event.key !== 'Escape' || event.isComposing) return;
    const { trigger, popup } = active;
    const restore = popup.contains(document.activeElement);
    close();
    if (restore) trigger.focus({ preventScroll: true });
    event.preventDefault();
  });
  document.addEventListener('pointerdown', event => {
    if (active && !inMenu() && !active.trigger.parentElement?.contains(event.target as Node)) close();
  }, true);
  // Focusing a parent row can deliver its scroll event after the submenu opens.
  panel.addEventListener('scroll', () => { if (panel.scrollTop !== openingScrollTop) close(); });
  window.addEventListener('resize', () => {
    if (!active) {
      if (inMenu()) revealMenuFocus(panel);
      return;
    }
    if (inMenu()) {
      revealMenuItem(panel, active.trigger);
      openingScrollTop = panel.scrollTop;
      position(active, panel.getBoundingClientRect(), panel.classList.contains('is-drilled-in'));
    }
    revealMenuFocus(active.back.parentElement!);
  });
  panel.addEventListener('focusin', event => {
    if (active && !active.trigger.parentElement?.contains(event.target as Node)) close();
  });
  panel.addEventListener('keydown', event => {
    if (!inMenu() || event.isComposing || !(event.target instanceof HTMLButtonElement)) return;
    const target = event.target;
    const branch = branches.find(item => item.trigger === target);
    if (branch && ['ArrowRight', 'Enter', ' '].includes(event.key)) {
      enterBranch(branch);
    } else if (active && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
      const trigger = active.trigger;
      close();
      focusMenuItem(panel, trigger);
    } else {
      const list = active?.popup.contains(target) ? active.back.parentElement! : panel;
      return navigateMenu(event, list, () => items(list));
    }
    event.preventDefault();
    event.stopPropagation();
  });
  return { close, submenuSpace, focusFirst: () => focusMenuItem(panel, items(panel)[0]) };
}
