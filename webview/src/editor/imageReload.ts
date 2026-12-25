import { isLocalImagePath } from '../../../src/foundation/linkDestination';
import { WIKI_IMAGE_SCHEME } from '../../../src/foundation/wikiReference';

let reloadSequence = 0;

/** Shared by the document's Live and Preview surfaces, including later mounts. */
export class DocumentImageReload {
  private version = 0;
  private scope: 'all' | 'disk' = 'all';
  private readonly listeners = new Set<(scope: 'all' | 'disk') => void>();

  get revision() { return this.version; }
  get refreshScope() { return this.scope; }

  refreshAll() {
    this.version = ++reloadSequence;
    this.scope = 'all';
    for (const listener of this.listeners) listener('all');
  }

  // Presenting disk text already invalidates Live's pool and restarts its
  // mounted images. Advance their URLs without starting a second batch.
  diskReloaded() {
    this.version = ++reloadSequence;
    this.scope = 'disk';
    for (const listener of this.listeners) listener('disk');
  }

  includes(authored: string) {
    return this.scope === 'all' || authored.startsWith(WIKI_IMAGE_SCHEME) || isLocalImagePath(authored);
  }

  subscribe(listener: (scope: 'all' | 'disk') => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // A local file may resolve to an HTTPS Webview URL. Classify the original.
  source = (source: string, authored = source) => {
    return this.version && this.includes(authored) ? cacheBustedImageSource(source, this.version) : source;
  };
}

/** Reload a resolved resource without changing its authored destination. */
export function cacheBustedImageSource(source: string, version = ++reloadSequence): string {
  if (!source || /^(?:data:|blob:)/i.test(source)) return source;
  const hashAt = source.indexOf('#');
  const base = hashAt >= 0 ? source.slice(0, hashAt) : source;
  const hash = hashAt >= 0 ? source.slice(hashAt) : '';
  return `${base}${base.includes('?') ? '&' : '?'}meoReload=${version}${hash}`;
}
