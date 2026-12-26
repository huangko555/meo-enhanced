import { addBlockMenu } from './blockActions';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { imageAsMarkdown, imageCopyActions, imageMarkdownRange, isLocalImageSource } from './imageActions';
import { selectedImageSource } from './htmlResources';
import { previewMarkdown } from './previewCodeSource';
import { createLinkOpenIcon } from './linkOpenButton';
import { AppWindow, createElement, Maximize2, RefreshCw } from 'lucide';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { openImageFullscreen, type GalleryImage, type ImageFullscreenViewer } from './imageFullscreen';
import type { PreviewGalleryEntry } from './previewGallery';
import { placeImageToolbar } from './imageToolbarPlacement';
import { focusRenderedBlockAction, suppressRenderedBlockPointerFocus } from './renderedBlockActionFocus';

type ImageActions = {
  image: HTMLImageElement;
  controls: HTMLElement;
  linkHref: string;
  menu?: {
    imageSource: string;
    refresh: HTMLElement;
    refreshAll: HTMLElement;
    copy: HTMLElement;
    address: HTMLElement;
    external: HTMLElement;
  };
  retry: HTMLElement;
  fullscreen: HTMLElement;
  events: AbortController;
};

function imageLinkHref(image: HTMLImageElement): string {
  const link = image.closest('a');
  return link?.dataset.meoPreviewHref ?? link?.getAttribute('href')?.trim() ?? '';
}

function setActionDisabled(button: HTMLElement, disabled: boolean): void {
  const value = String(disabled);
  if (button.getAttribute('aria-disabled') !== value) button.setAttribute('aria-disabled', value);
}

function previewImageMarkdown(image: HTMLImageElement, source: string): string {
  const block = image.closest<HTMLElement>('[data-source-line]');
  const text = block && previewMarkdown(block);
  if (block && text?.includes('![')) {
    // Count native img tags in the same sequence, but never copy a Markdown
    // token for them. Their URL or alt can be identical to a reference image.
    const images = Array.from(block.querySelectorAll('img'));
    const ranges: ({ from: number; to: number } | null)[] = [];
    markdownLanguage.parser.parse(text).iterate({ enter(node) {
      if (node.name === 'HTMLTag' && /^<img\b/i.test(text.slice(node.from, node.to))) {
        ranges.push(null);
        return false;
      }
      if (node.name !== 'Image') return;
      ranges.push(imageMarkdownRange(node.node));
      return false;
    } });
    const range = ranges[images.indexOf(image)];
    if (range && ranges.length === images.length) return text.slice(range.from, range.to);
  }
  return imageAsMarkdown(source, image.alt, imageLinkHref(image), image.title);
}

