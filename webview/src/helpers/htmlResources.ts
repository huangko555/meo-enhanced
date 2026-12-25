import { mapHtmlSrcset } from '../../../src/shared/htmlPolicy';
import { isLocalImagePath } from '../../../src/foundation/linkDestination';
import { htmlStyleHasResources, mapHtmlStyleUrls, withoutHtmlStyleResources } from '../../../src/shared/htmlStyleResources';
import { resolveHtmlStyles } from '../adapters/htmlStylesTransport';

const pendingResources = new WeakMap<Element, Map<string, { source: string; signal: AbortSignal }>>();
type StyleResource = {
  element: Element;
  source: string;
  displayed: string;
  accepted: boolean;
  pending?: AbortSignal;
};
const styleResources = new WeakMap<Element, StyleResource>();
type NativeImageInput = {
  source: string;
  resolved: string | null;
  local: boolean;
  // Keyed by authored URL. Preserve the unmodified delivery URL so another
  // refresh never appends to, or strips, a user-authored query parameter.
  candidates?: Map<string, { base: string; displayed: string }>;
};
const nativeImageSources = new WeakMap<Element, Map<string, NativeImageInput>>();

function rememberInput(element: Element, name: string, input: NativeImageInput): void {
  let inputs = nativeImageSources.get(element);
  if (!inputs) nativeImageSources.set(element, inputs = new Map());
  inputs.set(name, input);
}

function nativeInput(element: Element, name: string): NativeImageInput | undefined {
  const input = nativeImageSources.get(element)?.get(name);
  return input?.resolved === element.getAttribute(name) ? input : undefined;
}

/** Let the browser choose the candidate. Match its concrete URL back to the
 * author's destination, including a local file delivered over HTTPS. */
export function selectedImageSource(image: HTMLImageElement): string {
  const picture = image.closest('picture');
  if (!picture && !image.hasAttribute('srcset')) return imageFallbackSource(image);
  const current = image.currentSrc;
  const candidates = (element: Element) => {
    const urls = nativeInput(element, 'srcset')?.candidates;
    if (urls) for (const [authored, { displayed }] of urls) {
      if (displayed === current) return authored;
      try { if (new URL(displayed, element.baseURI).href === current) return authored; } catch { /* unresolved relative URL */ }
    }
    return '';
  };
  if (current) {
    if (picture) for (const source of picture.querySelectorAll('source[srcset]')) {
      const matched = candidates(source);
      if (matched) return matched;
    }
    const matched = candidates(image);
    if (matched) return matched;
  }
  return imageFallbackSource(image);
}

export function imageFallbackSource(image: HTMLImageElement): string {
  return image.dataset.meoDeferredImageSrc ?? image.dataset.meoPreviewImageSource
    ?? image.dataset.meoHtmlSrc ?? nativeInput(image, 'src')?.source
    ?? nativeInput(image, 'srcset')?.candidates?.keys().next().value ?? '';
}

function buildSrcset(source: string, candidate: (url: string) => { base: string; displayed: string } | undefined): NativeImageInput {
  const candidates: NonNullable<NativeImageInput['candidates']> = new Map();
  let local = false;
  const resolved = mapHtmlSrcset(source, url => {
    local ||= isLocalImagePath(url);
    const entry = candidates.get(url) ?? candidate(url);
    if (!entry?.displayed) return '';
    candidates.set(url, entry);
    return entry.displayed;
  });
  return { source, resolved: resolved || null, candidates, local };
}

async function resolveSrcset(source: string, previous: NativeImageInput | undefined,
  resolve: (url: string) => Promise<string | null>, display: (base: string, url: string) => string,
  refreshRemote = false): Promise<NativeImageInput> {
  const urls = new Map<string, string>();
  mapHtmlSrcset(source, url => { urls.set(url, ''); return url; });
  await Promise.all([...urls.keys()].map(async url => {
    const accepted = previous?.candidates?.get(url);
    if (accepted && !isLocalImagePath(url)) {
      if (refreshRemote) urls.set(url, accepted.base);
      return;
    }
    // Local resources outside the Webview roots arrive as embedded data.
    // A cache-busting URL alone cannot refresh those bytes.
    urls.set(url, await resolve(url) ?? '');
  }));
  return buildSrcset(source, url => {
    const base = urls.get(url);
    return base ? { base, displayed: display(base, url) } : previous?.candidates?.get(url);
  });
}

export function refreshedSrcset(element: Element, resolve: (url: string) => Promise<string | null>,
  reload: (url: string, authored: string) => string): Promise<NativeImageInput> {
  const input = nativeInput(element, 'srcset');
  return resolveSrcset(input?.source ?? element.getAttribute('srcset') ?? '', input, resolve, reload, true);
}

