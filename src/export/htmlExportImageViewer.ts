import type { UiLanguage } from '../foundation/uiLanguage';

// Only the active image needs a launcher. Keep both controls outside the article
// so that inline images, links and table cells retain their original geometry.
export const imageViewerCss = `
#meo-export-root img[role=button]{cursor:zoom-in}
.meo-viewer,.meo-img-open{-webkit-user-select:none;user-select:none}
.meo-viewer[open]{display:grid;place-items:center;box-sizing:border-box;position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;overflow:hidden;overscroll-behavior:contain;background:#171717f7;color:white;touch-action:none}
.meo-viewer::backdrop{background:none}
.meo-viewer img{position:absolute;margin:0 0 48px;max-width:none;max-height:none;cursor:grab}
.meo-viewer img:active{cursor:grabbing}
.meo-viewer div,.meo-viewer button,.meo-img-open{display:flex;align-items:center;justify-content:center;color:white;border:0;background:#292929f5;border-radius:6px;font:13px system-ui}
.meo-viewer div{position:absolute;bottom:12px;gap:2px;padding:4px;max-width:94vw;box-shadow:0 1px 8px #0005}
.meo-viewer span{padding:0 4px;white-space:nowrap;font-variant-numeric:tabular-nums}
.meo-viewer button,.meo-img-open{padding:0;width:32px;height:32px;cursor:pointer}
.meo-img-open{position:fixed;z-index:42;box-shadow:0 1px 4px #0004}
.meo-viewer .locate{position:absolute;left:calc(100% + 8px);width:max-content;padding:0 12px;height:40px;box-shadow:inherit}
.meo-viewer button:disabled{opacity:.35;cursor:default}
.meo-viewer button:enabled:hover,.meo-img-open:hover{background:#505050}
.meo-viewer svg,.meo-img-open svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.meo-viewer [hidden],.meo-img-open[hidden]{display:none}
@media(max-width:580px){.meo-viewer .locate{left:auto;right:0;bottom:calc(100% + 6px)}}
@media print{.meo-viewer[open],.meo-img-open{display:none}}
`;

export function buildImageViewerScript(language: UiLanguage) {
  const labels = language === 'zh-CN'
    ? ['全屏查看图片', '上一张', '下一张', '缩小', '放大', '适应窗口', '关闭', '定位原文']
    : ['View image fullscreen', 'Previous image', 'Next image', 'Zoom out', 'Zoom in', 'Fit to window', 'Close', 'Show in document'];
  return `(${mountImageViewer})(${JSON.stringify(labels)})`;
}

