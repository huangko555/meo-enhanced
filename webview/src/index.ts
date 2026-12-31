import { overlayScrollbar } from './adapters/overlayScrollbar';
import { bindCommandMenu, revealMenuFocus } from './adapters/commandMenu';
import { openDocumentTableLayout } from './editor/tableLayoutPanel';
import { tableSampleContentStyles } from './documentContentStyles';
import { connectHostMessages, openingTextId, vscode, webviewPageId } from './adapters/webviewBootstrap';
import { connectOpeningDocument, resolveOpeningText } from './openingDocument';
import { cancelOpeningMarkdown, prepareOpeningMarkdown } from './editor/openingMarkdownWorker';
import { createRuleSettings } from './adapters/markdownlintSettings';
import { checkSettings } from './adapters/documentCheckSettings';
import { createMarkdownlint } from './adapters/markdownlint';
import { createDocumentCheck } from './adapters/documentCheck';
import { bindInsertMenu } from './adapters/insertMenu';
import { trackHoverMenu } from './adapters/hoverMenu';
import { commandIcons, stateIcons } from './adapters/commandIcons';
import { createQuickActions, type QuickAction } from './adapters/quickActions';
import { TableLayouts } from './application/tableLayouts';
import { HeadingFolds, currentChapter, coveringFold, visibleFolds, type Chapter } from './application/headingFolds';
import { createExtensionFeatureSettings } from './adapters/extensionFeatureSettings';
import { createVersionInformation, createVersionInformationSource } from './adapters/versionInformation';
import { createFeedbackVersionPopover } from './adapters/feedbackVersionPopover';
import { createWorkspaceDocumentsTransport, createDocumentOperationResponder } from './adapters/workspaceDocuments';
import { mountDocumentViews } from './documentViews';
import { createBlockExportAdapter } from './adapters/blockExportAdapter';
import { renderExportBlocks } from './helpers/blockExport';
import { createDocumentBlocks } from './documentBlocks';
import { createDocumentContentTransport } from './adapters/documentContentTransport';
import { createLoadingPresentation } from './adapters/loadingPresentation';
import { effectiveShortcuts } from '../../src/application/editingPreferences';
import { customShortcutActionTitle, customShortcutTitle, settingsText } from './application/settingsCatalog';
import { canOrganizeLocalAttachments } from './application/operationMenu';
import { version as productVersion } from '../../package.json';
import type { DocumentText, DocumentTextEdit } from '../../src/foundation/documentSnapshot';
import { createDocumentStatisticsReporter } from './adapters/documentStatistics';
import { createSidebarOutlineReporter } from './adapters/sidebarOutline';
import { createEditorFontWheel } from './adapters/editorFontWheel';
import { createImageLocationSettings } from './adapters/imageLocationSettings';
import { createImageStorageTransport } from './adapters/imageStorageTransport';
import { createSettingsWindow, type GeneralSetting } from './adapters/settingsWindow';
import { defaultEditorWhitespace, type EditorWhitespace } from '../../src/foundation/editorWhitespace';
import { DEFAULT_EDITOR_LINE_HEIGHT, normalizeEditorLineHeight } from '../../src/foundation/editorLineHeight';
import { createUiColorsTransport } from './adapters/uiColorsTransport';
import type { UiColors } from '../../src/foundation/uiColors';
import { createPreviewPresetSettings } from './adapters/previewPresetSettings';
import { usesNativeTableWidths, decodeStoredPreviewPresetPreferences, isPreviewPresetEnabled, isPreviewPresetId, previewPresets, type PreviewPresetId } from '../../src/foundation/previewPresets';
import { createPreviewPresetTransport } from './adapters/previewPresetTransport';
import { bindTooltips, createTooltip, type TooltipPlacement } from './adapters/tooltip';
import { createEditingPreferencesTransport } from './adapters/editingPreferencesTransport';
import { createPreviewFontsTransport } from './adapters/previewFontsTransport';
import { createEditorServicesTransport } from './adapters/editorServicesTransport';
import { createAttachmentOrganizer } from './adapters/organizeAttachments';
import { createEditorToast } from './adapters/editorToast';
import { CODE_COPY_FAILED_EVENT } from './helpers/codeBlockControls';
import { defaultInputAssistance, isEditorCommandId, isViewCommand, type EditorCommandId, type EditingPreferences, type EditingPreferencesChange, type ViewCommandId } from '../../src/foundation/editingPreferences';
import { createElement, Command, FileWarning, Heading, Code, Minus, Plus, SquareSplitVertical, Sigma, RotateCcw, Settings, Settings2, Check, ChevronRight, ChevronDown, Ellipsis, Sun, Moon, SunMoon, Languages, Type, CircleQuestionMark, Heart, History, Info } from 'lucide';
import { createCodicon } from './helpers/codicons';
import { DocumentWidth } from './helpers/documentWidthIcon';
import { TableWidthIcon } from './helpers/tableWidthIcon';
import { ZoomReset } from './helpers/zoomResetIcon';
import { createSupportLinkIcon } from './helpers/supportLinkIcon';
import { createContentWidthControl } from './adapters/contentWidthControl';
import { DEFAULT_EDITOR_CONTENT_WIDTH, isEditorContentWidth } from '../../src/foundation/editorContentWidth';
import { initializeDiagramExport } from './helpers/diagramExport';
import { DocumentImageReload } from './editor/imageReload';
import { setImageSrcResolver, initializeImageHandling, resolveImageSrc, settleImageSrcRequest, handleSavedImagePath, handleImagePaste, refreshWikiImagePresentations } from './helpers/images';
import { initializeHtmlStyles, acceptHtmlStyles } from './adapters/htmlStylesTransport';
import { createGitClient } from './helpers/gitClient';
import { createOutlineController } from './helpers/outline';
import { normalizeWikiTarget, replaceWikiLinkStatuses, initializeWikiLinkHandling, collectWikiLinkTargets, requestWikiLinkStatuses, scheduleWikiLinkStatusRefresh, setWikiLinkRefreshContext, cancelPendingWikiStatusRefresh, handleResolvedWikiLinks } from './helpers/wikiLinks';
import { initializeLocalLinkHandling, requestLocalLinkStatuses, invalidateLocalLinkStatuses, scheduleLocalLinkStatusRefresh, setLocalLinkRefreshContext, cancelPendingLocalLinkStatusRefresh, handleResolvedLocalLinks } from './helpers/localLinks';
import { setGitDiffLineHighlightsEnabled } from './helpers/gitDiffLineHighlights';
import { applyToastPalette } from './helpers/uiTheme';
import { applyBuiltInContentBaseline, applyUiVisualBaseline } from './helpers/theme';
import { activateShikiCodeHighlighting, prepareShikiCodeHighlighting, requestShikiTokens, setShikiTheme } from './helpers/shikiHighlighter';
import { latexMarkdownSyntaxLanguage } from './adapters/markdownSyntaxGrammar';
import { documentWorkLimits } from '../../src/foundation/largeDocument';
import { createFailureNoticeManager, getErrorMessage, isTransientMermaidRuntimeError, shouldAutoFallbackToSourceForLiveError, logWebviewRenderError, type EditorNoticeAction, type FailureNoticeManager } from './helpers/errors';
import { canRunAction, runCustomShortcut, runShortcutCommand, createCustomShortcutMatcher, isPrimaryModifier, isShortcutKey, resolveReadingShortcut, handleEditorShortcut, webviewShortcutPlatform, type ShortcutHandlerContext } from './helpers/shortcuts';
import { createBackgroundDocumentDiff } from './helpers/backgroundDocumentDiff';
import { compareToEmptyVersion } from './application/versionComparison';
import { createVersionComparisonView } from './adapters/versionComparisonView';
import { normalizeDocumentText } from '../../src/foundation/documentText';
import { bindFindPanelControls, createFindPanel, createFindPanelController, type FindPanelController } from './helpers/findPanel';
import { createSelectionMenu, createSelectionMenuController, type SelectionMenuController } from './helpers/selectionMenu';
import {
  initializeMermaidEditorRuntime,
  prepareLeadingLiveDiagram,
  preloadOpeningFlowchart,
  normalizeMermaidDiagramText,
  renderMermaidRuntime
} from './helpers/mermaidDiagram';
import { createMermaidDiagramRenderPool } from './editor/mermaidDiagramRenderPool';
import { createMermaidDiagramPresentationApplication } from './application/mermaidDiagramPresentation';
import { createMermaidDiagramPresentationRuntime } from './adapters/mermaidDiagramPresentationRuntime';
import { createMermaidDiagramPresentationEffectAdapter } from './editor/mermaidDiagramPresentationAdapter';
import { createMermaidDiagramPresentationFactory } from './editor/mermaidDiagramPresentation';
import { isAcceptedLineJumpInput, parseLineJumpTarget } from './helpers/lineJump';
import { createEditorNoticeController } from './helpers/notices';
import { createRequestLifecycle } from './adapters/requestLifecycle';
import { createRequestPrefix } from './adapters/requestIdentity';
import type { SnapshotAction, SnapshotRequest, SnapshotValue } from '../../src/protocol/documentVersions';
import { createDocumentCopyTransport } from './adapters/documentCopyTransport';
import { createDocumentSaveAsTransport } from './adapters/documentSaveAsTransport';
import { createPreviewController } from './helpers/preview';
import { IMAGE_INTRINSIC_SIZE_LIMIT, imageDimensionSourceKey, type ImageIntrinsicSize } from '../../src/foundation/imageDimensions';
import type { ViewportAnchorToken } from './helpers/viewportController';
import { createDocumentScrollToTopController } from './helpers/scrollToTop';
import { createSegmentedControl } from './adapters/segmentedControl';
import { createPreviewOptionsMenu } from './adapters/previewOptionsMenu';
import { createExportButtonIcon, createExportFormatIcon } from './helpers/exportIcons';
import { createMenuSwitch } from './adapters/menuSwitch';
import { createCodePaletteWebviewAdapter } from './adapters/codePaletteWebviewAdapter';
import { createExportWebviewAdapter } from './adapters/exportWebviewAdapter';
import { createDocumentSessionWebviewAdapter } from './adapters/documentSessionWebviewAdapter';
import { codeMirrorDocumentText, documentSnapshotLineCount } from './adapters/documentSnapshot';
import { createDocumentSaveFlushWebviewAdapter } from './adapters/documentSaveFlushWebviewAdapter';
import { createPreviewWebviewAdapter } from './adapters/previewWebviewAdapter';
import { createAppearanceWebviewAdapter } from './adapters/appearanceWebviewAdapter';
import {
  createEditorModeApplication,
  type EditorMode,
  type EditorModeViewportToken
} from './application/editorMode';
import type { DocumentPresentationSource } from '../../src/application/documentSession';
import { createEditorModeEffectAdapter } from './adapters/editorModeEffectAdapter';
import { createEditorModeRuntime, type EditorModeRuntime } from './adapters/editorModeRuntime';
import { decodeHostToWebviewMessage } from '../../src/protocol/messages';
import type { SourceSelection } from '../../src/protocol/sourceSelection';
import { isDefaultComparison, isDiffBaselineMode, type DefaultComparison, type DiffBaselineMode } from '../../src/foundation/diffBaselineMode';
import type { EditorAppearance } from '../../src/protocol/editorCommands';
import type { GitBaselinePayload } from '../../src/protocol/git';
import type { InitMessage } from '../../src/protocol/readyInit';
import {
  EDITOR_FONT_SIZE_MAX,
  EDITOR_FONT_SIZE_MIN,
  normalizeEditorFontSize,
  type EditorFontSizeMode,
  type EditorFontSizePreference
} from '../../src/foundation/editorFontSize';
import type { UiLanguagePreference } from '../../src/foundation/uiLanguage';
import { getUiStrings, type UiLanguage } from './application/uiLanguage';
import { createVersionHistory } from './adapters/versionHistory';
import { createChangesReviewControl } from './adapters/changesReviewControl';
import type { ChangesReviewComparison, ChangesReviewDiffSummary } from './application/changesReview';
import { setGitDiffDetailsVisible } from './helpers/gitDiffDetails';
import { createReadingPositionLifecycle, type ReadingPosition, type ReadingPositionLifecycle } from './application/readingPositionLifecycle';
import { createEditorFocusController } from './adapters/editorFocusController';
import { createReadingLayoutController } from './adapters/readingLayout';

let settingsWindow: ReturnType<typeof createSettingsWindow> | null = null;
let feedbackVersionPopover: ReturnType<typeof createFeedbackVersionPopover> | null = null;
let uiColors: UiColors = { light: {}, dark: {} };
let uiColorsPreview: UiColors | null = null;
const toolbarLayout = () => editingPreferences.toolbarLayout ?? 'compact';
let editingPreferences: EditingPreferences = { input: { ...defaultInputAssistance }, shortcuts: {} };
let editingPreferencesRevision = -1;
let shortcutHints = effectiveShortcuts(editingPreferences.shortcuts, webviewShortcutPlatform, editingPreferences.customShortcuts);

type EditorModule = typeof import('./editor');

class TransientEditorLoadError extends Error {
  readonly originalError: unknown;

  constructor(originalError: unknown) {
    super('Editor bundle failed to load');
    this.name = 'TransientEditorLoadError';
    this.originalError = originalError;
  }
}

initializeImageHandling(vscode);
initializeDiagramExport(artifact => vscode.postMessage({ type: 'saveDiagramSvg', artifact }));
initializeHtmlStyles(message => vscode.postMessage(message));
initializeWikiLinkHandling(vscode);
initializeLocalLinkHandling(vscode);

setImageSrcResolver(resolveImageSrc);

const editorRoot = document.getElementById('app');
if (!editorRoot) {
  throw new Error('Webview root element not found');
}

const root = editorRoot;
root.classList.add('editor-root');
// Capture the fixed viewport on the small preload shell before building the
// toolbar and panels. VS Code can park the frame even before the first blur.
const readingLayout = createReadingLayoutController(root, message => vscode.postMessage(message), () => syncToolbarOverflow());
const tooltipBinding = bindTooltips(document.body, {
  shortcutForCommand: command => isEditorCommandId(command) ? shortcutHints[command][0] : undefined,
  editableLinkHrefAtPoint: point => editor?.getLinkHrefAtPoint(point) ?? ''
});
let activeUiLanguage: UiLanguage = 'en';
let activeUiStrings = getUiStrings(activeUiLanguage);
const preloadLoading = root.querySelector<HTMLElement>('.meo-startup-loading');
const startupLoadingPresentation = createLoadingPresentation('meo-startup-loading', preloadLoading);
startupLoadingPresentation.setLabel(preloadLoading?.textContent?.trim() || activeUiStrings.loading);
startupLoadingPresentation.begin(() => true, () => {}, { immediate: true });
if (!preloadLoading) root.append(startupLoadingPresentation.element);
let activeUiLanguagePreference: UiLanguagePreference = 'auto';
let automaticUiLanguage: UiLanguage = 'en';

const existingToolbar = root.querySelector('.mode-toolbar');
const toolbar = existingToolbar instanceof HTMLElement ? existingToolbar : document.createElement('div');
toolbar.classList.add('mode-toolbar', 'meo-preload-toolbar');
toolbar.setAttribute('aria-hidden', 'true');
toolbar.setAttribute('role', 'toolbar');
toolbar.setAttribute('aria-label', activeUiStrings.editorToolbar);

const formatGroup = document.createElement('div');
formatGroup.className = 'format-group';
formatGroup.setAttribute('role', 'group');
formatGroup.setAttribute('aria-label', activeUiStrings.formatting);

const headingBtn = document.createElement('button');
headingBtn.type = 'button';
headingBtn.className = 'format-button';
headingBtn.dataset.action = 'heading';
headingBtn.dataset.tooltipPlacement = 'right';
headingBtn.dataset.tooltip = activeUiStrings.heading;
headingBtn.appendChild(createElement(Heading, { width: 18, height: 18 }));

function createInsertBack() {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'insert-menu-back';
  const label = document.createTextNode('');
  button.append(createElement(commandIcons.syntaxLeft, { width: 14, height: 14, 'aria-hidden': 'true' }), label);
  return { button, label };
}
const { button: headingBack, label: headingBackLabel } = createInsertBack();
headingBack.setAttribute('role', 'menuitem');
const headingDropdown = document.createElement('div');
headingDropdown.className = 'heading-dropdown';
headingDropdown.append(headingBack);
overlayScrollbar(headingDropdown);
headingDropdown.setAttribute('role', 'menu');
headingDropdown.setAttribute('aria-label', activeUiStrings.headingLevels);

const headingDropdownWrapper = document.createElement('div');
headingDropdownWrapper.className = 'heading-dropdown-wrapper';

const headingIcons = [commandIcons.heading1, commandIcons.heading2, commandIcons.heading3,
  commandIcons.heading4, commandIcons.heading5, commandIcons.heading6];

for (let level = 1; level <= 6; level++) {
  const option = document.createElement('button');
  option.type = 'button';
  option.className = 'heading-dropdown-option';
  option.setAttribute('role', 'menuitem');
  option.dataset.tooltipPlacement = 'right';
  option.dataset.level = String(level);
  option.dataset.tooltipCommand = 'heading' + level;
  option.dataset.tooltip = activeUiStrings.headingLevel(level);
  option.setAttribute('aria-label', activeUiStrings.headingLevel(level));

  const label = document.createElement('span');
  label.textContent = option.dataset.tooltip;
  option.append(createElement(headingIcons[level - 1], { width: 18, height: 18 }), label);
  headingDropdown.appendChild(option);
}

headingDropdownWrapper.appendChild(headingDropdown);

const headingWrapper = document.createElement('div');
headingWrapper.className = 'heading-wrapper';
headingWrapper.append(headingBtn, headingDropdownWrapper);

const bulletListBtn = document.createElement('button');
bulletListBtn.type = 'button';
bulletListBtn.className = 'format-button';
bulletListBtn.dataset.action = 'bulletList';
bulletListBtn.dataset.tooltipCommand = 'bullet';
bulletListBtn.dataset.tooltip = activeUiStrings.bulletList;
bulletListBtn.appendChild(createElement(commandIcons.bullet, { width: 18, height: 18 }));

const numberedListBtn = document.createElement('button');
numberedListBtn.type = 'button';
numberedListBtn.className = 'format-button';
numberedListBtn.dataset.action = 'numberedList';
numberedListBtn.dataset.tooltipCommand = 'ordered';
numberedListBtn.dataset.tooltip = activeUiStrings.numberedList;
numberedListBtn.appendChild(createElement(commandIcons.ordered, { width: 18, height: 18 }));

const taskBtn = document.createElement('button');
taskBtn.type = 'button';
taskBtn.className = 'format-button';
taskBtn.dataset.action = 'task';
taskBtn.dataset.tooltipCommand = 'taskList';
taskBtn.dataset.tooltip = activeUiStrings.task;
taskBtn.appendChild(createElement(commandIcons.taskList, { width: 18, height: 18 }));

let defaultComparison: DefaultComparison = 'current-edit';
let gitChangesGutterVisible = false;
let gitDiffLineHighlightsEnabled = false;
let diffBaselineMode: DiffBaselineMode = 'current-edit';
let fixedBaselineActive = false;
let fixedBaselineUpdatedAt: number | null = null;
let gitDiffDetailsVisible = false;
// Baseline selection events arrive before the matching editor transaction. Keep
// this projection until the editor updates markers and counts from the same state.
let gitDiffSummary: ChangesReviewDiffSummary = { status: 'pending', added: 0, deleted: 0 };
let gitDiffComparison: ChangesReviewComparison = { baseline: 'current-edit', generation: -1 };
let gitBaselineState: GitBaselinePayload | null = null;
let changesReviewMode: 'live' | 'source' | 'preview' = 'live';
let contentMaxWidthEnabled = false;
let contentMaxWidth = DEFAULT_EDITOR_CONTENT_WIDTH;
let boldHeadingsEnabled = true;
let tableStickyHeaderEnabled = true;
let latexDelimiters = false;
let restoreReadingPositionOnOpen = true;
let outlineUiState: { mode: 'floating' | 'fixed'; width: number } = { mode: 'fixed', width: 260 };


const outlineBtn = document.createElement('button');
outlineBtn.type = 'button';
outlineBtn.className = 'format-button toggle-button';
outlineBtn.dataset.action = 'outline';
outlineBtn.dataset.tooltipLiveUpdate = 'true';
outlineBtn.appendChild(createElement(commandIcons.outline, { width: 18, height: 18, 'aria-hidden': 'true' }));

const appendMoreToolsOptionContent = (
  button: HTMLButtonElement,
  icon: Parameters<typeof createElement>[0],
  labelText: string,
  description?: { readonly id: string; readonly text: string; readonly placement?: TooltipPlacement }
) => {
  const iconElement = document.createElement('span');
  iconElement.className = 'more-tools-option-icon';
  iconElement.appendChild(createElement(icon, { width: 16, height: 16 }));
  const label = document.createElement('span');
  label.className = 'more-tools-option-label';
  label.textContent = labelText;
  const toggle = createMenuSwitch();
  if (!description) {
    button.append(iconElement, label, toggle);
    return;
  }
  const text = document.createElement('span');
  text.className = 'more-tools-option-text';
  const info = document.createElement('span');
  info.className = 'more-tools-option-info';
  info.appendChild(createElement(Info, { width: 13, height: 13, 'aria-hidden': 'true' }));
  const tooltip = createTooltip(info, {
    id: description.id, content: { text: description.text, kind: 'description' }, focusTarget: button, placement: description.placement
  });
  info.addEventListener('click', (event) => event.stopPropagation());
  text.append(label, info);
  button.append(iconElement, text, toggle);
  return tooltip;
};

const createMoreToolsControlHeading = (icon: Parameters<typeof createElement>[0], label: HTMLElement): HTMLElement => {
  const heading = document.createElement('span');
  heading.className = 'more-tools-control-heading';
  const iconElement = document.createElement('span');
  iconElement.className = 'more-tools-control-icon';
  iconElement.appendChild(createElement(icon, { width: 16, height: 16, 'aria-hidden': 'true' }));
  heading.append(iconElement, label);
  return heading;
};

const contentMaxWidthBtn = document.createElement('button');
contentMaxWidthBtn.type = 'button';
contentMaxWidthBtn.className = 'more-tools-option more-tools-toggle-option';
contentMaxWidthBtn.dataset.action = 'contentMaxWidth';
contentMaxWidthBtn.setAttribute('role', 'menuitemcheckbox');
contentMaxWidthBtn.setAttribute('aria-label', activeUiStrings.constrainWidth);
const contentMaxWidthTooltip = appendMoreToolsOptionContent(
  contentMaxWidthBtn, DocumentWidth, activeUiStrings.constrainWidth,
  { id: 'document-width-tooltip', text: activeUiStrings.constrainWidthHint, placement: 'top' }
);
const contentMaxWidthControl = createContentWidthControl({
  get: () => contentMaxWidth, set: value => setContentMaxWidthValue(value),
  enabled: () => contentMaxWidthEnabled, language: activeUiLanguage
});
const contentMaxWidthRow = document.createElement('div');
contentMaxWidthRow.className = 'more-tools-width-row';
contentMaxWidthRow.dataset.contentWidthRow = '';
const contentMaxWidthLabel = document.createElement('span');
contentMaxWidthLabel.className = 'more-tools-control-label';
contentMaxWidthLabel.id = 'meo-content-width-label';
contentMaxWidthLabel.textContent = activeUiStrings.contentMaxWidthLabel;
contentMaxWidthRow.setAttribute('role', 'group');
contentMaxWidthRow.setAttribute('aria-labelledby', contentMaxWidthLabel.id);
contentMaxWidthRow.append(contentMaxWidthLabel, contentMaxWidthControl.element);
contentMaxWidthRow.hidden = true;

const latexDelimitersBtn = document.createElement('button');
latexDelimitersBtn.type = 'button';
latexDelimitersBtn.className = 'more-tools-option more-tools-toggle-option';
latexDelimitersBtn.dataset.action = 'latexDelimiters';
latexDelimitersBtn.setAttribute('role', 'menuitemcheckbox');
latexDelimitersBtn.setAttribute('aria-checked', 'false');
const latexDelimitersTooltip = appendMoreToolsOptionContent(
  latexDelimitersBtn, Sigma, activeUiStrings.latexMathDelimitersShort,
  { id: 'latex-delimiters-tooltip', text: activeUiStrings.latexMathDelimitersDescription, placement: 'top' }
);

const sourceLineNumbersBtn = document.createElement('button');
sourceLineNumbersBtn.type = 'button';
sourceLineNumbersBtn.className = 'more-tools-option more-tools-toggle-option is-active';
sourceLineNumbersBtn.dataset.action = 'sourceLineNumbers';
sourceLineNumbersBtn.setAttribute('role', 'menuitemcheckbox');
appendMoreToolsOptionContent(sourceLineNumbersBtn, commandIcons.lineNumbers, activeUiStrings.showLineNumbers);

const beforeContentIcon: typeof SquareSplitVertical = [
  // Balance the visible gaps: the plus extends above its center, unlike the minus.
  ...SquareSplitVertical.filter(([tag]) => tag === 'line').map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, y1: 11.125, y2: 11.125
  }]),
  ...Minus.map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, transform: 'translate(6 -1) scale(0.5)', 'stroke-width': 4
  }]),
  ...Plus.map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, transform: 'translate(6 13) scale(0.5)', 'stroke-width': 4
  }])
];

const beforeContent = document.createElement('button');
beforeContent.type = 'button';
beforeContent.className = 'more-tools-option more-tools-toggle-option';
beforeContent.dataset.toggle = 'before-content';
beforeContent.setAttribute('role', 'menuitemcheckbox');
beforeContent.setAttribute('aria-checked', String(gitDiffDetailsVisible));
beforeContent.disabled = !gitChangesGutterVisible;
appendMoreToolsOptionContent(beforeContent, beforeContentIcon, activeUiStrings.showBeforeChangeContent);
beforeContent.addEventListener('click', () => setGitDiffDetailsVisibleState(!gitDiffDetailsVisible));

const longCodeBlockFoldingBtn = document.createElement('button');
longCodeBlockFoldingBtn.type = 'button';
longCodeBlockFoldingBtn.className = 'more-tools-option more-tools-toggle-option is-active';
longCodeBlockFoldingBtn.dataset.action = 'longCodeBlockFolding';
longCodeBlockFoldingBtn.setAttribute('role', 'menuitemcheckbox');
appendMoreToolsOptionContent(longCodeBlockFoldingBtn, Code, activeUiStrings.foldLongCodeBlocks);

const restoreReadingPositionBtn = document.createElement('button');
restoreReadingPositionBtn.type = 'button';
restoreReadingPositionBtn.className = 'more-tools-option more-tools-toggle-option is-active';
restoreReadingPositionBtn.dataset.action = 'restoreReadingPosition';
restoreReadingPositionBtn.setAttribute('role', 'menuitemcheckbox');
restoreReadingPositionBtn.setAttribute('aria-checked', 'true');
appendMoreToolsOptionContent(restoreReadingPositionBtn, History, activeUiStrings.resumeReadingPositionLabel);

function openVersionHistory() {
  if (!editor || versionHistory.isOpen()) return;
  changesReviewControl.closeMenus();
  commitEditorTransientEdits();
  versionHistory.open(getCurrentEditorText(), gitChangesGutterVisible
    ? fixedBaselineActive ? 'manual' : diffBaselineMode : null, gitBaselineState,
    changesReviewControl.shouldCompareHistory() ? gitClient.baseline?.baseText : undefined);
}

const snapshotRequests = createRequestLifecycle<SnapshotValue>(createRequestPrefix(), 120000);
const requestSnapshot = (action: SnapshotAction) => snapshotRequests.start(
  requestId => vscode.postMessage({ type: 'snapshotRequest', requestId, ...action } satisfies SnapshotRequest),
  { timeout: activeUiStrings.historyUnavailable, sendFailed: activeUiStrings.historyUnavailable }
);
const versionHistory = createVersionHistory({
  requestSnapshot,
  saveAsIcon: () => createCodicon('save-as'),
  saveAs: text => documentCopyTransport.save(text),
  async restore(original, next, choice, stillSelected) {
    await documentSessionAdapter.whenIdle();
    const edit = editor?.prepareTextEdit();
    if (!edit || edit.text !== original || !stillSelected()) return activeUiStrings.historyStale;
    if (choice === 'copy') {
      const copy = await documentCopyTransport.save(original);
      if (!copy.ok) return copy.error.message;
      if (copy.value.status === 'cancelled' || !stillSelected()) return null;
    }
    const result = await requestSnapshot({ action: 'validateRestore', text: original });
    if (!result.ok) return result.error.message;
    if (!stillSelected()) return null;
    if (!edit.applyText(normalizeDocumentText(next))) return activeUiStrings.historyStale;
    if (getActiveEditorMode() === 'preview') previewAdapter.refreshVisible(getCurrentEditorText(), { preserveViewport: true });
    return true;
  },
  send: request => vscode.postMessage(request),
  strings: () => activeUiStrings,
  createReader: (...args) => historyReading = createHistoryReadingSurface(...args),
  returnToEditor: () => {
    readingLayout.refresh();
    if (getActiveEditorMode() === 'preview') previewController.focus();
    else editor?.focus();
  }
});
const changesReviewControl = createChangesReviewControl({
  async requestSnapshot(action) {
    const result = await requestSnapshot(action);
    if (action.action === 'select' && result.ok) setGitChangesGutterVisible(true);
    return result;
  },
  uiLanguage: activeUiLanguage,
  onIntent(intent) {
    if (intent.type === 'viewHistory') {
      openVersionHistory();
      return;
    }
    if (intent.type === 'gitHistoryRequest' || intent.type === 'closeGitHistory') vscode.postMessage(intent);
    if (intent.type === 'selectBaseline') {
      if (intent.baseline === 'none') {
        setGitChangesGutterVisible(false);
      } else {
        setDiffBaselineMode(intent.baseline);
        setGitChangesGutterVisible(true);
      }
    }
    if (intent.type === 'createManualSnapshot' && editor) {
      // Capture synchronously, including pending table edits but excluding an unconfirmed IME candidate.
      const text = editor.getTextForSave();
      void requestSnapshot({ action: 'create', text }).then(result => {
        if (result.ok && fixedBaselineActive) setGitChangesGutterVisible(true);
      });
    }
  }
});
const changesControls = changesReviewControl.element;
changesControls.classList.add('changes-controls', 'preview-hidden-toolbar-control');

const presentChangesReview = () => {
  changesReviewControl.present({
    mode: changesReviewMode,
    baseline: fixedBaselineActive ? 'manual' : diffBaselineMode,
    summary: gitDiffSummary,
    comparison: gitDiffComparison,
    markersVisible: gitChangesGutterVisible,
    gitBaseline: gitBaselineState,
    snapshotUpdatedAt: fixedBaselineUpdatedAt
  });
};

const updateGitChangesGutterUI = () => {
  presentChangesReview();
};

const setDiffBaselineMode = (
  mode: DiffBaselineMode,
  { post = true }: { post?: boolean } = {}
) => {
  if (!isDiffBaselineMode(mode)) {
    return;
  }
  const changed = mode !== diffBaselineMode;
  const leavesFixedBaseline = fixedBaselineActive;
  diffBaselineMode = mode;
  updateGitChangesGutterUI();
  if (post && (changed || leavesFixedBaseline || !gitChangesGutterVisible)) {
    vscode.postMessage({ type: 'setDiffBaselineMode', mode });
  }
};

const setFixedBaselineState = (pinned: boolean, active: boolean, updatedAt?: number | null) => {
  const nextActive = pinned && active;
  const nextUpdatedAt = pinned ? updatedAt ?? fixedBaselineUpdatedAt : null;
  fixedBaselineActive = nextActive;
  fixedBaselineUpdatedAt = nextUpdatedAt;
  updateGitChangesGutterUI();
};

const updateContentMaxWidthUI = () => {
  contentMaxWidthBtn.classList.toggle('is-active', contentMaxWidthEnabled);
  contentMaxWidthBtn.setAttribute('aria-checked', contentMaxWidthEnabled ? 'true' : 'false');
  contentMaxWidthRow.hidden = !contentMaxWidthEnabled;
  contentMaxWidthControl.present(activeUiLanguage);
  settingsWindow?.present();
};

const syncGitDiffLineHighlights = () => {
  if (!editor) {
    return;
  }
  setGitDiffLineHighlightsEnabled(
    editor,
    getActiveEditorMode() === 'source'
      && gitChangesGutterVisible && (gitDiffDetailsVisible || gitDiffLineHighlightsEnabled)
  );
};

const syncGitDiffDetails = () => {
  if (!editor) return;
  setGitDiffDetailsVisible(editor, getActiveEditorMode() === 'source' && gitChangesGutterVisible && gitDiffDetailsVisible);
};

const setGitDiffDetailsVisibleState = (
  visible: boolean,
  { post = true }: PostUpdateOptions = {}
) => {
  gitDiffDetailsVisible = visible === true;
  beforeContent.setAttribute('aria-checked', String(gitDiffDetailsVisible));
  beforeContent.classList.toggle('is-active', gitDiffDetailsVisible);
  syncGitDiffDetails();
  syncGitDiffLineHighlights();
  if (post) vscode.postMessage({ type: 'setGitDiffDetailsVisible', visible: gitDiffDetailsVisible });
};

const setBoldHeadingsEnabled = (enabled: boolean, { post = true }: PostUpdateOptions = {}) => {
  const nextEnabled = enabled === true;
  const changed = nextEnabled !== boldHeadingsEnabled;
  boldHeadingsEnabled = nextEnabled;
  const mutate = () => document.documentElement.style.setProperty(
    '--meo-editor-heading-weight', nextEnabled ? '700' : '400'
  );
  if (changed && editor?.preserveViewport && getActiveEditorMode() !== 'preview') {
    editor.preserveViewport(mutate, true);
  } else {
    mutate();
  }
  if (post && changed) vscode.postMessage({ type: 'setBoldHeadings', enabled: nextEnabled });
};

const updateRestoreReadingPositionUI = () => {
  restoreReadingPositionBtn.classList.toggle('is-active', restoreReadingPositionOnOpen);
  restoreReadingPositionBtn.setAttribute('aria-checked', restoreReadingPositionOnOpen ? 'true' : 'false');
};

type PostUpdateOptions = { post?: boolean };
type PersistedPostUpdateOptions = PostUpdateOptions & { persist?: boolean };

const setGitChangesGutterVisible = (visible: boolean, { post = true }: PostUpdateOptions = {}) => {
  const nextVisible = visible !== false;
  beforeContent.disabled = !nextVisible;
  const changed = nextVisible !== gitChangesGutterVisible;
  if (changed) {
    gitChangesGutterVisible = nextVisible;
    editor?.setGitGutterVisible(gitChangesGutterVisible);
    if (!nextVisible) {
      editor?.setGitBaseline({ available: false, tracked: false, baseText: null });
    }
    syncGitDiffDetails();
    syncGitDiffLineHighlights();
  }
  updateGitChangesGutterUI();
  if (post && changed) {
    vscode.postMessage({ type: 'setGitChangesGutter', visible: gitChangesGutterVisible });
  }
};

