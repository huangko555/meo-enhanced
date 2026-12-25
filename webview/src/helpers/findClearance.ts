interface SearchSurface {
  getScrollElement?(): HTMLElement | null;
  getActivePreviewMatch?(): HTMLElement | null;
  scrollSearchBy?(top: number): void;
}

/** Keep the panel stationary. Only the part of a hit under it needs clearance. */
export function createFindClearance(panel: HTMLElement, getSurface: () => SearchSurface | undefined) {
  let frame = 0;
  let inset: { scroll: HTMLElement; height: number; surface: SearchSurface } | undefined;

  function move(surface: SearchSurface, scroll: HTMLElement, top: number) {
    if (!top) return;
    if (surface.scrollSearchBy) surface.scrollSearchBy(top);
    else scroll.scrollBy({ top, behavior: 'instant' });
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!inset) return;
    const { scroll, height, surface } = inset;
    inset = undefined;
    const top = Math.max(0, scroll.scrollTop - height);
    scroll.style.removeProperty('--meo-find-inset');
    // Removing the spacer after scrolling past it must not move the reading line.
    if (scroll.isConnected) move(surface, scroll, top - scroll.scrollTop);
  }

  function measure() {
    frame = 0;
    const surface = getSurface();
    const previewMatch = surface?.getActivePreviewMatch?.();
    const scroll = previewMatch?.ownerDocument.documentElement ?? surface?.getScrollElement?.();
    if (inset && inset.scroll !== scroll) clear();
    if (!surface || !scroll || !panel.isConnected) return;
    const overlay = panel.getBoundingClientRect();
    const preview = previewMatch?.ownerDocument.defaultView?.frameElement;
    const viewport = (preview ?? scroll).getBoundingClientRect();
    if (!overlay.width || viewport.right <= overlay.left || viewport.left >= overlay.right
      || viewport.top >= overlay.bottom || viewport.bottom <= overlay.bottom + 8) return;
    const x = preview ? viewport.left : 0;
    const y = preview ? viewport.top : 0;
    const marks = previewMatch ? [previewMatch] : scroll.querySelectorAll('.meo-search-match-active, .meo-search-empty.is-active');
    for (const mark of marks) {
      if (mark.closest('.meo-md-html-table-sticky-table')) continue;
      for (const rect of mark.getClientRects()) {
        if (rect.right + x < overlay.left || rect.left + x > overlay.right
          || rect.bottom + y <= overlay.top || rect.top + y >= overlay.bottom) continue;
        const distance = Math.ceil(overlay.bottom + 8 - (rect.top + y));
        const available = scroll.scrollTop;
        if (available < distance) {
          const height = (inset?.height ?? 0) + distance - available;
          inset = { scroll, height, surface };
          scroll.style.setProperty('--meo-find-inset', `${height}px`);
        }
        move(surface, scroll, Math.max(0, available - distance) - scroll.scrollTop);
        return;
      }
    }
  }

  function schedule() {
    cancelAnimationFrame(frame);
    // Let the normal navigation reveal mount distant lines and table cells first.
    frame = requestAnimationFrame(() => { frame = requestAnimationFrame(measure); });
  }

  return { clear, schedule };
}
