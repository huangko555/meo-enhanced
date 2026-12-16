// Include the small gap after the arrow and roughly one character of the
// first line. Keep the entire text selectable by leaving hit testing alone.
const revealPastArrow = 20;

export function bindHeadingFoldHover(root: HTMLElement, signal: AbortSignal,
  arrowFor: (target: Element) => HTMLElement | null) {
  let candidate: HTMLElement | null = null;
  let bounds: DOMRect | undefined;
  let shown: HTMLElement | null = null;
  function show(next: HTMLElement | null) {
    if (shown === next) return;
    shown?.classList.remove('is-hovered');
    next?.classList.add('is-hovered');
    shown = next;
  }
  function near(event: MouseEvent) {
    return bounds && event.clientX >= bounds.left && event.clientX <= bounds.right + revealPastArrow
      && event.clientY >= bounds.top && event.clientY < bounds.bottom;
  }
  // Resolve the gutter marker and measure on entry only. Within a heading,
  // moving between characters needs no document lookup or layout read.
  root.addEventListener('mouseover', event => {
    const target = event.target as Element;
    const arrow = target.closest<HTMLElement>('.meo-section-arrow') ?? arrowFor(target);
    if (!arrow && near(event) && candidate?.isConnected) {
      // The pointer may have crossed the gap, or the page scrolled beneath it.
      bounds = candidate.getBoundingClientRect();
      if (near(event)) return;
    }
    candidate = arrow;
    bounds = arrow?.getBoundingClientRect();
    show(near(event) ? arrow : null);
  }, { signal });
  root.addEventListener('mousemove', event => {
    if (candidate) show(near(event) ? candidate : null);
  }, { signal });
  root.addEventListener('mouseleave', () => {
    candidate = null;
    bounds = undefined;
    show(null);
  }, { signal });
}
