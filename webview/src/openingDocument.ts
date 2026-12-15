import { createOpeningTextReceiver } from '../../src/protocol/openingText';
import { openingTextId, webviewPageId } from './adapters/webviewBootstrap';
import { cancelOpeningMarkdown, prepareOpeningMarkdown } from './editor/openingMarkdownWorker';

// Bootstrap and the UI share a single receiver. Replaying an opening packet
// after the UI loads cannot decode or transfer its detached buffer twice.
let pending: string | undefined;
let stage = (text: string | undefined) => { pending = text; };

let resolve = createOpeningTextReceiver(openingTextId, webviewPageId,
  (text, binary, mode, latex) => {
    prepareOpeningMarkdown(document.body.dataset.meoMarkdownWorkerSrc, text, latex, binary, mode);
    stage(text);
  },
  () => {
    pending = undefined;
    stage(undefined);
    cancelOpeningMarkdown();
  });

export function resolveOpeningText(data: unknown): unknown {
  return resolve(data);
}

export function abandonOpeningDocument(): void {
  pending = undefined;
  resolve = () => undefined;
  cancelOpeningMarkdown();
}

export function connectOpeningDocument(receive: typeof stage): void {
  stage = receive;
  if (pending === undefined) return;
  // The browser can still be waiting for this module task to finish before
  // delivering the first worker message. Let parsing overlap the large Text
  // build. If init wins the race, the session already owns its snapshot and
  // ignores staging. A replacement or abandoned page drops the pending text.
  window.setTimeout(() => {
    if (pending === undefined) return;
    const text = pending;
    pending = undefined;
    receive(text);
  }, 0);
}