const setContentMaxWidthEnabled = (
  enabled: boolean,
  { post = true, persist = true, width = contentMaxWidth }: PersistedPostUpdateOptions & { width?: number } = {}
) => {
  const nextEnabled = enabled === true;
  const changed = nextEnabled !== contentMaxWidthEnabled || width !== contentMaxWidth;
  const anchor = changed && editor && getActiveEditorMode() !== 'preview'
    ? editor.captureViewportAnchorToken?.('editor') : null;
  contentMaxWidth = isEditorContentWidth(width) ? width : contentMaxWidth;
  contentMaxWidthEnabled = nextEnabled;
  document.documentElement.classList.toggle('meo-content-max-width-enabled', contentMaxWidthEnabled);
  if (contentMaxWidthEnabled) {
    document.documentElement.style.setProperty('--meo-content-max-width', `${contentMaxWidth}px`);
  } else {
    document.documentElement.style.removeProperty('--meo-content-max-width');
  }
  // Reading-area padding can rewrap lines/widgets without resizing the outer
  // scroller. Refresh their height map together before gutter paint.
  if (changed) refreshEditorSurface();
  if (anchor) editor?.restoreViewportAnchorToken?.(anchor, 'editor');
  updateContentMaxWidthUI();
  if (persist) {
    persistUiState();
  }
  if (post && changed) {
    vscode.postMessage({ type: 'setContentMaxWidth', enabled: contentMaxWidthEnabled, width: contentMaxWidth });
  }
};

const setContentMaxWidthValue = (width: number) => {
  if (isEditorContentWidth(width)) setContentMaxWidthEnabled(contentMaxWidthEnabled, { width });
};

const setLatexDelimiters = (enabled: boolean, { post = true }: { post?: boolean } = {}) => {
  const changed = latexDelimiters !== enabled;
  latexDelimiters = enabled;
  latexDelimitersBtn.classList.toggle('is-active', enabled);
  latexDelimitersBtn.setAttribute('aria-checked', enabled ? 'true' : 'false');
  if (changed) {
    editor?.setLatexDelimiters(enabled);
    historyReading?.refreshPreview();
    previewAdapter.refreshVisible(getCurrentEditorText(), { preserveViewport: true });
  }
  if (post) vscode.postMessage({ type: 'setLatexDelimiters', enabled });
  settingsWindow?.present();
};

const setTableStickyHeaderEnabled = (
  enabled: boolean,
  { post = true }: PostUpdateOptions = {}
) => {
  const nextEnabled = enabled === true;
  const changed = nextEnabled !== tableStickyHeaderEnabled;
  tableStickyHeaderEnabled = nextEnabled;
  if (changed) editor?.setTableStickyHeaderEnabled(tableStickyHeaderEnabled);
  if (post && changed) {
    vscode.postMessage({ type: 'setTableStickyHeader', enabled: tableStickyHeaderEnabled });
  }
};

const setRestoreReadingPositionOnOpen = (
  enabled: boolean,
  { post = true }: PostUpdateOptions = {}
) => {
  const nextEnabled = enabled === true;
  const changed = nextEnabled !== restoreReadingPositionOnOpen;
  restoreReadingPositionOnOpen = nextEnabled;
  readingPositionLifecycle?.setEnabled(nextEnabled);
  updateRestoreReadingPositionUI();
  if (post && changed) {
    vscode.postMessage({ type: 'setRestoreReadingPositionOnOpen', enabled: nextEnabled });
  }
};

const setOutlineVisible = (visible: boolean, { post = true }: PostUpdateOptions = {}) => {
  const nextVisible = visible === true;
  if (post && nextVisible && root.classList.contains('has-document-check')) documentCheck.reset();
  const changed = nextVisible !== outlineController.isVisible();
  outlineController.setVisible(nextVisible);
  if (post && changed) {
    vscode.postMessage({ type: 'setOutlineVisible', visible: nextVisible });
  }
};

const separator = document.createElement('div');
separator.className = 'format-separator';
separator.setAttribute('role', 'separator');

const codeBlockBtn = document.createElement('button');
codeBlockBtn.type = 'button';
codeBlockBtn.className = 'format-button';
codeBlockBtn.dataset.action = 'codeBlock';
codeBlockBtn.dataset.tooltipCommand = 'codeBlock';
codeBlockBtn.dataset.tooltip = activeUiStrings.codeBlock;
codeBlockBtn.appendChild(createElement(commandIcons.codeBlock, { width: 18, height: 18 }));

const quoteBtn = document.createElement('button');
quoteBtn.type = 'button';
quoteBtn.className = 'format-button';
quoteBtn.dataset.action = 'quote';
quoteBtn.dataset.tooltipCommand = 'quote';
quoteBtn.dataset.tooltip = activeUiStrings.quote;
quoteBtn.appendChild(createElement(commandIcons.quote, { width: 18, height: 18 }));

const hrBtn = document.createElement('button');
hrBtn.type = 'button';
hrBtn.className = 'format-button';
hrBtn.dataset.action = 'hr';
hrBtn.dataset.tooltipCommand = 'rule';
hrBtn.dataset.tooltip = activeUiStrings.horizontalRule;
hrBtn.appendChild(createElement(commandIcons.rule, { width: 18, height: 18 }));

const linkBtn = document.createElement('button');
linkBtn.type = 'button';
linkBtn.className = 'format-button';
linkBtn.dataset.action = 'link';
linkBtn.dataset.tooltipCommand = 'link';
linkBtn.dataset.tooltip = activeUiStrings.link;
linkBtn.appendChild(createElement(commandIcons.link, { width: 18, height: 18 }));

const wikiLinkBtn = document.createElement('button');
wikiLinkBtn.type = 'button';
wikiLinkBtn.className = 'format-button';
wikiLinkBtn.dataset.action = 'wikiLink';
wikiLinkBtn.dataset.tooltipCommand = 'wikiLink';
wikiLinkBtn.dataset.tooltip = activeUiStrings.wikiLink;
wikiLinkBtn.appendChild(createElement(commandIcons.wikiLink, { width: 18, height: 18 }));

const imageBtn = document.createElement('button');
imageBtn.type = 'button';
imageBtn.className = 'format-button';
imageBtn.dataset.action = 'image';
imageBtn.dataset.tooltipCommand = 'image';
imageBtn.dataset.tooltip = activeUiStrings.image;
imageBtn.appendChild(createElement(commandIcons.image, { width: 18, height: 18 }));

const tableBtn = document.createElement('button');
tableBtn.type = 'button';
tableBtn.className = 'format-button';
tableBtn.dataset.action = 'table';
tableBtn.dataset.tooltipCommand = 'insertTable';
tableBtn.dataset.tooltipPlacement = 'right';
tableBtn.dataset.tooltip = activeUiStrings.table;
tableBtn.appendChild(createElement(commandIcons.insertTable, { width: 18, height: 18 }));

const tableDropdown = document.createElement('div');
tableDropdown.className = 'table-dropdown';

const tableDropdownWrapper = document.createElement('div');
tableDropdownWrapper.className = 'table-dropdown-wrapper';

const { button: tableBack, label: tableBackLabel } = createInsertBack();
tableBack.classList.add('table-dropdown-back');

const tableGrid = document.createElement('div');
tableGrid.className = 'table-grid';

tableGrid.setAttribute('role', 'group');
// The first visual row is the header. The insertion command counts only data rows.
const gridSize = 9;
tableGrid.style.setProperty('--grid-size', String(gridSize));
for (let col = 1; col <= gridSize; col++) {
  const header = document.createElement('span');
  header.className = 'table-grid-header';
  header.setAttribute('aria-hidden', 'true');
  tableGrid.appendChild(header);
}
const tableCells: HTMLButtonElement[] = [];
for (let row = 1; row < gridSize; row++) {
  for (let col = 1; col <= gridSize; col++) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.tabIndex = -1;
    cell.className = 'table-grid-cell';
    cell.dataset.row = String(row);
    cell.dataset.col = String(col);
    tableCells.push(cell);
    tableGrid.appendChild(cell);
  }
}

const tableSizeLabel = document.createElement('div');
tableSizeLabel.className = 'table-size-label';
const tableSizeText = (dataRows: number, cols: number) => activeUiLanguage === 'zh-CN'
  ? (dataRows + 1) + ' 行 × ' + cols + ' 列'
  : (dataRows + 1) + ' rows × ' + cols + (cols === 1 ? ' col' : ' cols');
const refreshTableLabels = () => {
  headingBackLabel.data = tableBackLabel.data = settingsText(activeUiLanguage, '返回插入菜单', 'Back to Insert');
  tableGrid.setAttribute('aria-label', activeUiStrings.table);
  const headerNote = settingsText(activeUiLanguage, '，含一行表头', ', including one header row');
  for (const cell of tableCells) {
    cell.setAttribute('aria-label', tableSizeText(Number(cell.dataset.row), Number(cell.dataset.col)) + headerNote);
  }
};
refreshTableLabels();

tableDropdown.append(tableBack, tableGrid, tableSizeLabel);
tableDropdownWrapper.appendChild(tableDropdown);

const tableWrapper = document.createElement('div');
tableWrapper.className = 'table-wrapper';
tableWrapper.append(tableBtn, tableDropdownWrapper);

let selectedTableCols = 1;
let selectedTableRows = 1;

const updateTableGridHighlight = (hoveredCol: number, hoveredRow: number) => {
  tableGrid.style.setProperty('--selected-cols', String(hoveredCol));
  tableGrid.style.setProperty('--selected-rows', String(hoveredRow + 1));
  tableSizeLabel.textContent = tableSizeText(hoveredRow, hoveredCol);
  selectedTableCols = hoveredCol;
  selectedTableRows = hoveredRow;
};
updateTableGridHighlight(1, 1);

function tableCellAt(event: MouseEvent) {
  const target = event.target as Element;
  if (tableBack.contains(target)) return;
  const cell = target.closest<HTMLButtonElement>('.table-grid-cell');
  if (cell) return cell;
  // Project the header, padding and size label onto the nearest data cell.
  const first = tableCells[0].getBoundingClientRect();
  const col = Math.max(0, Math.min(gridSize - 1, Math.floor((event.clientX - first.left) / first.width)));
  const row = Math.max(0, Math.min(gridSize - 2, Math.floor((event.clientY - first.top) / first.height)));
  return tableCells[row * gridSize + col];
}
function highlightTableCell(cell: HTMLElement | null) {
  const col = Number(cell?.dataset.col ?? 1), row = Number(cell?.dataset.row ?? 1);
  if (col !== selectedTableCols || row !== selectedTableRows) updateTableGridHighlight(col, row);
}
tableDropdown.addEventListener('mousemove', event => {
  const cell = tableCellAt(event);
  if (cell) highlightTableCell(cell);
});
tableGrid.addEventListener('focusin', event => highlightTableCell(event.target as HTMLElement));
tableDropdown.addEventListener('mouseleave', () => highlightTableCell(tableGrid.querySelector(':focus')));
tableGrid.addEventListener('keydown', event => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const col = Number(event.target.dataset.col), row = Number(event.target.dataset.row);
  if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
  if (event.key === 'ArrowLeft' && col === 1) return; // Let the parent menu return to its trigger.
  event.preventDefault();
  event.stopPropagation();
  const x = col + Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
  const y = row + Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
  if (x >= 1 && x <= gridSize && y >= 1 && y < gridSize) {
    tableCells[(y - 1) * gridSize + x - 1].focus();
  }
});
tableDropdown.addEventListener('click', event => {
  const cell = tableCellAt(event);
  if (!cell || !editor || tableBtn.disabled) return;
  insertMenu.close();
  editor.insertFormat('table', { cols: Number(cell.dataset.col), rows: Number(cell.dataset.row) });
  editor.focus();
});

function createLineJumpControl(getTarget: () => { lines: number; jump(line: number): void | (() => void) } | null) {
  const lineJumpControl = document.createElement('div');
  lineJumpControl.className = 'line-jump-control';

  const lineJumpInput = document.createElement('input');
  lineJumpInput.className = 'line-jump-input';
  lineJumpInput.type = 'text';
  lineJumpInput.placeholder = activeUiStrings.lineNumber;
  lineJumpInput.inputMode = 'numeric';
  lineJumpInput.autocomplete = 'off';
  lineJumpInput.spellcheck = false;
  lineJumpInput.setAttribute('aria-label', activeUiStrings.goToLine);

  lineJumpInput.enterKeyHint = 'go';
  const lineJumpIcon = createElement(commandIcons.goToLine, { width: 14, height: 14, 'aria-hidden': 'true' });
  lineJumpControl.append(lineJumpInput, lineJumpIcon);

  let acceptedLineJumpInput = '';
  let cancelPendingJump: (() => void) | undefined;
  const cancelJump = () => {
    cancelPendingJump?.();
    cancelPendingJump = undefined;
  };

  const clearLineJumpError = () => {
    lineJumpControl.classList.remove('is-error');
    lineJumpInput.removeAttribute('aria-invalid');
  };

  lineJumpInput.addEventListener('focus', () => {
    lineJumpInput.placeholder = activeUiStrings.goToLine;
  });

  const clearLineJumpInput = () => {
    cancelJump();
    acceptedLineJumpInput = '';
    lineJumpInput.value = '';
    clearLineJumpError();
  };

  const failLineJump = () => {
    lineJumpControl.classList.add('is-error');
    lineJumpInput.setAttribute('aria-invalid', 'true');
    lineJumpInput.focus();
  };

  const submitLineJump = () => {
    const target = getTarget();
    const totalLines = target?.lines ?? 0;
    const targetLine = parseLineJumpTarget(lineJumpInput.value, totalLines);
    if (targetLine === null || !target) {
      failLineJump();
      return;
    }

    cancelJump();
    const cancel = target.jump(targetLine);
    if (cancel) {
      // The parser is still resolving the type of the destination. Leave
      // the submitted line selected, so typing cannot edit the old caret.
      cancelPendingJump = cancel;
      lineJumpInput.select();
      return;
    }
    clearLineJumpInput();
    lineJumpInput.blur();
  };

  lineJumpInput.addEventListener('beforeinput', (event: InputEvent) => {
    if (event.inputType.startsWith('delete')) {
      return;
    }
    const selectionStart = lineJumpInput.selectionStart ?? lineJumpInput.value.length;
    const selectionEnd = lineJumpInput.selectionEnd ?? selectionStart;
    const nextValue = lineJumpInput.value.slice(0, selectionStart) +
      (event.data ?? '') +
      lineJumpInput.value.slice(selectionEnd);
    if (!isAcceptedLineJumpInput(nextValue)) {
      event.preventDefault();
    }
  });

  lineJumpInput.addEventListener('input', () => {
    if (!isAcceptedLineJumpInput(lineJumpInput.value)) {
      lineJumpInput.value = acceptedLineJumpInput;
      lineJumpInput.setSelectionRange(lineJumpInput.value.length, lineJumpInput.value.length);
      return;
    }
    cancelJump();
    acceptedLineJumpInput = lineJumpInput.value;
    clearLineJumpError();
  });

  lineJumpInput.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.key === 'Enter' && lineJumpInput.value) {
      event.preventDefault();
      submitLineJump();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      clearLineJumpInput();
      lineJumpInput.blur();
    }
  });

  lineJumpInput.addEventListener('blur', (event) => {
    lineJumpInput.placeholder = activeUiStrings.lineNumber;
    if (!lineJumpControl.contains(event.relatedTarget as Node | null)) {
      clearLineJumpInput();
    }
  });

  document.addEventListener('pointerdown', (event) => {
    if (!lineJumpControl.contains(event.target as Node)) {
      clearLineJumpInput();
      lineJumpInput.blur();
    }
  }, true);
  return { lineJumpControl, lineJumpInput };
}

const { lineJumpControl, lineJumpInput } = createLineJumpControl(() => editor && ({
  lines: editor.view.state.doc.lines,
  jump: line => editor.scrollToLine(line, 'upper')
}));

const formatSeparator = document.createElement('div');
formatSeparator.className = 'format-separator';
formatSeparator.setAttribute('role', 'separator');

const saveBtn = document.createElement('button');
saveBtn.type = 'button';
saveBtn.className = 'format-button';
saveBtn.dataset.action = 'save';
saveBtn.dataset.tooltipCommand = 'save';
saveBtn.dataset.tooltipLiveUpdate = 'true';
saveBtn.dataset.tooltip = activeUiStrings.save;
saveBtn.setAttribute('aria-label', activeUiStrings.saveDocument);
saveBtn.appendChild(createCodicon('save'));
const refreshSaveButton = (unsaved = saveBtn.classList.contains('has-unsaved-changes')): void => {
  saveBtn.classList.toggle('has-unsaved-changes', unsaved);
  saveBtn.dataset.tooltip = unsaved ? activeUiStrings.saveUnsavedChanges : activeUiStrings.save;
  saveBtn.setAttribute('aria-label', unsaved ? activeUiStrings.saveUnsavedChanges : activeUiStrings.saveDocument);
};

const saveAsBtn = document.createElement('button');
saveAsBtn.type = 'button';
saveAsBtn.className = 'format-button';
saveAsBtn.dataset.action = 'saveAs';
saveAsBtn.dataset.tooltipCommand = 'saveAs';
saveAsBtn.dataset.tooltip = activeUiStrings.saveAs;
saveAsBtn.setAttribute('aria-label', activeUiStrings.saveAs);
saveAsBtn.appendChild(createCodicon('save-as'));
saveAsBtn.disabled = true;
const undoBtn = document.createElement('button');
undoBtn.type = 'button';
undoBtn.className = 'format-button';
undoBtn.dataset.action = 'undo';
undoBtn.dataset.tooltipCommand = 'undo';
undoBtn.dataset.tooltip = activeUiStrings.undo;
undoBtn.setAttribute('aria-label', activeUiStrings.undo);
undoBtn.appendChild(createElement(commandIcons.undo, { width: 18, height: 18 }));
undoBtn.disabled = true;
const redoBtn = document.createElement('button');
redoBtn.type = 'button';
redoBtn.className = 'format-button';
redoBtn.dataset.action = 'redo';
redoBtn.dataset.tooltipCommand = 'redo';
redoBtn.dataset.tooltip = activeUiStrings.redo;
redoBtn.setAttribute('aria-label', activeUiStrings.redo);
redoBtn.appendChild(createElement(commandIcons.redo, { width: 18, height: 18 }));
redoBtn.disabled = true;
let historyAvailability = { undo: false, redo: false };
let historyActionPending = false;
let saveAsPending = false;
const refreshDocumentActionButtons = (): void => {
  saveAsBtn.disabled = !editor || saveAsPending;
  saveAsBtn.setAttribute('aria-busy', String(saveAsPending));
  const editable = !!editor && root.dataset.mode !== 'preview' && !historyActionPending;
  undoBtn.disabled = !editable || !historyAvailability.undo;
  redoBtn.disabled = !editable || !historyAvailability.redo;
};

const discardBtn = document.createElement('button');
discardBtn.type = 'button';
discardBtn.className = 'format-button';
discardBtn.dataset.action = 'discard';
discardBtn.dataset.tooltip = activeUiStrings.reloadDiskVersion;
discardBtn.dataset.tooltipLiveUpdate = 'true';
discardBtn.setAttribute('aria-label', activeUiStrings.reloadDiskVersion);
discardBtn.appendChild(createElement(RotateCcw, { width: 18, height: 18 }));

formatGroup.append(
  lineJumpControl,
  saveBtn,
  saveAsBtn,
  undoBtn,
  redoBtn,
  discardBtn,
  formatSeparator,
  headingWrapper,
  bulletListBtn,
  numberedListBtn,
  taskBtn,
  separator,
  tableWrapper,
  codeBlockBtn,
  linkBtn,
  wikiLinkBtn,
  imageBtn,
  quoteBtn,
  hrBtn
);

const rightGroup = document.createElement('div');
rightGroup.className = 'right-group';

const checkButton = document.createElement('button');
checkButton.type = 'button';
checkButton.hidden = true;
checkButton.className = 'format-button toggle-button';
checkButton.dataset.action = 'checkDocument';
checkButton.dataset.tooltipCommand = 'checkDocument';
checkButton.setAttribute('aria-pressed', 'false');
const checkIcon = createElement(commandIcons.checkDocument, { width: 18, height: 18 });
const warningIcon = createElement(FileWarning, { width: 18, height: 18 });
checkButton.append(checkIcon);
const checkMenuLabel = document.createElement('span');
checkMenuLabel.className = 'more-tools-option-label';
const quickActionsButton = document.createElement('button');
const quickActionsMenuLabel = document.createElement('span');
quickActionsMenuLabel.className = 'more-tools-option-label';
quickActionsButton.type = 'button';
quickActionsButton.className = 'format-button';
quickActionsButton.dataset.action = 'quickActions';
quickActionsButton.dataset.tooltipCommand = 'quickActions';
quickActionsButton.setAttribute('aria-haspopup', 'dialog');
quickActionsButton.append(createElement(Command, { width: 17, height: 17 }));

const findToggleBtn = document.createElement('button');
findToggleBtn.type = 'button';
findToggleBtn.className = 'format-button toggle-button';
findToggleBtn.dataset.action = 'find';
findToggleBtn.dataset.tooltipCommand = 'find';
findToggleBtn.dataset.tooltip = activeUiStrings.findAndReplace;
findToggleBtn.appendChild(createElement(commandIcons.find, { width: 18, height: 18 }));

const exportButton = document.createElement('button');
exportButton.type = 'button';
exportButton.className = 'preview-toolbar-action preview-export-trigger';
exportButton.dataset.tooltip = activeUiStrings.exportDocument;
exportButton.setAttribute('aria-label', activeUiStrings.exportDocument);
exportButton.setAttribute('aria-haspopup', 'menu');
exportButton.setAttribute('aria-expanded', 'false');
exportButton.setAttribute('aria-controls', 'preview-export-menu');
const exportButtonLabel = document.createElement('span');
exportButtonLabel.className = 'preview-toolbar-action-label';
exportButtonLabel.textContent = activeUiStrings.exportDocument;
const exportIcon = createExportButtonIcon();
exportButton.append(
  exportIcon,
  exportButtonLabel
);

const exportMenu = document.createElement('div');
exportMenu.id = 'preview-export-menu';
exportMenu.className = 'preview-export-menu preview-dropdown-panel';
exportMenu.setAttribute('role', 'menu');
exportMenu.setAttribute('aria-label', activeUiStrings.exportDocument);
const openExportCommands = bindCommandMenu(exportMenu);

const exportOptionDefinitions = [
  { format: 'zip', includeTableOfContents: false, labelKey: 'exportZip' },
  { format: 'html', includeTableOfContents: false, labelKey: 'exportHtml' },
  { format: 'html', includeTableOfContents: true, labelKey: 'exportHtmlWithContents' },
  { format: 'pdf', includeTableOfContents: false, labelKey: 'exportPdf' },
  { format: 'pdf', includeTableOfContents: true, labelKey: 'exportPdfWithContents' },
  { format: 'docx', includeTableOfContents: false, labelKey: 'exportDocx' },
  { format: 'docx', includeTableOfContents: true, labelKey: 'exportDocxWithContents' },
] as const;
const exportMenuItems = exportOptionDefinitions.map(({ format, includeTableOfContents, labelKey }) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'preview-export-menu-action preview-dropdown-option';
  button.dataset.format = format;
  button.dataset.includeTableOfContents = String(includeTableOfContents);
  button.setAttribute('role', 'menuitem');
  button.dataset.tooltipKind = 'description';
  button.dataset.tooltipPlacement = 'right';
  const label = document.createElement('span');
  button.append(createExportFormatIcon(format), label);
  exportMenu.appendChild(button);
  return { button, label, labelKey, format, includeTableOfContents };
});

const exportControl = document.createElement('div');
const widthSection = document.createElement('div');
widthSection.className = 'preview-export-widths';
const manageWidths = document.createElement('button');
manageWidths.type = 'button';
manageWidths.className = 'preview-dropdown-option preview-manage-widths';
manageWidths.setAttribute('role', 'menuitem');
manageWidths.setAttribute('aria-haspopup', 'dialog');
manageWidths.dataset.tooltipKind = 'description';
manageWidths.dataset.tooltipPlacement = 'right';
const manageLabel = document.createElement('span');
manageWidths.append(createElement(TableWidthIcon, { width: 16, height: 16, 'aria-hidden': 'true' }), manageLabel);
widthSection.append(manageWidths);
exportMenu.prepend(widthSection);
function presentExportMenu(strings: ReturnType<typeof getUiStrings>) {
  manageLabel.textContent = strings.manageTableWidths + '…';
  for (const { button, label, labelKey } of exportMenuItems) {
    button.setAttribute('aria-label', strings[labelKey]);
    label.textContent = strings[labelKey];
    button.dataset.tooltip = strings[`${labelKey}Hint`];
  }
}
presentExportMenu(activeUiStrings);
const usesNativePreviewWidths = () => usesNativeTableWidths(previewController.getPresetState().preset);
function refreshExportWidthHint() {
  manageWidths.dataset.tooltip = usesNativePreviewWidths() ? activeUiStrings.githubTableWidthsHint : activeUiStrings.tableWidthsHint;
}
async function manageTableWidths(targetLine?: number) {
  dismissExportMenu();
  commitEditorTransientEdits();
  const { createMarkdownContentParser } = await import('../../src/shared/markdownContentParser');
  const markdown = createMarkdownContentParser().set({ linkify: false });
  const dialog = openDocumentTableLayout(getCurrentEditorText, tableLayouts, activeUiLanguage, usesNativePreviewWidths(), {
    contentStyles: tableSampleContentStyles,
    renderInline: value => markdown.renderInline(value),
    resolveImage: async (src, signal) => markdown.validateLink(src) ? resolveImageSrc(src, signal) : null
  }, targetLine);
  dialog?.addEventListener('close', () => {
    if (dialog.returnValue) {
      if (getActiveEditorMode() === 'preview') previewController.focus();
      void revealDocumentLine(Number(dialog.returnValue));
      return;
    }
    // The exporting menu and the table popup have already closed. Native
    // dialog focus restoration can leave the document body as the only target.
    if (document.activeElement !== document.body) return;
    if (getActiveEditorMode() === 'preview') previewController.focus();
    else editor?.focus();
  }, { once: true });
}
manageWidths.addEventListener('click', () => manageTableWidths());
root.addEventListener('meo-manage-table-widths', event => {
  const { line } = (event as CustomEvent<{ line: number }>).detail;
  void manageTableWidths(line);
});
exportControl.className = 'preview-export-control';
// Keep the path from the trigger to the list outside the list's scroll clip.
const exportFlyout = document.createElement('div');
exportFlyout.className = 'preview-export-flyout';
exportFlyout.append(exportMenu);
exportControl.append(exportButton, exportFlyout);

let stopExportTracking: (() => void) | undefined;
const positionExportMenu = (): void => {
  const anchor = exportControl.getBoundingClientRect();
  const gutter = 8;
  const gap = 4;
  const below = window.innerHeight - gutter - anchor.bottom - gap;
  const above = anchor.top - gap - gutter;
  const openAbove = above > below && exportMenu.scrollHeight > below;
  exportFlyout.classList.toggle('opens-above', openAbove);
  exportFlyout.style.top = openAbove ? 'auto' : anchor.bottom + 'px';
  exportFlyout.style.bottom = openAbove ? window.innerHeight - anchor.top + 'px' : 'auto';
  exportMenu.style.maxHeight = Math.max(0, openAbove ? above : below) + 'px';
  const width = exportFlyout.getBoundingClientRect().width;
  const left = Math.max(gutter, Math.min(anchor.left, window.innerWidth - width - gutter));
  exportFlyout.style.left = left + 'px';
  revealMenuFocus(exportMenu);
};
const setExportMenuExpanded = (expanded: boolean): void => {
  if (expanded === !!stopExportTracking) return;
  stopExportTracking?.();
  stopExportTracking = expanded ? trackHoverMenu(exportButton, exportFlyout, toolbar, dismissExportMenu) : undefined;
  exportControl.classList.toggle('is-expanded', expanded);
  exportButton.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  if (expanded) {
    refreshExportWidthHint();
    openExportCommands();
    positionExportMenu();
  }
};
exportControl.addEventListener('pointerenter', event => {
  if (event.buttons || event.pointerType === 'touch') return;
  previewOptionsMenu.close();
  setExportMenuExpanded(true);
});
exportControl.addEventListener('focusin', () => {
  previewOptionsMenu.close();
  setExportMenuExpanded(true);
});
exportControl.addEventListener('focusout', (event) => {
  if (event.relatedTarget instanceof Node && exportControl.contains(event.relatedTarget)) return;
  if (!exportControl.matches(':hover')) setExportMenuExpanded(false);
});
exportButton.addEventListener('click', () => setExportMenuExpanded(true));
exportButton.addEventListener('keydown', (event) => {
  if (event.isComposing || !['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  setExportMenuExpanded(true);
  openExportCommands(event.key === 'ArrowUp' ? 'last' : 'first');
});
const dismissExportMenu = (): void => {
  setExportMenuExpanded(false);
  if (exportControl.contains(document.activeElement)) {
    (document.activeElement as HTMLElement).blur();
  }
};
window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || event.isComposing || exportButton.getAttribute('aria-expanded') !== 'true') return;
  event.preventDefault(); event.stopPropagation();
  // Return focus before closing so focusin does not reopen the flyout.
  if (exportMenu.contains(document.activeElement)) exportButton.focus({ preventScroll: true });
  setExportMenuExpanded(false);
}, { capture: true });
window.addEventListener('pointerdown', (event) => {
  if (exportButton.getAttribute('aria-expanded') === 'true' && event.target instanceof Node && !exportControl.contains(event.target)) dismissExportMenu();
}, { capture: true });

const previewAppearanceSlot = document.createElement('span');
const previewPresetSlot = document.createElement('span');
const previewWidthSlot = document.createElement('span');
const previewFontFamilySlot = document.createElement('span');
const previewCodeFontFamilySlot = document.createElement('span');
const previewSourceColoringSlot = document.createElement('span');
const previewShowCommentsSlot = document.createElement('span');
const previewOptionsControl = document.createElement('div');
previewOptionsControl.className = 'preview-options-control';
const previewOptionsButton = document.createElement('button');
previewOptionsButton.type = 'button';
previewOptionsButton.className = 'preview-toolbar-action preview-options-trigger';
previewOptionsButton.setAttribute('aria-label', activeUiStrings.sidePreviewMore);
const previewOptionsLabel = document.createElement('span');
previewOptionsLabel.className = 'preview-toolbar-action-label';
previewOptionsLabel.textContent = activeUiStrings.sidePreviewMore;
previewOptionsButton.append(createElement(Settings2, { width: 16, height: 16, 'aria-hidden': 'true', 'data-icon': 'settings-2' }), previewOptionsLabel);
previewOptionsControl.append(previewOptionsButton);
const previewOptionsMenu = createPreviewOptionsMenu(activeUiStrings.sidePreviewMore, [
  previewFontFamilySlot, previewCodeFontFamilySlot, previewWidthSlot, previewSourceColoringSlot, previewShowCommentsSlot
], () => previewController.closeToolbarDropdowns());
const previewOptionsPanel = previewOptionsMenu.panel;
previewOptionsMenu.bindTrigger(previewOptionsButton);
const previewFormatGroup = document.createElement('div');
previewFormatGroup.className = 'preview-format-group';
previewFormatGroup.setAttribute('role', 'group');
previewFormatGroup.setAttribute('aria-label', activeUiStrings.previewTools);
previewFormatGroup.append(
  previewPresetSlot,
  previewAppearanceSlot,
  previewOptionsControl,
  exportControl
);

const moreToolsButton = document.createElement('button');
moreToolsButton.type = 'button';
moreToolsButton.className = 'format-button';
moreToolsButton.dataset.action = 'settings';
moreToolsButton.dataset.tooltip = activeUiStrings.more;
moreToolsButton.setAttribute('aria-label', activeUiStrings.moreTools);
moreToolsButton.setAttribute('aria-haspopup', 'menu');
moreToolsButton.setAttribute('aria-expanded', 'false');
moreToolsButton.appendChild(createElement(Settings, { width: 18, height: 18 }));

const moreToolsPanel = document.createElement('div');
moreToolsPanel.className = 'more-tools-panel';
overlayScrollbar(moreToolsPanel);
moreToolsPanel.setAttribute('role', 'menu');
moreToolsPanel.setAttribute('aria-label', activeUiStrings.quickSettings);
moreToolsPanel.hidden = true;
const toolbarOverflowSection = document.createElement('div');
toolbarOverflowSection.className = 'toolbar-overflow-panel';
overlayScrollbar(toolbarOverflowSection);
toolbarOverflowSection.id = 'toolbar-overflow-panel';
toolbarOverflowSection.setAttribute('role', 'group');
toolbarOverflowSection.setAttribute('aria-label', activeUiStrings.toolbarOverflow);
toolbarOverflowSection.hidden = true;
const preferencesDivider = document.createElement('div');
preferencesDivider.className = 'more-tools-separator';
preferencesDivider.setAttribute('role', 'separator');
const preferencesLabel = document.createElement('span'); preferencesLabel.className = 'more-tools-preferences-label';
const moreSettingsButton = document.createElement('button'); moreSettingsButton.type = 'button'; moreSettingsButton.className = 'more-tools-option more-tools-navigation-option more-tools-settings-button';
moreSettingsButton.setAttribute('role', 'menuitem');
moreSettingsButton.setAttribute('aria-haspopup', 'dialog');
moreSettingsButton.append(createMoreToolsControlHeading(commandIcons.settings, preferencesLabel), createElement(ChevronRight, { width: 16, height: 16, 'aria-hidden': 'true' }));
const editorAppearanceControl = createSegmentedControl<EditorAppearance>({
  ariaLabel: activeUiStrings.editorAppearance,
  className: 'editor-appearance-control',
  buttonClassName: 'editor-appearance-button',
  datasetKey: 'editorAppearance',
  role: 'group',
  width: '100%',
  buttonTitles: false,
  options: [
    {
      value: 'auto',
      label: activeUiStrings.auto
    },
    { value: 'light', label: activeUiStrings.light, renderLeading: () => createElement(Sun, { width: 12, height: 12, 'aria-hidden': 'true' }) },
    { value: 'dark', label: activeUiStrings.dark, renderLeading: () => createElement(Moon, { width: 12, height: 12, 'aria-hidden': 'true' }) }
  ]
});
editorAppearanceControl.setActive('auto');

const uiLanguageControl = createSegmentedControl<UiLanguagePreference>({
  ariaLabel: activeUiStrings.interfaceLanguage,
  className: 'ui-language-control',
  buttonClassName: 'ui-language-button',
  datasetKey: 'uiLanguage',
  role: 'group',
  width: '100%',
  buttonTitles: false,
  options: [
    { value: 'auto', label: activeUiStrings.auto },
    { value: 'zh-CN', label: '简体中文' },
    { value: 'en', label: 'English' }
  ]
});
uiLanguageControl.setActive('auto');

const editorFontSizeModeControl = createSegmentedControl<EditorFontSizeMode>({
  ariaLabel: activeUiStrings.editorFontSize,
  className: 'editor-font-size-mode-control',
  buttonClassName: 'editor-font-size-mode-button',
  datasetKey: 'editorFontSizeMode',
  role: 'group',
  width: '100%',
  buttonTitles: false,
  options: [
    { value: 'auto', label: activeUiStrings.auto },
    { value: 'custom', label: activeUiStrings.custom }
  ]
});
editorFontSizeModeControl.setActive('auto');

const editorFontSizeStepper = document.createElement('div');
editorFontSizeStepper.className = 'editor-font-size-stepper';
const decreaseEditorFontSizeBtn = document.createElement('button');
decreaseEditorFontSizeBtn.type = 'button';
decreaseEditorFontSizeBtn.className = 'editor-font-size-stepper-button';
decreaseEditorFontSizeBtn.appendChild(createElement(Minus, { width: 13, height: 13, 'aria-hidden': 'true' }));
const editorFontSizeValue = document.createElement('output');
editorFontSizeValue.className = 'editor-font-size-value';
editorFontSizeValue.textContent = '14';
const increaseEditorFontSizeBtn = document.createElement('button');
increaseEditorFontSizeBtn.type = 'button';
increaseEditorFontSizeBtn.className = 'editor-font-size-stepper-button';
increaseEditorFontSizeBtn.appendChild(createElement(Plus, { width: 13, height: 13, 'aria-hidden': 'true' }));
editorFontSizeStepper.append(decreaseEditorFontSizeBtn, editorFontSizeValue, increaseEditorFontSizeBtn);

