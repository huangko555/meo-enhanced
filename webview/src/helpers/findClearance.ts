interface SearchSurface {
  getScrollElement?(): HTMLElement | null;
  getActivePreviewMatch?(): HTMLElement | null;
  scrollSearchBy?(top: number): void;
}

/** Keep the panel stationary. Only the part of a hit under it needs clearance. */
export function createFindClearance(panel: HTMLElement, getSurface: () => SearchSurface | undefined) {
  let frame = 0;
  let inset: { scroll: HTMLElement; height: number; surface: SearchSurface } | undefined;
  let observed: Element | undefined;
  const resize = new ResizeObserver(() => { if (observed) measure(); });

  function move(surface: SearchSurface, scroll: HTMLElement, top: number) {
    if (!top) return;
    if (surface.scrollSearchBy) surface.scrollSearchBy(top);
    else scroll.scrollBy({ top, behavior: 'instant' });
  }

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    resize.disconnect();
    observed = undefined;
    removeInset();
  }

  function removeInset() {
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
    if (inset && inset.scroll !== scroll) removeInset();
    if (!surface || !scroll || !panel.isConnected) return clear();
    const overlay = panel.getBoundingClientRect();
    if (!overlay.width) return clear();
    const preview = previewMatch?.ownerDocument.defaultView?.frameElement;
    const target = preview ?? scroll;
    if (observed !== target) {
      // Window resize can precede the pane's own layout. Its border box
      // changes before paint and does not depend on the inset we write.
      resize.disconnect();
      observed = target;
      resize.observe(target, { box: 'border-box' });
      resize.observe(panel, { box: 'border-box' });
    }
    const viewport = target.getBoundingClientRect();
    if (viewport.right <= overlay.left || viewport.left >= overlay.right
      || viewport.top >= overlay.bottom || viewport.bottom <= overlay.bottom + 8) return removeInset();
    const x = preview ? viewport.left : 0;
    const y = preview ? viewport.top : 0;
    const marks = previewMatch ? [previewMatch] : scroll.querySelectorAll('.meo-search-match-active, .meo-search-empty.is-active');
    // Project the hit into the layout *without* our previous inset, accounting
    // for the part already scrolled past. Measuring the padded rectangle alone
    // would alternate between adding and removing the same space on resize.
    const height = inset?.height ?? 0;
    const available = Math.max(0, scroll.scrollTop - height);
    const offset = y - Math.max(0, height - scroll.scrollTop);
    for (const mark of marks) {
      if (mark.closest('.meo-md-html-table-sticky-table')) continue;
      for (const rect of mark.getClientRects()) {
        if (rect.right + x < overlay.left || rect.left + x > overlay.right
          || rect.bottom + offset <= overlay.top || rect.top + offset >= overlay.bottom) continue;
        const distance = Math.ceil(overlay.bottom + 8 - (rect.top + offset));
        const next = Math.max(0, distance - available);
        if (height !== next) {
          if (next) scroll.style.setProperty('--meo-find-inset', `${next}px`);
          else scroll.style.removeProperty('--meo-find-inset');
          inset = next ? { scroll, height: next, surface } : undefined;
        }
        move(surface, scroll, Math.max(0, available - distance) - scroll.scrollTop);
        return;
      }
    }
    removeInset();
  }

  function schedule() {
    cancelAnimationFrame(frame);
    // Navigation schedules its reveal first. Resolve panel clearance in the
    // same paint, including asynchronous Preview results as they arrive.
    frame = requestAnimationFrame(measure);
  }

  return { clear, schedule };
}