/** Serialized into standalone HTML. Use the reader's existing resource, including picture sources. */
function mountImageViewer(labels: string[]) {
  const root = document.getElementById('meo-export-root')!;
  const viewer = document.createElement('dialog');
  const picture = new Image();
  const controls = document.createElement('div');
  const count = document.createElement('span');
  viewer.className = 'meo-viewer';
  viewer.setAttribute('aria-label', labels[0]);
  picture.draggable = false;
  count.setAttribute('aria-live', 'polite');
  viewer.append(picture, controls);
  let images: HTMLImageElement[] = [];
  let source: HTMLImageElement, candidate: HTMLImageElement, index = 0;
  let zoom = 1, x = 0, y = 0, overflow = '', scroll = 0;
  let drag: { id: number; x: number; y: number } | undefined;

  const draw = () => {
    // Keep a draggable portion on screen even after zooming out while panned.
    const limit = (offset: number, size: number) => Math.max(-size, Math.min(size, offset));
    x = limit(x, (viewer.clientWidth + picture.width * zoom) / 2 - 32);
    y = limit(y, (viewer.clientHeight + picture.height * zoom) / 2 - 56);
    picture.style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
  };
  const fit = () => {
    const { naturalWidth: w, naturalHeight: h } = images[index];
    const scale = Math.min((viewer.clientWidth - 24) / w, (viewer.clientHeight - 72) / h);
    picture.width = Math.max(1, w * scale);
    picture.height = Math.max(1, h * scale);
    x = y = 0;
    zoom = 1;
    draw();
  };
  const change = (factor: number, event?: WheelEvent) => {
    const next = Math.max(.25, Math.min(32, zoom * factor));
    const rect = picture.getBoundingClientRect();
    x += ((event?.clientX ?? viewer.clientWidth / 2) - rect.left - rect.width / 2) * (1 - next / zoom);
    y += ((event?.clientY ?? viewer.clientHeight / 2 - 24) - rect.top - rect.height / 2) * (1 - next / zoom);
    zoom = next;
    draw();
  };
  const show = (i: number) => {
    const image = images[i];
    if (!image) return;
    index = i;
    drag = undefined;
    picture.src = image.currentSrc || image.src;
    picture.alt = image.alt;
    fit();
    previous.disabled = i === 0;
    next.disabled = i === images.length - 1;
    count.textContent = `${i + 1} / ${images.length}`;
    previous.hidden = next.hidden = count.hidden = images.length === 1;
    locate.hidden = image === source;
  };
  const open = (image: HTMLImageElement) => {
    images = Array.from(root.querySelectorAll('img')).filter(item => item.naturalWidth && item.getClientRects().length);
    const start = images.indexOf(image);
    if (start < 0) return;
    source = image;
    launcher.hidden = true;
    scroll = window.scrollY;
    overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    viewer.showModal();
    show(start);
  };
  const button = (label: string, path: string, run: () => void) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = label;
    el.setAttribute('aria-label', label);
    if (path) el.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
    else el.textContent = label;
    el.onclick = run;
    controls.append(el);
    return el;
  };
  const launcher = button(labels[0], 'M15 3h6v6M21 3l-7 7M9 21H3v-6m0 6 7-7', () => open(candidate));
  launcher.className = 'meo-img-open';
  launcher.hidden = true;
  document.body.append(launcher, viewer);
  const previous = button(labels[1], 'm15 6-6 6 6 6', () => show(index - 1));
  controls.append(count);
  const next = button(labels[2], 'm9 6 6 6-6 6', () => show(index + 1));
  button(labels[3], 'M5 12h14', () => change(.8));
  button(labels[4], 'M5 12h14M12 5v14', () => change(1.25));
  button(labels[5], 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5', fit);
  button(labels[6], 'M6 6l12 12M18 6 6 18', () => viewer.close()).autofocus = true;
  const locate = button(labels[7], '', () => viewer.close('locate'));
  locate.className = 'locate';

  const hide = () => { launcher.hidden = true; };
  const offer = (event: PointerEvent) => {
    const image = event.target as Element;
    if (launcher.contains(image)) return;
    if (!(image instanceof HTMLImageElement && root.contains(image) && image.naturalWidth)) { hide(); return; }
    candidate = image;
    const rect = image.getBoundingClientRect();
    const small = rect.width < 56 || rect.height < 44;
    const left = small ? rect.right - 1 : rect.right - 36;
    const top = small ? rect.top + rect.height / 2 - 16 : rect.top + 4;
    launcher.style.left = Math.max(0, Math.min(innerWidth - 36, left)) + 'px';
    launcher.style.top = Math.max(0, Math.min(innerHeight - 36, top)) + 'px';
    launcher.hidden = false;
  };
  document.addEventListener('pointerover', offer);
  root.addEventListener('pointermove', event => {
    if (launcher.hidden && event.target instanceof HTMLImageElement) offer(event);
  });
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', () => { hide(); if (viewer.open) fit(); });
  for (const img of Array.from(root.querySelectorAll('img'))) {
    if (!img.closest('a,button')) {
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
    }
  }
  const activate = (event: MouseEvent | KeyboardEvent) => {
    const target = event.target;
    if (target instanceof HTMLImageElement && !target.closest('a,button') && target.naturalWidth) {
      event.preventDefault();
      open(target);
    }
  };
  root.addEventListener('click', activate);
  root.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') activate(event);
  });
  // The browser can drop focus when the previous/next button becomes disabled.
  document.addEventListener('keydown', event => {
    if (!viewer.open || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(index + (event.key === 'ArrowLeft' ? -1 : 1));
    }
  });
  viewer.onwheel = event => {
    event.preventDefault();
    if (event.deltaY) change(event.deltaY > 0 ? 1 / 1.1 : 1.1, event);
  };
  picture.onpointerdown = event => {
    if (event.button !== 0) return;
    picture.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX - x, y: event.clientY - y };
  };
  picture.onpointermove = event => {
    if (drag?.id !== event.pointerId) return;
    x = event.clientX - drag.x;
    y = event.clientY - drag.y;
    draw();
  };
  picture.onlostpointercapture = () => { drag = undefined; };
  viewer.onclick = event => { if (event.target === viewer) viewer.close(); };
  viewer.onclose = () => {
    document.documentElement.style.overflow = overflow;
    picture.removeAttribute('src');
    const locate = viewer.returnValue === 'locate';
    const target = locate ? images[index] : source;
    (target.closest('a') ?? target).focus({ preventScroll: true });
    if (locate) target.scrollIntoView({ block: 'center', inline: 'nearest' });
    else window.scrollTo({ top: scroll, behavior: 'instant' });
    viewer.returnValue = '';
    images = [];
  };
}
