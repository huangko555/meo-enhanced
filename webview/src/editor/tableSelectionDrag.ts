import type { UiLanguage } from '../application/uiLanguage';

type Point = Pick<PointerEvent, 'clientX' | 'clientY'>;
type Press = Point & { cell?: HTMLTableCellElement };

function placeCount(label: HTMLElement, axis: 'row' | 'column' | 'cells', { clientX: x, clientY: y }: Point,
  width: number, height: number) {
  // Pointer coordinates are the hotspot. The hand extends mostly below and to its right.
  const left = x - width - 18, right = x + 26, above = y - height - 14;
  const maxX = innerWidth - width - 4, maxY = innerHeight - height - 4;
  const side = left >= 4 && (axis === 'row' || right > maxX) ? left : right;
  let px = side, py = axis === 'row' ? y - height / 2 : y + 12;
  if (axis === 'column' && above >= 4) {
    px = x - width / 2;
    py = above;
  } else if (side > maxX) {
    // Neither side fits a narrow window. Clear the entire cursor vertically.
    py = above >= 4 ? above : y + 34;
  } else if (py > maxY && axis !== 'row') {
    py = above;
  }
  label.style.left = Math.max(4, Math.min(maxX, px)) + 'px';
  label.style.top = Math.max(4, Math.min(maxY, py)) + 'px';
}

// Counts follow the captured pointer even outside the handle or the table.
// Their lifetime is the drag itself, including frames driven by edge scrolling.
export function tableSelectionDrag(table: HTMLTableElement, axis: 'row' | 'column' | 'cells',
  update: (event: PointerEvent) => void) {
  const wrap = table.parentElement!;
  const sticky = wrap.parentElement?.querySelector<HTMLElement>('.meo-md-html-table-sticky-chrome');
  let pointer: PointerEvent | undefined;
  let origin: Press | undefined;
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
    placeCount(label, axis, event, width, height);
  }
  function stop() {
    label?.remove();
    label = undefined;
    cancelAnimationFrame(frame);
    pointer = undefined;
    origin = undefined;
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
    const step = (p: number, start: number, end: number, pressed?: number) => {
      const zone = Math.min(32, (end - start) / 3);
      if (zone <= 0) return 0;
      const delta = Math.max(0, p - end + zone) - Math.max(0, start + zone - p);
      // Before crossing a cell or scope, only scroll towards a deliberate drag.
      if (pressed !== undefined && (p - pressed) * Math.sign(delta) < 4) return 0;
      return Math.round(Math.max(-1, Math.min(1, delta / zone)) * elapsed * .9);
    };
    // A text drag in a fully visible cell must not scroll into a different cell.
    // Once scrolling starts, keep going until the next cell reaches the pointer.
    const cell = !last && origin?.cell?.getBoundingClientRect();
    let dx = 0;
    if (axis !== 'row' && wrap.scrollWidth > wrap.clientWidth) {
      const rect = wrap.getBoundingClientRect();
      const start = Math.max(rect.left, bounds.left), end = Math.min(rect.right, bounds.right);
      dx = step(pointer.clientX, start, end, origin?.clientX);
      if (cell && (dx < 0 ? cell.left >= start : cell.right <= end)) dx = 0;
    }
    let dy = axis === 'column' ? 0 : step(pointer.clientY, top, bounds.bottom, origin?.clientY);
    if (cell && (dy < 0 ? cell.top >= top : cell.bottom <= bounds.bottom)) dy = 0;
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
    begin({ clientX, clientY }: Point, cell?: HTMLTableCellElement) {
      origin = { clientX, clientY, cell };
    },
    move(event: PointerEvent, crossed: boolean) {
      pointer = event;
      if (crossed) origin = undefined;
      if (!frame) frame = requestAnimationFrame(tick);
    },
    stop
  };
}
