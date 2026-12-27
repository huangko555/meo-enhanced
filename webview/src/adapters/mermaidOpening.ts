const attemptKey = 'meoMermaidRuntimeLoadAttempt';
declare const __MEO_FLOWCHART_SCRIPTS__: readonly string[];
type OpeningModule = { default?: unknown; prepareOpeningFlowchart?: () => void };
let opening: { url: string; promise: Promise<OpeningModule> } | undefined;

// Reuse the actual bootstrap promise. Re-importing even an evaluated URL
// can queue its resolution behind the editor's first layout and font loads.
export function importMermaidRuntime(url: string): Promise<OpeningModule> {
  return opening?.url === url ? opening.promise : import(url);
}

function loadAttempt(): number {
  const attempt = Number(document.documentElement.dataset[attemptKey] ?? '0');
  return Number.isSafeInteger(attempt) && attempt >= 0 ? attempt : 0;
}

export function nextMermaidRuntimeLoadUrl(source: string): string {
  const attempt = loadAttempt();
  if (!attempt) return source;
  return `${source}${source.includes('?') ? '&' : '?'}meoMermaidLoadAttempt=${attempt}`;
}

export function abandonMermaidRuntimeLoadAttempt(): void {
  document.documentElement.dataset[attemptKey] = String(loadAttempt() + 1);
}

function scriptHint(href: string, module: boolean): HTMLLinkElement {
  const link = document.createElement('link');
  link.rel = module ? 'modulepreload' : 'preload';
  link.as = 'script';
  link.crossOrigin = 'anonymous';
  link.href = href;
  link.addEventListener('error', () => link.remove(), { once: true });
  return link;
}

export function preloadElkSource(moduleSrc: string): void {
  if (document.head.querySelector('link[data-meo-elk-preload]')) return;
  const link = scriptHint(new URL('elk-worker-source.js', new URL(moduleSrc, document.baseURI)).href, false);
  link.dataset.meoElkPreload = '';
  document.head.appendChild(link);
}

/** A current, nearby flowchart needs the same scripts as a leading one.
 * Fetch them alongside the entry without executing the engine or starting
 * a worker. Leave other diagram types and standalone fixture bundles lazy. */
export function preloadFlowchartScripts(moduleSrc: string): void {
  if (typeof __MEO_FLOWCHART_SCRIPTS__ === 'undefined') return;
  const base = new URL(moduleSrc, document.baseURI);
  const requested = new Set(Array.from(document.head.querySelectorAll<HTMLLinkElement>(
    'link[rel="modulepreload"], link[rel="preload"][as="script"]'
  ), link => link.href));
  const fragment = document.createDocumentFragment();
  for (const name of ['loader.js', 'mermaidElkLayout.js', ...__MEO_FLOWCHART_SCRIPTS__]) {
    const href = new URL(name, base).href;
    if (!requested.has(href)) fragment.appendChild(scriptHint(href, name === 'loader.js'));
  }
  document.head.appendChild(fragment);
}

/** Load only packaged code while the Host transfers the document. Native
 * module identity shares this import with the renderer. Only the renderer
 * may install the runtime, initialize the theme or submit diagram content. */
export function prepareOpeningFlowchart(): void {
  const moduleSrc = document.body.dataset.meoMermaidModuleSrc;
  if (!moduleSrc || !document.documentElement.hasAttribute('data-meo-prepare-flowchart')) return;
  preloadElkSource(moduleSrc);
  const url = nextMermaidRuntimeLoadUrl(moduleSrc);
  const promise = importMermaidRuntime(url);
  opening = { url, promise };
  void promise.then(module => {
    if (nextMermaidRuntimeLoadUrl(moduleSrc) === url) module.prepareOpeningFlowchart?.();
  }).catch(() => {
    // Rejected module imports are cached by URL. Leave the renderer a fresh
    // attempt without invalidating a newer request after cancellation.
    if (nextMermaidRuntimeLoadUrl(moduleSrc) === url) abandonMermaidRuntimeLoadAttempt();
  });
}
