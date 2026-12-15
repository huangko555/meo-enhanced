// Separate HTML entry so the Host can prepare the document while index.js loads.
import { openingTextId, stopBuffering, waitForOpeningText } from './adapters/webviewBootstrap';
import { preloadClassicWorker } from './adapters/classicWorkerTransport';
import { prepareOpeningFlowchart } from './adapters/mermaidOpening';
import { abandonOpeningDocument, resolveOpeningText } from './openingDocument';

// Start the empty worker before the first validated document packet.
const uri = document.body.dataset.meoMarkdownWorkerSrc;
if (uri && document.documentElement.hasAttribute('data-meo-preload-markdown')) {
  void preloadClassicWorker(uri);
}
const entry = document.querySelector<HTMLLinkElement>('link[data-meo-entry]');
if (openingTextId && entry) {
  // Do not await this at module scope. The frame must finish loading to
  // receive the document. The regular init still owns the live revision.
  void waitForOpeningText().then(data => {
    if (data) resolveOpeningText(data);
    return import(entry.href);
  }).catch(error => {
    stopBuffering();
    abandonOpeningDocument();
    reportError(error);
  });
}
prepareOpeningFlowchart();
// Start decoding the embedded display-math fonts before widget measurements
// or a diagram's font readiness check. A hint never changes parsing.
if (document.documentElement.hasAttribute('data-meo-prepare-math')) {
  for (const font of ['16px KaTeX_Main', 'italic 16px KaTeX_Math', '16px KaTeX_Size2']) {
    void document.fonts?.load(font).catch(() => {});
  }
}
