/** Only UI lists opt in. Keep scrolling, keyboard navigation and wheel input on
 * the original viewport. The generated rail never becomes an option or tab stop. */
export function overlayScrollbar(view: HTMLElement): void {
  view.classList.add('meo-overlay-scroll');
  const forced = matchMedia('(forced-colors: active)');
  let track = 0, range = 0, length = 0, top = 0;
  let drag: { id: number; y: number; scroll: number } | undefined;
  const paint = () => {
    if (!range) return;
    top = (track - length) * view.scrollTop / range;
    view.style.setProperty('--thumb-top', top + 'px');
  };
  const measure = () => {
    const height = view.clientHeight;
    if (!height) return;
    range = Math.max(0, view.scrollHeight - height);
    view.toggleAttribute('data-scrollable', range > 0);
    if (!range) return;
    const style = getComputedStyle(view);
    track = Math.max(0, height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
    length = Math.min(track, Math.max(28, track * height / view.scrollHeight));
    view.style.setProperty('--rail-inset', style.paddingRight);
    view.style.setProperty('--rail-gap', style.flexDirection === 'column' && style.rowGap !== 'normal' ? style.rowGap : '0px');
    view.style.setProperty('--rail', track + 'px');
    view.style.setProperty('--thumb-length', length + 'px');
    paint();
  };
  new ResizeObserver(measure).observe(view);
  // Filtering a long list can change its scroll range without resizing the viewport.
  new MutationObserver(measure).observe(view, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  view.addEventListener('scroll', paint, { passive: true });
  const onRail = (event: PointerEvent) => range > 0 && event.target === view
    && event.pointerType === 'mouse' && !forced.matches
    && event.clientX >= view.getBoundingClientRect().right - 10;
  view.addEventListener('pointermove', event => {
    if (drag && event.pointerId === drag.id) {
      view.scrollTop = drag.scroll + (event.clientY - drag.y) * range / Math.max(1, track - length);
    } else {
      view.toggleAttribute('data-rail-hover', onRail(event));
    }
  });
  view.addEventListener('pointerleave', () => view.removeAttribute('data-rail-hover'));
  view.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !onRail(event)) return;
    event.preventDefault();
    event.stopPropagation();
    const y = event.clientY - view.getBoundingClientRect().top - view.clientTop - parseFloat(getComputedStyle(view).paddingTop);
    if (y < top || y > top + length) {
      view.scrollTop += y < top ? -view.clientHeight : view.clientHeight;
      return;
    }
    drag = { id: event.pointerId, y: event.clientY, scroll: view.scrollTop };
    view.setPointerCapture(event.pointerId);
    view.setAttribute('data-rail-drag', '');
  });
  view.addEventListener('lostpointercapture', event => {
    if (event.pointerId !== drag?.id) return;
    drag = undefined;
    view.removeAttribute('data-rail-drag');
  });
}