export function applyImageSrcset(element: Element, input: NativeImageInput): void {
  if (input.resolved) element.setAttribute('srcset', input.resolved);
  else element.removeAttribute('srcset');
  rememberInput(element, 'srcset', input);
}

// Re-resolve only local inputs. Keep the last displayed attribute until commit.
export function restoreNativeImageSources(root: ParentNode): void {
  for (const element of root.querySelectorAll('picture source, img, svg image, video')) {
    const inputs = nativeImageSources.get(element);
    if (!inputs) continue;
    for (const [name, { source, resolved, local }] of inputs) {
      const key = 'data-meo-html-' + name;
      if (!local || element.hasAttribute(key) || element.getAttribute(name) !== resolved) continue;
      element.setAttribute(key, source);
    }
  }
}

/** Match each authored attribute independently. Leave its accepted URL on the
 * mounted node, including while a newer disk revision is being resolved. */
export function retainedImageAttributes(from: Element, to: Element): Set<string> | undefined {
  const inputs = nativeImageSources.get(from);
  if (!inputs) return;
  let retained: Set<string> | undefined;
  for (const [name, { source, resolved }] of inputs) {
    if (!resolved || from.getAttribute(name) !== resolved) continue;
    const marker = name === 'srcset' && to.hasAttribute('data-meo-deferred-image-srcset')
      ? 'data-meo-deferred-image-srcset' : 'data-meo-html-' + name;
    if (to.getAttribute(marker) !== source) continue;
    retained ??= new Set();
    retained.add(name);
    retained.add(marker);
    retained.add('data-meo-html-' + name);
  }
  return retained;
}

/** A reading-cache chunk can overlap the mounted band after an edit. Accepted
 * native inputs no longer carry the temporary data-meo-html-* marker. */
export function mountedHtmlSources(root: ParentNode): Set<string> {
  const sources = new Set<string>();
  for (const element of root.querySelectorAll('[data-meo-html-src],[data-meo-html-poster],img[src],video[poster]')) {
    for (const name of ['src', 'poster']) {
      const input = nativeInput(element, name);
      const source = element.getAttribute('data-meo-html-' + name) ?? (input?.resolved ? input.source : null);
      if (source) sources.add(source);
    }
  }
  return sources;
}

export function preserveHtmlStyleResources(from: Element, to: Element): void {
  const style = styleResources.get(from);
  if (style?.accepted && to.getAttribute('style') === style.source && from.getAttribute('style') === style.displayed) {
    to.setAttribute('style', style.displayed);
  }
}

/** A decoded replacement represents the same authored element. Its background
 * can finish resolving on either side of the foreground image commit. */
export function transferHtmlImageResources(from: HTMLImageElement, to: HTMLImageElement): void {
  const style = styleResources.get(from);
  if (style && from.getAttribute('style') === style.displayed) {
    to.setAttribute('style', style.displayed);
    styleResources.delete(from);
    style.element = to;
    styleResources.set(to, style);
  }
  const src = nativeInput(from, 'src');
  if (src) rememberInput(to, 'src', { ...src, resolved: to.getAttribute('src') });
}

export function setHtmlStylesheet(element: HTMLStyleElement, source: string): void {
  const style = styleResources.get(element);
  if (style?.source === source && element.textContent === style.displayed) return;
  // The same style node lives for the whole document. A removed sheet must
  // release its embedded images and invalidate any queued resource commit.
  if (style) styleResources.delete(element);
  if (element.textContent !== source) element.textContent = source;
}

export function htmlStyleHasLocalResources(css: string): boolean {
  const local = (url: string) => !url.trim().startsWith('#') && isLocalImagePath(url);
  for (const match of css.matchAll(/@meo-import\s+["']([^"']+)["']/gi)) if (local(match[1]!)) return true;
  let found = false;
  mapHtmlStyleUrls(css, url => { found ||= local(url); return url; });
  return found;
}

type StyleOptions = {
  signal: AbortSignal;
  // Live supplies the authored sheet without mounting its unresolved URLs.
  authored?: string;
  force?: boolean;
  reloadLocal?: boolean;
  commit(apply: () => void): void;
};

/** Keep the last accepted rule on screen while re-reading its authored URLs.
 * Resolved CSS may contain only data URLs, or an expanded local stylesheet. */
