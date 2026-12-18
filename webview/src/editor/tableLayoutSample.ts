import { Image as ImageIcon, createElement } from 'lucide';

export type SampleServices = {
  contentStyles: string;
  renderInline(value: string): string;
  resolveImage(src: string, signal: AbortSignal): Promise<string | null>;
};

const formatting = new Set(['strong', 'b', 'em', 'i', 's', 'del', 'code', 'mark', 'sup', 'sub', 'u', 'kbd']);
const omitted = new Set(['script', 'style', 'iframe', 'object', 'noscript', 'svg', 'template']);

/** Render a read-only excerpt. Never mount author markup, attributes or interactive links. */
export function createTableSampleRenderer(imageLabel: string, signal: AbortSignal, services: SampleServices) {
  const template = document.createElement('template');
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = '13px system-ui';
  const sources = new WeakMap<Element, string>();
  const images = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      images.unobserve(target);
      const src = sources.get(target);
      if (!src || signal.aborted) continue;
      void services.resolveImage(src, signal).then(url => {
        if (!url || signal.aborted) return;
        const image = document.createElement('img');
        image.alt = target.textContent ?? '';
        image.referrerPolicy = 'no-referrer';
        image.onload = () => {
          if (!signal.aborted) target.replaceChildren(image);
        };
        image.src = url;
      }).catch(() => { /* Keep the icon and the accessible caption for missing attachments. */ });
    }
  });
  signal.addEventListener('abort', () => images.disconnect(), { once: true });

  // A null parent measures the unshown rows without mounting cells or loading images.
  return (parent: HTMLElement | null, raw: string) => {
    const limit = 8192;
    // Keep a pasted image intact without feeding its base64 payload to the
    // inline parser or displaying a cut-off data URL as cell text.
    const embedded = new Map<string, string>();
    const compact = raw.length > limit ? raw.replace(/data:image\/[\w.+-]+;base64,[a-z0-9+/=]+/gi, src => {
      const key = 'meo-sample-image:' + embedded.size;
      embedded.set(key, src);
      return key;
    }) : raw;
    const value = compact.length > limit ? compact.slice(0, limit) + '…' : compact;
    let line = '', widest = 0, extra = 0;
    const finishLine = () => {
      widest = Math.max(widest, measure.measureText(line.slice(0, 400)).width + extra);
      line = '';
      extra = 0;
    };
    const append = (element: HTMLElement | null, source: Node, depth: number) => {
      if (source.nodeType === Node.TEXT_NODE || depth > 24) {
        const text = source.textContent ?? '';
        element?.append(text);
        line += text;
        return;
      }
      if (!(source instanceof Element)) return;
      const tag = source.localName;
      if (omitted.has(tag)) return;
      if (tag === 'br') {
        element?.append(document.createElement('br'));
        finishLine();
        return;
      }
      if (tag === 'img') {
        const url = source.getAttribute('src')?.trim() ?? '';
        const src = embedded.get(url) ?? url;
        const name = !/^(data:|blob:)/i.test(src) && src.split(/[?#]/)[0].split(/[\\/]/).pop();
        const label = source.getAttribute('alt')?.trim() || name || imageLabel;
        line += label;
        extra += 50;
        if (!element) return;
        const figure = document.createElement('span');
        figure.className = 'meo-layout-image';
        figure.append(createElement(ImageIcon, { width: 16, height: 16 }), label);
        element.append(figure);
        if (src) {
          sources.set(figure, src);
          images.observe(figure);
        }
        return;
      }
      let target = element;
      if (tag === 'code' || tag === 'kbd') extra += 10;
      if (element && (formatting.has(tag) || tag === 'a')) {
        target = document.createElement(tag === 'a' ? 'span' : tag);
        if (tag === 'a') target.className = 'meo-layout-link';
        element.append(target);
      }
      for (const child of source.childNodes) append(target, child, depth + 1);
    };
    if (/[\\*_~=<`\[&!^]/.test(value)) {
      // A template parses inertly. Only copy text and the small allowlist above.
      template.innerHTML = services.renderInline(value.replace(/\\\|/g, '|'));
      for (const child of template.content.childNodes) append(parent, child, 0);
    } else {
      parent?.append(value);
      line = value;
    }
    finishLine();
    return widest;
  };
}
