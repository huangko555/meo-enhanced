/** Track only an open flyout. The caller still owns activation, focus and dismissal. */
export function trackHoverMenu(trigger: HTMLElement, panel: HTMLElement, peers: HTMLElement,
  close: () => void, options: { side?: boolean; keyboard?: () => boolean } = {}) {
  const events = new AbortController();
  const listener = { signal: events.signal };
  const view = trigger.ownerDocument.defaultView!;
  let timer: number | undefined;
  const cancel = () => { view.clearTimeout(timer); timer = undefined; };
  const inside = (target: EventTarget | null) => target instanceof Node && (trigger.contains(target) || panel.contains(target));
  // Chromium can keep :focus-visible after Escape returns focus to a trigger
  // and the user clicks that same button. Honor the new pointer interaction.
  let pointerTrigger = trigger.matches(':hover');
  trigger.addEventListener('pointerdown', () => { pointerTrigger = true; }, listener);
  trigger.addEventListener('keydown', () => { pointerTrigger = false; }, listener);
  trigger.addEventListener('focusin', () => { pointerTrigger = false; }, listener);
  const keyboard = () => options.keyboard?.() || (!pointerTrigger && trigger.matches(':focus-visible')) || !!panel.querySelector(':focus-visible');
  const scheduleClose = () => {
    if (timer !== undefined) return;
    timer = view.setTimeout(() => {
      timer = undefined;
      if (!keyboard() && !trigger.matches(':hover') && !panel.matches(':hover')) close();
    }, 200);
  };
  const leave = (event: PointerEvent | FocusEvent) => {
    if (inside(event.relatedTarget)) return;
    if (event.type === 'focusout' && (trigger.matches(':hover') || panel.matches(':hover'))) return;
    scheduleClose();
  };
  for (const element of [trigger, panel]) {
    element.addEventListener('pointerenter', cancel, listener);
    element.addEventListener('pointerleave', leave, listener);
    element.addEventListener('focusin', cancel, listener);
    element.addEventListener('focusout', leave, listener);
  }
  // After a DOM replacement Chromium may report only the new pointer target.
  // Further transitions outside the menu must not restart the grace period.
  trigger.ownerDocument.addEventListener('pointerover', event => {
    if (event.buttons || event.pointerType === 'touch' || inside(event.target) || keyboard()) return;
    if (event.target instanceof Element && peers.contains(event.target) &&
        event.target.closest('button, input, [role=menuitem]')) close();
    else scheduleClose();
  }, { ...listener, capture: true });

  const clearBridge = () => panel.style.removeProperty('--submenu-reach');
  if (options.side) {
    let bounds: { panel: DOMRect; row: DOMRect } | undefined;
    trigger.addEventListener('pointerenter', () => { bounds = undefined; }, listener);
    trigger.addEventListener('pointermove', event => {
      if (event.buttons || event.pointerType === 'touch') return;
      const { panel: rect, row } = bounds ??= { panel: panel.getBoundingClientRect(), row: trigger.getBoundingClientRect() };
      const right = event.clientX < rect.left;
      const reach = (right ? rect.left - event.clientX : event.clientX - rect.right) - 1;
      panel.style.setProperty('--submenu-reach', Math.max(0, reach) + 'px');
      // Keep only the portions of the diagonal corridor above and below the row.
      // Its transparent surface must never take hover or clicks from the trigger.
      const top = Math.max(0, row.top - rect.top);
      const bottom = Math.min(rect.height, row.bottom - rect.top);
      const upper = top > 0 ? (event.clientY - row.top) / (event.clientY - rect.top) : 1;
      const lower = bottom < rect.height ? (row.bottom - event.clientY) / (rect.bottom - event.clientY) : 1;
      panel.style.setProperty('--submenu-clip', `polygon(100% 0, ${upper * 100}% ${top}px, 100% ${top}px,
        100% ${bottom}px, ${lower * 100}% ${bottom}px, 100% 100%)`);
      panel.classList.toggle('opens-left', !right);
    }, listener);
    panel.addEventListener('pointerover', event => {
      if (event.target !== panel) clearBridge();
    }, listener);
  }
  return () => { cancel(); events.abort(); clearBridge(); };
}