const applyUiLanguage = (language: UiLanguage): void => {
  const strings = getUiStrings(language);
  preferencesLabel.textContent = strings.allSettings + '…';
  settingsWindow?.setLanguage(language);
  activeUiLanguage = language;
  documentBlocks.refreshAppearance();
  activeUiStrings = strings;
  startupLoadingPresentation.setLabel(strings.loading);
  refreshTableLabels();
  updateTableGridHighlight(selectedTableCols, selectedTableRows);
  editor?.setUiLanguage?.(language);
  document.documentElement.lang = language;
  toolbar.setAttribute('aria-label', strings.editorToolbar);
  formatGroup.setAttribute('aria-label', strings.formatting);
  headingBtn.dataset.tooltip = strings.heading;
  headingDropdown.setAttribute('aria-label', strings.headingLevels);
  for (const option of headingDropdown.querySelectorAll<HTMLElement>('[data-level]')) {
    const label = strings.headingLevel(Number.parseInt(option.dataset.level ?? '', 10));
    option.dataset.tooltip = label;
    option.querySelector('span')!.textContent = label;
    option.setAttribute('aria-label', label);
  }
  bulletListBtn.dataset.tooltip = strings.bulletList;
  numberedListBtn.dataset.tooltip = strings.numberedList;
  taskBtn.dataset.tooltip = strings.task;
  quickActions.localize();
  documentCheck.localize();
  syncCheckButton();
  codeBlockBtn.dataset.tooltip = strings.codeBlock;
  quoteBtn.dataset.tooltip = strings.quote;
  hrBtn.dataset.tooltip = strings.horizontalRule;
  linkBtn.dataset.tooltip = strings.link;
  wikiLinkBtn.dataset.tooltip = strings.wikiLink;
  imageBtn.dataset.tooltip = strings.image;
  tableBtn.dataset.tooltip = strings.table;
  lineJumpInput.placeholder = document.activeElement === lineJumpInput ? strings.goToLine : strings.lineNumber;
  lineJumpInput.setAttribute('aria-label', strings.goToLine);
  refreshSaveButton();
  for (const [button, text] of [[saveAsBtn, strings.saveAs], [undoBtn, strings.undo], [redoBtn, strings.redo]] as const) {
    button.dataset.tooltip = text;
    button.setAttribute('aria-label', text);
  }
  discardBtn.dataset.tooltip = discardBtn.classList.contains('is-discard-armed')
    ? strings.reloadDiskVersionDoubleClick
    : strings.reloadDiskVersion;
  discardBtn.setAttribute('aria-label', strings.reloadDiskVersion);
  contentMaxWidthBtn.setAttribute('aria-label', strings.constrainWidth);
  contentMaxWidthBtn.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.constrainWidth;
  contentMaxWidthTooltip?.setContent({ text: strings.constrainWidthHint, kind: 'description' });
  contentMaxWidthLabel.textContent = strings.contentMaxWidthLabel;
  contentMaxWidthControl.present(language);
  sourceLineNumbersBtn.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.showLineNumbers;
  latexDelimitersBtn.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.latexMathDelimitersShort;
  latexDelimitersTooltip?.setContent({ text: strings.latexMathDelimitersDescription, kind: 'description' });
  beforeContent.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.showBeforeChangeContent;
  longCodeBlockFoldingBtn.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.foldLongCodeBlocks;
  restoreReadingPositionBtn.querySelector<HTMLElement>('.more-tools-option-label')!.textContent = strings.resumeReadingPositionLabel;
  changesReviewControl.setUiLanguage(language);
  versionHistory.refreshLanguage();
  updateGitChangesGutterUI();
  updateContentMaxWidthUI();
  updateRestoreReadingPositionUI();
  editorNotice.setUiLanguage(language);
  failureNotice.updateEditorNotice();
  modeControl.element.setAttribute('aria-label', strings.markdownMode);
  modeControl.setLabels({ live: strings.live, source: strings.source, preview: strings.preview });
  presentSourcePreviewControls();
  selectionMenuElements.setUiLanguage(language);
  refreshShortcutHints();
  editorScrollToTopController.setUiLanguage(language);
  findToggleBtn.dataset.tooltip = strings.findAndReplace;
  exportButton.dataset.tooltip = strings.exportDocument;
  exportButton.setAttribute('aria-label', strings.exportDocument);
  exportButtonLabel.textContent = strings.exportDocument;
  exportMenu.setAttribute('aria-label', strings.exportDocument);
  presentExportMenu(strings);
  refreshExportWidthHint();
  previewFormatGroup.setAttribute('aria-label', strings.previewTools);
  previewOptionsButton.setAttribute('aria-label', strings.sidePreviewMore);
  previewOptionsLabel.textContent = strings.sidePreviewMore;
  previewOptionsMenu.setLabel(strings.sidePreviewMore);
  sourcePreviewMoreButton.dataset.tooltip = strings.sidePreviewMore;
  sourcePreviewMoreButton.setAttribute('aria-label', strings.sidePreviewMore);
  moreToolsButton.dataset.tooltip = strings.more;
  moreToolsButton.setAttribute('aria-label', strings.moreTools);
  moreToolsPanel.setAttribute('aria-label', strings.quickSettings);
  supportDivider.setAttribute('aria-label', strings.supportHeading);
  feedbackPrompt.textContent = strings.feedbackPrompt;
  reportIssueLabel.textContent = strings.reportIssue;
  feedbackVersionPopover?.setLanguage(language);
  sponsorProjectLabel.textContent = strings.sponsorProject;
  sponsorActionLabel.textContent = strings.sponsorAction;
  toolbarOverflowIndicator.dataset.tooltip = strings.toolbarOverflow;
  toolbarOverflowIndicator.setAttribute('aria-label', strings.toolbarOverflow);
  toolbarOverflowSection.setAttribute('aria-label', strings.toolbarOverflow);
  editorAppearanceControl.element.setAttribute('aria-label', strings.editorAppearance);
  editorAppearanceControl.setLabels({
    auto: strings.auto,
    light: strings.light,
    dark: strings.dark
  });
  editorAppearanceLabel.textContent = strings.editorAppearance;
  editorFontSizeLabel.textContent = strings.editorFontSize;
  editorFontSizeModeControl.element.setAttribute('aria-label', strings.editorFontSize);
  editorFontSizeModeControl.setLabels({ auto: strings.auto, custom: strings.custom });
  decreaseEditorFontSizeBtn.setAttribute('aria-label', strings.decreaseFontSize);
  increaseEditorFontSizeBtn.setAttribute('aria-label', strings.increaseFontSize);
  uiLanguageLabel.textContent = strings.interfaceLanguage;
  uiLanguageControl.element.setAttribute('aria-label', strings.interfaceLanguage);
  uiLanguageControl.setLabels({ auto: strings.auto, 'zh-CN': '简体中文', en: 'English' });
  findPanelController.setUiLanguage(language);
  outlineController.setUiLanguage(language);
  previewController.setUiLanguage(language);
  refreshEditorLoadingLabel();
  toolbarOverflowLayoutKey = '';
  syncToolbarOverflow();
};
const acceptUiLanguageSettings = (settings: Pick<InitMessage, 'uiLanguage' | 'uiLanguagePreference' | 'automaticUiLanguage'>, initial = false): void => {
  activeUiLanguagePreference = settings.uiLanguagePreference;
  automaticUiLanguage = settings.automaticUiLanguage;
  uiLanguageControl.setActive(activeUiLanguagePreference);
  if (initial || activeUiLanguage !== settings.uiLanguage) applyUiLanguage(settings.uiLanguage);
};
const editorAppearanceRow = document.createElement('div');
editorAppearanceRow.className = 'more-tools-appearance-row';
const editorAppearanceLabel = document.createElement('span');
editorAppearanceLabel.className = 'more-tools-control-label';
editorAppearanceLabel.textContent = activeUiStrings.editorAppearance;
editorAppearanceRow.append(createMoreToolsControlHeading(SunMoon, editorAppearanceLabel), editorAppearanceControl.element);
const uiLanguageRow = document.createElement('div');
uiLanguageRow.className = 'more-tools-appearance-row';
const uiLanguageLabel = document.createElement('span');
uiLanguageLabel.className = 'more-tools-control-label';
uiLanguageLabel.textContent = activeUiStrings.interfaceLanguage;
uiLanguageRow.append(createMoreToolsControlHeading(Languages, uiLanguageLabel), uiLanguageControl.element);
const editorFontSizeRow = document.createElement('div');
editorFontSizeRow.className = 'more-tools-appearance-row editor-font-size-row';
const editorFontSizeLabel = document.createElement('span');
editorFontSizeLabel.className = 'more-tools-control-label';
editorFontSizeLabel.textContent = activeUiStrings.editorFontSize;
const editorFontSizeControls = document.createElement('div');
editorFontSizeControls.className = 'editor-font-size-controls';
editorFontSizeControls.append(editorFontSizeModeControl.element, editorFontSizeStepper);
editorFontSizeRow.append(createMoreToolsControlHeading(Type, editorFontSizeLabel), editorFontSizeControls);
const supportDivider = document.createElement('div');
supportDivider.className = 'more-tools-separator';
supportDivider.setAttribute('role', 'separator');
supportDivider.setAttribute('aria-label', activeUiStrings.supportHeading);
const feedbackPrompt = document.createElement('span');
feedbackPrompt.className = 'more-tools-option-label more-tools-feedback-prompt';
feedbackPrompt.textContent = activeUiStrings.feedbackPrompt;
const reportIssueButton = document.createElement('button');
reportIssueButton.type = 'button';
reportIssueButton.className = 'more-tools-option more-tools-navigation-option more-tools-feedback-link';
reportIssueButton.setAttribute('role', 'menuitem');
const reportIssueAction = document.createElement('span');
reportIssueAction.className = 'more-tools-navigation-action more-tools-feedback-action';
const reportIssueLabel = document.createElement('span');
reportIssueLabel.textContent = activeUiStrings.reportIssue;
reportIssueAction.append(reportIssueLabel, createSupportLinkIcon());
reportIssueButton.append(createMoreToolsControlHeading(CircleQuestionMark, feedbackPrompt), reportIssueAction);
const sponsorProjectLabel = document.createElement('span');
sponsorProjectLabel.className = 'more-tools-option-label';
sponsorProjectLabel.textContent = activeUiStrings.sponsorProject;
const sponsorProjectButton = document.createElement('button');
sponsorProjectButton.type = 'button';
sponsorProjectButton.className = 'more-tools-option more-tools-navigation-option more-tools-sponsor-button';
sponsorProjectButton.setAttribute('role', 'menuitem');
sponsorProjectButton.setAttribute('aria-haspopup', 'dialog');
const sponsorProjectAction = document.createElement('span');
sponsorProjectAction.className = 'more-tools-navigation-action more-tools-sponsor-action';
const sponsorActionLabel = document.createElement('span');
sponsorActionLabel.textContent = activeUiStrings.sponsorAction;
sponsorProjectAction.append(sponsorActionLabel, createSupportLinkIcon());
sponsorProjectButton.append(createMoreToolsControlHeading(Heart, sponsorProjectLabel), sponsorProjectAction);
moreToolsPanel.append(
  sourceLineNumbersBtn,
  beforeContent,
  longCodeBlockFoldingBtn,
  contentMaxWidthBtn,
  contentMaxWidthRow,
  latexDelimitersBtn,
  editorAppearanceRow,
  uiLanguageRow,
  editorFontSizeRow,
  preferencesDivider,
  moreSettingsButton,
  supportDivider,
  reportIssueButton,
  sponsorProjectButton
);

const moreToolsWrapper = document.createElement('div');
moreToolsWrapper.className = 'more-tools-wrapper';
moreToolsWrapper.append(moreToolsButton, moreToolsPanel);

const rightToolsSeparator = document.createElement('div');
rightToolsSeparator.className = 'format-separator right-tools-separator';
rightToolsSeparator.setAttribute('role', 'separator');
rightToolsSeparator.hidden = true;

const setMoreToolsVisible = (visible: boolean) => {
  const opening = visible && moreToolsPanel.hidden;
  if (!visible) feedbackVersionPopover?.hide();
  moreToolsPanel.hidden = !visible;
  if (opening) moreToolsPanel.scrollTop = 0;
  moreToolsPanel.style.transform = '';
  if (visible) {
    const bounds = moreToolsPanel.getBoundingClientRect();
    const viewportPadding = 8;
    const shift = bounds.left < viewportPadding
      ? viewportPadding - bounds.left
      : bounds.right > window.innerWidth - viewportPadding
        ? window.innerWidth - viewportPadding - bounds.right
        : 0;
    if (shift !== 0) moreToolsPanel.style.transform = `translateX(${shift}px)`;
  }
  moreToolsButton.classList.toggle('is-active', visible);
  moreToolsButton.setAttribute('aria-expanded', visible ? 'true' : 'false');
  feedbackVersionPopover?.reposition();
};

moreToolsButton.addEventListener('click', () => {
  setMoreToolsVisible(moreToolsPanel.hidden);
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || moreToolsPanel.hidden) return;
  event.preventDefault();
  setMoreToolsVisible(false);
  moreToolsButton.focus({ preventScroll: true });
});

reportIssueButton.addEventListener('click', () => {
  vscode.postMessage({
    type: 'openLink',
    href: 'https://github.com/huangko555/meo-enhanced/issues/new'
  });
  setMoreToolsVisible(false);
});
sponsorProjectButton.addEventListener('click', () => { setMoreToolsVisible(false); getSettingsWindow().open('about'); });

document.addEventListener('pointerdown', (event) => {
  if (!moreToolsWrapper.contains(event.target as Node) && !feedbackVersionPopover?.contains(event.target as Node)) {
    setMoreToolsVisible(false);
  }
}, true);

rightGroup.append(
  changesControls,
  checkButton,
  rightToolsSeparator,
  quickActionsButton,
  findToggleBtn,
  moreToolsWrapper
);

moreToolsPanel.addEventListener('click', (event) => {
  const option = (event.target as Element).closest<HTMLElement>('.changes-baseline-option');
  const mode = option?.dataset.baselineMode;
  if (isDiffBaselineMode(mode)) {
    setDiffBaselineMode(mode);
  }
});

const modeControl = createSegmentedControl<EditorMode>({
  ariaLabel: activeUiStrings.markdownMode,
  className: 'mode-group',
  buttonClassName: 'mode-button',
  datasetKey: 'mode',
  role: 'tablist',
  width: '170px',
  options: [
    { value: 'live', label: activeUiStrings.live, renderLeading: () => createElement(commandIcons.liveMode, { 'aria-hidden': 'true' }) },
    { value: 'source', label: activeUiStrings.source, renderLeading: () => createElement(commandIcons.sourceMode, { 'aria-hidden': 'true' }) },
    { value: 'preview', label: activeUiStrings.preview, renderLeading: () => createElement(commandIcons.previewMode, { 'aria-hidden': 'true' }) }
  ]
});
const modeGroup = modeControl.element;
const liveButton = modeControl.getButton('live');
const sourceButton = modeControl.getButton('source');
const previewButton = modeControl.getButton('preview');

// This is presentation of the existing mode intent, not another mode owner.
const presentModePreparation = (mode: 'live' | 'source' | null): void => {
  previewController.setLivePreparation(mode === 'live' && !previewController.host.hidden);
  for (const name of ['live', 'source'] as const) {
    const button = modeControl.getButton(name);
    if (name === mode) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  }
};

const sourcePreviewButton = document.createElement('button');
sourcePreviewButton.type = 'button';
sourcePreviewButton.className = 'format-button source-preview-button';
sourcePreviewButton.dataset.tooltip = activeUiStrings.sidePreview;
sourcePreviewButton.setAttribute('aria-label', activeUiStrings.sidePreview);
sourcePreviewButton.setAttribute('aria-pressed', 'false');
sourcePreviewButton.appendChild(createCodicon('open-preview'));
rightGroup.insertBefore(sourcePreviewButton, changesControls);

const sourcePreviewScrollSyncButton = document.createElement('button');
sourcePreviewScrollSyncButton.type = 'button';
sourcePreviewScrollSyncButton.className = 'format-button source-preview-tool-button source-preview-scroll-sync-button';
sourcePreviewScrollSyncButton.dataset.tooltipPlacement = 'right';
sourcePreviewScrollSyncButton.dataset.tooltipLiveUpdate = 'true';
sourcePreviewScrollSyncButton.setAttribute('aria-pressed', 'true');
const sourcePreviewTools = document.createElement('div');
sourcePreviewTools.className = 'source-preview-tools';
const sourcePreviewMoreButton = document.createElement('button');
sourcePreviewMoreButton.type = 'button';
sourcePreviewMoreButton.className = 'format-button source-preview-tool-button source-preview-more-button';
sourcePreviewMoreButton.dataset.tooltipPlacement = 'right';
sourcePreviewMoreButton.dataset.tooltip = activeUiStrings.sidePreviewMore;
sourcePreviewMoreButton.setAttribute('aria-label', activeUiStrings.sidePreviewMore);
sourcePreviewMoreButton.append(createElement(Ellipsis, {
  width: 14,
  height: 14,
  'aria-hidden': 'true',
  'data-icon': 'ellipsis'
}));
previewOptionsMenu.bindTrigger(sourcePreviewMoreButton);
sourcePreviewTools.append(sourcePreviewScrollSyncButton, sourcePreviewMoreButton);

const toolbarOverflowIndicator = document.createElement('button');
toolbarOverflowIndicator.type = 'button';
toolbarOverflowIndicator.className = 'format-button toolbar-overflow-indicator';
toolbarOverflowIndicator.dataset.tooltip = activeUiStrings.toolbarOverflow;
toolbarOverflowIndicator.setAttribute('aria-label', activeUiStrings.toolbarOverflow);
toolbarOverflowIndicator.setAttribute('aria-expanded', 'false');
toolbarOverflowIndicator.setAttribute('aria-controls', toolbarOverflowSection.id);
toolbarOverflowIndicator.hidden = true;
toolbarOverflowIndicator.appendChild(createElement(Ellipsis, { width: 18, height: 18 }));

const insertMenu = bindInsertMenu(toolbarOverflowSection, [
  { trigger: headingBtn, popup: headingDropdownWrapper, back: headingBack },
  { trigger: tableBtn, popup: tableDropdownWrapper, back: tableBack }
]);
const formatButtons = [headingBtn, bulletListBtn, numberedListBtn, taskBtn, tableBtn, codeBlockBtn,
  linkBtn, wikiLinkBtn, imageBtn, quoteBtn, hrBtn];
let formatRefreshFrame: number | undefined;
function refreshFormatButtons() {
  if (formatRefreshFrame !== undefined) cancelAnimationFrame(formatRefreshFrame);
  formatRefreshFrame = undefined;
  if (!editor || root.dataset.mode === 'preview' || (toolbarLayout() === 'compact' && toolbarOverflowSection.hidden)) return;
  const available = editor.formatAvailability();
  for (const button of formatButtons) {
    const disabled = !available[button.dataset.action!];
    if (button.disabled === disabled) continue;
    if (disabled && button.getAttribute('aria-expanded') === 'true') insertMenu.close();
    button.disabled = disabled;
  }
}
function scheduleFormatRefresh() {
  if (formatRefreshFrame === undefined && (toolbarLayout() === 'full' || !toolbarOverflowSection.hidden)) {
    formatRefreshFrame = requestAnimationFrame(refreshFormatButtons);
  }
}
const fullToolbarTitles = ['显示完整工具栏', 'Use full toolbar'] as const;
const fullToolbarSeparator = document.createElement('div');
fullToolbarSeparator.className = 'more-tools-separator is-toolbar-overflow-item';
fullToolbarSeparator.setAttribute('role', 'separator');
const fullToolbarButton = document.createElement('button');
fullToolbarButton.type = 'button';
fullToolbarButton.className = 'format-button is-toolbar-overflow-item';
fullToolbarButton.dataset.action = 'showFullToolbar';
fullToolbarButton.append(createElement(commandIcons.toggleToolbar, { width: 16, height: 16, 'aria-hidden': 'true' }));
fullToolbarButton.addEventListener('click', () => {
  editor?.focus();
  void changeDisplayPreference({ type: 'toolbarLayout', value: 'full' });
});
const setToolbarOverflowVisible = (visible: boolean): void => {
  const opening = visible && toolbarOverflowSection.hidden;
  if (!visible && !toolbarOverflowSection.hidden) {
    insertMenu.close();
    if (toolbarOverflowSection.contains(exportControl)) setExportMenuExpanded(false);
  }
  toolbarOverflowSection.hidden = !visible;
  toolbarOverflowIndicator.setAttribute('aria-expanded', String(visible));
  toolbarOverflowIndicator.classList.toggle('is-active', visible);
  if (visible) {
    if (opening) refreshFormatButtons();
    if (opening) toolbarOverflowSection.scrollTop = 0;
    const toolbarLeft = toolbar.getBoundingClientRect().left;
    const buttonLeft = toolbarOverflowIndicator.getBoundingClientRect().left;
    const panelWidth = toolbarOverflowSection.getBoundingClientRect().width + insertMenu.submenuSpace();
    toolbarOverflowSection.style.left = `${Math.max(8, Math.min(buttonLeft, window.innerWidth - panelWidth - 8)) - toolbarLeft}px`;
  }
};
toolbarOverflowSection.addEventListener('click', event => {
  if (!(event.target instanceof Element)) return;
  if (root.dataset.mode === 'preview' && !event.target.closest('.format-button')) return;
  const choice = event.target.closest('button, .table-dropdown, .heading-dropdown-option');
  if (choice && choice !== headingBtn && choice !== tableBtn) setToolbarOverflowVisible(false);
});
lineJumpInput.addEventListener('keydown', event => {
  if (!toolbarOverflowSection.contains(lineJumpControl) || event.isComposing || !event.defaultPrevented) return;
  if (event.key === 'Escape' || (event.key === 'Enter' && document.activeElement !== lineJumpInput)) {
    setToolbarOverflowVisible(false);
    if (event.key === 'Escape') toolbarOverflowIndicator.focus({ preventScroll: true });
  }
});
toolbarOverflowSection.addEventListener('scroll', () => {
  if (!stopExportTracking || !toolbarOverflowSection.contains(exportControl)) return;
  const anchor = exportControl.getBoundingClientRect();
  const panel = toolbarOverflowSection.getBoundingClientRect();
  if (anchor.bottom < panel.top || anchor.top > panel.bottom) dismissExportMenu();
  else positionExportMenu();
});
toolbarOverflowIndicator.addEventListener('click', event => {
  setToolbarOverflowVisible(toolbarOverflowSection.hidden);
  if (!event.detail && !toolbarOverflowSection.hidden && toolbarOverflowSection.classList.contains('is-insert-menu')) insertMenu.focusFirst();
});
toolbarOverflowIndicator.addEventListener('keydown', event => {
  if (event.key !== 'ArrowDown' || !toolbarOverflowSection.classList.contains('is-insert-menu')) return;
  event.preventDefault();
  setToolbarOverflowVisible(true);
  insertMenu.focusFirst();
});
document.addEventListener('pointerdown', (event) => {
  const target = event.target as Node;
  if (previewOptionsPanel.contains(target)) return;
  if (target instanceof Element && target.closest('.preview-dropdown-panel')) return;
  if (!toolbarOverflowIndicator.contains(target) && !toolbarOverflowSection.contains(target)) {
    setToolbarOverflowVisible(false);
  }
}, true);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !toolbarOverflowSection.hidden) {
    setToolbarOverflowVisible(false);
    toolbarOverflowIndicator.focus({ preventScroll: true });
  }
});

const toolbarRight = document.createElement('div');
toolbarRight.className = 'toolbar-right';
toolbarRight.append(rightGroup, modeGroup);

const findPanelElements = createFindPanel(findToggleBtn, activeUiLanguage);
const findPanelController = createFindPanelController(
  findPanelElements,
  () => getActiveEditorMode() === 'preview' ? previewController.getSearchAdapter() : editor,
  toolbar,
  modeGroup,
  () => (getActiveEditorMode() === 'preview' ? previewController : editor)?.getFindSelection(),
  activeUiLanguage,
  () => {
    editor?.setSearchQuery('');
    previewController.getSearchAdapter().setSearchQuery('');
  }
);

const selectionMenuElements = createSelectionMenu();
const selectionMenuController = createSelectionMenuController(selectionMenuElements, () => editor, () => editingPreferences.input.selectionToolbar);

const editorNoticeBanner = document.createElement('div');
editorNoticeBanner.className = 'editor-notice';
editorNoticeBanner.setAttribute('role', 'status');
editorNoticeBanner.setAttribute('aria-live', 'polite');
editorNoticeBanner.hidden = true;
let handleEditorNoticeDismiss = (): void => {};
const editorNotice = createEditorNoticeController(
  editorNoticeBanner,
  activeUiLanguage,
  () => handleEditorNoticeDismiss()
);

// Leave the empty toolbar in the preload shell during theme and language
// initialization. Its disconnected controls need no intermediate layout.
const toolbarContents = [outlineBtn, formatGroup, previewFormatGroup, toolbarOverflowIndicator, toolbarOverflowSection, toolbarRight, findPanelElements.panel];

const toolbarOverflowHomes = new Map<HTMLElement, Comment>();
let toolbarOverflowLayoutKey = '';

const restoreToolbarOverflowItems = (): void => {
  insertMenu.close();
  if (stopExportTracking) setExportMenuExpanded(false);
  fullToolbarSeparator.remove();
  fullToolbarButton.remove();
  for (const [item, home] of toolbarOverflowHomes) {
    home.replaceWith(item);
    item.classList.remove('is-toolbar-overflow-item');
  }
  toolbarOverflowHomes.clear();
  setToolbarOverflowVisible(false);
};

const moveToolbarItemToOverflow = (item: HTMLElement): void => {
  const home = document.createComment('toolbar overflow home');
  item.before(home);
  toolbarOverflowHomes.set(item, home);
  item.classList.add('is-toolbar-overflow-item');
  toolbarOverflowSection.append(item);
};

const syncToolbarOverflow = () => {
  if (toolbar.classList.contains('meo-preload-toolbar')) return;
  // Keep mouse access to the same commands in a narrow VS Code split.
  const narrow = root.dataset.mode === 'source' ? 425 : 398;
  const moveChecks = toolbar.clientWidth <= narrow;
  if (moveChecks !== (checkButton.parentElement === moreToolsPanel)) {
    checkButton.classList.toggle('format-button', !moveChecks);
    checkButton.classList.toggle('more-tools-option', moveChecks);
    if (moveChecks) {
      checkButton.setAttribute('role', 'menuitemcheckbox');
      checkButton.append(checkMenuLabel);
      moreToolsPanel.prepend(checkButton);
    } else {
      checkMenuLabel.remove();
      checkButton.removeAttribute('role');
      rightToolsSeparator.before(checkButton);
    }
    syncCheckButton();
  }
  const inSettings = toolbar.clientWidth <= narrow + (checkButton.hidden || root.dataset.mode === 'preview' ? 0 : 34);
  if (inSettings !== (quickActionsButton.parentElement === moreToolsPanel)) {
    quickActionsButton.classList.toggle('format-button', !inSettings);
    quickActionsButton.classList.toggle('more-tools-option', inSettings);
    if (inSettings) {
      quickActionsButton.setAttribute('role', 'menuitem');
      quickActionsButton.append(quickActionsMenuLabel);
      moreToolsPanel.prepend(quickActionsButton);
    } else {
      quickActionsMenuLabel.remove();
      quickActionsButton.removeAttribute('role');
      (toolbarOverflowHomes.get(findToggleBtn) ?? findToggleBtn).before(quickActionsButton);
    }
  }
  // Separate search from preceding actions only when one is actually visible,
  // including contributed entries in Preview mode.
  let hasLeadingAction = false;
  for (let item = rightToolsSeparator.previousElementSibling; item; item = item.previousElementSibling) {
    const buttons = item.matches('button') ? [item] : Array.from(item.querySelectorAll('button'));
    if (buttons.some(button => button.getClientRects().length > 0)) { hasLeadingAction = true; break; }
  }
  rightToolsSeparator.hidden = !hasLeadingAction;
  const compact = toolbarLayout() === 'compact' && root.dataset.mode !== 'preview';
  // Contributed view buttons have a fixed width. While in More, their count
  // can change without changing the observed width of the right group.
  const entries = documentViews?.toolbarEntries;
  const layoutKey = () => [
    compact, toolbar.clientWidth, rightGroup.offsetWidth, entries?.childElementCount,
    root.dataset.mode, activeUiLanguage, previewController.getPresetState().preset
  ].join(':');
  if (layoutKey() === toolbarOverflowLayoutKey) return;
  // Source's options belong to the preview pane, outside the toolbar being rearranged.
  if (!previewOptionsPanel.classList.contains('source-preview-more-panel')) previewOptionsMenu.close();
  restoreToolbarOverflowItems();
  const iconModes = toolbar.clientWidth <= 300;
  modeGroup.classList.toggle('is-icon-only', iconModes);
  for (const mode of ['live', 'source', 'preview'] as const) {
    const button = modeControl.getButton(mode);
    if (iconModes) button.dataset.tooltip = activeUiStrings[mode];
    else delete button.dataset.tooltip;
  }

  const toolbarBounds = toolbar.getBoundingClientRect();
  const visibleLeftGroup = previewFormatGroup.getClientRects().length > 0
    ? previewFormatGroup
    : formatGroup;
  const leftItems = Array.from(visibleLeftGroup.children).filter((child): child is HTMLElement => (
    child instanceof HTMLElement && getComputedStyle(child).display !== 'none'
  ));
  let rightBoundary = toolbarRight.getBoundingClientRect().left;
  const maxItems = compact ? leftItems.indexOf(formatSeparator) : leftItems.length;
  const hasOverflow = compact || leftItems.some(item => item.getBoundingClientRect().right > rightBoundary);
  if (!hasOverflow) {
    toolbarOverflowLayoutKey = layoutKey();
    changesReviewControl.positionMenus();
    toolbarOverflowIndicator.hidden = true;
    if (!moreToolsPanel.hidden) setMoreToolsVisible(true);
    return;
  }

  // Keep the existing controls, listeners, keyboard handling and open states in both layouts.
  const indicatorGap = 4;
  const editing = visibleLeftGroup === formatGroup;
  const insertOnly = compact && maxItems > 0 && discardBtn.getBoundingClientRect().right + 90 <= rightBoundary;
  const label = insertOnly ? settingsText(activeUiLanguage, '插入与格式', 'Insert and format') : activeUiStrings.toolbarOverflow;
  toolbarOverflowIndicator.dataset.tooltip = label;
  toolbarOverflowIndicator.setAttribute('aria-label', label);
  toolbarOverflowIndicator.classList.toggle('is-insert', insertOnly);
  toolbarOverflowSection.classList.toggle('is-insert-menu', editing);
  toolbarOverflowSection.setAttribute('aria-label', label);
  toolbarOverflowIndicator.replaceChildren(createElement(insertOnly ? Plus : Ellipsis, { width: 16, height: 16 }));
  if (insertOnly) toolbarOverflowIndicator.append(settingsText(activeUiLanguage, '插入', 'Insert'), createElement(ChevronDown, { width: 12, height: 12 }));
  toolbarOverflowIndicator.hidden = false;
  const reloadIndex = leftItems.indexOf(discardBtn);
  const reloadWidth = editing ? discardBtn.getBoundingClientRect().width + (parseFloat(getComputedStyle(formatGroup).columnGap) || 0) : 0;
  // At high zoom even the line input, reload and More may meet the right
  // group. Move the original buttons so their shortcuts and state stay intact.
  const indicatorWidth = toolbarOverflowIndicator.offsetWidth + indicatorGap;
  for (const item of [entries, sourcePreviewButton, outlineBtn, findToggleBtn]) {
    const minimum = editing ? lineJumpControl.getBoundingClientRect().right + reloadWidth + indicatorGap
      : visibleLeftGroup.getBoundingClientRect().left;
    if (minimum + indicatorWidth <= rightBoundary) break;
    if (!item || !(item === entries ? item.childElementCount : item.getClientRects().length)) continue;
    moveToolbarItemToOverflow(item);
    rightBoundary = toolbarRight.getBoundingClientRect().left;
  }
  toolbarOverflowLayoutKey = layoutKey();
  changesReviewControl.positionMenus();
  const limit = rightBoundary - indicatorWidth;
  let visibleCount = 0;
  while (visibleCount < maxItems) {
    const reserve = visibleCount < reloadIndex ? reloadWidth : 0;
    if (leftItems[visibleCount].getBoundingClientRect().right + reserve + indicatorGap > limit) break;
    visibleCount++;
  }

  while (visibleCount > 0 && leftItems[visibleCount - 1].classList.contains('format-separator')) {
    visibleCount -= 1;
  }

  leftItems.slice(visibleCount).filter(item => item !== discardBtn).forEach(moveToolbarItemToOverflow);
  if (compact) {
    const title = settingsText(activeUiLanguage, ...fullToolbarTitles);
    fullToolbarButton.dataset.tooltip = title;
    fullToolbarButton.setAttribute('aria-label', title);
    toolbarOverflowSection.append(fullToolbarSeparator, fullToolbarButton);
  }

  const leftGroupBounds = visibleLeftGroup.getBoundingClientRect();
  const lastVisible = editing && visibleCount <= reloadIndex ? discardBtn : leftItems[visibleCount - 1];
  const indicatorLeft = lastVisible
    ? lastVisible.getBoundingClientRect().right - toolbarBounds.left + indicatorGap
    : leftGroupBounds.left - toolbarBounds.left;
  toolbarOverflowIndicator.style.left = `${indicatorLeft}px`;
  if (!moreToolsPanel.hidden) setMoreToolsVisible(true);
};

let toolbarOverflowFrame: number | null = null;
const requestToolbarOverflow = () => {
  if (toolbarOverflowFrame !== null) return;
  toolbarOverflowFrame = requestAnimationFrame(() => {
    toolbarOverflowFrame = null;
    syncToolbarOverflow();
  });
};
// Moving controls changes the observed groups themselves. Write before the next
// frame's layout, rather than re-entering ResizeObserver's delivery loop.
const toolbarResizeObserver = new ResizeObserver(requestToolbarOverflow);
toolbarResizeObserver.observe(toolbar);
toolbarResizeObserver.observe(formatGroup);
toolbarResizeObserver.observe(previewFormatGroup);
toolbarResizeObserver.observe(rightGroup);
toolbarResizeObserver.observe(modeGroup);
requestToolbarOverflow();

const existingEditorWrapper = root.querySelector('.editor-wrapper');
const editorWrapper = existingEditorWrapper instanceof HTMLElement ? existingEditorWrapper : document.createElement('div');
editorWrapper.classList.add('editor-wrapper', 'meo-preload-editor-shell');
editorWrapper.setAttribute('aria-hidden', 'true');
const prepareInitialShell = (): void => {
  if (!toolbar.classList.contains('meo-preload-toolbar')) return;
  toolbar.replaceChildren(...toolbarContents);
  toolbar.classList.remove('meo-preload-toolbar');
  toolbar.removeAttribute('aria-hidden');
  editorWrapper.classList.remove('meo-preload-editor-shell');
  requestToolbarOverflow();
};
const revealInitialShell = (): void => {
  if (!startupLoadingPresentation.pending) return;
  prepareInitialShell();
  openingPreview = undefined;
  startupLoadingPresentation.finish();
  startupLoadingPresentation.element.remove();
  editorWrapper.removeAttribute('aria-hidden');
  documentStatistics.schedule();
};

