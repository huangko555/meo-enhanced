import { EditorSelection } from '@codemirror/state';
import { createEditor } from './test-editor-factory';
import { applyBuiltInVisualBaseline } from '../webview/src/helpers/theme';
import { usesLargeDocumentDerivedWorkBudget } from '../webview/src/editor/liveInputDerivedWork';

(globalThis as typeof globalThis & {
  HtmlMathHarness?: {
    createEditor: typeof createEditor;
    applyBuiltInVisualBaseline: typeof applyBuiltInVisualBaseline;
    usesLargeDocumentDerivedWorkBudget: typeof usesLargeDocumentDerivedWorkBudget;
    EditorSelection: typeof EditorSelection;
  };
}).HtmlMathHarness = { createEditor, applyBuiltInVisualBaseline, usesLargeDocumentDerivedWorkBudget, EditorSelection };