/** Reading controls remain outside image layout and are limited to mounted images. */
export function createPreviewImageActions(owner: Document, options: {
  language: () => UiLanguage;
  refreshAll: () => void;
  refresh: (image: HTMLImageElement) => Promise<void>;
  openExternally: (source: string) => void;
  copyPath: (source: string) => void;
  reveal: (image: HTMLImageElement, block?: ScrollLogicalPosition) => void;
  resolve: (source: string, signal: AbortSignal) => Promise<string>;
  revealLine: (line: number, image?: Pick<PreviewGalleryEntry, 'block' | 'ordinal'>) => void;
  remainingImages: (mounted: Set<number>, signal: AbortSignal) => Promise<PreviewGalleryEntry[]>;
}) {
  const records = new Map<HTMLImageElement, ImageActions>();
  const events = new AbortController();
  let refreshingAll = false;
  let viewer: ImageFullscreenViewer | null = null;
  let viewing: ImageActions | null = null;
  let hovered: ImageActions | null = null;
  let frame: number | null = null;
  const source = selectedImageSource;
  const strings = () => getUiStrings(options.language());
  const externalLabel = (image: HTMLImageElement) => /^(?:https?:)?\/\//i.test(source(image))
    ? strings().openImageInBrowser : strings().openWithSystemApp;
  const canOpenExternally = (image: HTMLImageElement) => !/^(?:data:|blob:)/i.test(source(image));
  const ready = (image: HTMLImageElement) => image.complete && image.naturalWidth > 0
    && !image.hasAttribute('data-meo-deferred-image-src') && (image.dataset.meoPreviewImageReady === 'true'
      || image.hasAttribute('srcset') || (!!image.currentSrc && image.currentSrc !== image.src && !!image.closest('picture')));
  const position = (record: ImageActions) => {
    record.controls.toggleAttribute('hidden', !placeImageToolbar(record.image, record.controls, null, 4));
  };
  const schedulePosition = () => {
    if (frame !== null || !hovered && !owner.activeElement?.closest('.meo-preview-image-actions')) return;
    frame = owner.defaultView!.requestAnimationFrame(() => {
      frame = null;
      for (const record of records.values()) if (record === hovered || record.controls.contains(owner.activeElement)) position(record);
    });
  };
  const resize = new (owner.defaultView as Window & typeof globalThis).ResizeObserver(schedulePosition);
  const hover = (record: ImageActions | null) => {
    if (hovered === record) return;
    if (hovered) { hovered.controls.removeAttribute('data-meo-image-hover'); resize.unobserve(hovered.image); }
    hovered = record;
    if (record) {
      position(record); resize.observe(record.image);
      record.controls.dataset.meoImageHover = 'true';
    }
  };
  owner.addEventListener('scroll', schedulePosition, { capture: true, passive: true, signal: events.signal });
  owner.defaultView!.addEventListener('resize', schedulePosition, { signal: events.signal });
  const remove = (record: ImageActions) => {
    if (viewing === record) viewer?.close();
    if (hovered === record) hover(null);
    record.events.abort(); record.controls.remove(); records.delete(record.image);
  };
  const reportFailure = (record: ImageActions) => {
    record.controls.querySelector('[role="status"]')?.remove();
    const status = owner.createElement('span');
    status.className = 'meo-preview-action-status'; status.setAttribute('role', 'status');
    status.textContent = strings().refreshImageFailed; record.controls.append(status);
  };
  const attach = (image: HTMLImageElement) => {
    const controls = owner.createElement('span');
    controls.className = 'meo-preview-code-actions meo-preview-image-actions';
    controls.lang = options.language();
    const imageEvents = new AbortController();
    const { signal } = imageEvents;
    const button = (icon: typeof RefreshCw | SVGElement, label: string, action: (pointer: boolean) => void) => {
      const element = owner.createElement('span');
      element.setAttribute('role', 'button'); element.tabIndex = 0;
      element.dataset.tooltip = label; element.setAttribute('aria-label', label);
      const glyph = Array.isArray(icon) ? createElement(icon, { width: 15, height: 15, 'aria-hidden': 'true' }) : icon;
      element.append(owner.importNode(glyph, true));
      const activate = (event: Event) => {
        event.preventDefault(); event.stopPropagation();
        if (element.getAttribute('aria-disabled') !== 'true') action(event.type === 'click' && (event as MouseEvent).detail > 0);
      };
      element.addEventListener('click', activate, { signal });
      element.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') activate(event); }, { signal });
      return element;
    };
    const runRefresh = () => {
      controls.querySelector('[role="status"]')?.remove();
      if (record.menu) setActionDisabled(record.menu.refresh, true);
      setActionDisabled(retry, true);
      void options.refresh(record.image).catch(() => {
        if (!signal.aborted) reportFailure(record);
      }).finally(() => {
        if (!signal.aborted) update(record);
      });
    };
    const linkHref = imageLinkHref(image);
    if (linkHref) {
      const fragment = linkHref.startsWith('#');
      const link = button(createLinkOpenIcon(fragment, 15), fragment ? strings().jumpWithinDocument : strings().openLink,
        () => image.closest('a')?.click());
      link.dataset.tooltipLinkHref = linkHref;
      link.dataset.tooltipKind = 'description';
      link.dataset.tooltip = linkHref;
      controls.append(link);
    }
    const fullscreen = button(Maximize2, strings().fullscreenImage, pointerDriven => {
      if (!ready(record.image)) return;
      const mounted = new Set<number>();
      const gallery = [...owner.querySelectorAll<HTMLImageElement>('main.meo-export-doc img')].flatMap(item => {
        const block = Number(item.closest<HTMLElement>('[data-meo-preview-block]')?.dataset.meoPreviewBlock);
        mounted.add(block);
        const raw = source(item);
        if (!raw || (item.dataset.meoPreviewImageReady === 'false' && !ready(item)) || item.closest('[hidden]')) return [];
        const line = Number(item.closest<HTMLElement>('[data-source-line]')?.dataset.sourceLine);
        const entry: GalleryImage = {
          alt: item.alt,
          source: signal => ready(item) ? item.currentSrc || item.src : options.resolve(raw, signal),
          locate() {
            if (item.isConnected) options.reveal(item, 'center');
            else if (line) options.revealLine(line);
          }
        };
        return [{ block, entry, item }];
      });
      const initial = gallery.findIndex(row => row.item === record.image);
      if (initial < 0) return;
      viewer = openImageFullscreen({
        images: gallery.map(row => row.entry), initial, previewDocument: owner,
        async completeGallery(signal) {
          const rest = await options.remainingImages(mounted, signal);
          const other = rest.map(({ block, line, ordinal, alt, source }) => ({ block, entry: {
            alt, source: (signal: AbortSignal) => options.resolve(source, signal),
            locate: () => options.revealLine(line, { block, ordinal })
          } }));
          return [...gallery, ...other].sort((a, b) => a.block - b.block).map(row => row.entry);
        },
        uiLanguage: options.language(), pointerDriven,
        onClose: (userClosed, pointerExit) => {
          viewer = null; viewing = null;
          if (userClosed && record.image.isConnected) {
            position(record); focusRenderedBlockAction(fullscreen, pointerExit);
          }
        }
      });
      viewing = record;
    });
    const retry = button(RefreshCw, strings().refreshImage, runRefresh);
    controls.append(fullscreen, retry);
    const record: ImageActions = { image, controls, linkHref, retry, fullscreen, events: imageEvents };
    addBlockMenu(controls, options.language(), () => {
      const refresh = button(RefreshCw, strings().refreshImage, runRefresh);
      const refreshAll = button(RefreshCw, strings().refreshAllImages, options.refreshAll);
      const external = button(AppWindow, externalLabel(image), () => options.openExternally(source(record.image)));
      setActionDisabled(external, !canOpenExternally(image));
      const [copy, address, markdown] = imageCopyActions(controls, options.language(), () => ready(image) ? image : null,
        () => source(image), options.copyPath, () => previewImageMarkdown(image, source(image)), () => options.resolve(source(image), signal));
      record.menu = { imageSource: source(image), refresh, refreshAll, copy, address, external };
      update(record);
      return [[refresh, refreshAll, external], [copy, address, markdown]];
    });
    const enter = () => hover(record);
    const leave = (event: PointerEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && (record.image.contains(next) || controls.contains(next))) return;
      if (hovered === record) hover(null);
    };
    image.addEventListener('pointerenter', enter, { signal });
    // Hiding and restoring the same frame can clear our controls without
    // another pointerenter. hover() is a no-op while this record is active.
    image.addEventListener('pointermove', enter, { signal, passive: true });
    image.addEventListener('pointerleave', leave, { signal });
    controls.addEventListener('pointerenter', enter, { signal });
    controls.addEventListener('pointerleave', leave, { signal });
    controls.addEventListener('focusin', event => {
      if (!(event.target as HTMLElement).hasAttribute('data-meo-pointer-focus')) options.reveal(record.image);
      position(record);
    }, { signal });
    controls.addEventListener('pointerdown', event => {
      if (event.button === 1) return;
      if (event.button === 0) event.preventDefault();
      suppressRenderedBlockPointerFocus(controls);
      const button = (event.target as Element).closest<HTMLElement>('[role="button"]');
      if (button) focusRenderedBlockAction(button, true);
    }, { signal });
    const anchor = image.closest('a') ?? image.closest('picture') ?? image;
    anchor.after(controls);
    records.set(image, record); update(record);
  };
  const update = (record: ImageActions) => {
    // A window update retains most pictures. Writing the same ARIA and
    // visibility state still wakes style calculation and mutation observers.
    const refreshing = refreshingAll || record.image.dataset.meoPreviewImageRefreshing === 'true';
    setActionDisabled(record.retry, refreshing);
    const enabled = ready(record.image);
    setActionDisabled(record.fullscreen, !enabled);
    const tabIndex = enabled ? 0 : -1;
    if (record.fullscreen.tabIndex !== tabIndex) record.fullscreen.tabIndex = tabIndex;
    record.fullscreen.toggleAttribute('hidden', !enabled);
    record.retry.toggleAttribute('hidden', enabled);
    const menu = record.menu;
    if (!menu) return;
    const current = source(record.image);
    if (current !== menu.imageSource) {
      menu.imageSource = current;
      menu.address.setAttribute('aria-label', isLocalImageSource(current) ? strings().copyAbsolutePath : strings().copyImageAddress);
      menu.external.setAttribute('aria-label', externalLabel(record.image));
      setActionDisabled(menu.external, !canOpenExternally(record.image));
    }
    setActionDisabled(menu.refreshAll, refreshingAll);
    setActionDisabled(menu.refresh, refreshing);
    menu.refresh.toggleAttribute('hidden', !enabled);
    setActionDisabled(menu.copy, !enabled);
  };
  return {
    settled(image: HTMLImageElement) {
      const record = records.get(image);
      if (record) update(record);
      else if (image.closest('main.meo-export-doc') && source(image)) attach(image);
    },
    setRefreshingAll(active: boolean) {
      refreshingAll = active;
      for (const record of records.values()) {
        if (active) record.controls.querySelector('[role="status"]')?.remove();
        update(record);
      }
    },
    sync() {
      for (const record of records.values()) {
        if (!record.image.isConnected || !record.controls.isConnected || record.controls.lang !== options.language()
          || record.linkHref !== imageLinkHref(record.image) || !source(record.image)) remove(record);
        else update(record);
      }
      for (const image of owner.querySelectorAll<HTMLImageElement>('main.meo-export-doc img')) {
        if (source(image) && !records.has(image)) attach(image);
      }
      schedulePosition();
    },
    replace(previous: HTMLImageElement, next: HTMLImageElement) {
      const record = records.get(previous);
      const focused = record?.controls.contains(owner.activeElement)
        ? Array.from(record.controls.children).indexOf(owner.activeElement!) : -1;
      const pointerDriven = owner.activeElement?.hasAttribute('data-meo-pointer-focus') ?? false;
      if (record) remove(record);
      attach(next);
      if (next.matches(':hover')) hover(records.get(next)!);
      if (focused >= 0) focusRenderedBlockAction(records.get(next)!.controls.children[focused] as HTMLElement, pointerDriven);
    },
    closeFullscreen() { viewer?.close(); hover(null); },
    reportRefreshFailure(image: HTMLImageElement) {
      const record = records.get(image);
      if (record) reportFailure(record);
    },
    dispose() {
      viewer?.close(); events.abort(); resize.disconnect();
      if (frame !== null) owner.defaultView!.cancelAnimationFrame(frame);
      for (const record of records.values()) remove(record);
    }
  };
}

export const previewImageActionStyles = `
.meo-preview-image-actions { position: fixed; top: 0; left: 0; right: auto; box-sizing: border-box;
  width: max-content; flex-wrap: wrap; padding: 2px; border-radius: 6px; background: var(--meo-bg); }
.meo-preview-image-actions > [role="button"] { flex: none; }
.meo-preview-image-actions > .meo-preview-action-status { top: calc(100% + 1px); }
.meo-preview-image-actions[data-meo-image-hover] { opacity: 1; pointer-events: auto; }
.meo-preview-image-actions[hidden], .meo-preview-image-actions > [role=button][hidden] { display: none; }
`;