const existingEditorHost = editorWrapper.querySelector('.editor-host');
const editorHost = existingEditorHost instanceof HTMLElement ? existingEditorHost : document.createElement('div');
editorHost.className = 'editor-host';
const editorScrollToTopController = createDocumentScrollToTopController(activeUiLanguage, () => {
  if (!isSidePreviewVisible() || !editor?.navigateLinkedViewportToTop?.('editor')) return false;
  readingPositionLifecycle?.userInteracted();
  return true;
});
editorHost.appendChild(editorScrollToTopController.button);

let editor: any = null;
let readingPositionLifecycle: ReadingPositionLifecycle | null = null;
let outlineController: ReturnType<typeof createOutlineController>;
let sidebarOutline: ReturnType<typeof createSidebarOutlineReporter> | null = null;
const mermaidDiagramRenderPool = createMermaidDiagramRenderPool({
  initialize: initializeMermaidEditorRuntime,
  render: renderMermaidRuntime
});
const mermaidDiagramPresentationFactory = createMermaidDiagramPresentationFactory({
  resources: mermaidDiagramRenderPool,
  createHandle(view, resources) {
    const application = createMermaidDiagramPresentationApplication();
    const executor = createMermaidDiagramPresentationEffectAdapter({
      view,
      resources,
      normalizeSource: normalizeMermaidDiagramText
    });
    const runtime = createMermaidDiagramPresentationRuntime({ application, executor });
    return {
      present(source, themeKey, configKey) {
        runtime.dispatch({ type: 'present', source, themeKey, configKey });
      },
      externalDocumentPresented() {
        runtime.dispatch({ type: 'externalDocumentPresented' });
      },
      whenIdle: () => runtime.whenCurrentPresentationSettles(),
      dispose: () => runtime.dispose()
    };
  }
});
let resolveEditorAppearanceForPreview: () => 'light' | 'dark' = () => 'dark';
const codePaletteAdapter = createCodePaletteWebviewAdapter({ setShikiTheme, setSourceDocumentTheme: theme => setShikiTheme(theme, 'source') });
let resolveCodePaletteForPreview = (appearance: 'light' | 'dark') => (
  codePaletteAdapter.resolve(undefined, appearance).preview
);
let applyCodeThemeForPreview = (appearance: 'light' | 'dark') => {
  setShikiTheme(codePaletteAdapter.resolve(undefined, appearance).sourceTheme, 'preview');
};
let previewPaintReady = false;
let openingPreviewAtTop = false;
let previewViewportInteractionGeneration = 0;
const previewFontsTransport = createPreviewFontsTransport(request => vscode.postMessage(request));
const documentContentTransport = createDocumentContentTransport(request => vscode.postMessage(request));
const blockContentTransport = createDocumentContentTransport(request => vscode.postMessage(request), 'block');
const documentBlocks = createDocumentBlocks({
  renderContent: text => blockContentTransport.render(text), getLanguage: () => activeUiLanguage,
  getState: () => (vscode.getState() as { documentBlockViews?: unknown } | undefined)?.documentBlockViews,
  saveState: documentBlockViews => vscode.setState({ ...(vscode.getState() as object ?? {}), documentBlockViews })
});
let currentDocumentUri: string | null = null;
const imageReload = new DocumentImageReload();
const imageIntrinsicSizes = new Map<string, ImageIntrinsicSize>();
const acceptImageIntrinsicSizes = (entries: readonly ImageIntrinsicSize[]) => {
  for (const entry of entries) {
    const key = imageDimensionSourceKey(entry.src);
    imageIntrinsicSizes.delete(key);
    imageIntrinsicSizes.set(key, entry);
    if (imageIntrinsicSizes.size > IMAGE_INTRINSIC_SIZE_LIMIT) imageIntrinsicSizes.delete(imageIntrinsicSizes.keys().next().value!);
  }
  editor?.setImageIntrinsicSizes(entries);
};
let documentViews: ReturnType<typeof mountDocumentViews> | null = null;
let openingPreview: InitMessage['openingPreview'];
const headingFolds = new HeadingFolds();
const tableLayouts = new TableLayouts();
type PreviewOptions = Parameters<typeof createPreviewController>[0];
const sharedPreviewOptions = () => ({
  getImageIntrinsicSize: src => imageIntrinsicSizes.get(imageDimensionSourceKey(src)) ?? null,
  bindFontSizeWheel: (document, signal) => editorFontWheel.bind(document, { signal, capture: false }),
  requestFonts: previewFontsTransport.request,
  vscode,
  uiLanguage: activeUiLanguage,
  getLatexDelimiters: () => latexDelimiters,
  getEditorAppearance: () => resolveEditorAppearanceForPreview(),
  getCodePalette: (appearance) => resolveCodePaletteForPreview(appearance),
  applyCodeTheme: (appearance) => applyCodeThemeForPreview(appearance),
  mermaidRenderResources: mermaidDiagramRenderPool,
} satisfies Partial<PreviewOptions>);

function createPreviewSession(options: Omit<PreviewOptions, keyof ReturnType<typeof sharedPreviewOptions>>) {
  const controller = createPreviewController({ ...sharedPreviewOptions(), ...options });
  return { controller, adapter: createPreviewWebviewAdapter(controller) };
}

const { controller: previewController, adapter: previewAdapter } = createPreviewSession({
  headingFolds, tableLayouts, imageReload,
  takeOpeningPreview: () => { const prepared = openingPreview; openingPreview = undefined; return prepared; },
  refreshDocumentBlocks: documentBlocks.refreshPreview,
  optionsMenu: previewOptionsPanel,
  isCurrentText: (text) => normalizeDocumentText(getCurrentEditorText()) === text,
  isOpening: () => startupLoadingPresentation.pending,
  isSourceMode: () => getActiveEditorMode() === 'source',
  confirmedRevisionFor: text => documentSessionAdapter.confirmedRevisionFor(text),
  onManagePresets: () => { setMoreToolsVisible(false); getSettingsWindow().open('presets'); },
  onPresetPreferencesChanged: () => {
    persistUiState();
    syncToolbarOverflow();
  },
  onPaletteChanged: () => { outlineController?.refreshAppearance(); documentViews?.refreshAppearance(); documentBlocks.refreshAppearance(); },
  // The side Preview is also read-only, even while Source is the active mode.
  onLineJump: (from, to) => { if (getActiveEditorMode() === 'preview') editor?.rememberLineJump(from, to); },
  onShortcut: event => {
    // Preview forwards pointer presses to the surface, but its key events stay inside the frame.
    editorToast.clear();
    return handleEditorShortcut(event, { ...shortcutHandlerContext, editorSurfaceActive: false });
  },
  onSearchResultsChanged: () => {
    if (getActiveEditorMode() === 'preview') findPanelController.updateFindStatusSummary();
  },
  onNavigateToTop: () => {
    if (!isSidePreviewVisible() || !editor?.navigateLinkedViewportToTop?.('preview')) return false;
    readingPositionLifecycle?.userInteracted();
    return true;
  },
  onAlignViewport: owner => {
    if (!isSidePreviewVisible() || sourcePreviewScrollSyncEnabled) return;
    editor?.alignLinkedViewport(owner === 'source' ? 'editor' : 'preview');
  },
  onPaintReady: () => {
    previewPaintReady = true;
    editorHost.removeAttribute('data-preview-cover');
    editorSurface.removeAttribute('data-preview-preparing');
    const splitWillReveal = pendingSourcePreviewReveal !== null;
    markSourcePreviewSurfaceReady();
    // A ready frame must not start a new spinner while split linkage settles.
    // Preserve an already visible cover until the atomic reveal completes.
    previewController.finishLoadingPresentation({ keepVisible: splitWillReveal });
    documentStatistics.schedule();
    outlineController?.refreshAppearance(); documentViews?.refreshAppearance();
    if (getActiveEditorMode() === 'preview' && outlineController?.isVisible()) outlineController.refreshViewport();
    if (getActiveEditorMode() === 'preview') sidebarOutline?.refreshViewport();
    if (getActiveEditorMode() === 'preview') findPanelController.refreshForModeChange();
    // Preview owns its first accepted paint independently of the background
    // text editor. Keep one document-wide cover until that paint or error state.
    if (getActiveEditorMode() === 'preview') revealInitialShell();
  },
  onLoadingVisible: () => {
    if (getActiveEditorMode() === 'preview') {
      editorHost.removeAttribute('data-preview-cover');
      // Lay out the destination behind the original startup cover. Toolbar
      // controls remain available to cancel a pending first presentation.
      prepareInitialShell();
    } else if (isSidePreviewVisible()) {
      previewController.host.style.removeProperty('visibility');
      // The loading status remains accessible while the unfinished iframe
      // itself stays inert. Source input remains independent and usable.
      previewController.host.inert = false;
    }
  },
  onRendered: (options) => {
    if (outlineController?.isVisible()) {
      outlineController.refresh();
    }
    sidebarOutline?.schedule();
    editor?.linkedPreviewReady?.(options?.skipLinkedViewportProjection !== true);
    readingPositionLifecycle?.surfaceReady();
  },
  onViewportInteraction: (owner) => {
    headingFolds.cancelRestore();
    previewViewportInteractionGeneration += 1;
    if (owner === 'source') {
      editor?.markViewportInteraction();
    } else {
      editor?.markPreviewViewportInteraction?.();
      // The first gesture releases Source attention. Further wheel packets
      // keep owning the viewport without remeasuring the same inactive marker.
      if (sourcePreviewPosition.active || documentViewPreviewPosition) {
        sourcePreviewPosition = { ...sourcePreviewPosition, active: false };
        presentSourcePreviewPosition();
      }
    }
    readingPositionLifecycle?.userInteracted();
  },
  onViewportChange: () => {
    if (isSidePreviewVisible()) editor?.previewViewportChanged?.();
    readingPositionLifecycle?.viewportChanged();
  },
  onGeometryChanged: () => {
    if (getActiveEditorMode() === 'preview' && outlineController?.isVisible()) outlineController.refreshViewport();
    if (getActiveEditorMode() === 'preview') sidebarOutline?.refreshViewport();
    if (isSidePreviewVisible()) editor?.linkedPreviewReady?.();
  },
  runViewportTransaction: (mutate, documentChange) => {
    if (!editor?.runPreviewPresentationTransaction) return false;
    const reloadViewport = pendingReloadPreviewViewport;
    editor.runPreviewPresentationTransaction(mutate, documentChange);
    if (
      !reloadViewport ||
      reloadViewport.text === null ||
      documentChange?.nextText !== reloadViewport.text ||
      reloadViewport.interactionGeneration !== previewViewportInteractionGeneration ||
      !reloadViewport.isCurrent?.()
    ) return;
    pendingReloadPreviewViewport = null;
    previewController.restoreTopVisiblePosition({
      line: reloadViewport.position.topLine,
      lineOffset: reloadViewport.position.topLineOffset,
      viewportOffset: reloadViewport.position.viewportOffset,
      sourceRange: reloadViewport.position.sourceRange
    }, () => true);
  }
});
previewAppearanceSlot.replaceWith(previewController.appearanceControl);
previewFontFamilySlot.replaceWith(previewController.fontFamilyControl);
previewCodeFontFamilySlot.replaceWith(previewController.codeFontFamilyControl);
previewPresetSlot.replaceWith(previewController.presetControl);
previewWidthSlot.replaceWith(previewController.widthControl);
previewSourceColoringSlot.replaceWith(previewController.sourceColoringControl);
previewShowCommentsSlot.replaceWith(previewController.showCommentsControl);
previewController.host.append(sourcePreviewTools);
outlineController = createOutlineController({
  root,
  editorWrapper,
  outlineButton: outlineBtn,
  getEditor: () => getActiveEditorMode() === 'preview' ? previewController.getOutlineAdapter() : editor,
  getPalette: (position) => {
    // Follow the painted surface, including preparation and editor covers,
    // rather than the requested mode before its viewport is ready.
    const previewVisible = !previewController.host.hidden && previewController.host.style.visibility !== 'hidden';
    const editorCover = editorHost.hasAttribute('data-preview-cover');
    const split = editorSurface.hasAttribute('data-source-preview');
    const usePreview = previewVisible && (
      editorSurface.hasAttribute('data-source-preview-preparing')
      || (!editorCover && (!split || position === 'right'))
    );
    return getDocumentSurfacePalette(usePreview);
  },
  onVisibilityRequest: (visible) => {
    vscode.postMessage({ type: 'setOutlineVisible', visible });
  },
  onPositionRequest: (position) => {
    vscode.postMessage({ type: 'setOutlinePosition', position });
  },
  onResizeEnd: () => {
    if (getActiveEditorMode() === 'preview') {
      previewController.focus();
    } else {
      editor?.focus();
    }
  },
  onUiStateChange: (state) => {
    const widthChanged = state.width !== outlineUiState.width;
    outlineUiState = state;
    persistUiState();
    if (widthChanged) {
      vscode.postMessage({ type: 'setOutlineWidth', width: state.width });
    }
  }
});
headingFolds.subscribe(update => outlineController.syncFolds(update));
sidebarOutline = createSidebarOutlineReporter(
  () => getActiveEditorMode() === 'preview' ? previewController.getOutlineAdapter() : editor,
  message => vscode.postMessage(message)
);

const editorSurface = document.createElement('div');
editorSurface.className = 'editor-surface';
const editorLoadingPresentation = createLoadingPresentation('editor-loading');
const editorLoading = editorLoadingPresentation.element;
editorSurface.append(editorHost, previewController.host, editorLoading);
let editorInteractive = true;
let initialEditorPresentationPending = true;
let pendingEditorLoading: { mode: 'live' | 'source'; intent: number } | null = null;
const refreshEditorLoadingLabel = (): void => {
  editorLoadingPresentation.setLabel(pendingEditorLoading?.mode === 'source'
    ? activeUiStrings.sourceLoading : activeUiStrings.liveLoading);
};
const finishEditorLoading = (): void => {
  const wasVisible = !editorLoading.hidden;
  editorLoadingPresentation.finish();
  pendingEditorLoading = null;
  editorHost.removeAttribute('aria-busy');
  editorHost.inert = !editorInteractive;
  // Inert can move focus to the body. Restore only that lost editor focus;
  // never take it from a mode button, search field or another user action.
  if (wasVisible && editorInteractive && document.hasFocus() && document.activeElement === document.body
    && editorModeApplication.getState().mode !== 'preview') editor?.focus();
  // Resume statistics that waited for this presentation owner to accept the surface.
  documentStatistics.schedule();
};
const editorPresentationPending = (mode: 'live' | 'source', intent: number): boolean => {
  const state = editorModeApplication.getState();
  const target = state.pendingTransition?.fallbackToSource ? 'source' : state.mode;
  return state.lifecycle === 'ready' && target === mode && state.intentId === intent
    && (initialEditorPresentationPending || state.pendingTransition !== null
      || state.editorMount === 'scheduled' || state.editorMount === 'mounting');
};
const beginEditorLoading = (mode: 'live' | 'source'): void => {
  const intent = editorModeApplication.getState().intentId;
  if (pendingEditorLoading?.intent === intent && pendingEditorLoading.mode === mode) return;
  // During cold startup there is no accepted reading surface to return to.
  // Transfer an already visible cover to the newer mode intent atomically;
  // clearing it here would briefly expose the old, unprepared editor.
  const retainStartupCover = initialEditorPresentationPending && !editorLoading.hidden;
  if (retainStartupCover) {
    editorLoadingPresentation.finish(true);
    pendingEditorLoading = null;
  } else finishEditorLoading();
  if (!editorPresentationPending(mode, intent)) return;
  const loading = { mode, intent };
  pendingEditorLoading = loading;
  refreshEditorLoadingLabel();
  // The existing mode intent owns this deadline. Edits and parser publications
  // do not start another loading presentation or restart its quiet window.
  editorLoadingPresentation.begin(() => {
    if (pendingEditorLoading !== loading) return false;
    if (!editorPresentationPending(mode, intent)) { finishEditorLoading(); return false; }
    return true;
  }, () => {
    editorHost.setAttribute('aria-busy', 'true');
    editorHost.inert = true;
    prepareInitialShell();
  }, { immediate: initialEditorPresentationPending || (!editor && previewController.host.hidden) });
};
editorWrapper.replaceChildren(editorSurface, outlineController.sidebar, selectionMenuElements.menu);
// Keep the popup inside editor focus ownership and the startup cover connected,
// so assembling the final-width shell does not restart its spinner animation.
root.prepend(toolbar, editorNoticeBanner, editorWrapper, previewOptionsPanel);

const editorModeApplication = createEditorModeApplication();
let editorModeRuntime: EditorModeRuntime;
let sourcePreviewEnabled = false;

// This preference belongs to one open document session. Keep it out of
// WebviewUiState so reopening the document starts from synchronized scrolling.
let sourcePreviewScrollSyncEnabled = true;
let sourcePreviewPosition = { line: 1, active: false };
let documentViewPreviewPosition: { line: number; text: string } | null = null;
let documentViewPreviewPositionTimer: ReturnType<typeof setTimeout> | undefined;
let splitModeTransition: {
  readonly viewport: EditorModeViewportToken;
  readonly editorScrollTop: number;
} | null = null;
let pendingEditorViewportAfterPreviewExit: EditorModeViewportToken | null = null;
let pendingEditorScrollTopAfterPreviewExit: number | null = null;
let deferEditorViewportUntilPreviewExit = false;
let sourcePreviewRevealGeneration = 0;
let pendingSourcePreviewReveal: {
  readonly generation: number;
  editorReady: boolean;
  previewReady: boolean;
} | null = null;
const restorePendingEditorViewportAfterPreviewExit = (
  {
    restoreCaptureSurface = true,
    consume = true
  }: {
    readonly restoreCaptureSurface?: boolean;
    readonly consume?: boolean;
  } = {}
): void => {
  const viewport = pendingEditorViewportAfterPreviewExit;
  if (!viewport) return;
  editor?.restoreViewportAnchorToken?.(viewport, 'editor');
  if (restoreCaptureSurface) editor?.restoreModeRoundTripCaptureSurface?.(viewport);
  if (consume) {
    pendingEditorViewportAfterPreviewExit = null;
    pendingEditorScrollTopAfterPreviewExit = null;
    deferEditorViewportUntilPreviewExit = false;
  }
};
const getActiveEditorMode = (): EditorMode => editorModeApplication.getState().mode;
const editorFocusController = createEditorFocusController({
  root,
  getEditor: () => editor,
  isEditableMode: () => getActiveEditorMode() !== 'preview'
});
// These inputs share the Webview lifetime; disposal clears their registrations.
editorFocusController.registerInput(lineJumpInput);
editorFocusController.registerInput(contentMaxWidthControl.input);
editorFocusController.registerInput(findPanelElements.findInput);
editorFocusController.registerInput(findPanelElements.replaceInput);
for (const input of previewController.fontSearchInputs) editorFocusController.registerInput(input);
const isSidePreviewVisible = (): boolean => (
  sourcePreviewEnabled && getActiveEditorMode() === 'source'
);
const isPreviewSurfaceVisible = (): boolean => (
  getActiveEditorMode() === 'preview' || isSidePreviewVisible()
);
const presentSourcePreviewPosition = (revealIfOutside = false, deferLayout = false): boolean => {
  if (documentViewPreviewPosition && (getActiveEditorMode() !== 'preview'
    || documentViewPreviewPosition.text !== getCurrentEditorText())) {
    documentViewPreviewPosition = null;
    clearTimeout(documentViewPreviewPositionTimer);
  }
  const documentPosition = getActiveEditorMode() === 'preview' ? documentViewPreviewPosition : null;
  return previewController.setSourcePositionMarker({
    visible: isSidePreviewVisible() || documentPosition !== null,
    line: documentPosition?.line ?? sourcePreviewPosition.line,
    active: documentPosition !== null || sourcePreviewPosition.active
  }, { revealIfOutside, deferLayout }) === true;
};
function presentSourcePreviewControls(): void {
  const split = isSidePreviewVisible();
  previewController.setSourcePreviewControls(split, sourcePreviewScrollSyncEnabled);
  const sourcePreviewLabel = activeUiStrings.sidePreview;
  sourcePreviewButton.dataset.tooltip = sourcePreviewLabel;
  sourcePreviewButton.setAttribute('aria-label', sourcePreviewLabel);

  const syncLabel = sourcePreviewScrollSyncEnabled
    ? activeUiStrings.disableSynchronizedScrolling
    : activeUiStrings.enableSynchronizedScrolling;
  sourcePreviewScrollSyncButton.dataset.tooltip = syncLabel;
  sourcePreviewScrollSyncButton.setAttribute('aria-label', syncLabel);
  sourcePreviewScrollSyncButton.setAttribute('aria-pressed', sourcePreviewScrollSyncEnabled ? 'true' : 'false');
  sourcePreviewScrollSyncButton.classList.toggle('is-independent', !sourcePreviewScrollSyncEnabled);
  sourcePreviewScrollSyncButton.replaceChildren(createElement(
    stateIcons.scrollSync(sourcePreviewScrollSyncEnabled),
    {
      width: 14,
      height: 14,
      'aria-hidden': 'true',
      'data-icon': sourcePreviewScrollSyncEnabled ? 'link' : 'unlink'
    }
  ));
}
const activateSourcePreviewLinkage = (
  activationOwner: 'editor' | 'last-interaction' = 'editor'
): void => {
  if (!editor) return;
  // Independent panes still open at one shared semantic position. Continuous
  // projection is disabled immediately after that initial alignment.
  editor.setLinkedPreviewEnabled?.(true, activationOwner);
  if (!sourcePreviewScrollSyncEnabled) editor.setLinkedPreviewEnabled?.(false);
};
const cancelSourcePreviewReveal = (): void => {
  sourcePreviewRevealGeneration += 1;
  pendingSourcePreviewReveal = null;
  previewController.host.style.removeProperty('visibility');
};
const finishSourcePreviewReveal = (): void => {
  const reveal = pendingSourcePreviewReveal;
  if (!reveal || !reveal.editorReady || !reveal.previewReady) return;
  if (reveal.generation !== sourcePreviewRevealGeneration || !isSidePreviewVisible()) return;
  pendingSourcePreviewReveal = null;
  window.requestAnimationFrame(async () => {
    if (reveal.generation !== sourcePreviewRevealGeneration || !isSidePreviewVisible()) return;
    previewController.refreshLayout();
    if (editor) (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
    restorePendingEditorViewportAfterPreviewExit();
    activateSourcePreviewLinkage();
    const revealingEditor = editor;
    // Initial linkage can queue a final source-map projection. Use the same
    // presentation readiness gate after it, before exposing the split surface.
    await revealingEditor?.whenVisiblePresentationReady(LIVE_PRESENTATION_REVEAL_WAIT_MS);
    if (editor !== revealingEditor || reveal.generation !== sourcePreviewRevealGeneration || !isSidePreviewVisible()) return;
    previewController.finishLoadingPresentation();
    previewController.host.inert = false;
    previewController.host.style.removeProperty('visibility');
    revealInitialShell();
    outlineController.refreshAppearance(); documentViews?.refreshAppearance();
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (reveal.generation === sourcePreviewRevealGeneration && isSidePreviewVisible()) {
        presentSourcePreviewPosition();
      }
    }));
  });
};
function markSourcePreviewSurfaceReady(): void {
  if (!pendingSourcePreviewReveal) return;
  pendingSourcePreviewReveal.previewReady = true;
  finishSourcePreviewReveal();
}
const markSourcePreviewEditorReady = (): void => {
  if (!pendingSourcePreviewReveal) return;
  pendingSourcePreviewReveal.editorReady = true;
  finishSourcePreviewReveal();
};
let lastBlockPresentation = '';
const presentPreviewSurface = (
  fullPreview: boolean,
  {
    atomicSplit = false,
    deferSplitLinkage = false
  }: {
    readonly atomicSplit?: boolean;
    readonly deferSplitLinkage?: boolean;
  } = {}
): { readonly split: boolean; readonly visible: boolean } => {
  const split = !fullPreview && isSidePreviewVisible();
  const blockPresentation = `${getActiveEditorMode()}:${fullPreview}:${split}`;
  if (lastBlockPresentation !== blockPresentation) documentBlocks.closeFullscreen();
  lastBlockPresentation = blockPresentation;
  const visible = fullPreview || split;
  const hadSplit = editorSurface.hasAttribute('data-source-preview');
  const splitGeometryChanged = split !== hadSplit;
  // A half-width Source cover would expose the other half of the iframe while
  // it reflows underneath. Use the Preview background until the final-width
  // frame is painted, with immediate feedback instead of a silent background.
  editorSurface.toggleAttribute('data-preview-preparing', fullPreview && hadSplit);
  const loadingNeeded = visible && (previewController.host.hidden || splitGeometryChanged);
  if (visible !== !previewController.host.hidden || splitGeometryChanged) previewPaintReady = false;
  const beginPreviewLoading = () => {
    if (loadingNeeded) previewController.beginLoadingPresentation({
      immediate: initialEditorPresentationPending || (fullPreview && hadSplit) || (atomicSplit && split)
    });
  };
  editorSurface.removeAttribute('data-source-preview-preparing');
  editorSurface.toggleAttribute('data-source-preview', split);
  sourcePreviewButton.classList.toggle('is-active', split);
  sourcePreviewButton.setAttribute('aria-pressed', split ? 'true' : 'false');
  if (visible) previewController.setLayout(split ? 'side' : 'full');
  presentSourcePreviewControls();
  if (!fullPreview) previewOptionsMenu.close();
  previewOptionsPanel.classList.toggle('source-preview-more-panel', split);
  if (split && previewController.presetControl.parentElement !== previewOptionsPanel) {
    restoreToolbarOverflowItems();
    toolbarOverflowLayoutKey = '';
    previewOptionsPanel.prepend(
      previewController.presetControl,
      previewController.appearanceControl
    );
  } else if (!split && previewController.presetControl.parentElement === previewOptionsPanel) {
    restoreToolbarOverflowItems();
    toolbarOverflowLayoutKey = '';
    previewOptionsMenu.close();
    previewFormatGroup.insertBefore(previewController.presetControl, previewOptionsControl);
    previewFormatGroup.insertBefore(previewController.appearanceControl, previewOptionsControl);
  }
  const text = getCurrentEditorText();
  if (visible && previewController.host.hidden) preloadOpeningFlowchart(text);
  if (atomicSplit && split) {
    const generation = ++sourcePreviewRevealGeneration;
    pendingSourcePreviewReveal = { generation, editorReady: false, previewReady: false };
    previewController.host.style.visibility = 'hidden';
    editor?.setLinkedPreviewEnabled?.(false);
    previewAdapter.setActive({ active: true, text });
    presentSourcePreviewPosition(false, true);
    previewController.host.inert = true;
    beginPreviewLoading();
    outlineController.refreshAppearance(); documentViews?.refreshAppearance();
    return { split, visible };
  }
  cancelSourcePreviewReveal();
  previewAdapter.setActive({ active: visible, text });
  beginPreviewLoading();
  if (split && !deferSplitLinkage) {
    activateSourcePreviewLinkage(
      deferEditorViewportUntilPreviewExit ? 'last-interaction' : 'editor'
    );
  }
  else editor?.setLinkedPreviewEnabled?.(false);
  presentSourcePreviewPosition(false, true);
  outlineController.refreshAppearance(); documentViews?.refreshAppearance();
  return { split, visible };
};
const getActiveEditableMode = (): 'live' | 'source' => {
  const state = editorModeApplication.getState();
  return state.mode === 'preview' ? state.lastEditableMode : state.mode;
};
let pendingInitialText: string | null = null;
let pendingSourceLineNumbers: InitMessage['sourceLineNumbers'] = 'on';
let scrollBeyondLastLine = false;
let previousVisibleSourceLineNumbers: Exclude<InitMessage['sourceLineNumbers'], 'off'> = 'on';
let longCodeBlockFoldingEnabled = true;
let pendingEditorFocus = false;
let pendingDiagnostics: any[] = [];
let pendingRevealSelection: { anchor: number; head: number; focus?: boolean } | null = null;
let pendingRevealDocumentFragment: string | null = null;
let pendingEditorSurfaceRecoveryRaf: number | null = null;
let editorModulePromise: Promise<EditorModule> | null = null;
let editorFontSizePreference: EditorFontSizePreference = { mode: 'auto', value: 14 };
let editorWhitespace = defaultEditorWhitespace;
function applyWhitespace(value: EditorWhitespace) {
  editorWhitespace = value;
  editor?.setWhitespace(value);
  settingsWindow?.present();
}
let editorMouseWheelZoom = true;
let editorLineHeight = DEFAULT_EDITOR_LINE_HEIGHT;
const INITIAL_EDITOR_MOUNT_FALLBACK_MS = 120;
const LIVE_PRESENTATION_REVEAL_WAIT_MS = 500;

const failureNotice = createFailureNoticeManager(editorNotice);
handleEditorNoticeDismiss = failureNotice.dismissCurrentNotice;

const editorNoticeIssue = Object.freeze({
  documentPresentation: 'document-presentation',
  editorModeTransition: 'editor-mode-transition',
  editorMount: 'editor-mount',
  externalFileDeleted: 'external-file-deleted',
  externalFileUnreadable: 'external-file-unreadable',
  externalFileModified: 'external-file-modified',
  liveModeUnavailable: 'live-mode-unavailable',
  imagePaste: 'image-paste'
});

const requestModeFromNotice = async (mode: 'live' | 'source', retry = false): Promise<void> => {
  failureNotice.clearFailureNotice();
  await editorModeRuntime.dispatch({ type: 'requestMode', mode, source: 'user', retry });
};

const retryLiveModeAction = (): EditorNoticeAction => ({
  id: 'retry-live-mode',
  label: activeUiStrings.retryLiveMode,
  emphasis: 'primary',
  run: () => requestModeFromNotice('live', true)
});

const restartEditorAction = (): EditorNoticeAction => ({
  id: 'restart-editor',
  label: activeUiStrings.restartEditor,
  emphasis: 'primary',
  run: () => requestModeFromNotice(getActiveEditableMode(), true)
});

const retryEditorModeAction = (): EditorNoticeAction => ({
  id: 'retry-editor-mode',
  label: activeUiStrings.retryLiveMode,
  emphasis: 'primary',
  run: () => requestModeFromNotice(getActiveEditableMode(), true)
});

const switchToSourceAction = (emphasis: 'primary' | 'secondary' = 'secondary'): EditorNoticeAction => ({
  id: 'switch-to-source',
  label: activeUiStrings.switchToSourceMode,
  emphasis,
  run: () => requestModeFromNotice('source')
});

const applyEditorLineHeight = (value: number, { post = false, refreshPreview = true } = {}): void => {
  editorLineHeight = normalizeEditorLineHeight(value);
  const mutate = () => document.documentElement.style.setProperty('--meo-user-editor-line-height', String(editorLineHeight));
  if (editor?.preserveViewport) editor.preserveViewport(mutate, true, { resizeTableRows: true }); else mutate();
  if (refreshPreview) previewAdapter.refreshVisible(getCurrentEditorText(), { preserveViewport: true, preserveFrame: true });
  if (post) vscode.postMessage({ type: 'setEditorLineHeight', value: editorLineHeight });
  settingsWindow?.present();
};

const syncEditorFontSizeControls = (): void => {
  const custom = editorFontSizePreference.mode === 'custom';
  editorFontSizeModeControl.setActive(editorFontSizePreference.mode);
  editorFontSizeValue.textContent = `${editorFontSizePreference.value}`;
  editorFontSizeStepper.classList.toggle('is-disabled', !custom);
  decreaseEditorFontSizeBtn.disabled = !custom || editorFontSizePreference.value <= EDITOR_FONT_SIZE_MIN;
  increaseEditorFontSizeBtn.disabled = !custom || editorFontSizePreference.value >= EDITOR_FONT_SIZE_MAX;
  settingsWindow?.present();
};

const applyEditorFontSizePreference = (
  preference: EditorFontSizePreference,
  { post = false, refreshPreview = true }: { readonly post?: boolean; readonly refreshPreview?: boolean } = {}
): void => {
  if (post) editorFontWheel.flush();
  editorFontSizePreference = {
    mode: preference.mode === 'custom' ? 'custom' : 'auto',
    value: normalizeEditorFontSize(preference.value)
  };
  const mutate = () => {
    if (editorFontSizePreference.mode === 'custom') {
      document.documentElement.style.setProperty('--meo-user-editor-font-size', `${editorFontSizePreference.value}px`);
    } else {
      document.documentElement.style.removeProperty('--meo-user-editor-font-size');
    }
  };
  if (editor?.preserveViewport) editor.preserveViewport(mutate, true, { resizeTableRows: true });
  else mutate();
  syncEditorFontSizeControls();
  if (refreshPreview) {
    previewAdapter.refreshVisible(getCurrentEditorText(), {
      preserveViewport: true,
      preserveFrame: true
    });
  }
  if (post) {
    vscode.postMessage({
      type: 'setEditorFontSize',
      mode: editorFontSizePreference.mode,
      value: editorFontSizePreference.value
    });
  }
};

const editorFontWheel = createEditorFontWheel({
  mac: /Mac|iPhone|iPad|iPod/.test(navigator.platform),
  enabled: () => editorMouseWheelZoom && !settingsWindow?.isOpen(),
  getPreference: () => editorFontSizePreference,
  getAutomaticSize: () => {
    const content = document.querySelector('.editor-host .cm-editor');
    const size = content ? getComputedStyle(content).fontSize : getComputedStyle(document.documentElement).getPropertyValue('--vscode-editor-font-size');
    return Number.parseFloat(size) || 14;
  },
  apply: preference => applyEditorFontSizePreference(preference),
  save: () => vscode.postMessage({ type: 'setEditorFontSize', ...editorFontSizePreference })
});
editorFontWheel.bind(document, { accepts: event => event.target instanceof Element && !!event.target.closest('.editor-host') });

editorAppearanceControl.element.addEventListener('click', (event) => {
  const button = event.target instanceof Element
    ? event.target.closest<HTMLButtonElement>('.editor-appearance-button[data-editor-appearance]')
    : null;
  const appearance = button?.dataset.editorAppearance;
  if (appearance === 'auto' || appearance === 'light' || appearance === 'dark') {
    themeAdapter.setAppearance(appearance, { post: true });
  }
});

editorFontSizeModeControl.element.addEventListener('click', (event) => {
  const button = event.target instanceof Element
    ? event.target.closest<HTMLButtonElement>('.editor-font-size-mode-button[data-editor-font-size-mode]')
    : null;
  const mode = button?.dataset.editorFontSizeMode;
  if (mode === 'auto' || mode === 'custom') {
    applyEditorFontSizePreference({ ...editorFontSizePreference, mode }, { post: true });
  }
});

const adjustEditorFontSize = (delta: number): void => {
  if (editorFontSizePreference.mode !== 'custom') return;
  applyEditorFontSizePreference({
    mode: 'custom',
    value: normalizeEditorFontSize(editorFontSizePreference.value + delta)
  }, { post: true });
};

decreaseEditorFontSizeBtn.addEventListener('click', () => adjustEditorFontSize(-1));
increaseEditorFontSizeBtn.addEventListener('click', () => adjustEditorFontSize(1));

