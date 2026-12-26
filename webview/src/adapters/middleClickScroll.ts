/** Chromium can keep scrolling after middle-button release, without wheel
 * events. Only movement of the original scroll surface counts as reading. */
export class MiddleClickScroll {
  private gesture: { scroll: Element; top: number; events: AbortController } | null = null;

  start(event: PointerEvent, scroll: Element | null): void {
    this.cancel();
    if (!scroll || !event.isTrusted || event.button !== 1 || event.pointerType !== 'mouse') return;
    const owner = scroll.ownerDocument;
    const events = new AbortController();
    const gesture = { scroll, top: scroll.scrollTop, events };
    this.gesture = gesture;
    const options = { capture: true, passive: true, signal: events.signal };
    const end = () => this.cancel();
    // A link receives auxclick instead of entering autoscroll. Chromium may
    // consume the keydown or pointerdown that exits a locked gesture.
    for (const type of ['auxclick', 'pointerdown', 'pointercancel', 'keydown', 'keyup', 'wheel']) {
      owner.addEventListener(type, end, options);
    }
    owner.defaultView?.addEventListener('blur', end, options);
    // Windows Chromium also places a caret at the origin in contenteditable.
    // Cancel only that selection. Cancelling mousedown stops autoscroll too.
    const keepSelection = (start: Event) => start.preventDefault();
    if (owner.defaultView?.navigator.platform.startsWith('Win')) {
      scroll.addEventListener('selectstart', keepSelection, { capture: true, once: true, signal: events.signal });
    }
    const initialTop = gesture.top;
    owner.addEventListener('pointerup', up => {
      scroll.removeEventListener('selectstart', keepSelection, true);
      if (up.button !== 1 || gesture.top !== initialTop) end();
    }, options);
  }

  direction(): -1 | 0 | 1 {
    const gesture = this.gesture;
    if (!gesture) return 0;
    const top = gesture.scroll.scrollTop, delta = top - gesture.top;
    gesture.top = top;
    return delta < 0 ? -1 : delta > 0 ? 1 : 0;
  }

  cancel(): void {
    this.gesture?.events.abort();
    this.gesture = null;
  }
}