function resolveStyle(element: Element, inline: boolean, options: StyleOptions): void {
  const read = (target: Element) => (inline ? target.getAttribute('style') : target.textContent) ?? '';
  const displayed = read(element);
  const previous = styleResources.get(element);
  const retained = previous?.accepted && previous.displayed === displayed
    && (options.authored === undefined || previous.source === options.authored);
  if (retained && !options.reloadLocal && !options.force) return;
  const source = options.authored ?? (retained ? previous.source : displayed);
  if (!htmlStyleHasResources(source)) return;
  const reload = options.reloadLocal && htmlStyleHasLocalResources(source);
  if (retained && !reload && !options.force) return;
  if (!reload && !options.force && previous?.source === source && previous.pending === options.signal && !options.signal.aborted) return;
  const request: StyleResource = { element, source, displayed, accepted: !!retained, pending: options.signal };
  styleResources.set(element, request);
  const current = () => !options.signal.aborted && styleResources.get(request.element) === request
    && request.element.isConnected && read(request.element) === displayed;
  const rule = inline ? 'x{' + source + '}' : source;
  void resolveHtmlStyles(rule, options.signal).then(css => {
    if (!current()) return;
    if (css === null && retained) { request.pending = undefined; return; }
    const value = css ?? withoutHtmlStyleResources(rule);
    const accepted = inline ? value.slice(value.indexOf('{') + 1, value.lastIndexOf('}')) : value;
    if (retained && accepted === displayed) { request.pending = undefined; return; }
    options.commit(() => {
      if (!current()) return;
      if (inline) request.element.setAttribute('style', accepted);
      else request.element.textContent = accepted;
      request.pending = undefined;
      request.displayed = accepted;
      request.accepted = true;
    });
  });
}

export function resolveHtmlStylesElement(element: HTMLStyleElement, options: StyleOptions): void {
  resolveStyle(element, false, options);
}

/** Reuses the owning surface's resolver, cancellation and geometry commit.
 * Pictures and media stay native elements; an image widget cannot replace a
 * picture's direct img child without breaking browser source selection. */
export function resolveHtmlResources(root: ParentNode, options: {
  resolve(source: string, signal: AbortSignal): Promise<string | null>;
  imageSource?: (resolved: string, authored: string) => string;
  reloadLocal?: boolean;
  signal: AbortSignal;
  commit(apply: () => void, element?: Element): void;
}): void {
  for (const element of root.querySelectorAll<HTMLElement>('[data-meo-html-src],[data-meo-html-poster],[data-meo-html-srcset],[data-meo-html-href],[style]')) {
    if (element.hasAttribute('style')) resolveStyle(element, true, options);
    for (const name of ['src', 'poster', 'srcset', 'href']) {
      const key = `data-meo-html-${name}`;
      const source = element.getAttribute(key);
      if (!source) continue;
      let pending = pendingResources.get(element);
      const previous = pending?.get(name);
      if (previous?.source === source && previous.signal === options.signal && !previous.signal.aborted
        && !(options.reloadLocal && (name === 'srcset' || isLocalImagePath(source)))) continue;
      if (!pending) pendingResources.set(element, pending = new Map());
      const request = { source, signal: options.signal };
      pending.set(name, request);
      const image = name === 'srcset' || name === 'poster' || name === 'href' || element.localName === 'img';
      const display = (base: string, url: string) => image && isLocalImagePath(url) && options.imageSource
        ? options.imageSource(base, url) : base;
      const resolve = async (): Promise<NativeImageInput> => {
        if (name !== 'srcset') {
          const base = await options.resolve(source, options.signal);
          return { source, resolved: base ? display(base, source) : null, local: isLocalImagePath(source) };
        }
        const retained = options.reloadLocal ? nativeInput(element, 'srcset') : undefined;
        return resolveSrcset(source, retained, url => options.resolve(url, options.signal), display);
      };
      void resolve().then(input => {
        if (pending.get(name) !== request) return;
        if (options.signal.aborted) { pending.delete(name); return; }
        options.commit(() => {
          if (pending.get(name) !== request) return;
          pending.delete(name);
          if (options.signal.aborted || !element.isConnected) return;
          if (element.getAttribute(key) !== source) return;
          if (input.resolved) element.setAttribute(name, input.resolved); else element.removeAttribute(name);
          if (image) rememberInput(element, name, input);
          element.removeAttribute(key);
          const media = element.closest<HTMLMediaElement>('audio,video');
          if (media && name === 'src') media.load();
        }, name === 'src' || name === 'poster' || name === 'srcset' ? element : undefined);
      }).catch(() => {
        // A failed/cancelled resolution leaves the source marker available to retry.
        if (pending.get(name) === request) pending.delete(name);
      });
    }
  }
}
