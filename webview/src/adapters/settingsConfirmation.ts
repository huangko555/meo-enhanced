import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { settingsText } from '../application/settingsCatalog';

/** Keep confirmations inside the settings dialog, but outside its scrolling rows. */
export function bindSettingsConfirmation(anchor: HTMLButtonElement, options: {
  id: string;
  language: UiLanguage;
  message(): string;
  confirmLabel: string;
  needsConfirmation?(): boolean;
  emphasis?: 'primary' | 'danger';
  run(): void;
}) {
  let dismiss: ((restoreFocus?: boolean) => void) | undefined;
  anchor.setAttribute('aria-haspopup', 'dialog');
  anchor.setAttribute('aria-expanded', 'false');
  const toggle = () => {
    if (dismiss) { dismiss(true); return; }
    if (options.needsConfirmation && !options.needsConfirmation()) { options.run(); return; }
    const owner = anchor.closest('dialog') ?? document.body;
    const popover = document.createElement('div');
    popover.className = 'settings-confirm-popover';
    popover.id = options.id;
    popover.setAttribute('role', 'dialog');
    const title = document.createElement('p');
    title.id = options.id + '-title';
    title.textContent = options.message();
    popover.setAttribute('aria-labelledby', title.id);
    const actions = document.createElement('div');
    actions.className = 'settings-actions';
    const cancel = document.createElement('button');
    const confirm = document.createElement('button');
    cancel.type = confirm.type = 'button';
    cancel.className = confirm.className = 'settings-button';
    cancel.textContent = settingsText(options.language, '取消', 'Cancel');
    confirm.textContent = options.confirmLabel;
    confirm.dataset.emphasis = options.emphasis ?? 'danger';
    actions.append(cancel, confirm);
    popover.append(title, actions);
    owner.append(popover);
    const bounds = owner === document.body ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : owner.getBoundingClientRect();
    popover.style.maxWidth = `${Math.max(0, bounds.right - bounds.left - 16)}px`;
    const target = anchor.getBoundingClientRect();
    const size = popover.getBoundingClientRect();
    const below = target.bottom + 6;
    const top = below + size.height <= bounds.bottom - 8 ? below : target.top - size.height - 6;
    popover.style.left = `${Math.max(bounds.left + 8, Math.min(target.right - size.width, bounds.right - size.width - 8))}px`;
    popover.style.top = `${Math.max(bounds.top + 8, top)}px`;

    const events = new AbortController();
    const { signal } = events;
    const close = (restoreFocus = false) => {
      events.abort();
      popover.remove();
      dismiss = undefined;
      anchor.setAttribute('aria-expanded', 'false');
      anchor.removeAttribute('aria-controls');
      if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    };
    dismiss = close;
    anchor.setAttribute('aria-expanded', 'true');
    anchor.setAttribute('aria-controls', popover.id);
    cancel.addEventListener('click', () => close(true), { signal });
    confirm.addEventListener('click', () => { close(true); options.run(); }, { signal });
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !popover.contains(event.target) && !anchor.contains(event.target)) close();
    };
    document.addEventListener('pointerdown', dismissOutside, { capture: true, signal });
    document.addEventListener('focusin', dismissOutside, { signal });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    }, { capture: true, signal });
    window.addEventListener('scroll', () => close(), { capture: true, signal });
    window.addEventListener('resize', () => close(), { signal });
    window.addEventListener('blur', () => close(), { signal });
    owner.addEventListener('close', () => close(), { signal });
    cancel.focus({ preventScroll: true });
  };
  anchor.addEventListener('click', toggle);
  return () => { dismiss?.(); anchor.removeEventListener('click', toggle); };
}