uiLanguageControl.element.addEventListener('click', (event) => {
  const button = event.target instanceof Element
    ? event.target.closest<HTMLButtonElement>('.ui-language-button[data-ui-language]')
    : null;
  const preference = button?.dataset.uiLanguage;
  if (preference !== 'auto' && preference !== 'zh-CN' && preference !== 'en') return;
  activeUiLanguagePreference = preference;
  uiLanguageControl.setActive(preference);
  applyUiLanguage(preference === 'auto' ? automaticUiLanguage : preference);
  vscode.postMessage({ type: 'setUiLanguagePreference', language: preference });
});

const loadEditorModule = async (): Promise<EditorModule> => {
  if (!editorModulePromise) {
    editorModulePromise = import('./editor')
      .catch((error) => {
        editorModulePromise = null;
        throw new TransientEditorLoadError(error);
      });
  }

  return editorModulePromise;
};

let editorBundleWarmupScheduled = false;

const warmEditorBundle = () => {
  void loadEditorModule().catch(error => logWebviewRenderError('warmEditorBundleAfterReady', error));
};

const scheduleEditorBundleWarmupAfterReady = () => {
  if (editorBundleWarmupScheduled) {
    return;
  }
  editorBundleWarmupScheduled = true;

  const warm = () => {
    // Wait one frame after full document readiness before warming the heavy editor bundle.
    window.requestAnimationFrame(warmEditorBundle);
  };

  if (document.readyState === 'complete') {
    warm();
    return;
  }

  window.addEventListener('load', warm, { once: true });
};

// The first ready for a staged opening is sent on buffer arrival. A short
// shell retry can overtake a large VS Code IPC message, request another full
// document and restart its parser. Keep bounded retries for a lost post/reload.
const READY_RETRY_DELAYS_MS = openingTextId ? [400, 700, 1100, 1700] : [120, 300, 700, 1300];
let sourceSelectionMenuSequence = 0;
let sourceSelectionMenuSelection: { requestId: string; selection: SourceSelection } | undefined;
editorHost.addEventListener('contextmenu', event => {
  delete editorHost.dataset.vscodeContext;
  sourceSelectionMenuSelection = undefined;
  if (!event.isTrusted || event.defaultPrevented || editorHost.inert || getActiveEditorMode() === 'preview') return;
  const selection = editor?.getSourceSelection(event.target);
  if (!selection) return;

  const requestId = `${webviewPageId}:${++sourceSelectionMenuSequence}`;
  sourceSelectionMenuSelection = { requestId, selection };
  editorHost.dataset.vscodeContext = JSON.stringify({
    meoEnhancedSelectionPage: webviewPageId,
    meoEnhancedSourceSelection: requestId
  });
});
let readyHandshakeAcknowledged = false;
let initReceived = false;
const readyRetryTimers = new Set<number>();

const clearReadyRetryTimers = () => {
  for (const timer of readyRetryTimers) {
    window.clearTimeout(timer);
  }
  readyRetryTimers.clear();
};

const postReadyMessage = () => {
  if (readyHandshakeAcknowledged) {
    return;
  }
  vscode.postMessage({ type: 'ready', pageId: webviewPageId });
};

const scheduleReadyRetries = () => {
  if (readyHandshakeAcknowledged) return;
  for (const delayMs of READY_RETRY_DELAYS_MS) {
    const timer = window.setTimeout(() => {
      readyRetryTimers.delete(timer);
      postReadyMessage();
    }, delayMs);
    readyRetryTimers.add(timer);
  }
};

const acknowledgeReadyHandshake = () => {
  readyHandshakeAcknowledged = true;
  clearReadyRetryTimers();
};

type WebviewUiState = {
  documentBlockViews?: unknown;
  previewPresetState?: import('../../src/foundation/previewPresets').PreviewPresetState;
  mode?: 'live' | 'source' | 'preview';
  lastEditableMode?: 'live' | 'source';
  contentMaxWidthEnabled?: boolean;
  contentMaxWidth?: number;
  outlineMode?: 'floating' | 'fixed';
  outlineWidth?: number;
};

const persistUiState = (
  mode = getActiveEditorMode(),
  lastEditableMode = editorModeApplication.getState().lastEditableMode
) => {
  // Initial settings can notify before Editor Mode accepts Host/local init.
  // Do not turn that temporary default into a preference for the next reload.
  if (editorModeApplication.getState().lifecycle !== 'ready') return;
  const state: WebviewUiState = {
    documentBlockViews: (vscode.getState() as WebviewUiState | undefined)?.documentBlockViews,
    previewPresetState: previewController.getPresetState(),
    mode,
    lastEditableMode,
    contentMaxWidthEnabled,
    contentMaxWidth,
    outlineMode: outlineUiState.mode,
    outlineWidth: outlineUiState.width
  };
  vscode.setState(state);
};

const postFindOptions = () => {
  vscode.postMessage({
    type: 'setFindOptions',
    findOptions: findPanelController.getSearchOptions()
  });
};

const getCurrentEditorText = () => {
  if (editor) {
    return editor.getText();
  }
  if (typeof pendingInitialText === 'string') {
    return pendingInitialText;
  }
  return '';
};

const commitEditorTransientEdits = () => {
  editor?.commitTransientEdits?.();
};

const normalizeLineNumber = (value: unknown): number | null => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(1, Math.floor(value));
};

const normalizeLineOffset = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.round(value * 100) / 100);
};

const getTopVisiblePosition = (): { topLine: number; topLineOffset: number } | null => {
  if (!editor) {
    return null;
  }
  if (typeof editor.getTopVisiblePosition === 'function') {
    const position = editor.getTopVisiblePosition();
    const topLine = normalizeLineNumber(position?.line);
    if (topLine === null) {
      return null;
    }
    return {
      topLine,
      topLineOffset: normalizeLineOffset(position?.lineOffset)
    };
  }
  if (typeof editor.getTopVisibleLine !== 'function') {
    return null;
  }
  const topLine = normalizeLineNumber(editor.getTopVisibleLine());
  if (topLine === null) {
    return null;
  }
  return {
    topLine,
    topLineOffset: 0
  };
};

function captureReadingPosition(): ReadingPosition | null {
  const position = getActiveEditorMode() === 'preview'
    ? previewController.getTopVisiblePosition()
    : getTopVisiblePosition();
  return position ? { line: position.topLine, lineOffset: position.topLineOffset } : null;
}

function restoreReadingPosition(anchor: ReadingPosition, bulkFold = false) {
  const folded = coveringFold(visibleFolds(headingFolds.folds), anchor.line);
  const position = folded ? { line: folded.line, lineOffset: 0 } : anchor;
  if (getActiveEditorMode() === 'preview') {
    if (!previewController.getTopVisiblePosition()) return false;
    // Replace the mode transition's pending projection as well as its pixels;
    // otherwise a late first render can repaint the old top-of-document anchor.
    const interactionGeneration = previewViewportInteractionGeneration;
    const restore = bulkFold ? previewController.restoreAfterFolding : previewController.restoreTopVisiblePosition;
    restore(position, () => (
      getActiveEditorMode() === 'preview'
      && previewViewportInteractionGeneration === interactionGeneration
    ));
    return true;
  }
  if (!editor) return false;
  editor.restoreTopLine(position.line, position.lineOffset, {
    syncCursor: false, revealFoldedLine: !bulkFold, force: bulkFold
  });
  return true;
}

readingPositionLifecycle = createReadingPositionLifecycle({
  timer: {
    schedule: (callback, delayMs) => window.setTimeout(callback, delayMs),
    cancel: (handle) => window.clearTimeout(handle as number)
  },
  capture: captureReadingPosition,
  restore: restoreReadingPosition,
  post: (position) => vscode.postMessage({ type: 'readingPositionChanged', position })
});

const refreshEditorSurface = (): void => {
  if (!editor) {
    return;
  }
  if (typeof editor.refreshLayout === 'function') {
    editor.refreshLayout();
  }
};

const runEditorSurfaceRecovery = (): void => {
  pendingEditorSurfaceRecoveryRaf = null;
  refreshEditorSurface();
};

const scheduleEditorSurfaceRecovery = (): void => {
  if (pendingEditorSurfaceRecoveryRaf !== null) {
    return;
  }
  pendingEditorSurfaceRecoveryRaf = window.requestAnimationFrame(runEditorSurfaceRecovery);
};

const clampRevealOffset = (value: number, max: number): number => {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(Math.floor(value), max));
};

const applyRevealSelectionFromHost = (revealMessage: any) => {
  if (!revealMessage || typeof revealMessage !== 'object') {
    return;
  }

  const { anchor, head, focus, preserveViewport } = revealMessage;
  if (typeof anchor !== 'number' || typeof head !== 'number') {
    return;
  }

  readingPositionLifecycle?.explicitNavigation();

  if (!editor) {
    pendingRevealSelection = { anchor, head, focus };
    return;
  }

  const max = editor.getText().length;
  const clampedAnchor = clampRevealOffset(anchor, max);
  const clampedHead = clampRevealOffset(head, max);
  editor.revealSelection(clampedAnchor, clampedHead, {
    focusEditor: focus !== false,
    align: preserveViewport === true ? 'none' : 'center'
  });
  pendingRevealSelection = null;
};

const applyRevealDocumentFragmentFromHost = (href: unknown): void => {
  if (typeof href !== 'string' || !href.startsWith('#')) {
    return;
  }
  readingPositionLifecycle?.explicitNavigation();
  if (!editor) {
    pendingRevealDocumentFragment = href;
    return;
  }
  editor.revealDocumentFragment(href);
  pendingRevealDocumentFragment = null;
};

const focusEditorFromHost = () => {
  const restored = editorFocusController.restoreFromHost();
  if (restored) {
    if (restored === 'editor') scheduleEditorSurfaceRecovery();
    pendingEditorFocus = false;
    return;
  }
  if (!editor) {
    pendingEditorFocus = true;
    return;
  }
};

const applyDiagnosticsFromHost = (diagnostics: unknown): void => {
  const nextDiagnostics = Array.isArray(diagnostics) ? diagnostics : [];
  pendingDiagnostics = nextDiagnostics;
  if (editor?.setDiagnostics?.(markdownlint.merge(nextDiagnostics))) documentCheck.invalidate();
};

const gitClient = createGitClient();

const discardConfirmationWindowMs = 3000;
let discardConfirmationTimer: number | null = null;
let pendingReloadViewport: { handle: ViewportAnchorToken; owner: 'editor' | 'preview' } | null = null;
let pendingReloadPreviewViewport: {
  readonly position: NonNullable<ReturnType<typeof previewController.getTopVisiblePosition>>;
  readonly interactionGeneration: number;
  readonly text: string | null;
  readonly isCurrent?: () => boolean;
} | null = null;

const clearDiscardConfirmation = () => {
  if (discardConfirmationTimer !== null) {
    window.clearTimeout(discardConfirmationTimer);
    discardConfirmationTimer = null;
  }
  discardBtn.classList.remove('is-discard-armed');
  discardBtn.dataset.tooltip = activeUiStrings.reloadDiskVersion;
  discardBtn.setAttribute('aria-label', activeUiStrings.reloadDiskVersion);
  discardBtn.replaceChildren(createElement(RotateCcw, { width: 18, height: 18 }));
};

const discardUnsavedChanges = () => {
  const previewActive = getActiveEditorMode() === 'preview';
  const position = previewActive
    ? previewController.getTopVisiblePosition()
    : getTopVisiblePosition();
  const viewportHandle = editor?.captureViewportAnchorToken?.(previewActive ? 'preview' : 'editor') ?? null;
  pendingReloadViewport = viewportHandle
    ? { handle: viewportHandle, owner: previewActive ? 'preview' : 'editor' }
    : null;
  const splitPreviewPosition = !previewActive && isSidePreviewVisible()
    ? previewController.getTopVisiblePosition()
    : null;
  pendingReloadPreviewViewport = splitPreviewPosition
    ? {
        position: splitPreviewPosition,
        interactionGeneration: previewViewportInteractionGeneration,
        text: null
      }
    : null;
  commitEditorTransientEdits();
  documentSessionAdapter.requestReloadFromDisk({
    topLine: position?.topLine ?? 1,
    topLineOffset: position?.topLineOffset ?? 0
  });
};

discardBtn.addEventListener('click', () => {
  if (discardConfirmationTimer !== null) {
    clearDiscardConfirmation();
    discardUnsavedChanges();
    return;
  }
  discardBtn.classList.add('is-discard-armed');
  discardBtn.dataset.tooltip = activeUiStrings.reloadDiskVersionDoubleClick;
  discardBtn.setAttribute('aria-label', activeUiStrings.reloadDiskVersionDoubleClick);
  discardBtn.replaceChildren(createElement(Check, { width: 18, height: 18, 'stroke-width': 2.5 }));
  discardConfirmationTimer = window.setTimeout(clearDiscardConfirmation, discardConfirmationWindowMs);
});

const retryDocumentUpdateAction = (
  text: string,
  context: string,
  resetHistory: boolean
): EditorNoticeAction => ({
  id: 'retry-document-update',
  label: activeUiStrings.retryDocumentUpdate,
  emphasis: 'primary',
  run: async () => {
    const succeeded = context === 'init'
      ? await setEditorTextSafely(text, context, resetHistory)
      : await documentSessionAdapter.retryPresentation();
    if (!succeeded) throw new Error(activeUiStrings.retryDocumentUpdateFailed);
  }
});

const setEditorTextSafely = async (
  text: string,
  context: string,
  resetHistory = false,
  presentation: { preservePendingNativeHistory?: boolean } = {}
): Promise<boolean> => {
  const basisManualIntentId = editorModeApplication.getState().manualIntent?.id ?? 0;
  if (!editor) {
    return false;
  }

  try {
    documentCheck.reset();
    queueMicrotask(() => markdownlint.mounted());
    editor.setText(text, resetHistory, presentation);
    failureNotice.clearFailureNotice(editorNoticeIssue.documentPresentation);
    if (getActiveEditorMode() === 'live') {
      failureNotice.clearFailureNotice(editorNoticeIssue.liveModeUnavailable);
    }
    return true;
  } catch (error) {
    logWebviewRenderError('setText', error, { context });

    if (getActiveEditorMode() === 'live') {
      try {
        editor.setText(text, resetHistory, presentation);
        failureNotice.clearFailureNotice(editorNoticeIssue.documentPresentation);
        failureNotice.clearFailureNotice(editorNoticeIssue.liveModeUnavailable);
        return true;
      } catch (retryInLiveError) {
        logWebviewRenderError('setText.retryInLive', retryInLiveError, { context });
        if (!shouldAutoFallbackToSourceForLiveError(retryInLiveError)) {
          failureNotice.setFailureNotice(() => ({
            title: activeUiStrings.noticeLiveRenderIssueTitle,
            message: activeUiStrings.transientUpdateFailure,
            actions: [switchToSourceAction('primary')]
          }), 'warning', editorNoticeIssue.documentPresentation);
          return false;
        }
      }

      failureNotice.setFailureNotice(() => ({
        title: activeUiStrings.noticeLiveModeUnavailableTitle,
        message: activeUiStrings.liveModeFailure,
        actions: [retryLiveModeAction()]
      }), 'warning', editorNoticeIssue.liveModeUnavailable);
      await editorModeRuntime.dispatch({
        type: 'requestMode', mode: 'source', source: 'render-failure', basisManualIntentId
      });
      if (!editor || getActiveEditorMode() !== 'source') {
        failureNotice.setFailureNotice(() => ({
          title: activeUiStrings.noticeEditorUpdateFailedTitle,
          message: activeUiStrings.editorUpdateFailure,
          actions: [context === 'documentSession.disk-reload'
            ? saveCopyAction()
            : retryDocumentUpdateAction(text, context, resetHistory)]
        }), 'error', editorNoticeIssue.documentPresentation);
        return false;
      }
      try {
        editor.setText(text, resetHistory, presentation);
        failureNotice.clearFailureNotice(editorNoticeIssue.documentPresentation);
        return true;
      } catch (retryError) {
        logWebviewRenderError('setText.retryInSource', retryError, { context });
        failureNotice.setFailureNotice(() => ({
          title: activeUiStrings.noticeEditorUpdateFailedTitle,
          message: activeUiStrings.editorUpdateFailure,
          actions: [context === 'documentSession.disk-reload'
            ? saveCopyAction()
            : retryDocumentUpdateAction(text, context, resetHistory)]
        }), 'error', editorNoticeIssue.documentPresentation);
        return false;
      }
    }

    try {
      editor.setText(text, resetHistory, presentation);
      failureNotice.clearFailureNotice(editorNoticeIssue.documentPresentation);
      return true;
    } catch (retryError) {
      logWebviewRenderError('setText.retryInSource', retryError, { context });
    }
    failureNotice.setFailureNotice(() => ({
      title: activeUiStrings.noticeEditorUpdateFailedTitle,
      message: activeUiStrings.editorUpdateFailure,
      actions: [context === 'documentSession.disk-reload'
        ? saveCopyAction()
        : retryDocumentUpdateAction(text, context, resetHistory)]
    }), 'error', editorNoticeIssue.documentPresentation);
    return false;
  }
};

const viewportPresentationFailed = Object.freeze({});
let pendingDocumentDerivedText: DocumentText = '';
const runDocumentDerivedUiRefresh = (): void => {
  const text = pendingDocumentDerivedText.toString();
  const operations: ReadonlyArray<readonly [string, () => void]> = [
    ['outline', () => { if (outlineController.isVisible()) outlineController.refresh(); }],
    ['sidebarOutline', () => sidebarOutline?.schedule()],
    ['wikiLinks', () => scheduleWikiLinkStatusRefresh(text)],
    ['localLinks', () => scheduleLocalLinkStatusRefresh(text)],
    ['findSummary', () => findPanelController.updateFindStatusSummary()]
  ];
  for (const [name, run] of operations) {
    try {
      run();
    } catch (error) {
      logWebviewRenderError(`documentDerived.${name}`, error);
    }
  }
};
const scheduleDocumentDerivedUiRefresh = (text: DocumentText): void => {
  documentViews?.documentChanged();
  documentBlocks.closeFullscreen();
  documentStatistics.schedule();
  pendingDocumentDerivedText = text;
  editor?.requestDerivedWork(runDocumentDerivedUiRefresh);
};

const presentDocumentText = async (
  text: string,
  source: DocumentPresentationSource
): Promise<boolean> => {
  if (!editor) {
    pendingInitialText = text;
    if (source === 'disk-reload') imageReload.diskReloaded();
    scheduleDocumentDerivedUiRefresh(text);
    if (isPreviewSurfaceVisible()) previewAdapter.refreshVisible(text, { preserveViewport: true });
    return true;
  }

  const previewActive = getActiveEditorMode() === 'preview';
  const previewVisible = isPreviewSurfaceVisible();
  const owner = previewActive ? 'preview' : 'editor';
  const viewport = source === 'disk-reload' && pendingReloadViewport?.owner === owner
    ? pendingReloadViewport.handle
    : editor.captureDocumentPresentationAnchorToken(owner);
  let presented = false;
  const present = async (isViewportCurrent: () => boolean): Promise<void> => {
    presented = await setEditorTextSafely(text, `documentSession.${source}`, source === 'disk-reload', {
      preservePendingNativeHistory: source === 'rebased-draft'
    });
    if (!presented) throw viewportPresentationFailed;
    if (source === 'disk-reload') imageReload.diskReloaded();
    if (previewVisible) {
      if (source === 'disk-reload' && pendingReloadPreviewViewport) {
        const reloadHandle = pendingReloadViewport?.handle ?? null;
        pendingReloadPreviewViewport = {
          ...pendingReloadPreviewViewport,
          text,
          isCurrent: () => reloadHandle === null ||
            editor?.isViewportAnchorTokenCurrent?.(reloadHandle) === true
        };
      }
      previewAdapter.refreshVisible(text, {
        // An Editor-owned transaction only restores the CodeMirror surface.
        // A simultaneously visible split Preview must preserve its own anchor.
        preserveViewport: owner === 'editor' || !isViewportCurrent()
      });
    }
  };
  try {
    if (editor.runViewportAnchorTransaction) {
      await editor.runViewportAnchorTransaction(viewport, owner, present);
    } else {
      await present(() => false);
    }
  } catch (error) {
    if (error === viewportPresentationFailed) return false;
    throw error;
  }
  scheduleDocumentDerivedUiRefresh(text);
  return true;
};

async function revealDocumentLine(line: number) {
  if (getActiveEditorMode() === 'preview') await previewController.revealSourcePosition(line, () => getActiveEditorMode() === 'preview', 'navigation');
  else editor?.scrollToLine(line, 'upper');
}

const workspaceDocumentsTransport = createWorkspaceDocumentsTransport(message => vscode.postMessage(message));
const documentOperationResponder = createDocumentOperationResponder({
  post: message => vscode.postMessage(message), idle: () => documentSessionAdapter.whenIdle(),
  read: () => editor?.getText() ?? pendingInitialText,
  edit: operation => { if (!editor) throw new Error('Editor is not ready'); editor.applyContributedEdit(operation); },
  reveal: revealDocumentLine
});
const documentStatistics = createDocumentStatisticsReporter(() => {
  if (startupLoadingPresentation.pending) return null;
  const mode = getActiveEditorMode();
  if (mode === 'preview' ? !previewController.isReadingSurfaceReady()
    : !editor || !editorInteractive || editorLoadingPresentation.pending) return null;
  const text = documentSessionAdapter.readCurrentText();
  if (text === null) return null;
  const lines = documentSnapshotLineCount(text);
  if (lines === null) return null;
  const selection = mode === 'preview' || !editor
    ? { selections: [], line: null } : editor.readStatisticsSelection();
  return { text, lines, ...selection };
}, message => vscode.postMessage(message));

const documentCopyTransport = createDocumentCopyTransport({
  getUiLanguage: () => activeUiLanguage,
  postMessage: (message) => vscode.postMessage(message),
  commitTransientEdits: commitEditorTransientEdits,
  getCurrentText: () => editor?.getTextForSave() ?? pendingInitialText,
  whenDocumentIdle: () => documentSessionAdapter.whenIdle()
});
const documentSaveAsTransport = createDocumentSaveAsTransport({
  getUiLanguage: () => activeUiLanguage,
  postMessage: message => vscode.postMessage(message),
  commitTransientEdits: commitEditorTransientEdits,
  getCurrentText: () => editor?.getTextForSave() ?? pendingInitialText,
  getViewState: () => {
    const position = getActiveEditorMode() === 'preview'
      ? previewController.getTopVisiblePosition() : getTopVisiblePosition();
    if (!position || !editor) return null;
    const { anchor, head } = editor.view.state.selection.main;
    return { mode: getActiveEditorMode(),
      position: { line: position.topLine, lineOffset: position.topLineOffset }, selection: { anchor, head } };
  },
  whenDocumentIdle: () => documentSessionAdapter.whenIdle()
});

const saveCopyAction = (emphasis: 'primary' | 'secondary' = 'primary'): EditorNoticeAction => ({
  id: 'save-copy',
  label: activeUiStrings.saveCopy,
  emphasis,
  run: async () => {
    const result = await documentCopyTransport.save();
    if (!result.ok) throw new Error(result.error.message);
  }
});
const documentSessionAdapter = createDocumentSessionWebviewAdapter({
  pageId: webviewPageId,
  postMessage: (message) => vscode.postMessage(message),
  presentText: presentDocumentText,
  restoreReloadedView: (message) => {
    void message;
    pendingReloadViewport = null;
  },
  clearNotice: kind => failureNotice.clearFailureNotice('document-' + kind),
  showNotice: (notice, detail) => {
    pendingReloadPreviewViewport = null;
    tooltipBinding.dismiss();
    if (notice === 'save-failed' || notice === 'save-unconfirmed' || notice === 'change-rejected'
      || notice === 'save-rejected' || notice === 'save-read-failed' || notice === 'save-mismatch' || notice === 'stale-revision') {
      const rejected = notice === 'change-rejected';
      const uncertain = notice === 'save-unconfirmed';
      if (detail) console.warn('[MEO] Save not confirmed', detail);
      failureNotice.setFailureNotice(() => uncertain ? {
        title: activeUiStrings.saveUnconfirmedTitle, message: activeUiStrings.saveUnconfirmedNotice,
        actions: [saveCopyAction()]
      } : {
        title: rejected ? activeUiStrings.noticeDocumentSyncFailedTitle : activeUiStrings.saveFailureTitle,
        message: rejected ? activeUiStrings.changeRejectedNotice : activeUiStrings.saveFailureNotice[notice],
        actions: [{ id: 'retry-save', label: activeUiStrings.retrySave, emphasis: 'primary', run: requestSave },
          saveCopyAction('secondary')]
      }, uncertain ? 'warning' : 'error', rejected ? 'document-change' : 'document-save');
      return;
    }
    const resolveMessage = () => {
      if (notice === 'external-conflict') {
        return {
          title: activeUiStrings.noticeExternalConflictTitle,
          message: activeUiStrings.externalConflictNotice,
          actions: [saveCopyAction()]
        };
      }
      if (notice === 'resync-failed') {
        return {
          title: activeUiStrings.noticeDocumentSyncFailedTitle,
          message: activeUiStrings.resyncFailureNotice,
          actions: [{ id: 'retry-save', label: activeUiStrings.retrySave, emphasis: 'primary' as const, run: requestSave },
            saveCopyAction('secondary')]
        };
      }
      return {
        title: activeUiStrings.noticeReloadDiskFailedTitle,
        message: activeUiStrings.reloadDiskFailureNotice,
        actions: [saveCopyAction()]
      };
    };
    failureNotice.setFailureNotice(resolveMessage, 'warning', notice === 'resync-failed' ? 'document-change' : null);
  },
  reportUnexpectedError: (context, error) => {
    console.error(`[MEO webview] Document Session ${context}`, error);
  }
});

const documentSaveFlushAdapter = createDocumentSaveFlushWebviewAdapter({
  beforeSave: () => markdownlint.beforeSave(),
  postMessage: (message) => vscode.postMessage(message),
  commitTransientEdits: commitEditorTransientEdits,
  getCurrentText: () => editor?.getTextForSave() ?? getCurrentEditorText(),
  whenDocumentIdle: () => documentSessionAdapter.whenIdle()
});

const requestSave = async () => {
  commitEditorTransientEdits();
  const prepare = markdownlint.beforeSave();
  if (prepare) await prepare;
  documentSessionAdapter.requestSave();
};

saveBtn.addEventListener('click', () => {
  void requestSave();
});
const requestSaveAs = async (): Promise<void> => {
  if (saveAsPending || !editor) return;
  saveAsPending = true;
  failureNotice.clearFailureNotice('document-save-as');
  refreshDocumentActionButtons();
  try {
    const result = await documentSaveAsTransport.save();
    if (!result.ok) {
      const unknownResult = result.error.code === 'timeout';
      failureNotice.setFailureNotice(() => unknownResult ? {
        title: activeUiStrings.saveAsResultUnknown,
        message: activeUiStrings.saveAsResultUnknownMessage
      } : {
        title: activeUiStrings.saveAsFailed, message: result.error.message,
        actions: [{ id: 'retry-save-as', label: activeUiStrings.retrySaveAs, emphasis: 'primary', run: requestSaveAs }, saveCopyAction('secondary')]
      }, unknownResult ? 'warning' : 'error', 'document-save-as');
    }
  } finally {
    saveAsPending = false;
    refreshDocumentActionButtons();
  }
};
saveAsBtn.addEventListener('click', () => { void requestSaveAs(); });
const showHistoryFailure = (): void => {
  // A new failed replay must be visible even if a previous failure was dismissed.
  failureNotice.clearFailureNotice('editor-history');
  failureNotice.setFailureNotice(() => ({
    title: activeUiStrings.historyFailed, message: activeUiStrings.historyFailedMessage,
    actions: [saveCopyAction()]
  }), 'error', 'editor-history');
};
for (const [button, direction] of [[undoBtn, 'undo'], [redoBtn, 'redo']] as const) {
  button.addEventListener('pointerdown', event => event.preventDefault());
  button.addEventListener('click', async () => {
    if (!editor || historyActionPending || root.dataset.mode === 'preview') return;
    failureNotice.clearFailureNotice('editor-history');
    historyActionPending = true;
    refreshDocumentActionButtons();
    try { await editor[direction](); }
    catch (error) { logWebviewRenderError(`toolbar.${direction}`, error); showHistoryFailure(); }
    finally { historyActionPending = false; refreshDocumentActionButtons(); }
  });
}

const customShortcutMatcher = createCustomShortcutMatcher();
const shortcutHandlerContext: ShortcutHandlerContext = {
  get editor() { return editor; },
  get editableMode() { return getActiveEditableMode(); },
  get shortcuts() { return editingPreferences.shortcuts; },
  canRunViewCommand, requestViewCommand,
  get customShortcuts() { return editingPreferences.customShortcuts; },
  customShortcutMatcher,
  reportCustomShortcutError(rule, index, error) {
    console.error('[MEO webview] Custom action step failed', { id: rule.id, step: index + 1, error });
    failureNotice.setFailureNotice(() => {
      const language = activeUiLanguage;
      const name = customShortcutTitle(rule, language);
      const step = customShortcutActionTitle(rule.actions[index], language);
      return {
        title: settingsText(language, '自定义动作执行失败', 'Custom action failed'),
        message: settingsText(language, `「${name}」在第 ${index + 1} 步「${step}」停止。前面已完成的修改会保留。`,
          `“${name}” stopped at step ${index + 1}, “${step}”. Changes already made are kept.`)
      };
    }, 'error');
  },
  canInsertSnippet: template => editor?.canInsertSnippet(template, currentDocumentUri ?? '') ?? false,
  insertSnippet: template => editor?.insertSnippet(template, currentDocumentUri ?? '') ?? false,
  setMode: mode => editorModeRuntime.dispatch({ type: 'requestMode', mode, source: 'user' }),
  requestPreview: () => editorModeRuntime.dispatch({ type: 'requestMode', mode: getActiveEditorMode() === 'preview' ? getActiveEditableMode() : 'preview', source: 'user' }),
  requestPlainPaste: () => pastePlainFromHost(),
  requestTableCopy: format => copyTableToHost(format),
  requestWorkbenchAction: type => vscode.postMessage({ type }),
  get editorSurfaceActive() { return getActiveEditorMode() !== 'preview'; },
  requestSave,
  requestSaveAs,
  openFindPanel: (target) => findPanelController.open(target),
  requestMode: mode => editorModeRuntime.dispatch({ type: 'requestMode', mode, source: 'user' })
};

function chapterContext() {
  const preview = getActiveEditorMode() === 'preview';
  const chapters: Chapter[] = preview ? previewController.getChapters() : editor?.getChapters() ?? [];
  const line = chapters.length && (preview ? previewController.getOutlineAdapter().getViewportAnchorOffset() : editor?.getChapterLine());
  const current = line ? currentChapter(chapters, line) : undefined;
  const levels = Array.from(new Set(chapters.map(item => item.level))).sort();
  return { chapters, current, levels };
}

