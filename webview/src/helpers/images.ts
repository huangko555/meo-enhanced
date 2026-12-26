import { EditorView, WidgetType } from '@codemirror/view';
import type { ChangeDesc } from '@codemirror/state';
import { mapLiveWidgetPositions } from '../editor/liveWidgetPositions';
import { nativeSymbolInput } from '../editor/nativeTypingAssistance';
import { revealFoldedChapter } from '../editor/blockInteraction';
import { AppWindow, createElement, ImagePlus, Maximize2, RefreshCw } from 'lucide';
import { currentSyntaxTree, resolvedSyntaxTree } from './markdownSyntax';
import { addBlockMenu, blockAction, reportBlockFailure } from './blockActions';
import { imageAsMarkdown, imageCopyActions, imageMarkdownRange } from './imageActions';
import { getViewportController } from './viewportController';
import { createImageResolutionTransport, type ImageResolutionTransport } from '../adapters/imageResolutionTransport';
import { createClipboardImageSaveTransport, type ClipboardImageSaveTransport } from '../adapters/clipboardImageSaveTransport';
import type { ResolvedImageSrcResponse } from '../../../src/protocol/imageResolution';
import type { SavedImagePathResponse } from '../../../src/protocol/clipboardImageSave';
import type {
  ImagePresentationFactory,
  ImagePresentationHandle
} from '../editor/imagePresentation';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { isSafeHtmlUrl } from '../../../src/shared/htmlPolicy';
import { encodeMarkdownPath } from '../../../src/foundation/linkDestination';
import { isWikiImageTarget, parseWikiReference, wikiImageSrc, wikiTargetFromImageSrc, WIKI_IMAGE_SCHEME } from '../../../src/foundation/wikiReference';
import { openImageFullscreen, type GalleryImage, type ImageFullscreenViewer } from './imageFullscreen';
import { placeImageToolbar } from './imageToolbarPlacement';
import { getEnclosingSourceLinkHref, hrefFromSourceLinkNode } from './linkNavigation';
import { isPrimaryModifierPointerClick } from '../editor/linkGesture';
import { createLinkOpenIcon } from './linkOpenButton';

const wikiImageIssues = new Map<string, string>();
const wikiIssueRequests = new Map<string, number>();
let wikiIssueRequestId = 0;
type WikiImagePresentation = { url: string; handle: ImagePresentationHandle; reportIssue: (issue?: string) => void };
const wikiImagePresentations = new Set<WikiImagePresentation>();

function reportWikiImageIssue(url: string, issue?: string): void {
  if (issue) wikiImageIssues.set(url, issue); else wikiImageIssues.delete(url);
  for (const presentation of wikiImagePresentations) if (presentation.url === url) presentation.reportIssue(issue);
}

export function refreshWikiImagePresentations(): void {
  wikiImageIssues.clear();
  wikiIssueRequests.clear();
  for (const presentation of wikiImagePresentations) void presentation.handle.refresh({ resourceChanged: true });
}

