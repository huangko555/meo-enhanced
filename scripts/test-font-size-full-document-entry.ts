import { EditorView } from '@codemirror/view';
import './browser-page-identity-test-helpers';
import '../webview/src/index';
import { getLiveRenderedBlockAtLine } from '../webview/src/helpers/liveRenderedBlocks';
import { getViewportController } from '../webview/src/helpers/viewportController';

function requireViewportController(view: EditorView) {
  const controller = getViewportController(view);
  if (!controller) throw new Error('Font checks require a mounted editor viewport');
  return controller;
}

(window as any).__fontTestView = () => EditorView.findFromDOM(
  document.querySelector<HTMLElement>('.editor-host > .cm-editor')!
);

(window as any).__fontTestTableBodyLines = (lines: number[]) => {
  const view = (window as any).__fontTestView() as EditorView;
  return lines.filter(line => {
    const block = getLiveRenderedBlockAtLine(view.state, line);
    return block?.kind === 'table' && line > block.startLine && line !== block.delimiterLine;
  });
};

(window as any).__fontTestScrollToLine = (lineNumber: number, tableBody = false) => {
  const view = (window as any).__fontTestView() as EditorView;
  const controller = requireViewportController(view);
  if (tableBody) {
    controller.revealTableRow(view.state.doc.line(lineNumber).from, lineNumber, 'top', controller.beginNavigationReveal());
    return;
  }
  controller.revealPositionUntilStable(view.state.doc.line(lineNumber).from,
    { y: 'start', geometry: 'line-block' }, controller.beginNavigationReveal());
};

(window as any).__fontTestPreserveLayout = (mutate: () => void) => {
  const view = (window as any).__fontTestView() as EditorView;
  requireViewportController(view).preserveDocumentAnchorWhileMutation(mutate, true);
};

// CodeMirror can compensate for a late height-map receipt after DOM observers.
// Drive that existing post-measure boundary without adding a second owner.
(window as any).__fontTestMeasuredScrollRewrite = (delta: number) => {
  const view = (window as any).__fontTestView() as EditorView;
  view.scrollDOM.scrollTop += delta;
  requireViewportController(view).reconcileAfterEditorUpdate(undefined, true);
};
