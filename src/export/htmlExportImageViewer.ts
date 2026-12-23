import type { UiLanguage } from '../foundation/uiLanguage';
import { prepareImageCounter, viewerIconSize, visualIcons } from '../shared/visualControls';

const launcherSize = 24;

// Only the active image needs a launcher. Keep both controls outside the article
// so that inline images, links and table cells retain their original geometry.
export const imageViewerCss = `
#meo-export-root img[role=button]{cursor:zoom-in}
.meo-viewer,.meo-img-open{-webkit-user-select:none;user-select:none}
.meo-viewer[open]{display:grid;place-items:center;box-sizing:border-box;position:fixed;inset:0;margin:0;width:100%;height:100%;max-width:none;max-height:none;padding:0;border:0;overflow:hidden;overscroll-behavior:contain;background:#171717f7;color:white;touch-action:none}
.meo-viewer::backdrop{background:none}
.meo-viewer img{position:absolute;margin:0 0 48px;max-width:none;max-height:none;cursor:grab}
.meo-viewer img:active{cursor:grabbing}
.meo-viewer div,.meo-viewer button,.meo-img-open{display:flex;align-items:center;justify-content:center;color:white;border:0;background:transparent;border-radius:6px;font:13px system-ui}
.meo-viewer div,.meo-viewer .locate{background:#303030}
.meo-viewer div{position:absolute;bottom:12px;gap:2px;padding:4px;max-width:94vw;box-shadow:0 1px 8px #0005}
.meo-viewer div>span{padding:0 4px;white-space:nowrap;font-variant-numeric:tabular-nums}
.meo-viewer button,.meo-img-open{padding:0;cursor:pointer}
.meo-viewer button{width:32px;height:32px}
.meo-img-open{position:fixed;z-index:42;width:${launcherSize}px;height:${launcherSize}px;border-radius:4px;background:#292929f5;box-shadow:0 1px 4px #0004}
.meo-viewer .locate{position:absolute;left:calc(100% + 8px);width:max-content;padding:0 12px;height:40px;box-shadow:inherit}
.meo-viewer button:disabled{opacity:.35;cursor:default}
.meo-viewer button:enabled:hover,.meo-img-open:hover{background:#505050}
.meo-viewer svg,.meo-img-open svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.meo-viewer svg{width:${viewerIconSize}px;height:${viewerIconSize}px}
.meo-img-open svg{width:15px;height:15px}
.meo-viewer [hidden],.meo-img-open[hidden]{display:none}
@media(max-width:580px){.meo-viewer .locate{left:auto;right:0;bottom:calc(100% + 6px)}}
@media print{.meo-viewer[open],.meo-img-open{display:none}}
`;

export function buildImageViewerScript(language: UiLanguage) {
  const labels = language === 'zh-CN'
    ? ['全屏查看图片', '上一张', '下一张', '缩小', '放大', '适应窗口', '关闭', '定位原文']
    : ['View image fullscreen', 'Previous image', 'Next image', 'Zoom out', 'Zoom in', 'Fit to window', 'Close', 'Show in document'];
  return `/*
Feather icons distributed with Lucide (MIT)
Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
(${mountImageViewer})(${JSON.stringify(labels)},${JSON.stringify(visualIcons)},${prepareImageCounter},${launcherSize})`;
}

/** Serialized into standalone HTML. Use the reader's existing resource, including picture sources. */
function mountImageViewer(labels: string[], icons: typeof visualIcons, prepareCounter: typeof prepareImageCounter, size: number) {
  const root = document.getElementById('meo-export-root')!;
  const viewer = document.createElement('dialog');
  const picture = new Image();
  const controls = document.createElement('div');
  const count = document.createElement('span');
  viewer.className = 'meo-viewer';
  viewer.setAttribute('aria-label', labels[0]);
  picture.draggable = false;
  let current: HTMLElement;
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
    current.textContent = String(i + 1);
    locate.hidden = image === source;
  };
  const open = (image: HTMLImageElement) => {
    images = Array.from(root.querySelectorAll('img')).filter(item => item.naturalWidth && item.getClientRects().length);
    const start = images.indexOf(image);
    if (start < 0) return;
    source = image;
    current = prepareCounter(count, images.length);
    previous.hidden = next.hidden = count.hidden = images.length === 1;
    launcher.hidden = true;
    scroll = window.scrollY;
    overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    viewer.showModal();
    show(start);
  };
  const button = (label: string, icon: keyof typeof icons | null, run: () => void) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.title = label;
    el.setAttribute('aria-label', label);
    if (icon) {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('viewBox', '0 0 24 24');
      for (const [tag, attrs] of icons[icon]) {
        const child = document.createElementNS(ns, tag);
        for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, String(value));
        svg.append(child);
      }
      el.append(svg);
    } else el.textContent = label;
    el.onclick = run;
    controls.append(el);
    return el;
  };
  const launcher = button(labels[0], 'fullscreen', () => open(candidate));
  launcher.className = 'meo-img-open';
  launcher.hidden = true;
  document.body.append(launcher, viewer);
  const previous = button(labels[1], 'previous', () => show(index - 1));
  controls.append(count);
  const next = button(labels[2], 'next', () => show(index + 1));
  button(labels[3], 'zoom-out', () => change(.8));
  button(labels[4], 'zoom-in', () => change(1.25));
  button(labels[5], 'fit', fit);
  button(labels[6], 'close', () => viewer.close()).autofocus = true;
  const locate = button(labels[7], null, () => viewer.close('locate'));
  locate.className = 'locate';

  const hide = () => { launcher.hidden = true; };
  const offer = (event: PointerEvent) => {
    const image = event.target as Element;
    if (launcher.contains(image)) return;
    if (!(image instanceof HTMLImageElement && root.contains(image) && image.naturalWidth)) { hide(); return; }
    candidate = image;
    const rect = image.getBoundingClientRect();
    const small = rect.width < 56 || rect.height < 44;
    const inset = 4;
    const left = small ? rect.right - 1 : rect.right - size - inset;
    const top = small ? rect.top + (rect.height - size) / 2 : rect.top + inset;
    launcher.style.left = Math.max(0, Math.min(innerWidth - size - inset, left)) + 'px';
    launcher.style.top = Math.max(0, Math.min(innerHeight - size - inset, top)) + 'px';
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
