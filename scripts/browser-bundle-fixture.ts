import { gzipSync } from 'node:zlib';
import type { Frame, Page } from 'puppeteer-core';
import { startBrowserPhase } from './browser-phase-timing';

// These matrices inject the same multi-megabyte IIFE into dozens of fresh pages.
// Compress once for the DevTools transport, keeping each page and inline script independent.
export function prepareInlineBundle(source: string) {
  const compressed = gzipSync(source, { level: 1 }).toString('base64');
  const inject = async (page: Page | Frame) => {
    const loaded = await page.evaluate(async payload => {
      const bytes = Uint8Array as typeof Uint8Array & { fromBase64?(value: string): Uint8Array<ArrayBuffer> };
      if (!bytes.fromBase64 || typeof DecompressionStream === 'undefined') return false;
      const stream = new Blob([bytes.fromBase64(payload)]).stream().pipeThrough(new DecompressionStream('gzip'));
      const script = document.createElement('script');
      script.type = 'text/javascript';
      script.text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await new Response(stream).arrayBuffer());
      return new Promise<boolean>((resolve, reject) => {
        script.addEventListener('error', event => reject(new Error(event.message || 'Could not load fixture')), { once: true });
        document.head.appendChild(script);
        resolve(true);
      });
    }, compressed);
    if (!loaded) await page.addScriptTag({ content: source });
  };
  return async (page: Page | Frame) => {
    const finish = startBrowserPhase('inlineBundle');
    try { await inject(page); } finally { finish(); }
  };
}