const IMAGE_EXT_RE = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|tiff?|webp)(?:$|[?#])/i;

type ImageSrcResolver = (
  url: string,
  signal?: AbortSignal
) => string | Promise<string | null | undefined> | null | undefined;

let imageSrcResolver: ImageSrcResolver = (url) => url;
let vscodeApi: any = null;
let imageResolutionTransport: ImageResolutionTransport = {
  resolve: async () => ({
    ok: false,
    error: { code: 'operation-failed', message: 'Image handling is not initialized' }
  }),
  accept: () => false
};
let clipboardImageSaveTransport: ClipboardImageSaveTransport = {
  save: async () => ({
    ok: false,
    error: { code: 'operation-failed', message: 'Image handling is not initialized' }
  }),
  accept: () => false
};

const IMAGE_PRESENTATION_DISPOSE_EVENT = 'meo-dispose-image-presentation';
type ImageMount = {
  disposed: boolean;
  sourceFrom: () => number | null;
  presentationHandle: ImagePresentationHandle | null;
  wikiPresentation?: WikiImagePresentation;
  fullscreenViewer: ImageFullscreenViewer | null;
  disposeToolbar?: () => void;
};
type ImageElement = HTMLElement & { __meoImageMount?: ImageMount };

const imageExtensionByMime: Record<string, string> = {
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/gif': 'gif',
  'image/icon': 'ico',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/tiff': 'tiff',
  'image/webp': 'webp',
  'image/x-icon': 'ico'
};

export function initializeImageHandling(vscode: any): void {
  vscodeApi = vscode;
  imageResolutionTransport = createImageResolutionTransport((message) => {
    vscodeApi?.postMessage(message);
  });
  clipboardImageSaveTransport = createClipboardImageSaveTransport((message) => {
    vscodeApi?.postMessage(message);
  });
}

const openImageExternally = (url: string): void => {
  vscodeApi?.postMessage({ type: 'openImageExternally', url });
};

const isImmediateImageSrc = (url: string): boolean => /^(?:https?:|data:|blob:|vscode-webview:|vscode-webview-resource:|vscode-resource:)/i.test(url);

const requestImageSrcResolution = async (url: string, signal?: AbortSignal): Promise<string> => {
  const requestId = url.startsWith(WIKI_IMAGE_SCHEME) ? ++wikiIssueRequestId : null;
  if (requestId !== null) wikiIssueRequests.set(url, requestId);
  const result = await imageResolutionTransport.resolve(url, signal);
  if (url.startsWith(WIKI_IMAGE_SCHEME)) {
    const current = wikiIssueRequests.get(url) === requestId;
    if (current) wikiIssueRequests.delete(url);
    if (!result.ok) {
      if (current && !signal?.aborted) reportWikiImageIssue(url, result.error.message);
      throw new Error(result.error.message);
    }
    if (current && !signal?.aborted) reportWikiImageIssue(url);
    return result.value.resolvedUrl;
  }
  const resolvedUrl = result.ok === true ? result.value.resolvedUrl : '';
  return resolvedUrl || url;
};

export const resolveEmbeddedImageSrc = async (rawUrl: string, signal?: AbortSignal): Promise<string> => {
  const url = rawUrl.trim();
  if (!url) return '';
  const result = await imageResolutionTransport.resolve(url, signal, 'embedded');
  return result.ok === true ? result.value.resolvedUrl : '';
};

export const settleImageSrcRequest = (message: ResolvedImageSrcResponse): void => {
  imageResolutionTransport.accept(message);
};

export const resolveImageSrc = (
  rawUrl: string | null | undefined,
  signal?: AbortSignal
): string | Promise<string> => {
  const url = (rawUrl ?? '').trim();
  if (!url || isImmediateImageSrc(url)) {
    return url;
  }
  return requestImageSrcResolution(url, signal);
};

export const resolveConfiguredImageSrc = async (
  rawUrl: string,
  signal?: AbortSignal
): Promise<string | null> => {
  const resolved = await imageSrcResolver(rawUrl, signal);
  return resolved || null;
};

export const parseDataUrlMimeType = (dataUrl: string): string => {
  const match = /^data:([^;,]+)[;,]/i.exec(dataUrl);
  return match?.[1]?.toLowerCase() ?? '';
};

const fallbackImageExtensionFromMimeType = (mimeType: string): string => {
  const normalized = mimeType.trim().toLowerCase();
  if (!normalized.startsWith('image/')) {
    return '';
  }

  const subtype = normalized.slice('image/'.length).replace(/\+xml$/, '').replace(/^x-/, '');
  const sanitized = subtype.replace(/[^a-z0-9.+-]/g, '');
  return sanitized || '';
};

export const imageExtensionFromMimeType = (mimeType: string): string => (
  imageExtensionByMime[mimeType.trim().toLowerCase()] ?? fallbackImageExtensionFromMimeType(mimeType)
);

export const handleSavedImagePath = (message: SavedImagePathResponse): void => {
  clipboardImageSaveTransport.accept(message);
};

export interface ImagePasteContext {
  lineNumber: number;
  lineOffset: number;
  onReferenceUnavailable?: () => void;
  onError?: (message: string, retry: () => Promise<boolean>) => void;
}

async function saveImageBlob(blob: Blob, mimeType: string) {
  const imageData = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read pasted image'));
    reader.readAsDataURL(blob);
  });
  if (!imageData) throw new Error('Failed to read pasted image');
  const extension = imageExtensionFromMimeType(parseDataUrlMimeType(imageData)) ||
    imageExtensionFromMimeType(mimeType) || 'png';
  const result = await clipboardImageSaveTransport.save({ imageData, extension });
  if (result.ok === false) throw new Error(result.error.message);
  return result.value;
}

