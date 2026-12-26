import './browser-page-identity-test-helpers';
import '../webview/src/index';
import { EditorView } from '@codemirror/view';
import { getViewportController } from '../webview/src/helpers/viewportController';
import { usesLargeDocumentDerivedWorkBudget } from '../webview/src/editor/liveInputDerivedWork';
import { getLivePresentationBand } from '../webview/src/helpers/liveViewportPresentation';

(window as any).__nativeReading = () => {
  const view = EditorView.findFromDOM(document.querySelector<HTMLElement>('.editor-host > .cm-editor')!)!;
  return { view, viewport: getViewportController(view), bounded: usesLargeDocumentDerivedWorkBudget(view.state),
    band: getLivePresentationBand(view.state) };
};
