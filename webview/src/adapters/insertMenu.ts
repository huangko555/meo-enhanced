import { ChevronRight, createElement } from 'lucide';

type Branch = { trigger: HTMLButtonElement; popup: HTMLElement; back?: HTMLButtonElement };

/** Use the existing heading and table pickers both on the toolbar and inside its overflow. */
export function bindInsertMenu(panel: HTMLElement, branches: Branch[]) {
  let active: Branch | undefined;
  let left = 0, top = 0;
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
    active.trigger.removeAttribute('aria-expanded');
    active.popup.classList.remove('is-open');
    panel.classList.remove('is-drilled-in');
    active = undefined;
  };
  const open = (branch: Branch, hover = false) => {
    if (!inMenu() || active === branch) return;
    close();
    const { trigger, popup } = branch;
    const menu = panel.getBoundingClientRect();
    const replace = !!branch.back && menu.right + popup.offsetWidth > innerWidth - 8;
    if (replace && hover) return;
    active = branch;
    panel.classList.toggle('is-drilled-in', replace);
    const row = trigger.getBoundingClientRect();
    left = replace ? Math.max(8, Math.min(menu.left, innerWidth - popup.offsetWidth - 8)) : menu.right;
    const list = popup.firstElementChild!;
    const inset = list.clientTop + parseFloat(getComputedStyle(list).paddingTop);
    top = Math.max(6, Math.min(replace ? menu.top : row.top - inset, innerHeight - popup.offsetHeight - 6));
    popup.style.setProperty('--submenu-left', left + 'px');
    popup.style.setProperty('--submenu-top', top + 'px');
    popup.style.removeProperty('--submenu-reach');
    popup.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
  };
  for (const branch of branches) {
    const { trigger, popup, back } = branch;
    back?.addEventListener('click', event => {
      event.stopPropagation();
      close();
      trigger.focus({ preventScroll: true });
    });
    const arrow = createElement(ChevronRight, { width: 14, height: 14, 'aria-hidden': 'true' });
    arrow.classList.add('insert-branch-icon');
    trigger.append(arrow);
    trigger.setAttribute('aria-haspopup', 'true');
    popup.id = 'insert-' + trigger.dataset.action;
    trigger.setAttribute('aria-controls', popup.id);
    // Bridge only the triangle between the pointer and the open submenu.
    // Moving vertically out of the trigger closes it in the same event.
    const bridge = (event: PointerEvent) => {
      if (active !== branch || panel.classList.contains('is-drilled-in')) return;
      popup.style.setProperty('--submenu-reach', Math.max(0, left - event.clientX - 1) + 'px');
      popup.style.setProperty('--submenu-tip', (event.clientY - top) + 'px');
    };
    trigger.addEventListener('pointermove', bridge);
    trigger.addEventListener('pointerenter', event => {
      open(branch, true);
      bridge(event);
    });
    trigger.addEventListener('click', () => open(branch));
    popup.firstElementChild?.addEventListener('pointerenter', () => popup.style.removeProperty('--submenu-reach'));
    trigger.parentElement!.addEventListener('pointerleave', () => {
      if (active === branch && !panel.classList.contains('is-drilled-in') && !popup.contains(document.activeElement)) close();
    });
  }
  panel.addEventListener('scroll', close);
  panel.addEventListener('focusin', event => {
    if (active && !active.trigger.parentElement?.contains(event.target as Node)) close();
  });
  panel.addEventListener('keydown', event => {
    if (!inMenu() || !(event.target instanceof HTMLButtonElement)) return;
    const target = event.target;
    const branch = branches.find(item => item.trigger === target);
    if (branch && ['ArrowRight', 'Enter', ' '].includes(event.key)) {
      open(branch);
      items(branch.popup).find(item => item !== branch.back)?.focus({ preventScroll: true });
    } else if (active && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
      const trigger = active.trigger;
      close();
      trigger.focus({ preventScroll: true });
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      const choices = items(active?.popup.contains(target) ? active.popup : panel);
      const delta = event.key === 'ArrowUp' ? -1 : 1;
      choices[(choices.indexOf(target) + delta + choices.length) % choices.length]?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  return { close, submenuSpace, focusFirst: () => items(panel)[0]?.focus() };
}