export const handleImagePaste = async (
  event: ClipboardEvent | DragEvent,
  editor: {
    view: EditorView;
    insertClipboardImage(position: number, markdown: string, keepSelection?: boolean): void;
    trackImageDrop?(position: number): { current(): number | null; dispose(): void };
  },
  context: ImagePasteContext
): Promise<boolean> => {
  const drop = 'dataTransfer' in event;
  const clipboardData = drop ? event.dataTransfer : event.clipboardData;
  if (!clipboardData) {
    return false;
  }

  const imageCandidates: Array<{ blob: Blob; mimeType: string }> = [];
  for (const item of Array.from(clipboardData.items ?? [])) {
    if (!item.type.startsWith('image/')) continue;
    const blob = item.getAsFile();
    if (blob) imageCandidates.push({ blob, mimeType: item.type });
  }
  if (imageCandidates.length === 0) {
    for (const file of Array.from(clipboardData.files ?? [])) {
      if (file.type.startsWith('image/')) imageCandidates.push({ blob: file, mimeType: file.type });
    }
  }
  if (imageCandidates.length === 0) return false;

  if (editor.view.state.readOnly || editor.view.compositionStarted) return false;
  if (drop) {
    // A mixed file selection belongs to the host. Never move/delete the source files.
    if (clipboardData.files.length > imageCandidates.length) return false;
    clipboardData.dropEffect = event.shiftKey ? 'link' : 'copy';
  }
  const tableInput = !drop && document.activeElement instanceof HTMLTextAreaElement &&
    document.activeElement.closest('.meo-md-html-table')
    ? document.activeElement
    : null;
  const tableSelection = tableInput
    ? {
        start: tableInput.selectionStart ?? 0,
        end: tableInput.selectionEnd ?? tableInput.selectionStart ?? 0
      }
    : null;
  const tableTextAtPaste = tableInput?.value ?? null;
  const documentAtPaste = editor.view.state.doc;

  event.preventDefault(); event.stopPropagation();
  if (drop && event.shiftKey) {
    const paths = clipboardData.getData('text/uri-list').split(/\r?\n/).map(value => value.trim()).filter(value => value && !value.startsWith('#'));
    const links = paths.flatMap(value => {
      try {
        const url = new URL(value);
        if (url.protocol !== 'file:' || url.hostname || !isWikiImageTarget(url.pathname)) return [];
        const name = decodeURIComponent(url.pathname.split('/').at(-1) ?? '').replace(/[\[\]\\*_<>&\r\n]/g, '');
        const href = url.href.replace(/\(/g, '%28').replace(/\)/g, '%29');
        return ['![' + name + '](' + href + ')'];
      } catch { return []; }
    });
    if (links.length !== imageCandidates.length) { context.onReferenceUnavailable?.(); return true; }
    const line = documentAtPaste.line(context.lineNumber);
    editor.insertClipboardImage(Math.min(line.to, line.from + context.lineOffset), links.join('\n'));
    return true;
  }
  const images = drop ? imageCandidates : imageCandidates.slice(0, 1);
  const saved = new Map<Blob, { fileName: string; path: string }>();
  let completed = false;
  const pasteImage = async (): Promise<boolean> => {
    if (completed) return true;
    const initial = editor.view.state;
    const line = documentAtPaste.line(context.lineNumber);
    const position = initial.doc === documentAtPaste ? Math.min(line.to, line.from + context.lineOffset) : initial.selection.main.head;
    const anchor = drop ? editor.trackImageDrop?.(position) : undefined;
    try {
      const markdown: string[] = [];
      for (const { blob, mimeType } of images) {
        let savedImage = saved.get(blob);
        if (!savedImage) {
          savedImage = await saveImageBlob(blob, mimeType);
          saved.set(blob, savedImage);
        }
        const markdownPath = encodeMarkdownPath(savedImage.path);
        const altText = savedImage.fileName.replace(/[\\`*_[\]<>&]/g, '\\$&');
        markdown.push('![' + altText + '](' + markdownPath + ')');
      }
      const imageMarkdown = markdown.join('\n');
      if (!editor.view.dom.isConnected || editor.view.state.readOnly) return false;
      if (tableInput && tableSelection && tableInput.isConnected) {
        const start = tableInput.value === tableTextAtPaste
          ? tableSelection.start : tableInput.selectionStart;
        const end = tableInput.value === tableTextAtPaste
          ? tableSelection.end : tableInput.selectionEnd;
        nativeSymbolInput(tableInput)?.beforeEdit();
        tableInput.setRangeText(imageMarkdown, start, end, 'end');
        completed = true;
        tableInput.dispatchEvent(new Event('input', { bubbles: true }));
        tableInput.focus({ preventScroll: true });
        return true;
      }
      const currentState = editor.view.state;
      const insertAt = anchor ? anchor.current() : currentState.doc === initial.doc ? position : currentState.selection.main.head;
      if (insertAt === null) return false;
      const keepSelection = drop && (initial.doc !== currentState.doc || !initial.selection.eq(currentState.selection) || editor.view.compositionStarted);
      editor.insertClipboardImage(insertAt, imageMarkdown, keepSelection);
      completed = true;
      return true;
    } catch (error) {
      if (completed) return true;
      console.error('[MEO image paste]', error);
      context.onError?.(error instanceof Error ? error.message : 'Failed to paste image', pasteImage);
      return false;
    } finally {
      anchor?.dispose();
    }
  };
  await pasteImage();
  return true;
};

export function setImageSrcResolver(resolver: ImageSrcResolver): void {
  imageSrcResolver = typeof resolver === 'function' ? resolver : ((url) => url);
}

export function isImageUrl(url: string | null | undefined): boolean {
  if (!url) {
    return false;
  }
  return IMAGE_EXT_RE.test(url);
}

/** Keep mounted HTML, table and linked occurrences, then fill virtualized
 * Markdown images from the editor's existing syntax tree without fetching them. */
function liveGallery(view: EditorView, active: ImageMount, origin: GalleryImage, reload: ImagePresentationFactory['reload']): GalleryImage[] {
  const { state } = view;
  const entries: { from: number; image: GalleryImage }[] = [];
  const mounted = new Set<number>();
  const locate = (from: number) => {
    if (view.dom.isConnected && view.state.doc === state.doc) {
      view.state.facet(revealFoldedChapter)?.(state.doc.lineAt(from).number);
      const viewport = getViewportController(view);
      if (viewport) viewport.revealPositionUntilStable(from, { y: 'center' }, viewport.beginNavigationReveal());
      else view.dispatch({ effects: EditorView.scrollIntoView(from, { y: 'center' }) });
    }
  };
  for (const element of view.dom.querySelectorAll<ImageElement>('.meo-md-image')) {
    const mount = element.__meoImageMount;
    if (!mount || mount.disposed) continue;
    const from = mount.sourceFrom();
    if (from !== null) mounted.add(from);
    const img = element.querySelector<HTMLImageElement>('.meo-md-image-img');
    if (mount === active) entries.push({ from: from ?? 0, image: origin });
    else if (img && !img.closest('[hidden], [inert]')) entries.push({ from: from ?? 0, image: {
      alt: img.alt, source: () => img.currentSrc || img.src,
      locate: () => from === null ? element.scrollIntoView({ block: 'center' }) : locate(from)
    } });
  }
  if (!entries.some(entry => entry.image === origin)) return [origin];
  const add = (from: number, url: string, alt: string) => {
    if (url) entries.push({ from, image: {
      alt, source: async signal => reload.source(await resolveConfiguredImageSrc(url, signal) ?? '', url), locate: () => locate(from)
    } });
  };
  const template = document.createElement('template');
  resolvedSyntaxTree(state).iterate({ enter(node) {
    if (node.name === 'FencedCode' || node.name === 'CodeBlock') return false;
    if (node.name === 'Image') {
      if (!mounted.has(node.from)) {
        const { url, altText } = getImageData(state, node);
        add(node.from, url, altText);
      }
      return false;
    }
    if ((node.name === 'HTMLBlock' || node.name === 'HTMLTag') && !mounted.has(node.from)) {
      const source = state.doc.sliceString(node.from, node.to);
      if (!/<img\b/i.test(source)) return false;
      template.innerHTML = source;
      for (const img of template.content.querySelectorAll<HTMLImageElement>('img[src]:not([srcset])')) {
        const url = img.getAttribute('src')!.trim();
        if (!img.closest('picture, [hidden]') && isSafeHtmlUrl(url, 'src')) add(node.from, url, img.alt);
      }
      return false;
    }
  } });
  return entries.sort((a, b) => a.from - b.from).map(entry => entry.image);
}

/** The authored image text survives an address change or history replay. A
 * different label must not inherit pixels from the old occurrence. */
type ImageReference = { readonly sourceText: string; readonly pending?: boolean };

export class ImageWidget extends WidgetType {
  private readonly reference?: ImageReference;
  private previousImage?: WeakRef<HTMLImageElement>;

  [mapLiveWidgetPositions](changes: ChangeDesc): WidgetType {
    const from = this.sourceFrom;
    if (from === null || this.sourceFromResolver) return this;
    const mapped = changes.mapPos(from, 1);
    return mapped === from ? this : this.copy(mapped, this.reference);
  }

  suspendReferences(): ImageWidget | undefined {
    if (this.reference && !this.reference.pending) return this.copy(this.sourceFrom, { ...this.reference, pending: true });
  }

  private copy(from: number | null, reference: ImageWidget['reference']) {
    return new ImageWidget(this.url, this.altText, this.linkUrl, from, this.presentationFactory,
      { pointerInteractionOwner: this.pointerInteractionOwner, uiLanguage: this.uiLanguage, width: this.width, height: this.height,
        displayImageStyle: this.displayImageStyle, sourceVisible: this.sourceVisible, reference });
  }
  readonly width?: number;
  readonly height?: number;
  private readonly displayImageStyle: string;
  private readonly sourceVisible: boolean;
  url: string;
  altText: string;
  linkUrl: string;
  private readonly initialSourceFrom: number | null;
  private readonly imageUrlOffset?: number;
  private readonly sourceFromResolver?: () => number | null;
  pointerInteractionOwner: 'widget' | 'parent';
  uiLanguage: UiLanguage;

  constructor(
    url: string | null | undefined,
    altText: string | null | undefined,
    linkUrl: string | null | undefined,
    sourceFrom: number | null = null,
    readonly presentationFactory: ImagePresentationFactory,
    options: {
      pointerInteractionOwner?: 'widget' | 'parent';
      uiLanguage?: UiLanguage;
      imageUrlOffset?: number;
      sourceFromResolver?: () => number | null;
      width?: number;
      height?: number;
      /** Validated HTML image paint properties; applied to every loaded/fallback clone. */
      displayImageStyle?: string;
      sourceVisible?: boolean;
      reference?: ImageReference;
    } = {}
  ) {
    super();
    this.url = url?.trim() ?? '';
    this.altText = altText ?? '';
    this.linkUrl = linkUrl?.trim() ?? '';
    this.initialSourceFrom = Number.isInteger(sourceFrom) ? sourceFrom : null;
    this.sourceFromResolver = options.sourceFromResolver;
    this.imageUrlOffset = options.imageUrlOffset;
    this.width = options.width;
    this.height = options.height;
    this.displayImageStyle = options.displayImageStyle ?? '';
    this.sourceVisible = !!options.sourceVisible;
    this.reference = options.reference;
    this.pointerInteractionOwner = options.pointerInteractionOwner ?? 'widget';
    this.uiLanguage = options.uiLanguage ?? 'en';
    if (this.url && !this.reference?.pending) {
      void this.presentationFactory.preload(this.url);
    }
  }

  eq(other: ImageWidget): boolean {
    return this.sameImage(other) && this.reference?.pending === other.reference?.pending && this.sourceFrom === other.sourceFrom;
  }

  private sameImage(other: ImageWidget): boolean {
    return (
      other instanceof ImageWidget &&
      other.presentationFactory === this.presentationFactory &&
      other.reference?.sourceText === this.reference?.sourceText &&
      other.url === this.url &&
      other.altText === this.altText &&
      other.linkUrl === this.linkUrl &&
      other.width === this.width && other.height === this.height &&
      other.displayImageStyle === this.displayImageStyle &&
      other.sourceVisible === this.sourceVisible &&
      other.pointerInteractionOwner === this.pointerInteractionOwner &&
      other.uiLanguage === this.uiLanguage
    );
  }

  updateDOM(dom: HTMLElement, _view: EditorView, previous: WidgetType): boolean {
    if (!(previous instanceof ImageWidget) || previous.reference?.sourceText !== this.reference?.sourceText
      || previous.presentationFactory !== this.presentationFactory
      || previous.sourceFromResolver || this.sourceFromResolver) return false;
    const mount = (dom as ImageElement).__meoImageMount;
    if (this.sameImage(previous) && mount && !mount.disposed) {
      // Editing before an image moves its source, not its decoded pixels.
      // Events, geometry, gallery and toolbar actions share the live position.
      mount.sourceFrom = () => this.sourceFrom;
      dom.inert = !!this.reference?.pending;
      if (dom.inert) dom.removeAttribute('data-meo-link-href');
      else if (this.linkUrl) dom.dataset.meoLinkHref = this.linkUrl;
      return true;
    }
    // Undo/redo can publish the next destination immediately, without
    // going through the suspended state used during deferred typing.
    if (this.reference && !this.reference.pending) {
      const image = dom.querySelector<HTMLImageElement>('img.meo-md-image-img');
      if (image) this.previousImage = new WeakRef(image);
    }
    return false;
  }

  toDOM(view?: EditorView, previousImage?: HTMLImageElement): HTMLElement {
    const container: ImageElement = document.createElement('div');
    container.className = 'meo-md-image';
    if (this.reference?.pending) {
      // A new mount has no committed pixels to retain. Never fetch the
      // previous revision's destination just to fill an inactive control.
      container.inert = true;
      container.textContent = this.altText;
      return container;
    }
    previousImage ??= this.previousImage?.deref();
    this.previousImage = undefined;
    const mount: ImageMount = {
      disposed: false, sourceFrom: () => this.sourceFrom, presentationHandle: null,
      fullscreenViewer: null
    };
    container.__meoImageMount = mount;
    if (this.sourceVisible) container.classList.add('meo-md-image-with-source');
    if (this.url.startsWith(WIKI_IMAGE_SCHEME)) container.dataset.tooltipKind = 'description';

    if (this.linkUrl) {
      container.classList.add('meo-md-image-linked');
      container.setAttribute('data-meo-link-href', this.linkUrl);
    }

    if (!this.url) {
      this.renderFallback(container);
      return container;
    }
    if (this.pointerInteractionOwner === 'widget') {
      this.attachImagePointerInteractions(container, mount);
    }

    const showFallback = () => {
      if (mount.disposed) return false;
      mount.disposeToolbar?.();
      mount.disposeToolbar = undefined;
      this.renderFallback(container);
      const target = container.firstElementChild as HTMLElement;
      const controls = this.createImageControls(null, mount, view);
      container.append(controls);
      mount.disposeToolbar = this.attachImageToolbar(container, target, controls);
      return true;
    };
    const presentationHandle = this.presentationFactory.create({
      reportRefreshFailure: () => {
        const controls = container.querySelector<HTMLElement>('.meo-md-image-controls');
        if (controls) reportBlockFailure(controls, getUiStrings(this.uiLanguage).refreshImageFailed);
      },
      showFallback: () => {
        if (!previousImage || mount.disposed) return showFallback();
        // The authored image reference is unchanged. Hand its decoded
        // element to the new mount, without the old toolbar or handlers.
        const retained = previousImage;
        previousImage = undefined;
        retained.inert = true;
        container.replaceChildren(retained);
        const stillWaiting = () => !mount.disposed && retained.parentNode === container;
        void mount.presentationHandle!.whenCurrentPresentationSettles().then(() => {
          // A failed request can settle without another projection. Show
          // its real fallback, never a permanent copy of the previous asset.
          if (stillWaiting()) return this.preserveImageLayoutChange(container, view, () => stillWaiting() && showFallback());
        });
        return true;
      },
      showImage: (loadedImage) => {
        if (mount.disposed) return false;
        previousImage = undefined;
        const image = this.createDisplayImage(loadedImage);
        delete container.dataset.tooltip;
        container.classList.remove('meo-md-image-fallback');
        mount.disposeToolbar?.();
        const controls = this.createImageControls(image, mount, view);
        container.replaceChildren(image, controls);
        mount.disposeToolbar = this.attachImageToolbar(container, image, controls);
        return true;
      },
      preserveLayoutChange: (apply) => this.preserveImageLayoutChange(container, view, apply),
      isVisible: () => {
        if (mount.disposed || !container.isConnected) return false;
        const bounds = container.getBoundingClientRect();
        const viewport = view?.scrollDOM.getBoundingClientRect() ?? {
          top: 0,
          right: window.innerWidth,
          bottom: window.innerHeight,
          left: 0
        };
        return bounds.bottom > viewport.top
          && bounds.top < viewport.bottom
          && bounds.right > viewport.left
          && bounds.left < viewport.right;
      }
    });
    mount.presentationHandle = presentationHandle;
    const wikiPresentation = { url: this.url, handle: presentationHandle, reportIssue: (issue?: string) => {
      if (mount.disposed) return;
      if (issue) container.dataset.tooltip = issue; else delete container.dataset.tooltip;
    } };
    if (this.url.startsWith(WIKI_IMAGE_SCHEME)) {
      wikiImagePresentations.add(wikiPresentation);
      mount.wikiPresentation = wikiPresentation;
    }
    container.addEventListener(IMAGE_PRESENTATION_DISPOSE_EVENT, () => {
      this.destroy(container);
    }, { once: true });
    presentationHandle.present(this.fallbackText(), this.url);
    return container;
  }

  createDisplayImage(cachedImage: HTMLImageElement): HTMLImageElement {
    // The adapter transfers an owned projection, including the decoded node
    // for its first display. A new clone would discard that readiness.
    const img = cachedImage;
    img.className = 'meo-md-image-img';
    img.alt = this.altText;
    img.loading = 'eager';
    const width = cachedImage.naturalWidth || cachedImage.width, height = cachedImage.naturalHeight || cachedImage.height;
    const intrinsic = this.presentationFactory.getIntrinsicSize(this.url) ?? (width > 0 && height > 0 ? { width, height } : null);
    this.applyDisplayImageSize(img, intrinsic);
    return img;
  }

  private applyDisplayImageSize(img: HTMLImageElement, intrinsic: { width: number; height: number } | null): void {
    if (intrinsic) {
      // cloneNode retains src, but not the decoded resource's intrinsic box.
      // Reserve the same constrained geometry before the clone's load event.
      img.width = intrinsic.width;
      img.height = intrinsic.height;
      img.style.aspectRatio = `${intrinsic.width} / ${intrinsic.height}`;
      if (!this.width && !this.height) img.style.width = `var(--meo-html-image-width, ${intrinsic.width * Math.min(1, 240 / intrinsic.height)}px)`;
    }
    if (this.width) { img.width = this.width; img.style.width = `${this.width}px`; }
    if (this.height) { img.height = this.height; img.style.height = `${this.height}px`; }
    if (this.displayImageStyle) img.style.cssText += `; ${this.displayImageStyle}`;
  }

  private attachImagePointerInteractions(container: HTMLElement, mount: ImageMount): void {
    const isControlTarget = (target: EventTarget | null) => (
      target instanceof Element && target.closest('.meo-md-image-controls') !== null
    );
    const activateSource = () => {
      const from = mount.sourceFrom();
      if (from === null || mount.disposed || container.inert) return;
      container.dispatchEvent(new CustomEvent('meo-activate-image', {
        bubbles: true,
        detail: { from }
      }));
    };
    container.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || isControlTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey) {
        // This widget opens on click; do not also navigate through CodeMirror's
        // pointerdown handler before the same gesture reaches the widget.
        if (this.linkUrl && isPrimaryModifierPointerClick(event)) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    });
    container.addEventListener('click', (event) => {
      if (isControlTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        event.stopPropagation();
        if (isPrimaryModifierPointerClick(event)) this.openLinkedImage(container);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      activateSource();
    });
  }

  openLinkedImage(target: HTMLElement): void {
    if (!this.linkUrl) return;
    target.dispatchEvent(new CustomEvent('meo-open-link', {
      bubbles: true,
      detail: { href: this.linkUrl }
    }));
  }

  preserveImageLayoutChange(
    container: HTMLElement,
    view: EditorView | undefined,
    apply: () => boolean
  ): boolean | Promise<boolean> {
    if (!view || !container.isConnected) {
      return apply();
    }

    const controller = getViewportController(view);
    const mount = (container as ImageElement).__meoImageMount;
    const sourceFrom = mount ? mount.sourceFrom() : this.sourceFrom;
    if (controller && sourceFrom !== null) {
      return new Promise<boolean>((resolve, reject) => {
        controller.preserveLayoutChange({
          element: container,
          from: sourceFrom,
          to: sourceFrom
        }, () => {
          try {
            resolve(apply());
          } catch (error) {
            reject(error);
          }
        });
      });
    }
    const projected = apply();
    view.requestMeasure();
    return projected;
  }

  get sourceFrom(): number | null {
    return this.sourceFromResolver ? this.sourceFromResolver() : this.initialSourceFrom;
  }

  fallbackText(): string {
    const wikiTarget = wikiTargetFromImageSrc(this.url);
    if (wikiTarget !== null) return `![[${wikiTarget}${this.width ? `|${this.width}${this.height ? `x${this.height}` : ''}` : ''}]]`;
    return `![${this.altText}](${this.url})`;
  }

  private attachImageToolbar(container: HTMLElement, image: HTMLElement, controls: HTMLElement): () => void {
    const owner = container.ownerDocument;
    const browser = owner.defaultView!;
    const lifetime = new AbortController();
    let tracking: AbortController | undefined;
    let resize: ResizeObserver | undefined;
    let frame: number | undefined;
    const hide = () => {
      delete controls.dataset.meoImageHover;
      tracking?.abort();
      tracking = undefined;
      resize?.disconnect();
      resize = undefined;
      if (frame !== undefined) browser.cancelAnimationFrame(frame);
      frame = undefined;
    };
    const show = () => {
      if (tracking || !container.isConnected) return;
      const scroller = container.closest<HTMLElement>('.cm-scroller');
      const place = () => {
        if (!container.isConnected || !placeImageToolbar(image, controls, scroller)) hide();
      };
      const schedule = () => {
        if (frame === undefined) frame = browser.requestAnimationFrame(() => {
          frame = undefined;
          place();
        });
      };
      controls.dataset.meoImageHover = 'true';
      place();
      if (!controls.hasAttribute('data-meo-image-hover')) return;
      tracking = new AbortController();
      const { signal } = tracking;
      owner.addEventListener('scroll', schedule, { capture: true, passive: true, signal });
      browser.addEventListener('resize', schedule, { signal });
      resize = new ResizeObserver(schedule);
      resize.observe(image);
      if (scroller) resize.observe(scroller);
    };
    controls.addEventListener('focusin', show, { signal: lifetime.signal });
    controls.addEventListener('focusout', () => { if (!container.matches(':hover, :focus-within')) hide(); }, { signal: lifetime.signal });
    container.addEventListener('pointerenter', show, { signal: lifetime.signal });
    container.addEventListener('pointermove', show, { signal: lifetime.signal, passive: true });
    container.addEventListener('pointerleave', hide, { signal: lifetime.signal });
    if (container.matches(':hover')) show();
    return () => {
      hide();
      lifetime.abort();
    };
  }

  private imageNode(view: EditorView, start: number) {
    let node = currentSyntaxTree(view.state).resolveInner(start, 1);
    while (node.parent && node.name !== 'Image') node = node.parent;
    return node.name === 'Image' && node.from === start ? node : null;
  }

  private markdown(start: number | null, view?: EditorView): string {
    if (view && start !== null) {
      const image = this.imageNode(view, start);
      if (image) {
        const range = imageMarkdownRange(image);
        return view.state.doc.sliceString(range.from, range.to);
      }
    }
    return wikiTargetFromImageSrc(this.url) !== null ? this.fallbackText() : imageAsMarkdown(this.url, this.altText, this.linkUrl);
  }

  private replacementRange(view: EditorView, start: number | null): { from: number; to: number } | null {
    if (start === null || view.state.readOnly) return null;
    const { doc } = view.state;
    if (this.sourceFromResolver) {
      if (this.imageUrlOffset === undefined) return null;
      const from = start + this.imageUrlOffset;
      const target = wikiTargetFromImageSrc(this.url) ?? this.url;
      return doc.sliceString(from, from + target.length) === target ? { from, to: from + target.length } : null;
    }
    const image = this.imageNode(view, start);
    if (!image) return null;
    const wiki = wikiTargetFromImageSrc(this.url);
    if (wiki !== null) {
      const from = start + 3;
      return doc.sliceString(from, from + wiki.length) === wiki ? { from, to: from + wiki.length } : null;
    }
    const url = image.getChild('URL');
    if (!url) return null;
    const raw = doc.sliceString(url.from, url.to);
    const value = stripMarkdownImageTitle(raw);
    if (value !== this.url) return null;
    const inset = value.startsWith('<') && value.endsWith('>') ? 1 : 0;
    const from = url.from + raw.indexOf(value);
    return { from: from + inset, to: from + value.length - inset };
  }

  private replaceImage(view: EditorView, controls: HTMLElement, start: number | null): void {
    const range = this.replacementRange(view, start);
    const original = view.state.doc;
    const failed = () => reportBlockFailure(controls, getUiStrings(this.uiLanguage).replaceImageFailed);
    if (!range) { failed(); return; }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      const valid = () => controls.isConnected && view.state.doc === original && !view.state.readOnly;
      try {
        if (!valid() || !file.type.startsWith('image/')) { failed(); return; }
        const saved = await saveImageBlob(file, file.type);
        if (!valid()) { failed(); return; }
        const insert = this.url.startsWith(WIKI_IMAGE_SCHEME) ? saved.path : encodeMarkdownPath(saved.path);
        view.dispatch({ changes: { ...range, insert }, userEvent: 'input.replace' });
      } catch { failed(); }
    }, { once: true });
    input.click();
  }

  private createImageControls(img: HTMLImageElement | null, mount: ImageMount, view?: EditorView): HTMLElement {
    const strings = getUiStrings(this.uiLanguage);
    const controls = document.createElement('div');
    controls.className = 'meo-visual-controls meo-md-image-controls';
    if (this.linkUrl) {
      const fragment = this.linkUrl.startsWith('#');
      const link = document.createElement('button');
      link.type = 'button';
      link.dataset.tooltipLinkHref = this.linkUrl;
      link.dataset.tooltipKind = 'description';
      link.dataset.tooltip = this.linkUrl;
      link.setAttribute('aria-label', fragment ? strings.jumpWithinDocument : strings.openLink);
      link.append(createLinkOpenIcon(fragment, 16));
      link.addEventListener('click', event => {
        event.preventDefault(); event.stopPropagation(); this.openLinkedImage(link);
      });
      link.className = 'meo-visual-control-btn meo-md-image-control-btn';
      controls.append(link);
    }
    const createRefresh = () => {
      const refresh = blockAction(document, RefreshCw, strings.refreshImage, () => {
        const work = mount.presentationHandle?.refresh();
        if (!work) return;
        refresh.setAttribute('aria-disabled', 'true');
        void work.finally(() => refresh.setAttribute('aria-disabled', 'false'));
      });
      return refresh;
    };
    const primary = img ? blockAction(document, Maximize2, strings.fullscreenImage,
      () => this.openFullscreen(img.currentSrc || img.src, mount, view, primary)) : createRefresh();
    primary.className = 'meo-visual-control-btn meo-md-image-control-btn';
    primary.dataset.tooltip = primary.getAttribute('aria-label')!;
    controls.append(primary);
    addBlockMenu(controls, this.uiLanguage, () => {
      const items = img ? [createRefresh()] : [];
      items.push(blockAction(document, RefreshCw, strings.refreshAllImages, () => this.presentationFactory.reload.refreshAll()));
      if (view && !view.state.readOnly && (this.imageUrlOffset !== undefined
        || !this.sourceFromResolver && this.replacementRange(view, mount.sourceFrom()))) {
        items.push(blockAction(document, ImagePlus, strings.replaceImage, () => this.replaceImage(view, controls, mount.sourceFrom())));
      }
      const external = blockAction(document, AppWindow, /^https?:/i.test(this.url) ? strings.openImageInBrowser : strings.openWithSystemApp,
        () => openImageExternally(this.url));
      external.setAttribute('aria-disabled', String(/^(data|blob):/i.test(this.url)));
      items.push(external);
      const copies = imageCopyActions(controls, this.uiLanguage, () => img, this.url,
        url => vscodeApi?.postMessage({ type: 'copyImageAbsolutePath', url }),
        () => this.markdown(mount.sourceFrom(), view), () => resolveEmbeddedImageSrc(this.url));
      return [items, copies];
    });
    return controls;
  }

  private openFullscreen(src: string, mount: ImageMount, view: EditorView | undefined, trigger: HTMLElement): void {
    if (!src || mount.disposed || mount.fullscreenViewer) return;
    const origin: GalleryImage = { source: () => src, alt: this.altText, locate() {} };
    const images = view ? liveGallery(view, mount, origin, this.presentationFactory.reload) : [origin];
    mount.fullscreenViewer = openImageFullscreen({
      images, initial: images.indexOf(origin), uiLanguage: this.uiLanguage,
      pointerDriven: !trigger.matches(':focus-visible'),
      onClose: (userClosed, pointer) => {
        mount.fullscreenViewer = null;
        if (userClosed && !pointer && trigger.isConnected) trigger.focus({ preventScroll: true });
      }
    });
  }

  private closeFullscreen(mount: ImageMount): void {
    mount.fullscreenViewer?.close();
    mount.fullscreenViewer = null;
  }

  renderFallback(container: HTMLElement): void {
    container.classList.add('meo-md-image-fallback');
    const issue = wikiImageIssues.get(this.url);
    if (issue) container.dataset.tooltip = issue;
    const intrinsicSize = this.url ? this.presentationFactory.getIntrinsicSize(this.url) : null;
    if (intrinsicSize || (this.width && this.height)) {
      const placeholder = document.createElement('img');
      placeholder.className = 'meo-md-image-size-placeholder';
      placeholder.alt = this.fallbackText();
      if (!this.linkUrl) {
        placeholder.dataset.tooltip = this.fallbackText();
        placeholder.dataset.tooltipKind = 'description';
      }
      placeholder.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
      this.applyDisplayImageSize(placeholder, intrinsicSize);
      container.replaceChildren(placeholder);
      return;
    }
    const fallback = document.createElement('code');
    fallback.className = 'meo-md-image-fallback-text';
    fallback.textContent = this.fallbackText();
    container.replaceChildren(fallback);
  }

  ignoreEvent(event: Event): boolean {
    if (event.type.startsWith('pointer') || event.type.startsWith('mouse')) {
      return false;
    }
    return true;
  }

  destroy(dom: HTMLElement): void {
    const container = dom as ImageElement;
    const mount = container.__meoImageMount;
    if (!mount) return;
    delete container.__meoImageMount;
    mount.disposed = true;
    mount.disposeToolbar?.();
    mount.disposeToolbar = undefined;
    if (mount.wikiPresentation) wikiImagePresentations.delete(mount.wikiPresentation);
    mount.wikiPresentation = undefined;
    mount.presentationHandle?.dispose();
    mount.presentationHandle = null;
    this.closeFullscreen(mount);
  }
}

/** Disposes nested image projections before an owning widget replaces their DOM. */
export function disposeImagePresentations(root: ParentNode): void {
  if (root instanceof HTMLElement && root.classList.contains('meo-md-image')) {
    root.dispatchEvent(new Event(IMAGE_PRESENTATION_DISPOSE_EVENT));
  }
  for (const image of root.querySelectorAll<HTMLElement>('.meo-md-image')) {
    image.dispatchEvent(new Event(IMAGE_PRESENTATION_DISPOSE_EVENT));
  }
}

export interface ImageGroupItem {
  url: string;
  altText: string;
  linkUrl: string;
  sourceFrom: number;
  reference?: ImageReference;
  width?: number;
  height?: number;
}

export class ImageGroupWidget extends WidgetType {
  suspendReferences(): ImageGroupWidget | undefined {
    if (!this.items.some(item => item.reference && !item.reference.pending)) return;
    return new ImageGroupWidget(this.items.map(item => item.reference
      ? { ...item, reference: { ...item.reference, pending: true } } : item),
      this.presentationFactory, this.uiLanguage);
  }

  [mapLiveWidgetPositions](changes: ChangeDesc): WidgetType {
    const items = this.items.map(item => ({ ...item, sourceFrom: changes.mapPos(item.sourceFrom, 1) }));
    return items.every((item, index) => item.sourceFrom === this.items[index].sourceFrom) ? this
      : new ImageGroupWidget(items, this.presentationFactory, this.uiLanguage);
  }
  readonly items: readonly ImageGroupItem[];
  private readonly widgets: ImageWidget[];

  constructor(
    items: readonly ImageGroupItem[],
    private readonly presentationFactory: ImagePresentationFactory,
    private readonly uiLanguage: UiLanguage = 'en'
  ) {
    super();
    this.items = items.map((item) => ({ ...item }));
    this.widgets = this.items.map((item) => new ImageWidget(
      item.url,
      item.altText,
      item.linkUrl,
      item.sourceFrom,
      presentationFactory,
      { uiLanguage, width: item.width, height: item.height, reference: item.reference }
    ));
  }

  eq(other: ImageGroupWidget): boolean {
    return other instanceof ImageGroupWidget && other.widgets.length === this.widgets.length
      && other.widgets.every((widget, index) => widget.eq(this.widgets[index]));
  }

  updateDOM(dom: HTMLElement, view: EditorView, previous: WidgetType): boolean {
    if (!(previous instanceof ImageGroupWidget) || previous.widgets.length !== this.widgets.length
      || dom.children.length !== this.widgets.length) return false;
    // One changed resource must not detach its siblings. Their source
    // offsets may also have moved, even when the resources are unchanged.
    this.widgets.forEach((widget, index) => {
      const child = dom.children[index] as HTMLElement, prior = previous.widgets[index];
      if (widget.eq(prior) || widget.updateDOM(child, view, prior)) return;
      const replacement = widget.toDOM(view);
      prior.destroy(child);
      child.replaceWith(replacement);
    });
    return true;
  }

  toDOM(view?: EditorView): HTMLElement {
    const group = document.createElement('div');
    group.className = 'meo-md-image-group';
    group.append(...this.widgets.map((widget) => widget.toDOM(view)));
    return group;
  }

  ignoreEvent(event: Event): boolean {
    if (event.type.startsWith('pointer') || event.type.startsWith('mouse')) {
      return false;
    }
    return true;
  }

  destroy(dom: HTMLElement): void {
    disposeImagePresentations(dom);
  }
}

function findChildNode(node: any, name: string): any {
  for (let child = (node.node ?? node).firstChild; child; child = child.nextSibling) {
    if (child.name === name) {
      return child;
    }
  }
  return null;
}

function stripMarkdownImageTitle(url: string): string {
  const title = /^(.*?)\s+(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^)\\]|\\.)*\))\s*$/.exec(url);
  return (title?.[1] ?? url).trim();
}

export function getImageData(state: any, node: any): Omit<ImageGroupItem, 'sourceFrom'> {
  const wiki = parseWikiReference(state.doc.sliceString(node.from, node.to));
  if (wiki?.embed && isWikiImageTarget(wiki.target)) return { url: wikiImageSrc(wiki.target), altText: wiki.label, linkUrl: '', width: wiki.width, height: wiki.height };
  const urlNode = findChildNode(node, 'URL');
  const rawUrl = urlNode ? state.doc.sliceString(urlNode.from, urlNode.to).trim() : hrefFromSourceLinkNode(state, node.node ?? node);
  const url = stripMarkdownImageTitle(rawUrl);

  let altText = '';
  const imageText = state.doc.sliceString(node.from, node.to);
  const altMatch = /!\[((?:\\.|[^\]\\])*)\]/.exec(imageText);
  if (altMatch) {
    altText = altMatch[1].replace(/\\([\\`*_[\]<>&])/g, '$1');
  }

  const syntax = node.node ?? node;
  const linkUrl = getEnclosingSourceLinkHref(state, syntax);
  let link = syntax.parent;
  while (link && link.name !== 'Link') link = link.parent;
  const image = { url, altText, linkUrl };
  return !urlNode || link && !findChildNode(link, 'URL') ? { ...image, reference: { sourceText: imageText } } : image;
}