// Resolve again at execution. Opening a menu must not capture an obsolete document or edit target.
function viewAction(id: ViewCommandId, outline?: ReturnType<typeof chapterContext>): ((origin?: 'dialog') => unknown) | undefined {
  const preview = getActiveEditorMode() === 'preview';
  const split = isSidePreviewVisible();
  const editing = editor && !preview;
  if (id === 'quickActions') return () => {
    if (!moreToolsPanel.hidden) setMoreToolsVisible(false);
    quickActions.toggle();
  };
  if (id === 'checkDocument') return editing ? () => { editor.commitTransientEdits(); documentCheck.open(); } : undefined;
  if (id === 'viewHistory') return editor && !versionHistory.isOpen() ? openVersionHistory : undefined;
  if (id === 'navigateBack' || id === 'navigateForward' || id === 'lastEdit') {
    if (!editor?.canNavigate(id, previewNavigationLine())) return;
    return () => {
      readingPositionLifecycle?.explicitNavigation();
      const line = editor.navigate(id, previewNavigationLine());
      if (line && preview) void previewController.revealSourcePosition(line, () => getActiveEditorMode() === 'preview', 'navigation');
      return line !== null;
    };
  }
  if (id === 'toggleSection' || id === 'unfoldAll' || id.startsWith('fold')) {
    const { chapters, current, levels } = outline ?? chapterContext();
    if (!chapters.length) return;
    if (id === 'toggleSection') return current ? () => headingFolds.toggle(current) : undefined;
    if (id === 'foldLevel') return () => quickActions.open(id);
    const level = id === 'unfoldAll' ? 7 : id === 'foldAll' ? 1 : Number(id.slice(-1));
    if (level !== 7 && level !== 1 && !levels.includes(level)) return;
    return () => {
      const reading = captureReadingPosition();
      headingFolds.setLevel(chapters, level);
      if (reading) restoreReadingPosition(reading, true);
    };
  }
  if (id === 'manageTableWidths') return () => {
    const state = editing ? editor.view.state : undefined;
    return manageTableWidths(state?.doc.lineAt(state.selection.main.head).number);
  };
  if (id === 'exportDocument') return () => quickActions.open(id);
  const output = exportOptionDefinitions.find(item => item.labelKey === id);
  if (output) return () => exportAdapter.requestExport(output.format, { includeTableOfContents: output.includeTableOfContents });
  switch (id) {
    case 'organizeAttachments': return canOrganizeAttachments() ? attachmentOrganizer.action.run : undefined;
    case 'outline': return () => setOutlineVisible(!outlineController.isVisible());
    case 'goToLine': return editing ? () => {
      if (toolbarOverflowSection.contains(lineJumpControl)) setToolbarOverflowVisible(true);
      lineJumpInput.focus();
    } : undefined;
    case 'toggleToolbar': return () => changeDisplayPreference({ type: 'toolbarLayout', value: toolbarLayout() === 'compact' ? 'full' : 'compact' });
    case 'settings': return () => moreSettingsButton.click();
    case 'shortcutSettings': return () => getSettingsWindow().open('shortcuts');
    case 'presetSettings': return () => getSettingsWindow().open('presets');
    case 'theme': return () => getSettingsWindow().open('appearance');
    case 'previousIssue': case 'nextIssue': case 'issueActions': {
      if (!editing) return;
      const position = editor.view.state.selection.main.from;
      if (id === 'issueActions') return documentCheck.hasLintIssue(position) ? () => documentCheck.showRuleActions(position) : undefined;
      return documentCheck.hasLintIssue() ? () => documentCheck.navigate(position, id === 'previousIssue') : undefined;
    }
    case 'findPrevious': case 'findNext':
      return findPanelController.isVisible() && findPanelElements.findInput.value && !findPanelElements.findStatus.classList.contains('is-error')
        ? () => findPanelController.runFind(id === 'findPrevious') : undefined;
    case 'backToTop': {
      const button = preview ? previewController.topButton : editorScrollToTopController.button;
      return !button.hidden ? () => button.click() : undefined;
    }
    case 'liveMode': case 'sourceMode': case 'previewMode':
      return () => shortcutHandlerContext.setMode?.(id === 'liveMode' ? 'live' : id === 'sourceMode' ? 'source' : 'preview');
    case 'sidePreview': return getActiveEditorMode() === 'source' ? () => sourcePreviewButton.click() : undefined;
    case 'scrollSync': return split ? () => sourcePreviewScrollSyncButton.click() : undefined;
    case 'alignSource': case 'alignPreview':
      return split && previewController.canAlignViews() ? () => previewController.alignViews(id === 'alignSource' ? 'source' : 'preview') : undefined;
    case 'lineNumbers': return editing ? () => sourceLineNumbersBtn.click() : undefined;
    case 'contentWidth': return editing ? () => contentMaxWidthBtn.click() : undefined;
    case 'fontLarger': case 'fontSmaller': {
      const button = id === 'fontLarger' ? increaseEditorFontSizeBtn : decreaseEditorFontSizeBtn;
      return !button.disabled ? () => button.click() : undefined;
    }
    case 'outlineMode': return outlineController.isVisible() ? () => outlineController.toggleMode() : undefined;
    case 'outlineSide': return outlineController.isVisible() ? () => outlineController.toggleSide() : undefined;
    case 'previewPreset': return preview || split ? () => {
      if (split && previewOptionsPanel.hidden) sourcePreviewMoreButton.click();
      previewController.openPresetMenu();
    } : undefined;
  }
}
function canRunViewCommand(id: ViewCommandId): boolean {
  return !!viewAction(id);
}
function requestViewCommand(id: ViewCommandId, origin?: 'dialog'): boolean {
  const action = viewAction(id);
  if (!action) return false;
  return action(origin) !== false;
}
function previewNavigationLine() {
  return getActiveEditorMode() === 'preview' ? previewController.getReadingPosition(0, true)?.topLine ?? 1 : undefined;
}
root.addEventListener('mousedown', event => {
  if (event.button !== 3 && event.button !== 4 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (requestViewCommand(event.button === 3 ? 'navigateBack' : 'navigateForward')) event.preventDefault();
});
function availableCustomActions() {
  return (editingPreferences.customShortcuts ?? []).filter(rule => canRunAction(rule, shortcutHandlerContext));
}
const canRunMenuAction = (id: EditorCommandId) =>
  canRunAction({ scope: 'global', actions: [{ type: 'command', command: id }] }, shortcutHandlerContext);
const exportActionIcons = Object.fromEntries(exportOptionDefinitions.map(({ labelKey, format }) =>
  [labelKey, () => createExportFormatIcon(format)]
)) as Record<typeof exportOptionDefinitions[number]['labelKey'], () => HTMLImageElement>;
const quickActions = createQuickActions({
  trigger: quickActionsButton, menuLabel: quickActionsMenuLabel,
  language: () => activeUiLanguage, hints: () => shortcutHints,
  customActions: availableCustomActions,
  canRun: canRunMenuAction,
  execute: action => {
    const context: ShortcutHandlerContext = { ...shortcutHandlerContext, requestViewCommand: id => requestViewCommand(id, 'dialog') };
    if (typeof action === 'string') runShortcutCommand(action, context);
    else if (editingPreferences.customShortcuts?.includes(action)) runCustomShortcut(action, context);
  },
  registerInput: input => editorFocusController.registerInput(input),
  focusEditor: () => getActiveEditorMode() === 'preview' ? quickActionsButton.focus() : editor?.focus(),
  presentation() {
    const context = chapterContext();
    const titles: Partial<Record<EditorCommandId, QuickAction['titles']>> = {
      toggleToolbar: toolbarLayout() === 'compact' ? fullToolbarTitles : ['显示精简工具栏', 'Use compact toolbar'],
      sidePreview: isSidePreviewVisible() ? ['关闭侧边预览', 'Hide side preview'] : ['显示侧边预览', 'Show side preview'],
      scrollSync: sourcePreviewScrollSyncEnabled ? ['关闭同步滚动', 'Disable synchronized scrolling'] : ['启用同步滚动', 'Enable synchronized scrolling']
    };
    if (context.current) titles.toggleSection = headingFolds.folds.some(item => item.line === context.current!.line)
      ? ['展开当前章节', 'Expand current section'] : ['折叠当前章节', 'Fold current section'];
    return { titles, levels: context.levels,
      icons: {
        ...exportActionIcons,
        contentWidth: DocumentWidth, manageTableWidths: TableWidthIcon, resetWindowZoom: ZoomReset,
        save: () => createCodicon('save'), saveAs: () => createCodicon('save-as'),
        sidePreview: () => createCodicon('open-preview'), exportDocument: createExportButtonIcon,
        scrollSync: stateIcons.scrollSync(sourcePreviewScrollSyncEnabled),
        outlineMode: stateIcons.outlineMode(outlineUiState.mode === 'floating'),
        outlineSide: stateIcons.outlineSide(editorWrapper.dataset.outlinePosition === 'right')
      },
      canRun: id => isViewCommand(id) ? !!viewAction(id, context) : canRunMenuAction(id),
      featured: id => editor?.isFeaturedCommand(id) ?? true };
  }
});
function syncCheckButton() {
  const label = settingsText(activeUiLanguage, '文档检查', 'Document check');
  checkButton.dataset.tooltip = label;
  checkButton.setAttribute('aria-label', label);
  checkMenuLabel.textContent = label;
  if (checkButton.classList.contains('has-findings')) {
    checkButton.setAttribute('aria-description', settingsText(activeUiLanguage, 'markdownlint 发现格式问题', 'markdownlint found formatting issues'));
  } else checkButton.removeAttribute('aria-description');
  const menu = checkButton.parentElement === moreToolsPanel;
  checkButton.removeAttribute(menu ? 'aria-pressed' : 'aria-checked');
  checkButton.setAttribute(menu ? 'aria-checked' : 'aria-pressed', String(root.classList.contains('has-document-check')));
}
syncCheckButton();
checkButton.addEventListener('mousedown', event => event.preventDefault());
checkButton.addEventListener('click', () => {
  setMoreToolsVisible(false);
  if (root.classList.contains('has-document-check')) {
    documentCheck.reset();
    editor?.focus();
  } else requestViewCommand('checkDocument');
});
quickActionsButton.addEventListener('mousedown', event => event.preventDefault());
quickActionsButton.addEventListener('click', () => requestViewCommand('quickActions'));

const handleLocalEditorChange = (edit: DocumentTextEdit, transaction: Parameters<typeof documentCheck.edited>[0]) => {
  attachmentOrganizer.cancel();
  markdownlint.edited();
  documentCheck.edited(transaction);
  documentSessionAdapter.localDraftChanged(edit);
  documentStatistics.recordEdit(edit);
  scheduleDocumentDerivedUiRefresh(edit.after);
  if (isPreviewSurfaceVisible()) previewAdapter.scheduleVisibleRefresh(edit.after);
};

const handleRecoveryOnlyEditorChange = (source: DocumentText, edit: DocumentTextEdit) => {
  documentSessionAdapter.localRecoveryDraftChanged(source, edit);
};

let openingDiagram: Promise<unknown> | undefined;
let invalidateOpeningMount: (() => void) | undefined;

// History owns transient readers. The document behind the modal keeps its editor and undo stack.
let historyReading: ReturnType<typeof createHistoryReadingSurface> | undefined;
function createHistoryReadingSurface(dialog: HTMLDialogElement, toolbar: HTMLElement, wrapper: HTMLElement,
  diffBar: HTMLElement, bars: { base: HTMLElement; target: HTMLElement }, onSideChange: (side: 'base' | 'target') => void) {
  const surface = document.createElement('div');
  surface.className = 'editor-surface';
  const column = document.createElement('div');
  column.className = 'history-reading';
  const paneTools = document.createElement('div');
  paneTools.className = 'history-pane-tools';
  paneTools.append(bars.base, bars.target);
  column.append(paneTools, surface);
  type Source = ReturnType<NonNullable<typeof editor>['createHistoryReader']>;
  type Version = { key: string; text?: string };
  let reader: Source | undefined;
  let preview: ReturnType<typeof createPreviewController> | undefined;
  let adapter: ReturnType<typeof createPreviewWebviewAdapter> | undefined;
  let comparison: ReturnType<typeof createVersionComparisonView> | undefined;
  let diff: ReturnType<typeof createBackgroundDocumentDiff>;
  type Mode = 'source' | 'preview';
  let mode: Mode = 'source';
  let text = '';
  let loaded = false;
  let line = 1;
  const readingLine = () => preview?.getReadingPosition(0)?.topLine ?? reader?.getVisibleDocumentRange().fromLine ?? 1;
  const modes = createSegmentedControl<Mode>({
    ariaLabel: activeUiStrings.markdownMode, className: 'mode-group', buttonClassName: 'mode-button',
    datasetKey: 'mode', role: 'tablist', width: '112px',
    options: [{ value: 'source', label: activeUiStrings.source }, { value: 'preview', label: activeUiStrings.preview }]
  });
  const actionButton = (original: HTMLButtonElement, run?: () => void) => {
    const button = original.cloneNode(true) as HTMLButtonElement;
    button.className = 'format-button';
    button.hidden = false;
    button.removeAttribute('role');
    button.querySelector('.more-tools-option-label')?.remove();
    if (run) button.addEventListener('click', run);
    return button;
  };
  const outlineButton = actionButton(outlineBtn, () => outline.setVisible(!outline.isVisible()));
  const outline = createOutlineController({
    root: dialog, editorWrapper: wrapper, outlineButton,
    getEditor: () => preview?.getOutlineAdapter() ?? reader ?? null,
    onResizeEnd: () => focus()
  });
  wrapper.append(column, outline.sidebar);
  const jump = createLineJumpControl(() => loaded ? {
    lines: reader?.lines ?? ((text.match(/\n/g)?.length ?? 0) + 1),
    jump: line => {
      if (preview) preview.getOutlineAdapter().scrollToLine(line);
      else reader?.scrollToLine(line);
    }
  } : null);
  jump.lineJumpInput.addEventListener('blur', () => jump.lineJumpControl.classList.remove('is-requested'));
  function createPane() {
    const host = document.createElement('div');
    host.className = 'editor-host';
    const badge = document.createElement('span');
    badge.className = 'history-active-pane';
    badge.dataset.tooltipPlacement = 'right';
    host.append(badge);
    const findButton = actionButton(findToggleBtn);
    findButton.classList.remove('is-active');
    const elements = createFindPanel(findButton, activeUiLanguage, true);
    let key = '';
    let source: Source | undefined;
    const searchSurface = () => source ?? (base.host === host ? preview?.getSearchAdapter() : undefined);
    const find = createFindPanelController(elements, searchSurface, null, modes.element,
      () => (source ?? (base.host === host ? preview : undefined))?.getFindSelection(), activeUiLanguage);
    bindFindPanelControls(find, () => {
      findPanelController.setSearchOptions(find.getSearchOptions());
      postFindOptions();
    });
    const select = () => comparison?.selectSide(base.host === host ? 'base' : 'target');
    const top = createDocumentScrollToTopController(activeUiLanguage, () => {
      select();
      return false;
    });
    host.append(top.button);
    findButton.addEventListener('click', select, true);
    elements.panel.addEventListener('focusin', select);
    elements.panel.addEventListener('pointerdown', select);
    function place(parent: HTMLElement, before: Element) {
      if (findButton.parentElement !== parent) before.before(findButton, elements.panel);
      const label = parent === toolbar ? activeUiStrings.find
        : parent === bars.base ? activeUiStrings.historyFindBase : activeUiStrings.historyFindTarget;
      findButton.setAttribute('aria-label', findButton.dataset.tooltip = label);
      elements.panel.setAttribute('aria-label', label);
      findButton.disabled = !searchSurface();
    }
    function unmount() {
      top.setScrollElement(null);
      source?.destroy();
      source = undefined;
    }
    function assign(next: string) {
      if (key === next) return;
      unmount();
      if (find.isVisible()) find.close();
      elements.findInput.value = '';
      find.setSearchOptions(findPanelController.getSearchOptions());
      key = next;
    }
    return {
      host, badge, find, top, place, assign, unmount,
      get key() { return key; },
      get source() { return source; },
      mount(value: string) {
        if (!source) {
          source = editor!.createHistoryReader(host, value);
          top.setScrollElement(source.getScrollElement());
        }
        return source;
      }
    };
  }
  let base = createPane();
  let target = createPane();
  surface.append(base.host, target.host);
  const activeFind = () => reader && reader === target.source ? target.find : base.find;
  const divider = document.createElement('span');
  divider.className = 'format-separator';
  divider.setAttribute('aria-hidden', 'true');
  toolbar.prepend(outlineButton, divider);
  toolbar.append(modes.element, jump.lineJumpControl);

  function updateControls() {
    const comparing = dialog.classList.contains('is-comparing');
    dialog.dataset.mode = comparing ? 'compare' : mode;
    modes.element.hidden = comparing;
    modes.setActive(mode);
    outlineButton.disabled = jump.lineJumpInput.disabled = !loaded;
    for (const next of ['source', 'preview'] as const) modes.getButton(next).disabled = !loaded;
    base.host.hidden = !base.source;
    target.host.hidden = !target.source;
    surface.classList.toggle('has-comparison', comparing);
    base.host.classList.toggle('is-active', !!reader && reader === base.source);
    target.host.classList.toggle('is-active', !!reader && reader === target.source);
    if (comparing) base.place(bars.base, bars.base.lastElementChild!);
    else base.place(toolbar, modes.element);
    target.place(bars.target, bars.target.querySelector('.version-history-set-base')!);
  }
  function refreshLanguage() {
    const s = activeUiStrings;
    modes.element.setAttribute('aria-label', s.markdownMode);
    modes.setLabels({ source: s.source, preview: s.preview });
    jump.lineJumpInput.placeholder = s.lineNumber;
    jump.lineJumpInput.setAttribute('aria-label', s.goToLine);
    outline.setUiLanguage(activeUiLanguage);
    for (const pane of [base, target]) {
      pane.badge.textContent = s.historyActivePane;
      pane.badge.dataset.tooltip = s.historyActivePaneHint;
      pane.top.setUiLanguage(activeUiLanguage);
      pane.find.setUiLanguage(activeUiLanguage);
    }
    preview?.setUiLanguage(activeUiLanguage);
    comparison?.render();
    updateControls();
  }
  function focus() {
    if (preview) preview.focus();
    else reader?.focus();
  }
  function refreshTarget() {
    updateControls();
    outline.resetDocument();
    if (outline.isVisible()) outline.refresh();
  }
  function changeMode(next: Mode) {
    if (!loaded || target.key || next === mode) return;
    line = readingLine();
    mode = next;
    mount({ key: base.key, text });
  }
  for (const next of ['source', 'preview'] as const) {
    modes.getButton(next).addEventListener('click', () => changeMode(next));
  }
  function action(id: EditorCommandId): (() => unknown) | undefined {
    if (!loaded) return;
    const find = activeFind();
    switch (id) {
      case 'outline': return () => outlineButton.click();
      case 'outlineMode': return outline.isVisible() ? outline.toggleMode : undefined;
      case 'outlineSide': return outline.isVisible() ? outline.toggleSide : undefined;
      case 'goToLine': return () => {
        if (find.isVisible()) find.close();
        jump.lineJumpControl.classList.add('is-requested');
        jump.lineJumpInput.focus();
      };
      case 'find': return () => find.open();
      case 'findNext': case 'findPrevious': return find.isVisible() ? () => find.runFind(id === 'findPrevious') : undefined;
      case 'mode': case 'preview': return () => changeMode(mode === 'preview' ? 'source' : 'preview');
      case 'sourceMode': return () => changeMode('source');
      case 'previewMode': return () => changeMode('preview');
      case 'backToTop': return () => preview ? preview.topButton.click() : reader?.scrollToLine(1);
    }
  }
  function shortcut(event: KeyboardEvent) {
    if (event.isComposing || event.defaultPrevented) return false;
    const modifier = event.ctrlKey || event.metaKey;
    const input = (event.target as Element | null)?.closest?.('input, textarea');
    const command = resolveReadingShortcut(event, editingPreferences.shortcuts);
    const find = activeFind();
    const run = event.key === 'Escape' && find.isVisible() ? find.close
      : command && (!input || command === 'find') ? action(command) : undefined;
    if (!run && !(modifier && (/^[sh]$/i.test(event.key) || (!input && /^[zy]$/i.test(event.key))))) return false;
    event.preventDefault();
    event.stopPropagation();
    run?.();
    return true;
  }
  function release() {
    diff.cancel();
    comparison?.dispose();
    comparison = undefined;
    reader = undefined;
    adapter?.dispose();
    adapter = undefined;
    preview?.host.remove();
    preview = undefined;
  }

  function mount(first: Version, second?: Version, focusTarget = false) {
    release();
    // Keep each reader, its scroll anchor and its find session with its version.
    if (first.key === target.key || second?.key === base.key) {
      [base, target] = [target, base];
      surface.prepend(base.host);
    }
    base.assign(first.key);
    target.assign(second?.key ?? '');
    text = normalizeDocumentText(first.text ?? '');
    loaded = first.text !== undefined && (!second || second.text !== undefined);
    if (second || mode === 'source') {
      if (first.text !== undefined) {
        base.host.hidden = false;
        const fresh = !base.source;
        reader = base.mount(text);
        if (fresh && line > 1) reader.scrollToLine(line);
      }
      if (second?.text !== undefined) {
        target.host.hidden = false;
        const otherText = normalizeDocumentText(second.text);
        const right = target.mount(otherText);
        if (focusTarget) reader = right;
        if (base.source) {
          const digits = String(Math.max(base.source.lines, right.lines)).length;
          surface.style.setProperty('--history-line-digits', digits + 'ch');
          comparison = createVersionComparisonView(diffBar, base.source, right, () => activeUiStrings, focusTarget, side => {
            reader = side === 'base' ? base.source : target.source;
            onSideChange(side);
            refreshTarget();
          });
          if (otherText === '') comparison.publish(compareToEmptyVersion(text, base.source.lines));
          else diff.request(text, otherText);
        }
      }
      line = 1;
    } else if (loaded) {
      base.unmount();
      const folds = new HeadingFolds();
      folds.subscribe(update => outline.syncFolds(update));
      const session = createPreviewSession({
        headingFolds: folds, tableLayouts: new TableLayouts(),
        isSourceMode: () => false, isCurrentText: source => source === text,
        onShortcut: shortcut,
        onSearchResultsChanged: () => { if (preview === session.controller) base.find.updateFindStatusSummary(); },
        onRendered: () => { if (preview === session.controller && outline.isVisible()) outline.refresh(); },
        onPaintReady: () => {
          if (preview !== session.controller) return;
          preview.finishLoadingPresentation();
          if (line > 1) preview.getOutlineAdapter().scrollToLine(line);
          line = 1;
          base.find.refreshForModeChange();
        }
      });
      preview = session.controller;
      adapter = session.adapter;
      surface.append(preview.host);
      adapter.start({
        ...previewController.getReadingPreferences(), presetState: previewController.getPresetState(),
        active: true, text, reusePresetCatalog: true
      });
      preview.setScrollBeyondLastLine(scrollBeyondLastLine);
      preview.setLayout('full');
      adapter.setActive({ active: true, text });
    }
    refreshTarget();
    for (const pane of [base, target]) if (pane.source) pane.find.refreshForModeChange();
  }
  function show(first: Version, second?: Version, focusTarget = false) {
    const retained = first.key === base.key ? base : first.key === target.key ? target : undefined;
    line = retained?.source?.scrollAnchor().line ?? (retained && preview ? readingLine() : 1);
    mount(first, second, focusTarget);
  }
  return {
    open() {
      // Preview is opt-in for each history session, independent of the editor.
      mode = 'source';
      diff = createBackgroundDocumentDiff(result => comparison?.publish(result));
      outline.setMode(outlineUiState.mode);
      outline.setWidth(outlineUiState.width);
      outline.setPosition(editorWrapper.dataset.outlinePosition === 'left' ? 'left' : 'right');
      outline.setVisible(outlineController.isVisible());
      refreshLanguage();
    },
    show, refreshLanguage, action, shortcut,
    selectSide: (side: 'base' | 'target') => comparison?.selectSide(side),
    get preview() { return preview; },
    refreshPreview: () => adapter?.refreshVisible(text, { preserveViewport: true }),
    accept: (message: Parameters<typeof previewAdapter.accept>[0]) => adapter?.accept(message),
    close() {
      outline.setVisible(false);
      release();
      base.assign('');
      target.assign('');
      text = '';
      loaded = false;
      outline.resetDocument();
      updateControls();
      diff.dispose();
    }
  };
}

const mountEditorForMode = async (mode: 'live' | 'source', signal: AbortSignal): Promise<void> => {
  if (editor) return;
  const mountingIntent = editorModeApplication.getState().intentId;
  if (mode === 'live' && pendingInitialText && !signal.aborted) preloadOpeningFlowchart(pendingInitialText);
  const { createEditor, prepareEditor } = await loadEditorModule();
  if (signal.aborted) return;
  await documentSessionAdapter.whenIdle();
  if (signal.aborted) return;
  const initialText = pendingInitialText;
  if (signal.aborted || editor || initialText === null) return;
  const initialDocument = documentSessionAdapter.readCurrentText();
  if (initialDocument === null) throw new Error('Document Session is not initialized');

  const options: Parameters<typeof createEditor>[0] = {
    headingFolds, tableLayouts,
    documentBlocks: documentBlocks.port,
    parent: editorHost,
    text: codeMirrorDocumentText(initialDocument),
    initialMode: mode,
    initialInputAssistance: editingPreferences.input,
    slashActions: {
      list: availableCustomActions,
      replaceSnippet: (template, from) => editor.insertSnippet(template, currentDocumentUri ?? '', from),
      run: id => {
        const rule = editingPreferences.customShortcuts?.find(item => item.id === id);
        return !!rule && runCustomShortcut(rule, shortcutHandlerContext);
      }
    },
    requestLinkCandidates: async input => { const result = await editorServicesTransport.request({ action: 'links', ...input }); return result && 'candidates' in result ? result.candidates : []; },
    requestPasteLinks: (input, signal) => editorServicesTransport.request(input, signal),
    openInputSuggestionSettings: setting => getSettingsWindow().openTypingSetting(setting),
    initialGitGutter: gitChangesGutterVisible,
    initialGitBaseline: gitChangesGutterVisible ? gitClient.baseline : undefined,
    initialLongCodeBlockFolding: longCodeBlockFoldingEnabled,
    initialTableStickyHeaderEnabled: tableStickyHeaderEnabled,
    initialLatexDelimiters: latexDelimiters,
    initialDiagnostics: markdownlint.merge(pendingDiagnostics),
    imageReload,
    initialImageIntrinsicSizes: [...imageIntrinsicSizes.values()],
    onApplyTransaction: handleLocalEditorChange,
    onRecoveryDraftChanged: handleRecoveryOnlyEditorChange,
    onStatisticsChange: () => documentStatistics.schedule(),
    onOpenLink: (href: string) => vscode.postMessage({ type: 'openLink', href }),
    onCommentBlocked: () => editorNotice.setEditorNotice(activeUiStrings.commentSelectionBlocked),
    onTablePasteLimit: () => failureNotice.setFailureNotice(() => activeUiStrings.tablePasteLimit, 'warning'),
    onSelectionChange: (state: any) => selectionMenuController.update(state),
    onFormatContextChange: scheduleFormatRefresh,
    onHistoryAvailabilityChange: availability => {
      historyAvailability = availability;
      queueMicrotask(refreshDocumentActionButtons);
    },
    onHistoryError: () => { queueMicrotask(showHistoryFailure); },
    onSourcePositionChange: (change) => {
      sourcePreviewPosition = { line: change.line, active: change.active };
      const canReveal = change.revealIfOutside
        && isSidePreviewVisible()
        && sourcePreviewScrollSyncEnabled;
      presentSourcePreviewPosition();
      if (canReveal) editor?.locateLinkedSourcePosition(change.line);
    },
    mermaidDiagramPresentationFactory,
    uiLanguage: activeUiLanguage,
    sourceLineNumbers: pendingSourceLineNumbers,
    initialWhitespace: editorWhitespace,
    initialScrollBeyondLastLine: scrollBeyondLastLine,
    onGitDiffSummaryChange: (summary, comparison) => {
      gitDiffSummary = summary;
      gitDiffComparison = comparison;
      presentChangesReview();
    },
    onViewportChange: () => readingPositionLifecycle?.viewportChanged(),
    previewViewportSurface: {
      isCurrentDocument: () => previewController.isCurrentDocument(),
      revealSourcePosition: (line, isCurrent, intent) => previewController.revealSourcePosition(line, isCurrent, intent),
      restoreLinkedPosition: (position, isCurrent) => previewController.restoreLinkedPosition(position, isCurrent),
      captureVisualReadingAnchor: previewController.captureVisualReadingAnchor,
      isInteracting: () => previewController.isViewportInteracting(),
      isScrollbarDragging: () => previewController.isScrollbarDragging(),
      captureTopVisiblePosition(viewportOffset) {
        const position = previewController.getTopVisiblePosition(viewportOffset);
        return position ? {
          line: position.topLine,
          lineOffset: position.topLineOffset,
          editorLineOffset: position.editorLineOffset,
          viewportOffset: position.viewportOffset,
          sourceRange: position.sourceRange
        } : null;
      },
      captureLinkedPosition(viewportOffset) {
        const position = previewController.getLinkedPosition(viewportOffset);
        return position ? { line: position.topLine, lineOffset: position.topLineOffset,
          editorLineOffset: position.editorLineOffset, viewportOffset: position.viewportOffset,
          sourceRange: position.sourceRange } : null;
      },
      captureReadingPosition(viewportRatio, preferNavigation) {
        const position = previewController.getReadingPosition(viewportRatio, preferNavigation);
        return position ? {
          line: position.topLine,
          lineOffset: position.topLineOffset,
          editorLineOffset: position.editorLineOffset,
          viewportOffset: position.viewportOffset,
          interpolatedWhitespace: position.interpolatedWhitespace,
          sourceRange: position.sourceRange
        } : null;
      },
      restoreTopVisiblePosition(position, isCurrent) {
        previewController.restoreTopVisiblePosition(position, isCurrent);
      },
      isSourceLineRendered(line) {
        return previewController.isSourceLineRendered(line);
      },
      captureLinkedGeometry() {
        return previewController.captureLinkedGeometry();
      },
      scrollEndRange() {
        return previewController.scrollEndRange();
      },
      readScrollTop() {
        return previewController.readScrollTop();
      },
      writeScrollTop(scrollTop) {
        previewController.writeScrollTop(scrollTop);
      }
    }
  };
  // The layout worker runs while CodeMirror builds its state. Give its
  // result one bounded opportunity to join the first DOM layout.
  const diagram = openingDiagram;
  openingDiagram = undefined;
  if (diagram && mode === 'live' && initialEditorPresentationPending) {
    const prepared = prepareEditor(options);
    let invalidated = false;
    const invalidate = () => { invalidated = true; };
    invalidateOpeningMount = invalidate;
    root.addEventListener('click', invalidate, true);
    root.addEventListener('input', invalidate, true);
    let timer: number | undefined;
    try {
      await Promise.race([diagram, new Promise<void>(resolve => { timer = window.setTimeout(resolve, 64); })]);
    } finally {
      window.clearTimeout(timer);
      root.removeEventListener('click', invalidate, true);
      root.removeEventListener('input', invalidate, true);
      if (invalidateOpeningMount === invalidate) invalidateOpeningMount = undefined;
    }
    if (signal.aborted || editor || invalidated || initialText !== pendingInitialText
      || initialDocument !== documentSessionAdapter.readCurrentText()) {
      prepared.discard();
      if (!signal.aborted && !editor) return mountEditorForMode(mode, signal);
      return;
    }
    editor = prepared.mount();
  } else editor = createEditor(options);
  markdownlint.mounted();
  editorScrollToTopController.setScrollElement(editor.view.scrollDOM);
  documentStatistics.schedule();
  syncGitDiffDetails();
  syncGitDiffLineHighlights();
  if (initialEditorPresentationPending) editorFocusController.armInitialEditorFocus();
  if (!editorHost.inert) editor.focus();
  pendingInitialText = null;
  failureNotice.clearFailureNotice(editorNoticeIssue.editorMount);
  if (mode === 'live') failureNotice.clearFailureNotice(editorNoticeIssue.liveModeUnavailable);
  // Mount owns the latest accepted text. Keep whole-document link discovery
  // out of a large document's first frame and coalesce it with early edits.
  if (editor.boundedEditorWork) {
    scheduleWikiLinkStatusRefresh(initialText);
    scheduleLocalLinkStatusRefresh(initialText);
  } else {
    requestWikiLinkStatuses(initialText);
    requestLocalLinkStatuses(initialText);
  }
  if (pendingRevealSelection) applyRevealSelectionFromHost(pendingRevealSelection);
  if (pendingRevealDocumentFragment) applyRevealDocumentFragmentFromHost(pendingRevealDocumentFragment);
  if (pendingEditorFocus) focusEditorFromHost();
  if (outlineController.isVisible()) outlineController.refresh();
  sidebarOutline?.schedule();
  failureNotice.updateEditorNotice();
  setWikiLinkRefreshContext({ refreshDecorations: () => editor?.refreshDecorations?.() });
  setLocalLinkRefreshContext({ refreshDecorations: () => editor?.refreshDecorations?.() });
  scheduleEditorSurfaceRecovery();
  if (!initialEditorPresentationPending && editorModeApplication.getState().intentId === mountingIntent) {
    finishEditorLoading();
  }
};

const editorModeEffectAdapter = createEditorModeEffectAdapter({
  commitTransientEdits: commitEditorTransientEdits,
  scheduleMount(run) {
    let active = true;
    let fallbackTimer: number | null = null;
    const finish = () => {
      if (!active) return;
      active = false;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      run();
      findPanelController.updateFindStatusSummary();
    };
    const frame = window.requestAnimationFrame(finish);
    fallbackTimer = window.setTimeout(finish, INITIAL_EDITOR_MOUNT_FALLBACK_MS);
    return () => {
      if (!active) return;
      active = false;
      window.cancelAnimationFrame(frame);
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
    };
  },
  mountEditor: mountEditorForMode,
  async applyEditorMode(mode, viewport) {
    if (!editor) throw new Error('Editor is not mounted');
    editorFocusController.cancelInitialEditorFocus();
    const preparingEditor = editor;
    const intent = editorModeApplication.getState().intentId;
    const isCurrent = () => editor === preparingEditor
      && editorModeApplication.getState().lifecycle === 'ready'
      && editorModeApplication.getState().intentId === intent;
    presentModePreparation(mode);
    beginEditorLoading(mode);
    let revealPreparedEditor = false;
    try {
      if (mode === 'source' && deferEditorViewportUntilPreviewExit && pendingEditorViewportAfterPreviewExit) {
        // Claim the destination before syntax preparation yields. A canceled
        // full-layout response must not replace the retained side payload.
        await previewController.prepareLayout(getCurrentEditorText(), 'side');
        if (!isCurrent()) return;
      }
      // Preview exits keep the old Preview as a cover while the editor changes
      // mode. A Source split defers restoration until the covered editor already
      // occupies its final grid column.
      const deferViewportRestore = deferEditorViewportUntilPreviewExit
        && pendingEditorViewportAfterPreviewExit === viewport;
      // While the initial parse is still running, a Preview reader at the
      // beginning can use the same self-contained section as a direct Live
      // opening. Keep Preview covering the editor until coverage is proven.
      const openingLive = openingPreviewAtTop && mode === 'live';
      const openingAtTop = openingLive && !previewController.host.hidden && previewPaintReady
        && previewController.readScrollTop() <= 1;
      openingPreviewAtTop = false;
      const earlyLive = openingAtTop && preparingEditor.canStartOpeningLiveSection();
      if (earlyLive) preparingEditor.setMode(mode, viewport, { deferViewportRestore, openingAtTop });
      const section = earlyLive && preparingEditor.presentOpeningLiveSection();
      const preparation = mode === 'source'
        ? preparingEditor.prepareSourceSyntax(isCurrent) : preparingEditor.prepareLiveSyntax(isCurrent);
      if (section) {
        performance.mark('meo.open.liveTransitionSection');
        void preparation.then((ready: boolean) => {
          if (ready) performance.mark('meo.open.liveTransitionComplete');
        }).catch((error: unknown) => logWebviewRenderError('editorMode.livePreparation', error));
      } else if (!await preparation) return;
      if (!isCurrent()) return;
      if (!earlyLive) editor.setMode(mode, viewport, { deferViewportRestore, openingAtTop });
      if (openingLive && !section) performance.mark('meo.open.liveTransitionComplete');
      const preparingSourceSplit = mode === 'source'
        && editorSurface.hasAttribute('data-source-preview-preparing');
      if (preparingSourceSplit && pendingEditorViewportAfterPreviewExit) {
        // Prepare only the covered editor. The visible full Preview remains the
        // transition cover until its own final split geometry is committed.
        restorePendingEditorViewportAfterPreviewExit({
          restoreCaptureSurface: false,
          consume: false
        });
        (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
      }
      const preparingAtomicSourcePreview = mode === 'source' && pendingSourcePreviewReveal !== null;
      if (preparingAtomicSourcePreview) {
        (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
      }
      if (
        !preparingAtomicSourcePreview && (startupLoadingPresentation.pending || (!previewController.host.hidden &&
        (mode === 'live' || (mode === 'source' && editorHost.inert))))
      ) {
        await editor.whenVisiblePresentationReady(LIVE_PRESENTATION_REVEAL_WAIT_MS, openingAtTop ? { atTop: true } : undefined);
      }
      if (!isCurrent()) return;
      if (preparingAtomicSourcePreview) markSourcePreviewEditorReady();
      changesReviewMode = mode;
      syncGitDiffDetails();
      syncGitDiffLineHighlights();
      if (outlineController.isVisible()) outlineController.refresh();
      sidebarOutline?.schedule();
      failureNotice.clearFailureNotice(editorNoticeIssue.editorModeTransition);
      if (mode === 'live') failureNotice.clearFailureNotice(editorNoticeIssue.liveModeUnavailable);
      failureNotice.updateEditorNotice();
      revealPreparedEditor = !preparingAtomicSourcePreview;
    } finally {
      // An older preparation must not clear the newer intent's indicator.
      if (isCurrent()) {
        presentModePreparation(null);
        finishEditorLoading();
        if (revealPreparedEditor) revealInitialShell();
      }
    }
  },
  setPreviewActive(active, presentation) {
    if (active) editorFocusController.cancelInitialEditorFocus();
    const atomicSplit = !active
      && presentation?.mode === 'source'
      && presentation.previousMode !== 'source'
      && sourcePreviewEnabled;
    const commitsPreparedPreviewExit = atomicSplit && presentation?.previousMode === 'preview';
    presentPreviewSurface(active, {
      atomicSplit: atomicSplit && !commitsPreparedPreviewExit,
      deferSplitLinkage: commitsPreparedPreviewExit
    });
    if (active && pendingEditorViewportAfterPreviewExit) {
      pendingEditorViewportAfterPreviewExit = null;
      pendingEditorScrollTopAfterPreviewExit = null;
      deferEditorViewportUntilPreviewExit = false;
    }
    if (commitsPreparedPreviewExit) previewController.refreshLayout();
    const exactEditorScrollTop = commitsPreparedPreviewExit
      ? pendingEditorScrollTopAfterPreviewExit
      : null;
    if (!active && pendingEditorViewportAfterPreviewExit && (!atomicSplit || commitsPreparedPreviewExit)) {
      restorePendingEditorViewportAfterPreviewExit();
    }
    if (commitsPreparedPreviewExit && editor) {
      (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
      if (exactEditorScrollTop !== null) {
        editor.view.scrollDOM.scrollTop = exactEditorScrollTop;
      }
      (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
      activateSourcePreviewLinkage('last-interaction');
    }
    if (active) {
      // A Source split and the standalone Preview have different final widths.
      // Reflow width-dependent content and invalidate its source map before the
      // mode transaction projects the captured reading anchor.
      previewController.refreshLayout();
    }
    if (active && document.activeElement instanceof HTMLElement && editorHost.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    syncGitDiffLineHighlights();
    if (active) syncGitDiffDetails();
  },
  setEditorVisible(visible, interactive = visible) {
    const preparingSourceSplit = visible
      && !interactive
      && sourcePreviewEnabled
      && getActiveEditorMode() === 'source'
      && !previewController.host.hidden
      && !editorSurface.hasAttribute('data-source-preview');
    editorSurface.toggleAttribute('data-source-preview-preparing', preparingSourceSplit);
    editorHost.toggleAttribute('data-preview-cover', !visible && !previewPaintReady
      && !editorSurface.hasAttribute('data-preview-preparing')
      && !previewController.isLoadingPresentationVisible());
    editorInteractive = interactive;
    editorHost.inert = !interactive || !editorLoading.hidden;
    editorHost.hidden = !visible;
    if (visible && interactive && findPanelController.isVisible()) findPanelController.refreshForModeChange();
    if (preparingSourceSplit && editor) {
      (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
    }
    outlineController.refreshAppearance(); documentViews?.refreshAppearance();
  },
  presentModeControl(mode) {
    if (mode !== 'preview' && !isSidePreviewVisible()) previewController.finishLoadingPresentation();
    presentModePreparation(null);
    if (mode === 'preview') documentCheck.reset();
    root.dataset.mode = mode;
    scheduleFormatRefresh();
    if (mode === 'preview') finishEditorLoading();
    else beginEditorLoading(mode);
    refreshDocumentActionButtons();
    outlineController.refreshAppearance(); documentViews?.refreshAppearance();
    modeControl.setActive(mode);
    changesReviewMode = mode;
    presentChangesReview();
  },
  setSearchOwner: (owner) => {
    if (findPanelController.isVisible()) findPanelController.refreshForModeChange();
    else if (owner === 'editor') editor?.focus();
    else previewController.focus();
  },
  setOutlineOwner: () => {
    if (outlineController.isVisible()) outlineController.refresh();
    sidebarOutline?.schedule();
  },
  setReplaceEnabled(enabled) {
    if (!enabled) findPanelController.closeReplacementReview();
    for (const control of [
      findPanelElements.replaceInput,
      findPanelElements.replaceClearBtn,
      findPanelElements.replaceBtn,
      findPanelElements.replaceAllBtn,
      findPanelElements.replaceReviewBtn
    ]) control.disabled = !enabled;
  },
  hideSelectionMenu: () => selectionMenuController.hide(),
  captureViewport(targetMode) {
    const currentMode = getActiveEditorMode();
    // This snapshot is a return ticket to the same split Source surface.
    // Live must instead project the reading anchor currently shown by Preview.
    if (
      currentMode === 'preview'
      && targetMode === 'source'
      && splitModeTransition
    ) {
      const { viewport, editorScrollTop } = splitModeTransition;
      if (editor?.prepareModeRoundTripReturn?.(viewport)) {
        splitModeTransition = null;
        pendingEditorViewportAfterPreviewExit = viewport;
        pendingEditorScrollTopAfterPreviewExit = editorScrollTop;
        deferEditorViewportUntilPreviewExit = true;
        return viewport;
      }
    }

    const owner = editorHost.hidden
      ? 'preview'
      : isSidePreviewVisible()
        ? editor?.getLastViewportInteractionOwner?.() ?? 'editor'
        : 'editor';
    const viewport = editor?.captureModeTransitionAnchorToken?.(owner, findPanelController.hasActiveMatch()) ?? null;
    if (currentMode === 'source' && isSidePreviewVisible() && targetMode === 'preview') {
      splitModeTransition = viewport && editor
        ? { viewport, editorScrollTop: editor.view.scrollDOM.scrollTop }
        : null;
    } else if (currentMode === 'preview' && targetMode !== 'preview') {
      splitModeTransition = null;
      pendingEditorViewportAfterPreviewExit = viewport;
      pendingEditorScrollTopAfterPreviewExit = null;
      // Source split reaches its final width only after standalone Preview is
      // removed. Restore every Preview -> Source transition against that final
      // geometry, not just a direct split-mode round trip.
      deferEditorViewportUntilPreviewExit = targetMode === 'source' && sourcePreviewEnabled;
    } else {
      splitModeTransition = null;
    }
    return viewport;
  },
  restoreViewport(viewport, owner) {
    editor?.restoreViewportAnchorToken?.(viewport, owner);
  },
  focusEditor: () => editor?.focus(),
  persistMode: (mode, lastEditableMode) => persistUiState(mode, lastEditableMode),
  postMode: (mode) => { vscode.postMessage({ type: 'setMode', mode }); documentStatistics.schedule(); },
  showNotice(notice) {
    finishEditorLoading();
    if (notice === 'transient-live') {
      failureNotice.setFailureNotice(() => ({
        title: activeUiStrings.noticeLiveRenderIssueTitle,
        message: activeUiStrings.transientModeFailure,
        actions: [retryLiveModeAction(), switchToSourceAction()]
      }), 'warning', editorNoticeIssue.editorModeTransition);
    } else if (notice === 'live-fallback') {
      failureNotice.setFailureNotice(() => ({
        title: activeUiStrings.noticeLiveModeUnavailableTitle,
        message: activeUiStrings.liveModeFailure,
        actions: [retryLiveModeAction()]
      }), 'warning', editorNoticeIssue.liveModeUnavailable);
    } else if (notice === 'mount-failure') {
      failureNotice.setFailureNotice(() => ({
        title: activeUiStrings.noticeEditorLoadFailedTitle,
        message: activeUiStrings.transientLoadFailure,
        actions: [restartEditorAction(), switchToSourceAction()]
      }), 'warning', editorNoticeIssue.editorMount);
    } else {
      failureNotice.setFailureNotice(() => ({
        title: activeUiStrings.noticeEditorUpdateFailedTitle,
        message: activeUiStrings.editorUpdateFailure,
        actions: editorModeApplication.getState().editorMount === 'unmounted'
          ? getActiveEditorMode() === 'source'
            ? [restartEditorAction()]
            : [restartEditorAction(), switchToSourceAction()]
          : getActiveEditorMode() === 'live'
            ? [retryLiveModeAction(), switchToSourceAction()]
            : [retryEditorModeAction()]
      }), 'error', editorModeApplication.getState().editorMount === 'unmounted'
        ? editorNoticeIssue.editorMount
        : editorNoticeIssue.editorModeTransition);
    }
  },
  reportError: (operation, error) => logWebviewRenderError(`editorMode.${operation}`, error),
  classifyError(error, operation) {
    logWebviewRenderError(`editorMode.${operation}`, error);
    if ((operation === 'mount-live' || operation === 'mount-source')
      && error instanceof TransientEditorLoadError) return 'transient-load';
    if (operation === 'apply-source' || operation === 'mount-source') return 'fatal';
    return shouldAutoFallbackToSourceForLiveError(error) ? 'live-incompatible' : 'transient-live';
  },
  dispose() {
    finishEditorLoading();
    presentModePreparation(null);
    editor?.destroy?.();
    editor = null;
  }
});

editorModeRuntime = createEditorModeRuntime(
  editorModeApplication,
  editorModeEffectAdapter,
  (error) => logWebviewRenderError('editorMode.runtime', error)
);

const handleInit = (message: InitMessage) => {
  currentDocumentUri = message.documentId;
  acceptImageIntrinsicSizes(message.imageIntrinsicSizes ?? []);
  editorFontWheel.flush();
  editorWhitespace = message.editorWhitespace ?? defaultEditorWhitespace;
  editorMouseWheelZoom = message.editorMouseWheelZoom ?? true;
  editorFontWheel.refresh();
  applyEditorLineHeight(message.editorLineHeight ?? DEFAULT_EDITOR_LINE_HEIGHT, { refreshPreview: false });
  acceptEditingPreferences(message.editingPreferences, message.editingPreferencesRevision ?? 0);
  acceptUiLanguageSettings(message, true);
  applyEditorFontSizePreference({
    mode: message.editorFontSizeMode,
    value: message.editorFontSize
  }, { refreshPreview: false });
  pendingSourceLineNumbers = message.sourceLineNumbers;
  scrollBeyondLastLine = message.scrollBeyondLastLine ?? false;
  previewController.setScrollBeyondLastLine(scrollBeyondLastLine);
  if (message.sourceLineNumbers !== 'off') {
    previousVisibleSourceLineNumbers = message.sourceLineNumbers;
  }
  sourceLineNumbersBtn.classList.toggle('is-active', message.sourceLineNumbers !== 'off');
  sourceLineNumbersBtn.setAttribute('aria-checked', message.sourceLineNumbers !== 'off' ? 'true' : 'false');
  longCodeBlockFoldingBtn.setAttribute('aria-checked', longCodeBlockFoldingEnabled ? 'true' : 'false');
  setTableStickyHeaderEnabled(message.tableStickyHeaderEnabled, { post: false });
  setLatexDelimiters(message.latexDelimiters === true, { post: false });
  setBoldHeadingsEnabled(message.boldHeadingsEnabled, { post: false });
  setRestoreReadingPositionOnOpen(message.restoreReadingPositionOnOpen, { post: false });
  readingPositionLifecycle?.start({
    enabled: message.restoreReadingPositionOnOpen,
    restore: message.readingPositionRestore,
    transientRestore: message.saveAsViewState?.position
  });
  if (typeof message.contentMaxWidthEnabled === 'boolean') {
    setContentMaxWidthEnabled(message.contentMaxWidthEnabled, { post: false, width: message.contentMaxWidth });
  }
  if (!editor) {
    pendingInitialText = message.text;
  } else {
    setEditorTextSafely(message.text, 'init');
  }
  if (typeof message.gitChangesGutter === 'boolean') {
    setGitChangesGutterVisible(message.gitChangesGutter, { post: false });
  }
  if (isDiffBaselineMode(message.diffBaselineMode)) {
    setDiffBaselineMode(message.diffBaselineMode, { post: false });
  }
  if (typeof message.fixedBaselinePinned === 'boolean' && typeof message.fixedBaselineActive === 'boolean') {
    setFixedBaselineState(
      message.fixedBaselinePinned,
      message.fixedBaselineActive,
      message.fixedBaselineUpdatedAt
    );
  }
  if (typeof message.gitDiffLineHighlights === 'boolean') {
    gitDiffLineHighlightsEnabled = message.gitDiffLineHighlights;
    syncGitDiffLineHighlights();
  }
  if (typeof message.gitDiffDetailsVisible === 'boolean') {
    setGitDiffDetailsVisibleState(message.gitDiffDetailsVisible, { post: false });
  }
  if (message.findOptions && typeof message.findOptions === 'object') {
    findPanelController.setSearchOptions(message.findOptions);
  }
  applyDiagnosticsFromHost(message.diagnostics);
  outlineController.setPosition(message.outlinePosition);
  outlineController.setWidth(message.outlineWidth);
  if (typeof message.outlineVisible === 'boolean') {
    setOutlineVisible(message.outlineVisible, { post: false });
  }
  if (editor && outlineController.isVisible()) {
    outlineController.refresh();
  }
  sidebarOutline?.schedule();
  scheduleEditorSurfaceRecovery();
  findPanelController.updateFindStatusSummary();
};

const blockExportAdapter = createBlockExportAdapter(message => vscode.postMessage(message),
  (payload, signal) => renderExportBlocks(payload, text => blockContentTransport.render(text), signal));
const exportAdapter = createExportWebviewAdapter({
  getBlockRenderers: documentBlocks.getDescriptors,
  postMessage: (message) => vscode.postMessage(message),
  getCurrentText: getCurrentEditorText,
  getTableLayouts: text => tableLayouts.output(text),
  reviewExport: (text, format, waiting) => documentCheck.reviewExport(text, format, waiting),
  getLatexDelimiters: () => latexDelimiters,
  whenDocumentIdle: () => {
    commitEditorTransientEdits();
    return documentSessionAdapter.whenIdle();
  },
  getPreviewAppearance: () => previewAdapter.getAppearance(),
  getUiLanguage: () => activeUiLanguage,
  getStyleEnvironment: () => previewController.getStyleEnvironment(),
  getCodeTheme: () => themeAdapter.getCodePalette(previewController.getAppearance()).sourceTheme,
  getPreset: () => previewController.getPresetState().preset,
  getPresetRevision: () => previewController.getPresetRevision(),
  getPresetFontFamily: () => previewController.getPresetFontFamily(),
  getPresetCodeFontFamily: () => previewController.getPresetCodeFontFamily()
});

const themeAdapter = createAppearanceWebviewAdapter({
  setAppearanceControl: (appearance) => editorAppearanceControl.setActive(appearance),
  applyAppearance: applyBuiltInContentBaseline,
  resolveCodePalette: codePaletteAdapter.resolve,
  applyCodePalette: palette => {
    codePaletteAdapter.apply(palette);
    applyUiVisualBaseline(themeAdapter.getAppearance(), uiColorsPreview ?? uiColors);
    outlineController.refreshAppearance(); documentViews?.refreshAppearance();
  },
  refreshMermaidTheme: () => mermaidDiagramRenderPool.refreshTheme(),
  applyWithEditorViewportPreserved: (action) => {
    if (editor) editor.preserveViewport(action, true, { resizeTableRows: true });
    else action();
  },
  refreshEditorDecorations: () => editor?.refreshDecorations(),
  syncPreviewAutoAppearance: () => previewController.syncAutoAppearance(),
  postEditorAppearance: (appearance) => {
    vscode.postMessage({ type: 'setEditorAppearance', appearance });
  },
  reportUnexpectedError: (context, error) => {
    console.error(`[MEO webview] ${context}`, error);
  }
});
resolveEditorAppearanceForPreview = () => themeAdapter.getAppearance();
resolveCodePaletteForPreview = (appearance) => themeAdapter.getCodePalette(appearance).preview;
applyCodeThemeForPreview = (appearance) => {
  setShikiTheme(themeAdapter.getCodePalette(appearance).sourceTheme, 'preview');
};


const acceptEditingPreferences = (preferences: EditingPreferences, revision: number) => {
  if (revision < editingPreferencesRevision) return;
  editingPreferencesRevision = revision; editingPreferences = preferences;
  root.dataset.toolbarLayout = toolbarLayout();
  scheduleFormatRefresh();
  requestToolbarOverflow();
  editor?.setInputAssistance(preferences.input);
  if (!preferences.input.selectionToolbar) selectionMenuController.hide();
  else if (getActiveEditorMode() !== 'preview') editor?.refreshSelectionOverlay();
  settingsWindow?.present(); refreshShortcutHints();
};
const editingPreferencesTransport = createEditingPreferencesTransport({
  post: request => vscode.postMessage({ ...request, platform: webviewShortcutPlatform }),
  onSnapshot: acceptEditingPreferences
});
async function changeDisplayPreference(change: Extract<EditingPreferencesChange, { type: 'toolbarLayout' }>) {
  const result = await editingPreferencesTransport.update(change);
  if (!result.ok) {
    failureNotice.setFailureNotice(() => ({ title: settingsText(activeUiLanguage, '显示设置保存失败', 'Cannot save display settings'), message: result.error.message }), 'error', 'appearance-settings');
    settingsWindow?.present();
  } else failureNotice.clearFailureNotice('appearance-settings');
}
const editorServicesTransport = createEditorServicesTransport(request => vscode.postMessage(request));
const editorToast = createEditorToast(editorSurface, (card, kind, dialog) => {
  const background = dialog ? getComputedStyle(dialog).backgroundColor : getDocumentSurfacePalette(getActiveEditorMode() === 'preview').background;
  applyToastPalette(card, background, kind === 'info' ? 'accent-text' : kind);
});
function canOrganizeAttachments() {
  return !versionHistory.isOpen() && canOrganizeLocalAttachments(currentDocumentUri, getActiveEditorMode() !== 'preview' && !!editor && !editor.view.state.readOnly);
}
const attachmentOrganizer = createAttachmentOrganizer({
  toast: editorToast.show,
  language: () => activeUiLanguage,
  prepare: () => editor?.prepareTextEdit() ?? null,
  focusEditor: () => editor?.focus(),
  editing: canOrganizeAttachments,
  request: (text, signal, review) => editorServicesTransport.request({ action: 'organizeAttachments', text }, signal, review),
  registerInput: input => editorFocusController.registerInput(input)
});
const markdownlint = createMarkdownlint({
  document: () => editor?.view.state.doc,
  bounded: () => editor?.boundedEditorWork,
  prepare: () => editor?.prepareTextEdit() ?? null,
  request: async (text, signal, fix, page) => {
    const result = await editorServicesTransport.request({ action: 'markdownlint', text, fix, page }, signal);
    return result && 'lint' in result ? result : null;
  },
  configure: async change => !!await editorServicesTransport.request({ action: 'configureDocumentCheck', change }),
  applied: count => documentCheck.repaired(count),
  changed(refresh) {
    const mapped = editor?.diagnostics() ?? pendingDiagnostics;
    editor?.setDiagnostics(markdownlint.merge(markdownlint.mode === 'off' ? pendingDiagnostics : mapped));
    const hasFindings = markdownlint.hasFindings;
    if (checkButton.classList.contains('has-findings') !== hasFindings) {
      checkButton.classList.toggle('has-findings', hasFindings);
      checkButton.firstElementChild?.replaceWith(hasFindings ? warningIcon : checkIcon);
      syncCheckButton();
    }
    documentCheck.lintChanged(refresh);
  }
});
const ruleSettings = createRuleSettings({
  markdownlint, language: () => activeUiLanguage,
  open: code => getSettingsWindow().openRules(code),
  registerInput: input => editorFocusController.registerInput(input),
  async inspect(open) {
    const result = await editorServicesTransport.request({ action: 'inspectLintConfig', open });
    return result && 'text' in result ? result.text : null;
  },
  toast: (message, kind) => editorToast.show(message, kind, root),
  help: code => vscode.postMessage({ type: 'openLink', href: 'https://github.com/DavidAnson/markdownlint/blob/v0.42.2/doc/' + code.toLowerCase() + '.md' })
});
const documentCheck = createDocumentCheck({
  markdownlint,
  saveGroup: group => vscode.postMessage({ type: 'setDocumentCheckGroup', group }),
  // The check sidebar can overlay the editor surface in a narrow split.
  toast: (message, kind) => editorToast.show(message, kind, root),
  openRules: () => getSettingsWindow().openRules(), ruleMenu: ruleSettings.menu,
  root,
  bindWidthResizer: outlineController.bindCheckResizer,
  bounded: () => editor.boundedEditorWork,
  layout: mutate => {
    const update = () => {
      mutate();
      outlineController.setCoveredByCheck(root.classList.contains('has-document-check'));
    };
    if (editor) editor.preserveViewportLayout(update);
    else update();
    syncCheckButton();
  },
  focusEditor: () => editor?.focus(),
  language: () => activeUiLanguage,
  document: () => editor.view.state.doc,
  text: getCurrentEditorText,
  known: () => editor?.knownIssues() ?? pendingDiagnostics.slice(0, 201),
  enterLive: async () => {
    if (getActiveEditorMode() !== 'live') {
      await editorModeRuntime.dispatch({ type: 'requestMode', mode: 'live', source: 'user' });
      await editorModeRuntime.whenIdle();
    }
    return !!editor && getActiveEditorMode() !== 'preview';
  },
  inspect: async (text, writing, signal) => {
    const result = await editorServicesTransport.request({ action: 'checkDocument', text, writing }, signal);
    return result && 'issues' in result ? result.issues : null;
  },
  reveal: (from, to) => {
    readingPositionLifecycle?.explicitNavigation();
    editor?.revealIssue(from, to);
  }
});
const versionInformationSource = createVersionInformationSource({
  productVersion,
  readEnvironment: async () => { const result = await editorServicesTransport.request({ action: 'environment' }); return result && 'environment' in result ? result.environment : null; },
  copyText: async text => { const result = await editorServicesTransport.request({ action: 'writeClipboard', text }); return !!result && 'text' in result; }
});
feedbackVersionPopover = createFeedbackVersionPopover({
  anchor: reportIssueButton, menu: moreToolsPanel,
  information: createVersionInformation({ ...versionInformationSource, compact: true }),
  focusNext: () => sponsorProjectButton.focus()
});
feedbackVersionPopover.setLanguage(activeUiLanguage);
const reportCopyFailure = () => editorToast.show(activeUiLanguage === 'zh-CN' ? '复制失败，请重试' : 'Copy failed. Please retry.', 'warning');
document.addEventListener(CODE_COPY_FAILED_EVENT, reportCopyFailure);
const pastePlainFromHost = async () => {
  const activeEditor = editor;
  if (!activeEditor || getActiveEditorMode() === 'preview') return;
  const state = activeEditor.view.state; const focus = document.activeElement;
  const native = focus instanceof HTMLTextAreaElement ? { value: focus.value, from: focus.selectionStart, to: focus.selectionEnd, direction: focus.selectionDirection } : null;
  const value = await editorServicesTransport.request({ action: 'readClipboard' });
  if (!value || !('text' in value)) {
    editorToast.show(activeUiLanguage === 'zh-CN' ? '粘贴失败，请重试' : 'Paste failed. Please retry.', 'warning');
    return;
  }
  if (editor !== activeEditor || getActiveEditorMode() === 'preview' || !state.doc.eq(activeEditor.view.state.doc) || !state.selection.eq(activeEditor.view.state.selection) || focus !== document.activeElement) return;
  if (native && focus instanceof HTMLTextAreaElement && (focus.value !== native.value || focus.selectionStart !== native.from || focus.selectionEnd !== native.to || focus.selectionDirection !== native.direction)) return;
  activeEditor.pastePlainText(value.text);
};
const copyTableToHost = async (format: 'markdown' | 'csv') => {
  const text = editor?.getTableClipboardText?.(format);
  if (typeof text !== 'string') return;
  const result = await editorServicesTransport.request({ action: 'writeClipboard', text });
  if (!result || !('text' in result)) { reportCopyFailure(); return; }
  const zh = activeUiLanguage === 'zh-CN';
  editorToast.show(format === 'csv'
    ? (zh ? '已复制为 CSV' : 'Copied as CSV')
    : (zh ? '已复制为 Markdown 表格' : 'Copied as a Markdown table'), 'success');
};
const imageStorageTransport = createImageStorageTransport(request => vscode.postMessage(request));
const uiColorsTransport = createUiColorsTransport(request => vscode.postMessage(request));
let committedMermaidBackground = document.documentElement.style.getPropertyValue('--meo-code-background');
const refreshUiColors = () => {
  const rootStyle = document.documentElement.style;
  applyUiVisualBaseline(themeAdapter.getAppearance(), uiColorsPreview ?? uiColors);
  const background = rootStyle.getPropertyValue('--meo-code-background');
  const refreshMermaid = uiColorsPreview === null && background !== committedMermaidBackground;
  if (refreshMermaid) {
    committedMermaidBackground = background;
    mermaidDiagramRenderPool.refreshTheme();
  }
  previewController.refreshDocumentBackground(refreshMermaid);
  historyReading?.preview?.refreshDocumentBackground(refreshMermaid);
  outlineController.refreshAppearance(); documentViews?.refreshAppearance();
};
const imageLocationSettings = createImageLocationSettings({
  language: activeUiLanguage, request: request => imageStorageTransport.request(request),
  canOrganize: canOrganizeAttachments,
  organize: () => {
    settingsWindow?.close();
    requestViewCommand('organizeAttachments', 'dialog');
  }
});
const previewPresetTransport = createPreviewPresetTransport(request => vscode.postMessage(request));
const previewPresetSettings = createPreviewPresetSettings({
  toast: editorToast.show,
  getActivePreset: () => previewController.getPresetState().preset,
  request: action => previewPresetTransport.request(action),
  getDiagnostics: () => previewController.getPresetDiagnostics(),
  changed: () => settingsWindow?.present()
});
const extensionFeatureSettings = createExtensionFeatureSettings(request => vscode.postMessage(request), () => settingsWindow?.present());
function getSettingsWindow(): ReturnType<typeof createSettingsWindow> {
  return settingsWindow ??= createSettingsWindow({
    rules: ruleSettings,
    // Keep the optional Extras panel out of settings until it is published.
    ...versionInformationSource,
    openLink: href => vscode.postMessage({ type: 'openLink', href }),
    logoUrl: document.querySelector<HTMLMetaElement>('meta[name="meo-logo"]')?.content ?? '',
    appearance: {
      getColors: () => uiColors, getMode: () => themeAdapter.getPreference(), getScheme: () => themeAdapter.getAppearance(),
      getFontSize: () => editorFontSizePreference,
      mac: /Mac|iPhone|iPad|iPod/.test(navigator.platform),
      getWhitespace: () => editorWhitespace,
      setRenderWhitespace: value => {
        applyWhitespace({ ...editorWhitespace, preference: value });
        vscode.postMessage({ type: 'setRenderWhitespace', value });
      },
      setLiveWhitespace: enabled => {
        applyWhitespace({ ...editorWhitespace, live: enabled });
        vscode.postMessage({ type: 'setLiveWhitespace', enabled });
      },
      getMouseWheelZoom: () => editorMouseWheelZoom,
      setMouseWheelZoom: enabled => {
        editorFontWheel.flush();
        editorMouseWheelZoom = enabled;
        editorFontWheel.refresh();
        vscode.postMessage({ type: 'setEditorMouseWheelZoom', enabled });
      },
      setFontSize: value => applyEditorFontSizePreference(value, { post: true }),
      getLineHeight: () => editorLineHeight,
      setLineHeight: value => applyEditorLineHeight(value, { post: true }),
      reportSaveError: message => failureNotice.setFailureNotice(() => ({ title: activeUiLanguage === 'zh-CN' ? '外观设置保存失败' : 'Unable to save appearance settings', message }), 'error', 'appearance-settings'),
      clearSaveError: () => failureNotice.clearFailureNotice('appearance-settings'),
      setMode: mode => themeAdapter.setAppearance(mode, { post: true }),
      preview: colors => { uiColorsPreview = colors; refreshUiColors(); },
      update: colors => uiColorsTransport.update(colors)
    },
    previewPresets: previewPresetSettings,
    registerInput: input => editorFocusController.registerInput(input),
    imageLocation: imageLocationSettings,
    initialLanguage: activeUiLanguage, platform: webviewShortcutPlatform,
    getPreferences: () => editingPreferences, update: change => editingPreferencesTransport.update(change), returnFocus: () => getActiveEditorMode() === 'preview' ? moreToolsButton : editor ?? moreToolsButton,
    getGeneral: language => {
      const strings = getUiStrings(language);
      const switchItem = (id: GeneralSetting['id'], section: GeneralSetting['section'], title: string, get: () => boolean, set: (value: boolean) => void, description?: string): GeneralSetting => ({ id, section, title, description, control: { kind: 'switch', get, set } });
      return [
        { id: 'language', section: 'interface', title: strings.interfaceLanguage, control: { kind: 'choice', get: () => activeUiLanguagePreference, set: value => { activeUiLanguagePreference = value as UiLanguagePreference; uiLanguageControl.setActive(activeUiLanguagePreference); applyUiLanguage(value === 'auto' ? automaticUiLanguage : value as UiLanguage); vscode.postMessage({ type: 'setUiLanguagePreference', language: activeUiLanguagePreference }); }, options: [{ value: 'auto', label: strings.auto }, { value: 'zh-CN', label: '简体中文' }, { value: 'en', label: 'English' }] } },
        { id: 'toolbarLayout', section: 'interface', title: settingsText(language, '工具栏布局', 'Toolbar layout'),
          control: { kind: 'choice', get: toolbarLayout,
            set: value => void changeDisplayPreference({ type: 'toolbarLayout', value: value === 'compact' ? 'compact' : 'full' }),
            options: [{ value: 'full', label: settingsText(language, '完整', 'Full') }, { value: 'compact', label: settingsText(language, '精简', 'Compact') }] } },
        switchItem('lineNumbers', 'display', strings.showLineNumbers, () => pendingSourceLineNumbers !== 'off', () => sourceLineNumbersBtn.click(),
          settingsText(language, '在实时和源码模式下，行号显示在正文左侧。', 'Show line numbers to the left of the text in Live and Source modes.')),
        switchItem('foldCode', 'display', strings.foldLongCodeBlocks, () => longCodeBlockFoldingEnabled, () => longCodeBlockFoldingBtn.click(),
          strings.foldLongCodeBlocksDescription),
        switchItem('boldHeadings', 'display', strings.boldHeadings, () => boldHeadingsEnabled, setBoldHeadingsEnabled,
          strings.boldHeadingsDescription),
        switchItem('width', 'display', strings.constrainWidth, () => contentMaxWidthEnabled, setContentMaxWidthEnabled),
        { id: 'widthValue', parent: 'width', section: 'display', title: strings.contentMaxWidthLabel, description: strings.contentMaxWidthDescription,
          control: { kind: 'contentWidth', get: () => contentMaxWidth, set: setContentMaxWidthValue, enabled: () => contentMaxWidthEnabled } },
        switchItem('stickyHeader', 'table', strings.stickyTableHeader, () => tableStickyHeaderEnabled, setTableStickyHeaderEnabled),
        switchItem('rememberWidths', 'table', settingsText(language, '重新打开文档时恢复表格列宽', 'Restore column widths when reopening a document'),
          () => tableLayouts.remember, value => tableLayouts.setOption('remember', value, getCurrentEditorText()),
          settingsText(language, '列宽和优先展开设置按文档保存在本机，不修改 Markdown 原文。', 'Column widths and priorities are saved locally for each document. Your Markdown stays unchanged.')),
        { id: 'clearWidths', section: 'table', title: settingsText(language, '清除所有文档的列宽设置', 'Clear column widths for all documents'),
          description: settingsText(language, '表格恢复自动列宽，并取消优先展开。对已打开的文档立即生效。', 'Restores automatic widths and removes column priorities. Open documents update immediately.'),
          control: { kind: 'action', label: settingsText(language, '清除…', 'Clear…'),
            confirmation: {
              message: settingsText(language, '清除本机所有文档的列宽设置？\n此操作无法撤销。', 'Clear column widths for all documents on this device?\nThis cannot be undone.'),
              confirmLabel: settingsText(language, '全部清除', 'Clear all')
            },
            run: () => tableLayouts.reset(true) } },
        { id: 'defaultComparison', section: 'opening',
          title: settingsText(language, '默认比较方式', 'Default comparison'),
          control: { kind: 'choice', dropdown: true, get: () => defaultComparison,
            set: value => {
              if (!isDefaultComparison(value)) return;
              defaultComparison = value;
              vscode.postMessage({ type: 'setDefaultComparison', mode: value });
            },
            options: [
              { value: 'none', label: strings.noComparison },
              { value: 'current-edit', label: strings.currentEdits },
              { value: 'recent-save', label: strings.recentSave },
              { value: 'git-head', label: settingsText(language, 'Git 最新提交', 'Latest Git commit') }
            ] } },
        switchItem('restorePosition', 'opening', strings.resumeReadingPositionLabel, () => restoreReadingPositionOnOpen, setRestoreReadingPositionOnOpen),
        switchItem('latexDelimiters', 'math', strings.latexMathDelimiters, () => latexDelimiters, setLatexDelimiters, strings.latexMathDelimitersDescription),
        ...checkSettings(language, markdownlint, async change => {
          const saved = await markdownlint.configure(change);
          settingsWindow?.checkPreferenceSaved(saved);
        }, () => getSettingsWindow().openRules())
      ];
    }
  });
}
moreSettingsButton.addEventListener('click', () => { setMoreToolsVisible(false); getSettingsWindow().open(); });
preferencesLabel.textContent = activeUiStrings.allSettings + '…';

const withMessageErrorBoundary = (context: string, action: () => void): void => {
  try {
    action();
  } catch (error) {
    console.error(`[MEO webview] ${context}`, error);
  }
};

connectOpeningDocument(documentSessionAdapter.stageOpeningText);

function receiveHostMessage(input: unknown): void {
  const rawMessage = resolveOpeningText(input);
  if (!rawMessage || typeof rawMessage !== 'object') {
    return;
  }

  const message = decodeHostToWebviewMessage(rawMessage);
  if (message?.type === 'snapshotResult') {
    snapshotRequests.accept(message.requestId, message.result);
    return;
  }
  if (message?.type === 'documentVersionsResult') { versionHistory.accept(message); return; }
  if (message?.type === 'gitHistoryResult') {
    if (versionHistory.isOpen()) versionHistory.accept(message);
    else changesReviewControl.acceptGitHistory(message);
    return;
  }
  // These notifications update independent surfaces, or carry no new
  // editor inputs. All other messages conservatively invalidate preparation.
  if (message && invalidateOpeningMount) {
    switch (message.type) {
      case 'previewRenderResult': case 'hostWindowFocusChanged': case 'documentSaveStateChanged':
      case 'webviewVisibilityResult': case 'sidebarOutlineSubscription': case 'extensionFeaturesChanged':
        break;
      case 'imageIntrinsicSizes':
        if (message.entries.length) invalidateOpeningMount();
        break;
      case 'documentViewsChanged':
        if (message.views.some(view => view.codeBlockLanguages?.length) || documentBlocks.getDescriptors().length) invalidateOpeningMount();
        break;
      case 'gitBaselineChanged':
        if (gitChangesGutterVisible) invalidateOpeningMount();
        break;
      default: invalidateOpeningMount();
    }
  }
  if (message?.type === 'requestSourceSelection') {
    const selection = sourceSelectionMenuSelection?.requestId === message.requestId ? sourceSelectionMenuSelection : undefined;
    if (selection) {
      sourceSelectionMenuSelection = undefined;
      delete editorHost.dataset.vscodeContext;
    }
    const reply = () => vscode.postMessage({ type: 'sourceSelectionResult', requestId: message.requestId, selection: selection?.selection ?? null });
    if (selection) void documentSessionAdapter.whenIdle().then(reply);
    else reply();
    return;
  }
  if (message?.type === 'workspaceDocumentsResult' || message?.type === 'workspaceDocumentsChanged') { workspaceDocumentsTransport.accept(message); return; }
  if (message?.type === 'documentOperationRequest') { documentOperationResponder.accept(message); return; }
  if (message?.type === 'documentViewsChanged') {
    documentViews?.setViews(message.views); documentBlocks.setViews(message.views);
    requestToolbarOverflow();
    editor?.refreshDocumentBlocks(); return;
  }
  if (!message) {
    return;
  }

  queueMicrotask(() => { if (settingsWindow?.isOpen()) settingsWindow.present(); });
  if (message.type === 'webviewVisibilityResult') { readingLayout.accept(message); return; }
  if (message.type === 'webviewVisibilityChanged') {
    documentStatistics.setVisible(message.visible);
    readingLayout.refresh();
    return;
  }
  if (message.type === 'editorWhitespaceChanged') { applyWhitespace(message.value); return; }
  if (message.type === 'editorLineHeightChanged') { applyEditorLineHeight(message.value); return; }
  if (message.type === 'uiLanguageChanged') { acceptUiLanguageSettings(message); return; }
  if (message.type === 'editorMouseWheelZoomChanged') { editorFontWheel.flush(); editorMouseWheelZoom = message.enabled; editorFontWheel.refresh(); return; }
  if (message.type === 'scrollBeyondLastLineChanged') {
    scrollBeyondLastLine = message.enabled;
    editor?.setScrollBeyondLastLine(scrollBeyondLastLine);
    historyReading?.preview?.setScrollBeyondLastLine(scrollBeyondLastLine);
    previewController.setScrollBeyondLastLine(scrollBeyondLastLine);
    return;
  }
  if (message.type === 'uiColorsResult') { uiColorsTransport.accept(message); return; }
  if (message.type === 'uiColorsChanged') { uiColors = message.colors; refreshUiColors(); return; }
  if (message.type === 'openPreviewPresetSettings') { setMoreToolsVisible(false); getSettingsWindow().open('presets'); return; }
  if (message.type === 'documentContentResult') { documentContentTransport.accept(message); blockContentTransport.accept(message); return; }
  if (message.type === 'previewFontsResult') { previewFontsTransport.accept(message); return; }
  if (message.type === 'extensionFeaturesChanged' || message.type === 'extensionFeaturesResult') { extensionFeatureSettings.accept(message); return; }
  if (message.type === 'previewPresetResult') { previewPresetTransport.accept(message); return; }
  if (message.type === 'imageLocationResult') { imageStorageTransport.accept(message); return; }
  if (message.type === 'imageStorageChanged') { if (settingsWindow?.isOpen()) void imageLocationSettings.refresh(); return; }
  if (message.type === 'updatedEditingPreferences') { editingPreferencesTransport.accept(message); return; }
  if (message.type === 'editingPreferencesChanged') { acceptEditingPreferences(message.preferences, message.revision); return; }
  if (message.type === 'editorServiceResult') { editorServicesTransport.accept(message); return; }
  if (message.type === 'developmentStylesChanged') {
    let style = document.getElementById('meo-development-styles');
    if (!(style instanceof HTMLStyleElement)) {
      style = document.createElement('style');
      style.id = 'meo-development-styles';
      document.head.append(style);
    }
    style.textContent = message.css;
    return;
  }

  if (message.type === 'documentSaveStateChanged') {
    if (!message.isDirty && editor && tableLayouts.active) tableLayouts.checkpoint(getCurrentEditorText());
    refreshSaveButton(message.isDirty);
    return;
  }
  if (message.type === 'imageIntrinsicSizes') {
    if (message.documentId === currentDocumentUri) acceptImageIntrinsicSizes(message.entries);
    return;
  }
  if (message.type === 'init') {
    if (message.pageId !== webviewPageId) return;
    // Host retries must not reset a mode change or an in-flight Preview render.
    if (initReceived) return;
    initReceived = true;
    documentCheck.setPreferredGroup(message.documentCheckGroup);
    performance.mark('meo.open.init');
    acknowledgeReadyHandshake();
    const restoredPresetState = (vscode.getState() as WebviewUiState | undefined)?.previewPresetState;
    const restoredPreferences = decodeStoredPreviewPresetPreferences(restoredPresetState?.preferences)?.preferences ?? {};
    withMessageErrorBoundary('init handler', () => {
      const preference = editorModeApplication.getState();
      const openingMode = preference.hasLocalPreference ? preference.mode : message.mode;
      // Start evaluating the preloaded module while the initial state and
      // diagram are prepared. Mount still owns failures and cancellation.
      if (openingMode !== 'preview') warmEditorBundle();
      tableLayouts.start(message.tableLayoutState, (state, clear) => vscode.postMessage({
        type: 'tableLayoutsChanged', pageId: webviewPageId, state, clear
      }));
      if (message.headingFoldRestore) {
        let sequence = 0;
        headingFolds.start(message.headingFoldRestore, keys => vscode.postMessage({
          type: 'headingFoldsChanged', pageId: webviewPageId, sequence: ++sequence, keys
        }));
      }
      const openingAtTop = !message.saveAsViewState && !message.readingPositionRestore && !headingFolds.restoring;
      openingPreviewAtTop = openingMode === 'preview' && openingAtTop;
      if (openingMode !== 'source') preloadOpeningFlowchart(message.text);
      // Overlap cold grammar resources with editor construction. A positive
      // fence hint starts only the worker, not a parse or a palette change.
      if ((openingMode === 'preview' && message.previewSourceColoring || openingMode === 'live')
        && /(?:`{3}|~{3})[ \t]*[\w+-]+/.test(message.text.slice(0, 32_768))) prepareShikiCodeHighlighting();
      prepareOpeningMarkdown(document.body.dataset.meoMarkdownWorkerSrc, message.text, message.latexDelimiters === true,
        'utf16le' in rawMessage && rawMessage.utf16le instanceof ArrayBuffer
          ? { bytes: rawMessage.utf16le, encoding: 'utf-16le' }
          : 'utf8' in rawMessage && rawMessage.utf8 instanceof ArrayBuffer
            ? { bytes: rawMessage.utf8, encoding: 'utf-8', repeat: 'repeat' in rawMessage ? rawMessage.repeat : undefined }
            : undefined, openingMode);
      uiColors = message.uiColors;
      themeAdapter.start({
        vscodeTheme: message.vscodeTheme,
        appearance: message.editorAppearance
      });
      failureNotice.clearFailureNotice();
      documentSessionAdapter.start(message);
      // Preview preload captures language and font settings synchronously.
      // Initialize them before its single accepted presentation is reusable.
      handleInit(message);
      if (openingMode === 'live' && openingAtTop) {
        openingDiagram = prepareLeadingLiveDiagram(message.text, mermaidDiagramRenderPool);
      }
      openingPreview = message.openingPreview;
      previewAdapter.start({
        text: message.text,
        customPreviewPresets: message.customPreviewPresets,
        previewPresetDiagnostics: message.previewPresetDiagnostics,
        disabledPreviewPresets: message.disabledPreviewPresets,
        appearance: message.previewAppearance,
        fontFamily: message.previewFontFamily,
        codeFontFamily: message.previewCodeFontFamily,
        sourceColoring: message.previewSourceColoring,
        showComments: message.previewShowComments,
        presetState: { preset: message.previewPreset ?? (isPreviewPresetId(restoredPresetState?.preset) ? restoredPresetState.preset : 'default'), preferences: { ...restoredPreferences, ...message.previewPresetPreferences } },
        active: false
      });
      // Migrate a pre-existing document selection before Host-level memory existed.
      if (message.previewPreset === undefined && restoredPresetState) {
        vscode.postMessage({ type: 'setPreviewPreset', preset: previewController.getPresetState().preset });
      }
      // Host entries win over old caches. Migrate only missing presets; the Host
      // checks again atomically so two documents cannot migrate over newer choices.
      if (restoredPresetState) {
        for (const [preset, preference] of Object.entries(previewController.getPresetState().preferences)) {
          if (preset !== 'default' && preference && message.previewPresetPreferences?.[preset as PreviewPresetId] === undefined && previewPresets.some(item => item.id === preset) && isPreviewPresetEnabled(preset as PreviewPresetId)) {
            const initialPreference = { sourceColoring: message.previewSourceColoring, showComments: message.previewShowComments, ...preference };
            vscode.postMessage({ type: 'setPreviewPresetPreference', preset: preset as PreviewPresetId, preference: initialPreference, initialPreference, onlyIfMissing: true });
          }
        }
      }

      // Start cold Source work while the editor module is loading. The mounted
      // view joins only an identical language, palette and normalized revision.
      let releaseOpeningSource: (() => void) | undefined;
      if (openingMode === 'source' && !documentWorkLimits(message.text).lightweightSourceSyntax) {
        releaseOpeningSource = activateShikiCodeHighlighting('source');
        requestShikiTokens(latexDelimiters ? latexMarkdownSyntaxLanguage : 'markdown',
          normalizeDocumentText(message.text), 'source', () => initialEditorPresentationPending && !editor);
      }
      void editorModeRuntime.dispatch({
        type: 'initialize', hostMode: message.mode,
        // Preview needs text/history ownership, not an invisible rich surface.
        // Keep the remembered editable mode independently of this carrier.
        backgroundMode: 'source'
      })
        .then(async () => {
          const initialState = editorModeApplication.getState();
          if (initialState.mode === 'live' && editor) {
            const preparingEditor = editor;
            // A restored location needs the full layout. At the top, an
            // independent opening section may already cover the visible text.
            const visible = openingAtTop
              && preparingEditor.presentOpeningLiveSection();
            const preparation = preparingEditor.prepareLiveSyntax(() => editor === preparingEditor
              && editorModeApplication.getState().lifecycle === 'ready'
              && editorModeApplication.getState().intentId === initialState.intentId)
              .then((ready: boolean) => { if (ready) performance.mark('meo.open.complete'); });
            if (visible) {
              performance.mark('meo.open.visible');
              void preparation.catch((error: unknown) => logWebviewRenderError('editorMode.livePreparation', error));
            } else await preparation;
            // A Host command can supersede initialization while the toolbar is
            // still covered. Reveal its actual surface after its mode effects.
            if (editorModeApplication.getState().intentId !== initialState.intentId) {
              await editorModeRuntime.whenIdle();
            }
          }
          const initializedMode = editorModeApplication.getState().mode;
          const initialPresentationIntent = editorModeApplication.getState().intentId;
          if (headingFolds.restoring && initializedMode !== 'preview' && editor) {
            const target = editor;
            await target.restoreHeadingFolds(() => editor === target
              && editorModeApplication.getState().intentId === initialPresentationIntent);
          }
          if (message.saveAsViewState && editor) {
            const { anchor, head } = message.saveAsViewState.selection;
            editor.revealSelection(Math.min(anchor, message.text.length), Math.min(head, message.text.length), {
              focusEditor: false, align: 'none'
            });
          }
          readingPositionLifecycle?.surfaceReady();
          if (initializedMode !== 'preview') {
            await editor?.whenVisiblePresentationReady(LIVE_PRESENTATION_REVEAL_WAIT_MS, {
              atTop: openingAtTop
            });
          }
          initialEditorPresentationPending = false;
          const initialPresentationCurrent = editorModeApplication.getState().intentId === initialPresentationIntent;
          if (initialPresentationCurrent) finishEditorLoading();
          if (initialPresentationCurrent && (initializedMode !== 'preview' || previewPaintReady)) revealInitialShell();
          failureNotice.updateEditorNotice();
        })
        .catch((error) => {
          logWebviewRenderError('editorMode.initialReveal', error);
          initialEditorPresentationPending = false;
          finishEditorLoading();
          revealInitialShell();
        }).finally(() => {
          releaseOpeningSource?.();
          cancelOpeningMarkdown();
        });
    });
    return;
  }

  if (message.type === 'documentCopyResult') {
    documentCopyTransport.accept(message);
    return;
  }
  if (message.type === 'documentSaveAsResult') {
    documentSaveAsTransport.accept(message);
    return;
  }
  if (themeAdapter.accept(message)) {
    return;
  }


  if (message.type === 'revealSelection') {
    applyRevealSelectionFromHost(message);
    return;
  }

  if (message.type === 'revealDocumentFragment') {
    applyRevealDocumentFragmentFromHost(message.href);
    return;
  }

  if (message.type === 'focusEditor') {
    focusEditorFromHost();
    return;
  }
  if (message.type === 'hostWindowFocusChanged') {
    editorFocusController.setHostWindowFocused(message.focused);
    return;
  }

  if (message.type === 'externalFileStatusChanged') {
    if (message.status === 'current') {
      failureNotice.clearPersistentNotice();
    } else {
      failureNotice.setPersistentNotice(
        () => message.status === 'deleted-while-dirty'
          ? {
              title: activeUiStrings.noticeExternalFileDeletedTitle,
              message: activeUiStrings.externalFileDeletedNotice,
              actions: [saveCopyAction()]
            }
          : message.status === 'unreadable-while-dirty'
            ? {
                title: activeUiStrings.noticeExternalFileUnreadableTitle,
                message: activeUiStrings.externalFileUnreadableNotice,
                actions: [saveCopyAction()]
              }
            : {
                title: activeUiStrings.noticeExternalFileModifiedTitle,
                message: activeUiStrings.externalFileModifiedNotice,
                actions: [saveCopyAction()]
              },
        'warning',
        message.status === 'deleted-while-dirty'
          ? editorNoticeIssue.externalFileDeleted
          : message.status === 'unreadable-while-dirty'
            ? editorNoticeIssue.externalFileUnreadable
            : editorNoticeIssue.externalFileModified
      );
    }
    return;
  }

  if (message.type === 'toggleMode') {
    if (versionHistory.isOpen()) { historyReading?.action('mode')?.(); return; }
    void editorModeRuntime.dispatch({ type: 'toggleMode', source: 'host-command' });
    return;
  }

  historyReading?.accept(message);
  if (previewAdapter.accept(message)) {
    return;
  }

  if (documentSessionAdapter.accept(message)) {
    return;
  }

  if (documentSaveFlushAdapter.accept(message)) {
    return;
  }


  if (message.type === 'gitChangesGutterChanged') {
    setGitChangesGutterVisible(message.enabled, { post: false });
    return;
  }

  if (message.type === 'gitDiffLineHighlightsChanged') {
    gitDiffLineHighlightsEnabled = message.enabled;
    syncGitDiffLineHighlights();
    return;
  }

  if (message.type === 'diffBaselineModeChanged') {
    setDiffBaselineMode(message.mode, { post: false });
    return;
  }

  if (message.type === 'fixedBaselineChanged') {
    setFixedBaselineState(message.pinned === true, message.active === true, message.updatedAt);
    return;
  }

  if (message.type === 'contentMaxWidthChanged') {
    setContentMaxWidthEnabled(message.enabled, { post: false, width: message.width });
    return;
  }

  if (message.type === 'latexDelimitersChanged') {
    setLatexDelimiters(message.enabled, { post: false });
    return;
  }
  if (message.type === 'tableLayoutOptionsChanged') {
    tableLayouts.receiveOptions(message.remember, message.clear);
    return;
  }
  if (message.type === 'tableStickyHeaderChanged') {
    setTableStickyHeaderEnabled(message.enabled, { post: false });
    return;
  }

  if (message.type === 'boldHeadingsChanged') {
    setBoldHeadingsEnabled(message.enabled, { post: false });
    return;
  }

  if (message.type === 'defaultComparisonChanged') {
    defaultComparison = message.mode;
    if (settingsWindow?.isOpen()) settingsWindow.present();
    return;
  }

  if (message.type === 'restoreReadingPositionOnOpenChanged') {
    setRestoreReadingPositionOnOpen(message.enabled, { post: false });
    return;
  }

  if (message.type === 'findOptionsChanged') {
    if (message.findOptions && typeof message.findOptions === 'object') {
      findPanelController.setSearchOptions(message.findOptions);
      findPanelController.updateFindStatusSummary();
    }
    return;
  }

  if (message.type === 'outlineVisibilityChanged') {
    setOutlineVisible(message.visible, { post: false });
    return;
  }

  if (message.type === 'sidebarOutlineSubscription') {
    sidebarOutline?.setEnabled(message.enabled);
    return;
  }

  if (message.type === 'revealOutlineHeading') {
    readingPositionLifecycle?.explicitNavigation();
    sidebarOutline?.reveal(message.key, message.snapshot);
    return;
  }

  if (message.type === 'gitBaselineChanged') {
    gitClient.handleMessage(message, { editor: gitChangesGutterVisible ? editor : undefined });
    if (message.payload.mode === 'git-head' && gitClient.baseline === message.payload) {
      gitBaselineState = message.payload;
    }
    presentChangesReview();
    return;
  }

  if (message.type === 'documentCheckGroupChanged') {
    documentCheck.setPreferredGroup(message.group);
    return;
  }
  if (message.type === 'markdownlintChanged') {
    markdownlint.accept(message);
    ruleSettings.refresh();
    const hideCheck = markdownlint.mode === 'off' && !markdownlint.preferences.writing;
    if (checkButton.hidden !== hideCheck) {
      checkButton.hidden = hideCheck;
      syncToolbarOverflow();
    }
    if (message.reason === 'settings') {
      documentCheck.setWriting(message.writing);
      documentCheck.presentSettings();
      if (settingsWindow?.isOpen()) settingsWindow.present();
    }
    return;
  }
  if (message.type === 'diagnosticsChanged') {
    applyDiagnosticsFromHost(message.diagnostics);
    return;
  }

  if (message.type === 'outlinePositionChanged') {
    outlineController.setPosition(message.position);
    return;
  }

  if (message.type === 'resolvedImageSrc') {
    settleImageSrcRequest(message);
    return;
  }
  if (message.type === 'resolvedHtmlStyles') {
    acceptHtmlStyles(message);
    return;
  }
  if (message.type === 'htmlStylesChanged') {
    window.dispatchEvent(new Event('meo-html-styles-changed'));
    return;
  }

  if (message.type === 'wikiCandidatesChanged') {
    editor?.refreshInputSuggestions();
    return;
  }
  if (message.type === 'localLinkResourcesChanged') {
    if (editor) invalidateLocalLinkStatuses(editor.getText());
    return;
  }
  if (message.type === 'wikiResourcesChanged') {
    if (!editor) return;
    editor.refreshInputSuggestions();
    requestWikiLinkStatuses(editor.getText());
    refreshWikiImagePresentations();
    editor.refreshDecorations();
    previewAdapter.invalidateResources(editor.getText());
    return;
  }

  if (message.type === 'resolvedWikiLinks') {
    // The request owner refreshes once, after accepting changed status data.
    handleResolvedWikiLinks(message);
    return;
  }

  if (message.type === 'resolvedLocalLinks') {
    handleResolvedLocalLinks(message);
    return;
  }

  if (message.type === 'savedImagePath') {
    handleSavedImagePath(message);
    return;
  }

  if (blockExportAdapter.accept(message)) return;
  if (exportAdapter.accept(message)) {
    return;
  }
}

window.addEventListener('keydown', (event) => {
  if (versionHistory.isOpen()) return;
  // Pointer-opened toolbar panels leave focus in the editor. Dismiss the
  // panel before a cell or block handles Escape as a request to stop editing.
  // Keys inside the toolbar still belong to its nested menus and inputs.
  if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229
    && (!moreToolsPanel.hidden || !toolbarOverflowSection.hidden) && previewOptionsPanel.hidden
    && event.target instanceof Node && editorHost.contains(event.target)) {
    event.preventDefault();
    event.stopPropagation();
    if (!moreToolsPanel.hidden) setMoreToolsVisible(false);
    else setToolbarOverflowVisible(false);
    return;
  }
  // Preview has already offered these forwarded keys to global MEO commands.
  // Replaying them here could reach the Source editor behind a side Preview.
  if (event.target instanceof HTMLIFrameElement && event.target.classList.contains('preview-frame')) return;
  handleEditorShortcut(event, shortcutHandlerContext);
}, { capture: true });

for (const type of ['blur', 'focusout', 'pointerdown', 'compositionstart']) {
  window.addEventListener(type, customShortcutMatcher.cancel, { capture: true });
}

const insertTransferredImage = async (event: ClipboardEvent | DragEvent) => {
  if (!editor || getActiveEditorMode() === 'preview' || !(event.target instanceof Node) || !editor.view.dom.contains(event.target)) {
    return;
  }

  const stateAtPaste = editor.view.state;
  const drop = 'dataTransfer' in event;
  if (drop && (!(event.target instanceof Element) || !event.target.closest('.cm-content') || event.target.closest('textarea, input, .meo-md-html-table-wrap'))) return;
  if (drop && !Array.from(event.dataTransfer?.files ?? []).some(file => file.type.startsWith('image/'))) return;
  failureNotice.clearFailureNotice(editorNoticeIssue.imagePaste);
  const position = drop ? editor.view.posAtCoords({ x: event.clientX, y: event.clientY }) : stateAtPaste.selection.main.head;
  if (position == null) return;
  const lineAtPaste = stateAtPaste.doc.lineAt(position);
  const lineNumberAtPaste = lineAtPaste.number;
  const lineOffsetAtPaste = position - lineAtPaste.from;

  await handleImagePaste(event, editor, {
    lineNumber: lineNumberAtPaste,
    lineOffset: lineOffsetAtPaste,
    onReferenceUnavailable: () => failureNotice.setFailureNotice(() => ({
      title: settingsText(activeUiLanguage, '无法获取原图路径', 'Original image path unavailable'),
      message: settingsText(activeUiLanguage, '松开 Shift 再拖入，可复制到图片保存目录。', 'Drop again without Shift to copy to your image folder.')
    }), 'warning', editorNoticeIssue.imagePaste),
    onError: (message, retry) => failureNotice.setFailureNotice(
      () => ({
        title: activeUiStrings.noticePasteImageFailedTitle,
        message: activeUiStrings.pasteImageFailure(message),
        actions: [{
          id: 'retry-image-paste',
          label: activeUiStrings.retryImagePaste,
          emphasis: 'primary',
          run: async () => {
            if (!await retry()) throw new Error(activeUiStrings.retryImagePasteFailed);
            failureNotice.clearFailureNotice(editorNoticeIssue.imagePaste);
          }
        }]
      }),
      'warning', editorNoticeIssue.imagePaste
    )
  });
};
window.addEventListener('paste', insertTransferredImage);
window.addEventListener('dragover', event => {
  if (getActiveEditorMode() === 'preview' || !editor || !(event.target instanceof Node) || !editor.view.contentDOM.contains(event.target)) return;
  const data = event.dataTransfer;
  if (data && Array.from(data.items).some(item => item.kind === 'file' && item.type.startsWith('image/'))) {
    event.preventDefault(); data.dropEffect = event.shiftKey ? 'link' : 'copy';
  }
}, true);
window.addEventListener('drop', insertTransferredImage, true);

window.addEventListener('blur', () => {
  commitEditorTransientEdits();
});

window.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (pendingEditorSurfaceRecoveryRaf !== null) {
      window.cancelAnimationFrame(pendingEditorSurfaceRecoveryRaf);
      pendingEditorSurfaceRecoveryRaf = null;
    }
    commitEditorTransientEdits();
    return;
  }
  scheduleEditorSurfaceRecovery();
});

window.addEventListener('focus', () => {
  readingLayout.refresh();
  scheduleEditorSurfaceRecovery();
});

let webviewSessionTerminationHandled = false;
const terminateWebviewSession = () => {
  if (webviewSessionTerminationHandled) return;
  webviewSessionTerminationHandled = true;
  cancelOpeningMarkdown();
  // Accept confirmed native input while the document/recovery owners are
  // still alive. Session disposal performs its final synchronous handoff.
  commitEditorTransientEdits();
  workspaceDocumentsTransport.dispose();
  documentOperationResponder.dispose();
  documentViews?.dispose();
  documentBlocks.dispose();
  documentContentTransport.cancel();
  blockContentTransport.cancel();
  readingLayout.dispose();
  previewFontsTransport.dispose();
  editorFontWheel.dispose();
  settingsWindow?.dispose();
  contentMaxWidthControl.dispose();
  contentMaxWidthTooltip?.dispose();
  feedbackVersionPopover?.dispose();
  tooltipBinding.dispose();
  imageLocationSettings.dispose();
  imageStorageTransport.dispose();
  previewPresetSettings.dispose();
  previewPresetTransport.dispose();
  extensionFeatureSettings.dispose();
  editingPreferencesTransport.dispose();
  uiColorsTransport.dispose();
  attachmentOrganizer.cancel();
  document.removeEventListener(CODE_COPY_FAILED_EVENT, reportCopyFailure);
  editorToast.dispose();
  ruleSettings.dispose();
  markdownlint.dispose();
  editorServicesTransport.dispose();
  documentStatistics.dispose();
  sidebarOutline?.dispose();
  clearReadyRetryTimers();
  cancelPendingWikiStatusRefresh();
  cancelPendingLocalLinkStatusRefresh();
  documentSessionAdapter.dispose();
  documentSaveFlushAdapter.dispose();
  snapshotRequests.cancelAll(activeUiStrings.historyUnavailable);
  documentCopyTransport.dispose();
  documentSaveAsTransport.dispose();
  previewAdapter.dispose();
  exportAdapter.dispose();
  blockExportAdapter.dispose();
  documentCheck.dispose();
  quickActions.dispose();
  editorFocusController.dispose();
  versionHistory.destroy();
  changesReviewControl.destroy();
  if (pendingEditorSurfaceRecoveryRaf !== null) {
    window.cancelAnimationFrame(pendingEditorSurfaceRecoveryRaf);
    pendingEditorSurfaceRecoveryRaf = null;
  }
  editorModeRuntime.dispose();
  mermaidDiagramPresentationFactory.dispose();
  mermaidDiagramRenderPool.dispose();
};

window.addEventListener('beforeunload', terminateWebviewSession);
window.addEventListener('pagehide', (event) => {
  // A persisted page remains recoverable through bfcache. VS Code tears down
  // a removed webview iframe with a non-persisted pagehide instead.
  if (!event.persisted) terminateWebviewSession();
});
// iframe removal in Chromium emits pagehide followed by unload, but retain the
// same idempotent owner as a final fallback for a terminal unload without it.
window.addEventListener('unload', terminateWebviewSession);

window.addEventListener('resize', () => {
  readingLayout.refresh();
  if (stopExportTracking) positionExportMenu();
  changesReviewControl.positionMenus();
  findPanelController.updateAnchor();
  if (editor) {
    editor.refreshSelectionOverlay();
    if (isSidePreviewVisible()) editor.linkedPreviewReady?.();
  }
});

const state = vscode.getState() as WebviewUiState | undefined;
if (state && (state.mode === 'live' || state.mode === 'source' || state.mode === 'preview')) {
  const restoredEditableMode = state.lastEditableMode === 'live' || state.lastEditableMode === 'source'
    ? state.lastEditableMode
    : state.mode === 'preview' ? 'live' : state.mode;
  void editorModeRuntime.dispatch({
    type: 'restoreLocal',
    mode: state.mode,
    lastEditableMode: restoredEditableMode
  });
}
if (typeof state?.contentMaxWidthEnabled === 'boolean') {
  setContentMaxWidthEnabled(state.contentMaxWidthEnabled, { post: false, persist: false,
    width: isEditorContentWidth(state.contentMaxWidth) ? state.contentMaxWidth : DEFAULT_EDITOR_CONTENT_WIDTH });
}
if (state?.outlineMode === 'floating' || state?.outlineMode === 'fixed') {
  outlineUiState.mode = state.outlineMode;
  outlineController.setMode(state.outlineMode);
}
if (typeof state?.outlineWidth === 'number') {
  outlineUiState.width = state.outlineWidth;
  outlineController.setWidth(state.outlineWidth);
}
outlineController.setPosition('right');
updateGitChangesGutterUI();

liveButton.addEventListener('click', () => {
  void editorModeRuntime.dispatch({
    type: 'requestMode', mode: 'live', source: 'user',
    restoreEditorFocus: editor?.hasFocus() === true
  });
});

sourceButton.addEventListener('click', () => {
  void editorModeRuntime.dispatch({
    type: 'requestMode', mode: 'source', source: 'user',
    restoreEditorFocus: editor?.hasFocus() === true
  });
});

sourcePreviewButton.addEventListener('click', () => {
  if (getActiveEditorMode() !== 'source' || !editor) return;
  documentViews?.close(false);
  const viewport = editor.captureViewportAnchorToken?.('editor', true) ?? null;
  sourcePreviewEnabled = !sourcePreviewEnabled;
  const { split } = presentPreviewSurface(false, { atomicSplit: sourcePreviewEnabled });
  editor.focus();
  if (viewport) {
    editor.restoreViewportAnchorToken?.(viewport, 'editor');
  }
  editor.refreshLayout?.();
  if (split) {
    (editor.view as typeof editor.view & { measure(flush?: boolean): void }).measure(false);
    markSourcePreviewEditorReady();
  }
});

sourcePreviewScrollSyncButton.addEventListener('click', () => {
  if (!isSidePreviewVisible() || !editor) return;
  sourcePreviewScrollSyncEnabled = !sourcePreviewScrollSyncEnabled;
  editor.setLinkedPreviewEnabled?.(
    sourcePreviewScrollSyncEnabled,
    sourcePreviewScrollSyncEnabled ? 'last-interaction' : undefined
  );
  presentSourcePreviewControls();
});

sourcePreviewScrollSyncButton.addEventListener('wheel', (event) => {
  if (!isSidePreviewVisible() || event.ctrlKey || event.deltaY === 0) return;
  event.preventDefault();
  editor?.markPreviewViewportInteraction?.();
  const deltaScale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
    ? 16
    : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
      ? previewController.host.clientHeight
      : 1;
  previewController.writeScrollTop(
    previewController.readScrollTop() + event.deltaY * deltaScale
  );
}, { passive: false });

previewButton.addEventListener('click', () => {
  void editorModeRuntime.dispatch({
    type: 'requestMode', mode: 'preview', source: 'user',
    restoreEditorFocus: editor?.hasFocus() === true
  });
});

const handleFormatAction = (action: string) => {
  if (!editor || getActiveEditorMode() === 'preview') return;
  editor.insertFormat(action);
  editor.focus();
};

bindFindPanelControls(findPanelController, postFindOptions);

selectionMenuElements.menu.addEventListener('pointerdown', (event) => {
  event.preventDefault();
});

selectionMenuElements.menu.addEventListener('click', (event) => {
  const button = (event.target as Element).closest('.selection-inline-button') as HTMLElement | null;
  if (!button) return;
  const { action } = button.dataset;
  if (!action) return;
  selectionMenuController.handleAction(action);
});

headingDropdown.addEventListener('click', (event) => {
  const option = (event.target as Element).closest('.heading-dropdown-option') as HTMLElement | null;
  if (!option || !editor || headingBtn.disabled) return;
  const level = parseInt(option.dataset.level ?? '', 10);
  insertMenu.close();
  editor.insertFormat('heading', level);
  editor.focus();
});

bulletListBtn.addEventListener('click', () => handleFormatAction('bulletList'));
numberedListBtn.addEventListener('click', () => handleFormatAction('numberedList'));
taskBtn.addEventListener('click', () => handleFormatAction('task'));
codeBlockBtn.addEventListener('click', () => handleFormatAction('codeBlock'));
quoteBtn.addEventListener('click', () => handleFormatAction('quote'));
hrBtn.addEventListener('click', () => handleFormatAction('hr'));
linkBtn.addEventListener('click', () => handleFormatAction('link'));
wikiLinkBtn.addEventListener('click', () => handleFormatAction('wikiLink'));
imageBtn.addEventListener('click', () => handleFormatAction('image'));
for (const { button, format, includeTableOfContents } of exportMenuItems) {
  button.addEventListener('click', () => {
    exportAdapter.requestExport(format, { includeTableOfContents });
    dismissExportMenu();
  });
}
outlineBtn.addEventListener('click', () => setOutlineVisible(!outlineController.isVisible()));
contentMaxWidthBtn.addEventListener('click', () => {
  setContentMaxWidthEnabled(!contentMaxWidthEnabled);
});
latexDelimitersBtn.addEventListener('click', () => {
  setLatexDelimiters(!latexDelimiters);
});
sourceLineNumbersBtn.addEventListener('click', () => {
  const nextMode = pendingSourceLineNumbers === 'off' ? previousVisibleSourceLineNumbers : 'off';
  if (nextMode !== 'off') previousVisibleSourceLineNumbers = nextMode;
  pendingSourceLineNumbers = nextMode;
  sourceLineNumbersBtn.classList.toggle('is-active', nextMode !== 'off');
  sourceLineNumbersBtn.setAttribute('aria-checked', nextMode !== 'off' ? 'true' : 'false');
  editor?.setSourceLineNumbers(nextMode);
  vscode.postMessage({ type: 'setSourceLineNumbers', mode: nextMode });
});
longCodeBlockFoldingBtn.addEventListener('click', () => {
  longCodeBlockFoldingEnabled = !longCodeBlockFoldingEnabled;
  longCodeBlockFoldingBtn.classList.toggle('is-active', longCodeBlockFoldingEnabled);
  longCodeBlockFoldingBtn.setAttribute('aria-checked', longCodeBlockFoldingEnabled ? 'true' : 'false');
  editor?.setLongCodeBlockFolding(longCodeBlockFoldingEnabled);
});
restoreReadingPositionBtn.addEventListener('click', () => {
  setRestoreReadingPositionOnOpen(!restoreReadingPositionOnOpen);
});

for (const eventName of ['wheel', 'pointerdown', 'keydown', 'touchstart']) {
  root.addEventListener(eventName, (event) => {
    if (event.isTrusted) {
      headingFolds.cancelRestore();
      readingPositionLifecycle?.userInteracted();
    }
  }, { capture: true, passive: true });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') readingPositionLifecycle?.flush();
});
window.addEventListener('pagehide', () => readingPositionLifecycle?.flush());

function getDocumentSurfacePalette(usePreview: boolean) {
  const editorStyles = getComputedStyle(editorHost);
  const content = editorHost.querySelector('.cm-content');
  const foreground = content ? getComputedStyle(content).color : getComputedStyle(document.body).color;
  if (!usePreview) return { background: editorStyles.backgroundColor, foreground };
  const previewStyles = getComputedStyle(previewController.host);
  return { background: previewStyles.getPropertyValue('--meo-preview-background').trim() || editorStyles.backgroundColor,
    foreground: previewStyles.getPropertyValue('--meo-preview-foreground').trim() || foreground };
}
documentViews = mountDocumentViews({
      openWorkspace: viewId => workspaceDocumentsTransport.open(viewId),
      renderContent: text => documentContentTransport.render(text),
      cancelContent: () => documentContentTransport.cancel(),
      root, editorSurface: editorWrapper, contentSurface: editorSurface,
      entryContainer: rightGroup,
      getPalette: () => getDocumentSurfacePalette(getActiveEditorMode() === 'preview'),
      disableSidePreview() {
        if (!sourcePreviewEnabled) return;
        const anchor = editor?.captureViewportAnchorToken?.('editor');
        sourcePreviewEnabled = false;
        presentPreviewSurface(getActiveEditorMode() === 'preview');
        editor?.refreshLayout?.();
        if (anchor) editor?.restoreViewportAnchorToken?.(anchor, 'editor');
      },
      getText: getCurrentEditorText,
      getReadingLine: () => getActiveEditorMode() === 'preview'
        ? previewController.getTopVisiblePosition()?.topLine ?? 1
        : editor?.getTopVisibleLine() ?? 1,
      getLanguage: () => activeUiLanguage,
      async revealLine(line) {
        if (getActiveEditorMode() !== 'preview') { editor?.scrollToLine(line, 'upper'); return; }
        clearTimeout(documentViewPreviewPositionTimer);
        const position = { line, text: getCurrentEditorText() };
        documentViewPreviewPosition = position;
        const isCurrent = () => documentViewPreviewPosition === position
          && getActiveEditorMode() === 'preview' && getCurrentEditorText() === position.text;
        // Share the side preview's source mapping, reveal and background marker.
        presentSourcePreviewPosition(false, true);
        try { await previewController.revealSourcePosition(line, isCurrent, 'upper'); }
        catch (error) { console.error('Document view navigation failed', error); }
        finally {
          if (documentViewPreviewPosition === position) {
            documentViewPreviewPositionTimer = setTimeout(() => {
              if (documentViewPreviewPosition !== position) return;
              documentViewPreviewPosition = null;
              presentSourcePreviewPosition();
            }, 1000);
          }
        }
      },
      preserveReading() {
        const owner = root.dataset.mode === 'preview' ? 'preview' : 'editor';
        const anchor = editor?.captureModeTransitionAnchorToken?.(owner);
        return () => {
          if (anchor) editor?.restoreViewportAnchorToken?.(anchor, owner);
        };
      }
});

// All consumers, including document views, must exist before draining early
// Host updates. Start retries only if the buffered init was missing or invalid.
connectHostMessages(receiveHostMessage);
scheduleReadyRetries();
scheduleEditorBundleWarmupAfterReady();

function refreshShortcutHints(): void {
  shortcutHints = effectiveShortcuts(editingPreferences.shortcuts, webviewShortcutPlatform, editingPreferences.customShortcuts);
  tooltipBinding.refreshShortcuts();
}
