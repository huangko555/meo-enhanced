import darkPlus from '@shikijs/themes/dark-plus';
import { isolateHistory } from '@codemirror/commands';
import { createEditor } from './test-editor-factory';
import { isLiveInputDerivedWorkPending, usesLargeDocumentDerivedWorkBudget } from '../webview/src/editor/liveInputDerivedWork';
import { markdownStructureAvailable } from '../webview/src/editor/markdownStructure';
import { setShikiTheme, type RawVscodeTheme } from '../webview/src/helpers/shikiHighlighter';

setShikiTheme(darkPlus as RawVscodeTheme);

const harness = { createEditor, isolateHistory, isLiveInputDerivedWorkPending, usesLargeDocumentDerivedWorkBudget, markdownStructureAvailable };
(globalThis as typeof globalThis & { CodeBlockLineNumbersHarness?: typeof harness }).CodeBlockLineNumbersHarness = harness;
