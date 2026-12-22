let reloadSequence = 0;

/** Shared by the document's Live and Preview surfaces, including later mounts. */
export class DocumentImageReload {
  private version = 0;
  private readonly listeners = new Set<() => void>();

  get revision() { return this.version; }

  refreshAll() {
    this.version = ++reloadSequence;
    for (const listener of this.listeners) listener();
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  source = (source: string) => this.version ? cacheBustedImageSource(source, this.version) : source;
}

/** Reload a resolved resource without changing its authored destination. */
export function cacheBustedImageSource(source: string, version = ++reloadSequence): string {
  if (!source || /^(?:data:|blob:)/i.test(source)) return source;
  const hashAt = source.indexOf('#');
  const base = hashAt >= 0 ? source.slice(0, hashAt) : source;
  const hash = hashAt >= 0 ? source.slice(hashAt) : '';
  return `${base}${base.includes('?') ? '&' : '?'}meoReload=${version}${hash}`;
}
