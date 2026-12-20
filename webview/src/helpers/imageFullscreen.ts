import { createElement } from 'lucide';
import { prepareImageCounter, viewerIconSize, visualIcons } from '../../../src/shared/visualControls';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { openVisualFullscreen } from './visualFullscreen';
import { stepVisualZoom, visualZoomPanAtPoint } from './visualZoom';

export type ImageFullscreenViewer = { close(): void };
export type GalleryImage = {
  alt: string;
  source(signal: AbortSignal): string | Promise<string | null>;
  locate(): void;
};

/** Entries identify occurrences, not URLs. Resolve only the selected resource. */
export function openImageFullscreen(options: {
  images: GalleryImage[];
  initial: number;
  previewDocument?: Document;
  completeGallery?(signal: AbortSignal): Promise<GalleryImage[]>;
  uiLanguage: UiLanguage;
  pointerDriven: boolean;
  onClose: (userClosed: boolean, pointerDriven: boolean) => void;
}): ImageFullscreenViewer {
  const strings = getUiStrings(options.uiLanguage);
  const modal = openVisualFullscreen({
    kind: 'image', previewDocument: options.previewDocument,
    language: options.uiLanguage, pointerDriven: options.pointerDriven,
    decorate(element) {
      const owner = options.previewDocument;
      if (!owner?.defaultView || !element.classList.contains('meo-fullscreen')) return;
      const styles = owner.defaultView.getComputedStyle(owner.documentElement);
      element.style.backgroundColor = styles.getPropertyValue('--meo-bg');
      element.style.color = styles.getPropertyValue('--meo-fg');
    },
    onClose: (cause, pointer) => options.onClose(cause === 'escape' || cause === 'user-close', pointer),
    mount(canvas, controls, close, signal) {
      const image = document.createElement('img');
      image.className = 'meo-md-image-fullscreen-img';
      image.draggable = false;
      const status = document.createElement('span');
      status.setAttribute('role', 'status');
      canvas.append(image, status);

      let zoom = 1, panX = 0, panY = 0;
      let pointer: { id: number; x: number; y: number } | undefined;
      const release = () => {
        if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
        pointer = undefined;
        canvas.classList.remove('is-dragging');
      };
      const transform = () => { image.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`; };
      const fit = () => {
        zoom = 1; panX = panY = 0;
        transform();
        if (!image.naturalWidth || !image.naturalHeight) return;
        const scale = Math.min((canvas.clientWidth - 24) / image.naturalWidth, (canvas.clientHeight - 24) / image.naturalHeight);
        image.width = Math.max(1, image.naturalWidth * scale);
        image.height = Math.max(1, image.naturalHeight * scale);
      };
      const changeZoom = (direction: 1 | -1, wheel?: WheelEvent) => {
        if (image.hidden) return;
        const next = stepVisualZoom(zoom, direction, wheel ? 'wheel' : 'button');
        const bounds = canvas.getBoundingClientRect();
        const point = wheel ? { x: wheel.clientX, y: wheel.clientY }
          : { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
        ({ panX, panY } = visualZoomPanAtPoint(image, { zoom, panX, panY }, next, point));
        zoom = next; transform();
      };
      const resize = new ResizeObserver(fit);
      resize.observe(canvas);
      canvas.addEventListener('pointerdown', event => {
        if (event.button !== 0 || pointer || image.hidden) return;
        pointer = { id: event.pointerId, x: event.clientX - panX, y: event.clientY - panY };
        canvas.setPointerCapture(pointer.id);
        canvas.classList.add('is-dragging');
      }, { signal });
      canvas.addEventListener('pointermove', event => {
        if (event.pointerId !== pointer?.id) return;
        panX = event.clientX - pointer.x; panY = event.clientY - pointer.y; transform();
      }, { signal });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        canvas.addEventListener(type, event => { if (pointer?.id === event.pointerId) release(); }, { signal });
      }
      canvas.addEventListener('wheel', event => {
        if (event.deltaY) changeZoom(event.deltaY > 0 ? -1 : 1, event);
      }, { signal });

      let request: AbortController | undefined;
      const show = async (entry: GalleryImage) => {
        release();
        request?.abort();
        request = new AbortController();
        const loading = request.signal;
        image.hidden = true;
        image.removeAttribute('src');
        image.alt = entry.alt;
        status.textContent = strings.loading;
        try {
          const src = await entry.source(loading);
          if (loading.aborted) return;
          if (!src) throw new Error('Missing image source');
          image.src = src;
          await image.decode();
          if (loading.aborted) return;
          status.textContent = '';
          fit();
          image.hidden = false;
        } catch {
          if (!loading.aborted) status.textContent = strings.imageLoadFailed;
        }
      };
      const origin = options.images[options.initial];
      void show(origin);
      const navigation = (images: GalleryImage[]) => {
        if (signal.aborted || images.length < 2) return;
        const initial = images.indexOf(origin);
        let index = initial;
        const count = document.createElement('span');
        count.className = 'meo-image-counter';
        const current = prepareImageCounter(count, images.length);
        const step = (direction: -1 | 1, label: string) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'meo-visual-control-btn';
          const action = direction < 0 ? 'previous' : 'next';
          button.dataset.action = action;
          button.setAttribute('aria-label', label);
          button.dataset.tooltip = label;
          button.append(createElement(visualIcons[action], { width: viewerIconSize, height: viewerIconSize, 'aria-hidden': 'true' }));
          button.onclick = () => select(index + direction);
          return button;
        };
        const previous = step(-1, strings.previousImage), next = step(1, strings.nextImage);
        const locate = document.createElement('button');
        locate.type = 'button';
        locate.className = 'meo-image-locate meo-visual-surface';
        locate.textContent = strings.locateImage;
        locate.onclick = () => { close(); images[index].locate(); };
        controls.prepend(previous, count, next);
        controls.append(locate);
        const select = (target: number) => {
          const entry = images[target];
          if (!entry) return;
          if (index !== target) void show(entry);
          index = target;
          const focused = document.activeElement;
          previous.disabled = index === 0;
          next.disabled = index === images.length - 1;
          locate.hidden = index === initial;
          current.textContent = String(index + 1);
          if ((focused === previous && previous.disabled) || (focused === next && next.disabled) || (focused === locate && locate.hidden)) {
            (previous.disabled ? next : previous).focus({ preventScroll: true });
          }
        };
        document.addEventListener('keydown', event => {
          if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault(); event.stopImmediatePropagation();
          select(index + (event.key === 'ArrowLeft' ? -1 : 1));
        }, { capture: true, signal });
        select(index);
      };
      if (options.completeGallery) {
        void options.completeGallery(signal).then(navigation, () => navigation(options.images));
      } else navigation(options.images);
      return {
        zoomIn: () => changeZoom(1), zoomOut: () => changeZoom(-1), fit,
        dispose() { request?.abort(); image.removeAttribute('src'); release(); resize.disconnect(); }
      };
    }
  });
  return { close: () => modal.close('external') };
}
