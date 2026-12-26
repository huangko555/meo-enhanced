/** Places reading controls without changing the image or document layout. */
export function placeImageToolbar(
  image: HTMLElement,
  toolbar: HTMLElement,
  scroller: HTMLElement | null = null,
  topInset = 5
): boolean {
  const root = image.ownerDocument.documentElement;
  const scrollBounds = scroller?.getBoundingClientRect();
  const gutter = scroller?.querySelector(':scope > .cm-gutters');
  // A Live table clips both axes. In a header-only table there may be no
  // space below a small picture even when the rest of the viewport is empty.
  const clip = scroller && image.closest('.meo-md-html-table-wrap')?.getBoundingClientRect();
  const left = Math.max(0, scrollBounds?.left ?? 0, clip?.left ?? 0, gutter?.getBoundingClientRect().right ?? 0);
  const top = Math.max(0, scrollBounds?.top ?? 0, clip?.top ?? 0);
  const right = Math.min(root.clientWidth, clip?.right ?? Infinity, scrollBounds && scroller ? scrollBounds.left + scroller.clientWidth : Infinity);
  const bottom = Math.min(root.clientHeight, clip?.bottom ?? Infinity, scrollBounds && scroller ? scrollBounds.top + scroller.clientHeight : Infinity);
  const picture = image.getBoundingClientRect();
  const imageLeft = Math.max(left, picture.left);
  const imageRight = Math.min(right, picture.right);
  const imageTop = Math.max(top, picture.top);
  const imageBottom = Math.min(bottom, picture.bottom);
  const imageWidth = imageRight - imageLeft;
  const imageHeight = imageBottom - imageTop;
  if (imageWidth <= 0 || imageHeight <= 0) return false;

  toolbar.hidden = false;
  toolbar.style.maxWidth = `${right - left}px`;
  const { width, height } = toolbar.getBoundingClientRect();
  // Live anchors the controls to the image within its native scroller.
  // Preview uses a viewport-fixed toolbar with no offset parent.
  const origin = toolbar.offsetParent?.getBoundingClientRect();
  const alignedRight = Math.max(imageLeft, imageRight - width - 5);
  const center = (imageLeft + imageRight - width) / 2;
  let x = Math.max(left, Math.min(right - width, width <= imageWidth && height <= imageHeight ? alignedRight : center));
  let y = Math.min(imageTop + topInset, imageBottom - height);
  if (width > imageWidth || height > imageHeight) {
    // Meet the image edge so the pointer can cross directly into the toolbar.
    // A Live table's column handle straddles the header edge, including
    // its 4px pointer margin. Keep that target and the image actions disjoint.
    const header = scroller && image.closest('th[data-table-col]');
    const aboveLimit = header ? Math.max(top, header.getBoundingClientRect().top + 9) : top;
    if (imageTop - height >= aboveLimit) y = imageTop - height;
    else if (imageBottom + height <= bottom) y = imageBottom;
    else {
      y = Math.max(top, Math.min(bottom - height, Math.max(aboveLimit, imageTop)));
      if (clip && imageRight + width <= right) x = imageRight;
      else if (clip && imageLeft - width >= left) x = imageLeft - width;
    }
  }
  toolbar.style.left = `${x - (origin?.left ?? 0)}px`;
  toolbar.style.top = `${y - (origin?.top ?? 0)}px`;
  return true;
}
