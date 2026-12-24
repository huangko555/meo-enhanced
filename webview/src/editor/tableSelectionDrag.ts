import type { UiLanguage } from '../application/uiLanguage';

function place(point: number, size: number, limit: number, align: 'before' | 'after' | 'center') {
  const gap = 12, margin = 4;
  const before = point - size - gap;
  const after = point + gap;
  const flip = after + size > limit - margin || (align === 'before' && before >= margin);
  const position = align === 'center' ? point - size / 2 : flip ? before : after;
  return Math.max(margin, Math.min(limit - size - margin, position)) + 'px';
}

// Counts follow the captured pointer even outside the handle or the table.
// Their lifetime is the drag itself, including frames driven by edge scrolling.
export function tableSelectionDrag(table: HTMLTableElement, axis: 'row' | 'column' | 'cells',
  update: (event: PointerEvent) => void) {
  const wrap = table.parentElement!;
  const sticky = wrap.parentElement?.querySelector<HTMLElement>('.meo-md-html-table-sticky-chrome');
  let pointer: PointerEvent | undefined;
  let frame = 0;
  let last = 0;
  let label: HTMLElement | undefined;
  let width = 0, height = 0;
  function showCount(event: PointerEvent, language: UiLanguage, count: number, columns?: number) {
    if (!label) {
      label = document.createElement('span');
      label.className = 'meo-tooltip meo-tooltip--window is-visible meo-table-drag-count';
      document.body.append(label);
    }
    const unit = (n: number, row: boolean) => language === 'zh-CN'
      ? n + (row ? ' 行' : ' 列')
      : n + (row ? ' row' : ' column') + (n === 1 ? '' : 's');
    const text = unit(count, axis !== 'column') + (columns === undefined ? '' : ' × ' + unit(columns, false));
    if (label.textContent !== text) {
      label.textContent = text;
      width = label.offsetWidth;
      height = label.offsetHeight;
    }
    const { clientX: x, clientY: y } = event;
    label.style.left = place(x, width, innerWidth, axis === 'column' ? 'center' : axis === 'row' ? 'before' : 'after');
    label.style.top = place(y, height, innerHeight, axis === 'row' ? 'center' : axis === 'column' ? 'before' : 'after');
  }
  function stop() {
    label?.remove();
    label = undefined;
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
    showCount,
    move(event: PointerEvent) {
      pointer = event;
      if (!frame) frame = requestAnimationFrame(tick);
    },
    stop
  };
}
