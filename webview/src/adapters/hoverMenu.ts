/** Track only an open flyout. The caller still owns activation, focus and dismissal. */
export function trackHoverMenu(trigger: HTMLElement, panel: HTMLElement, peers: HTMLElement,
  close: () => void, options: { side?: boolean; keyboard?: () => boolean } = {}) {
  const events = new AbortController();
  const listener = { signal: events.signal };
  const view = trigger.ownerDocument.defaultView!;
  let timer: number | undefined;
  const cancel = () => { view.clearTimeout(timer); timer = undefined; };
  const inside = (target: EventTarget | null) => target instanceof Node && (trigger.contains(target) || panel.contains(target));
  const keyboard = () => options.keyboard?.() || trigger.matches(':focus-visible') || !!panel.querySelector(':focus-visible');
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

  // Only bridge the triangle from the last pointer position to the facing edge.
  // A vertical move can still hit the neighbouring command immediately.
  const clearBridge = () => panel.style.removeProperty('--submenu-reach');
  if (options.side) {
    let bounds: DOMRect | undefined;
    trigger.addEventListener('pointerenter', () => { bounds = undefined; }, listener);
    trigger.addEventListener('pointermove', event => {
      if (event.buttons || event.pointerType === 'touch') return;
      const rect = bounds ??= panel.getBoundingClientRect();
      const right = event.clientX < rect.left;
      const reach = (right ? rect.left - event.clientX : event.clientX - rect.right) - 1;
      panel.style.setProperty('--submenu-reach', Math.max(0, reach) + 'px');
      panel.style.setProperty('--submenu-tip', (event.clientY - rect.top) + 'px');
      panel.classList.toggle('opens-left', !right);
    }, listener);
    panel.addEventListener('pointerover', event => {
      if (event.target !== panel) clearBridge();
    }, listener);
  }
  return () => { cancel(); events.abort(); clearBridge(); };
}
