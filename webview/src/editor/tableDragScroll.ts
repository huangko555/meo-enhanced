// The editor owns vertical scrolling. Only an overflowing table scrolls horizontally.
export function tableDragScroll(table: HTMLTableElement, axis: 'row' | 'column' | 'cells',
  update: (event: PointerEvent) => void) {
  const wrap = table.parentElement!;
  const sticky = wrap.parentElement?.querySelector<HTMLElement>('.meo-md-html-table-sticky-chrome');
  let pointer: PointerEvent | undefined;
  let frame = 0;
  let last = 0;
  function stop() {
    cancelAnimationFrame(frame);
    pointer = undefined;
    frame = last = 0;
  }
  function tick(now: number) {
    frame = 0;
    const view = table.closest<HTMLElement>('.cm-scroller');
    if (!pointer || !view || !table.isConnected) return;
    const bounds = view.getBoundingClientRect();
    const grid = table.getBoundingClientRect();
    const top = sticky?.classList.contains('is-visible') ? sticky.getBoundingClientRect().bottom : bounds.top;
    const elapsed = last ? Math.min(32, now - last) : 16;
    // Accelerate over the last 32px, capped at 900 CSS pixels per second.
    const step = (p: number, start: number, end: number) => {
      const zone = Math.min(32, (end - start) / 3);
      if (zone <= 0) return 0;
      const delta = Math.max(0, p - end + zone) - Math.max(0, start + zone - p);
      return Math.round(Math.max(-1, Math.min(1, delta / zone)) * elapsed * .9);
    };
    let dx = 0;
    if (axis !== 'row' && wrap.scrollWidth > wrap.clientWidth) {
      const rect = wrap.getBoundingClientRect();
      dx = step(pointer.clientX, Math.max(rect.left, bounds.left), Math.min(rect.right, bounds.right));
    }
    const dy = axis === 'column' ? 0 : step(pointer.clientY, top, bounds.bottom);
    const left = wrap.scrollLeft, y = view.scrollTop;
    if (dx) wrap.scrollLeft += dx;
    if ((dy < 0 && grid.top < bounds.top) || (dy > 0 && grid.bottom > bounds.bottom)) {
      view.scrollTop += dy;
    }
    if (y === view.scrollTop && left === wrap.scrollLeft) { last = 0; return; }
    last = now;
    frame = requestAnimationFrame(tick);
    update(pointer);
  }
  return {
    move(event: PointerEvent) {
      pointer = event;
      if (!frame) frame = requestAnimationFrame(tick);
    },
    stop
  };
}
