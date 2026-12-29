import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import type { ChangesReviewUnavailableReason } from './changesReview';

export type { UiLanguage } from '../../../src/foundation/uiLanguage';

export type GitHeadDisplayStatus =
  | 'git-unavailable'
  | 'not-repo'
  | 'ignored'
  | 'untracked'
  | 'no-commits'
  | 'not-file'
  | 'too-large'
  | 'binary'
  | 'error';

export type UiStrings = Readonly<{
  auto: string;
  light: string;
  dark: string;
  previewTitle: string;
  previewPreset: string;
  previewPresetInfo: string;
  previewPresetManage: string;
  previewOnlyLight: string;
  previewOnlyDark: string;
  previewThemeSupport: string;
  previewCurrentTheme: string;
  previewControlEditable: string;
  previewControlFixed: string;
  previewControlStyles: string;
  previewControlUnsupported: string;
  previewUnsupportedOption: string;
  previewFixedFontFamily: string;
  previewFixedWidth: string;
  previewFixedAppearance: string;
  previewPresetError: string;
  previewFixedCodeColorsOn: string;
  previewFixedCodeColorsOff: string;
  previewFixedCommentsShow: string;
  previewFixedCommentsHide: string;
  previewWidth: string;
  previewWidthResponsive: string;
  previewWidthReference: string;
  previewAppearance: string;
  previewSourceColoring: string;
  latexMathDelimiters: string;
  latexMathDelimitersShort: string;
  latexMathDelimitersDescription: string;
  boldHeadings: string;
  boldHeadingsDescription: string;
  showComments: string;
  previewCommentsShow: string;
  previewCommentsHide: string;
  previewCodeColors: string;
  previewCodeColorsOn: string;
  previewCodeColorsOff: string;
  previewFontFamily: string;
  previewCodeFontFamily: string;
  previewFontSearch: string;
  previewFontClearSearch: string;
  previewFontEmpty: string;
  previewFontRefresh: string;
  previewFontReset: string;
  previewFontResetShort: string;
  previewFontRefreshShort: string;
  previewFontMissing: string;
  previewFontLoading: string;
  previewPresetFont: string;
  previewCodeTypographyFallback: string;
  previewFontPlaceholder: string;
  previewFontUnavailable: string;
  previewGenerating: string;
  previewFailed: string;
  previewTools: string;
  exportDocument: string;
  exportZipHint: string;
  exportHtmlHint: string;
  exportHtmlWithContentsHint: string;
  exportPdfHint: string;
  exportPdfWithContentsHint: string;
  exportDocxHint: string;
  exportDocxWithContentsHint: string;
  exportHtml: string;
  exportPdf: string;
  exportDocx: string;
  exportAsHtml: string;
  exportAsPdf: string;
  exportAsDocx: string;
  exportHtmlWithContents: string;
  exportPdfWithContents: string;
  exportDocxWithContents: string;
  exportZip: string;
  findAndReplace: string;
  more: string;
  moreTools: string;
  toolbarOverflow: string;
  supportHeading: string;
  feedbackPrompt: string;
  reportIssue: string;
  sponsorProject: string;
  sponsorAction: string;
  editorAppearance: string;
  editorFontSize: string;
  custom: string;
  decreaseFontSize: string;
  increaseFontSize: string;
  interfaceLanguage: string;
  showLineNumbers: string;
  foldLongCodeBlocks: string;
  foldLongCodeBlocksDescription: string;
  stickyTableHeader: string;
  findAndReplacePanel: string;
  find: string;
  replace: string;
  clearFind: string;
  clearReplace: string;
  wholeWord: string;
  regex: { label: string; pending: string; preview: string; invalid: string; limit: string; timeout: string; unavailable: string; replacement: string };
  caseSensitive: string;
  previousMatch: string;
  nextMatch: string;
  closeFind: string;
  replaceCurrentMatch: string;
  replaceAllMatches: string;
  reviewReplacements: string;
  closeReplacementReview: string;
  selectAllReplacements: string;
  cancelReplacementReview: string;
  replacementReviewNote: (replacement: string, regex: boolean) => string;
  replacementReviewSelection: (selected: number, total: number) => string;
  replacementReviewLine: (line: number) => string;
  replacementReviewStale: string;
  noMatches: string;
  enterText: string;
  replaced: string;
  findMatches: (count: number) => string;
  replacedCurrent: (current: number, total: number) => string;
  replacedRemaining: (count: number) => string;
  replacedMatches: (count: number) => string;
  documentOutline: string;
  outline: string;
  outlineCollapseTopTwo: string;
  outlineExpandAll: string;
  outlineSwitchFixed: string;
  outlineSwitchFloating: string;
  outlineSwitchLeft: string;
  outlineSwitchRight: string;
  outlineClose: string;
  outlineResize: string;
  outlineEmptyHeading: string;
  outlineExpand: string;
  outlineCollapse: string;
  outlineNoHeadings: string;
  outlineLoading: string;
  untitled: string;
  backToTop: string;
  editorToolbar: string;
  formatting: string;
  markdownMode: string;
  live: string;
  source: string;
  liveLoading: string;
  sourceLoading: string;
  split: string;
  preview: string;
  sidePreview: string;
  sidePreviewMore: string;
  exitSidePreview: string;
  showSidePreview: string;
  hideSidePreview: string;
  disableSynchronizedScrolling: string;
  enableSynchronizedScrolling: string;
  inlineMarkdownFormatting: string;
  bold: string;
  italic: string;
  lineover: string;
  highlight: string;
  inlineCode: string;
  kbd: string;
  underline: string;
  markTaskComplete: string;
  markTaskIncomplete: string;
  clearLinkUrl: string;
  jumpWithinDocument: string;
  openLink: string;
  linkDestination: (href: string) => string;
  missingWikiLink: string;
  missingLocalLink: string;
  expandDetails: string;
  collapseDetails: string;
  jumpToFootnote: (number: number) => string;
  jumpToFootnoteReference: (number: number) => string;
  indentedCodeBlockLabel: string;
  moreBlockActions: string;
  copyMarkdown: string;
  exportSvg: string;
  exportSvgFailed: string;
  replaceImage: string;
  replaceImageFailed: string;
  copyImageAddress: string;
  copyAbsolutePath: string;
  copyCode: string;
  copyImage: string;
  copyingImage: string;
  copiedImage: string;
  copyImageFailed: string;
  copied: string;
  copy: string;
  pasteOptions: string;
  pasteKeepFormatting: string;
  pasteKeepText: string;
  pasteKeepTargets: string;
  pasteFromFolder: string;
  selectAllCode: string;
  all: string;
  codeLines: (count: number) => string;
  showMoreCode: (count: number) => string;
  showMoreLines: (count: number) => string;
  showLessCode: string;
  blockReadingArea: string;
  showLess: string;
  mermaidBlockControls: (line: number) => string;
  mermaidEditor: (line: number) => string;
  editMermaidSplit: string;
  showMermaidSource: string;
  showMermaidPreview: string;
  formulaBlockControls: (line: number) => string;
  formulaEditor: (line: number) => string;
  editFormulaSplit: string;
  showFormulaSource: string;
  showFormulaPreview: string;
  loading: string;
  zoomIn: string;
  zoomOut: string;
  resetZoom: string;
  morePreviewControls: string;
  fullscreen: string;
  exitFullscreen: string;
  mermaidError: (message: string) => string;
  editMermaidSource: string;
  hideMermaidSource: string;
  mermaidSideBySide: string;
  mermaidStacked: string;
  mermaidSideBySideAction: string;
  mermaidStackedAction: string;
  mermaidCurrentPreview: string;
  mermaidResizePreview: string;
  mermaidNarrowLayout: string;
  openWithSystemApp: string;
  fullscreenImage: string;
  previousImage: string;
  nextImage: string;
  locateImage: string;
  imageLoadFailed: string;
  refreshImage: string;
  refreshAllImages: string;
  openImageInBrowser: string;
  refreshImageFailed: string;
  colorLabel: (value: string) => string;
  adjustColor: (value: string) => string;
  colorControls: (value: string) => string;
  hexColorValue: string;
  hue: string;
  saturation: string;
  brightness: string;
  opacity: string;
  closeColorControls: string;
  cancelColorAdjustment: string;
  applyColorAdjustment: string;
  unsupportedHtmlSource: string;
  htmlFilteredContent: (items: string[]) => string;
  htmlUnsupportedTag: (name: string) => string;
  htmlUnsupportedAttribute: (name: string) => string;
  htmlUnsupportedStyle: (name: string) => string;
  htmlInvalidValue: (name: string) => string;
  htmlBlockedUrl: (name: string) => string;
  formatBlock: string;
  formattingMath: string;
  formattedMath: string;
  mathFormatUnchanged: string;
  mathFormattedProtected: string;
  mathFormatBoundary: string;
  mathFormatUnsafe: string;
  mathFormatUnsupported: string;
  mathFormatInvalid: string;
  mathFormatUnavailable: string;
  formattingHtml: string;
  formattedHtml: string;
  htmlFormatUnchanged: string;
  htmlFormattedProtected: string;
  htmlFormatBoundary: string;
  htmlFormatUnsafe: string;
  htmlFormatInvalid: string;
  htmlFormatChanged: string;
  htmlFormatUnavailable: string;
  acceptCurrent: string;
  acceptIncoming: string;
  acceptBoth: string;
  currentVersion: (label: string) => string;
  incomingVersion: (label: string) => string;
  alertLabel: (type: string) => string;
  tableActions: string;
  manageTableWidths: string;
  tableWidthsHint: string;
  githubTableWidthsHint: string;
  returnToTableHeader: string;
  tableInsert: string;
  tableMove: string;
  tableDelete: string;
  deleteTable: string;
  sortTableAscending: string;
  sortTableDescending: string;
  tableBack: string;
  tableAlign: string;
  insertRowAbove: string;
  insertRowBelow: string;
  moveRowUp: string;
  moveRowDown: string;
  deleteRow: string;
  insertColumnLeft: string;
  insertColumnRight: string;
  moveColumnLeft: string;
  moveColumnRight: string;
  deleteColumn: string;
  alignColumnLeft: string;
  alignColumnCenter: string;
  alignColumnRight: string;
  insertRowAboveShort: string;
  insertRowBelowShort: string;
  insertColumnLeftShort: string;
  insertColumnRightShort: string;
  moveRowUpShort: string;
  moveRowDownShort: string;
  moveColumnLeftShort: string;
  moveColumnRightShort: string;
  deleteRowShort: string;
  deleteColumnShort: string;
  alignColumnLeftShort: string;
  alignColumnCenterShort: string;
  alignColumnRightShort: string;
  heading: string;
  headingLevels: string;
  headingLevel: (level: number) => string;
  bulletList: string;
  numberedList: string;
  task: string;
  showOutline: string;
  hideOutline: string;
  codeBlock: string;
  quote: string;
  horizontalRule: string;
  link: string;
  wikiLink: string;
  image: string;
  table: string;
  goToLine: string;
  lineNumber: string;
  alignSourceToPreview: string;
  alignPreviewToSource: string;
  save: string;
  saveDocument: string;
  saveUnsavedChanges: string;
  saveAs: string;
  saveAsFailed: string;
  retrySaveAs: string;
  saveAsResultUnknown: string;
  saveAsResultUnknownMessage: string;
  historyFailed: string;
  historyFailedMessage: string;
  undo: string;
  redo: string;
  reloadDiskVersion: string;
  reloadDiskVersionDoubleClick: string;
  constrainContentWidth: string;
  constrainWidth: string;
  constrainWidthHint: string;
  contentMaxWidthLabel: string;
  contentMaxWidthDescription: string;
  contentMaxWidthRange: string;
  disableConstrainedWidth: string;
  resumeFromLastPosition: string;
  resumeReadingPositionLabel: string;
  currentEdits: string;
  recentSave: string;
  versionHistory: string;
  viewHistory: string;
  historyCompareCurrent: string;
  returnToEditor: string;
  historyCurrent: string;
  historyDocument: string;
  historySnapshots: string;
  historyCommits: string;
  historyAtOpen: string;
  historySaved: string;
  historyBefore: string;
  recoverySnapshot: string;
  historySaveAs: string;
  historyRestore: string;
  historyRestoreTitle: string;
  historyRestoreNote: string;
  historyCancel: string;
  historyRestoreDirect: string;
  historyRestoreCopy: string;
  historyStale: string;
  deleteSnapshot: string;
  confirmDeleteSnapshot: string;
  deleteSnapshotWarning: string;
  captureSnapshot: string;
  yesterday: string;
  historyViewing: string;
  historyActivePane: string;
  historyActivePaneHint: string;
  historyCompare: string;
  historyExitComparison: string;
  comparisonPrefix: string;
  historySetBase: string;
  historySetBaseHint: string;
  historyCloseBase: string;
  historyCloseTarget: string;
  historyFindBase: string;
  historyFindTarget: string;
  historyChanges: string;
  historyBase: string;
  historyTarget: string;
  historyPrevious: string;
  historyNext: string;
  historyReadOnly: string;
  historyEmpty: string;
  historyUnavailable: string;
  gitHead: string;
  compareWithVersion: string;
  compareWithDocument: string;
  compareWithSnapshot: string;
  compareWithCommit: string;
  displaySettings: string;
  editorSettings: string;
  quickSettings: string;
  allSettings: string;
  documentSettings: string;
  openingDocumentsSettings: string;
  interfaceSettings: string;
  followGitHead: string;
  historyLatestCommit: string;
  moreVersions: string;
  retryGitHistory: string;
  untitledCommit: string;
  gitHeadStatus: (status: GitHeadDisplayStatus) => string;
  manualSnapshot: string;
  showChangeLocations: string;
  showBeforeChangeContent: string;
  noChanges: string;
  noComparison: string;
  comparisonUnavailable: string;
  comparisonUnavailableReason: (reason: ChangesReviewUnavailableReason) => string;
  addedCount: (count: number) => string;
  deletedCount: (count: number) => string;
  changesComparedWith: (summary: string, baseline: string) => string;
  dismissNotification: string;
  commentSelectionBlocked: string;
  tablePasteLimit: string;
  noticeInfoTitle: string;
  noticeWarningTitle: string;
  noticeErrorTitle: string;
  noticeLiveModeUnavailableTitle: string;
  noticeEditorUpdateFailedTitle: string;
  noticeLiveRenderIssueTitle: string;
  noticeEditorLoadFailedTitle: string;
  noticeDocumentSyncFailedTitle: string;
  changeRejectedNotice: string;
  saveFailureTitle: string;
  saveUnconfirmedTitle: string;
  saveUnconfirmedNotice: string;
  saveFailureNotice: Record<'save-failed' | 'stale-revision' | 'save-rejected' | 'save-read-failed' | 'save-mismatch', string>;
  retrySave: string;
  noticeExternalConflictTitle: string;
  noticeReloadDiskFailedTitle: string;
  noticeExternalFileModifiedTitle: string;
  noticeExternalFileDeletedTitle: string;
  noticeExternalFileUnreadableTitle: string;
  noticePasteImageFailedTitle: string;
  retryLiveMode: string;
  retryDocumentUpdate: string;
  retryDocumentUpdateFailed: string;
  retryImagePaste: string;
  retryImagePasteFailed: string;
  restartEditor: string;
  saveCopy: string;
  noticeActionFailed: string;
  switchToSourceMode: string;
  liveModeFailure: string;
  editorUpdateFailure: string;
  transientUpdateFailure: string;
  transientModeFailure: string;
  transientLoadFailure: string;
  pasteImageFailure: (message: string) => string;
  properties: string;
  resyncFailureNotice: string;
  externalConflictNotice: string;
  reloadDiskFailureNotice: string;
  externalFileModifiedNotice: string;
  externalFileDeletedNotice: string;
  externalFileUnreadableNotice: string;
}>;

const CATALOG: Readonly<Record<UiLanguage, UiStrings>> = Object.freeze({
  en: Object.freeze({
    auto: 'Auto', light: 'Light', dark: 'Dark', previewTitle: 'Markdown Preview',
    previewAppearance: 'Preview theme', previewSourceColoring: 'Preview source coloring', boldHeadings: 'Bold headings', showComments: 'HTML comments', previewCommentsShow: 'Show', previewCommentsHide: 'Hide',
    boldHeadingsDescription: 'Applies to Live and Source. Preview keeps its own heading styles.',
    latexMathDelimiters: 'LaTeX math delimiters',
    latexMathDelimitersShort: 'LaTeX math delimiters',
    latexMathDelimitersDescription: String.raw`When enabled, recognize \(...\) as inline math and \[...\] as display math.`,
    previewCodeColors: 'Code color', previewCodeColorsOn: 'On', previewCodeColorsOff: 'Off',
    previewPreset: 'Preview preset', previewPresetInfo: 'Preset info', previewWidth: 'Width', previewWidthResponsive: 'Fit panel', previewWidthReference: 'Reference width',
    previewPresetManage: 'Custom presets…', previewOnlyLight: 'This preset only supports the light theme', previewOnlyDark: 'This preset only supports the dark theme',
    previewThemeSupport: 'Theme support', previewCurrentTheme: 'Current theme', previewControlEditable: 'Adjustable', previewControlFixed: 'Fixed',
    previewControlStyles: 'Set by style', previewControlUnsupported: 'Unavailable', previewPresetError: 'Preset error',
    previewUnsupportedOption: 'This preset does not support this option', previewFixedFontFamily: 'Font is set by this preset’s style',
    previewFixedWidth: 'Content width is fixed by this preset', previewFixedAppearance: 'Theme is fixed by this preset',
    previewFixedCodeColorsOn: 'This preset keeps code coloring on', previewFixedCodeColorsOff: 'This preset keeps code coloring off',
    previewFixedCommentsShow: 'This preset always shows HTML comments', previewFixedCommentsHide: 'This preset always hides HTML comments',
    exportZipHint: 'Package the Markdown and its local attachments.\nRemote links stay unchanged.',
    exportHtmlHint: 'Export HTML in the current preview style.',
    exportHtmlWithContentsHint: 'Export HTML in the current preview style.\nHeadings form a contents sidebar.',
    exportPdfHint: 'Export PDF in the current preview style.',
    exportPdfWithContentsHint: 'Export PDF in the current preview style.\nHeadings form a contents page and bookmarks.',
    exportDocxHint: 'Export an editable Word document in a fixed style.',
    exportDocxWithContentsHint: 'Export an editable Word document in a fixed style.\nHeadings form an updatable table of contents.',
    previewFontFamily: 'Body font',
    previewCodeFontFamily: 'Code font',
    previewFontSearch: 'Search fonts',
    previewFontClearSearch: 'Clear font search',
    previewFontEmpty: 'No matching fonts',
    previewFontRefresh: 'Refresh font list',
    previewFontReset: 'Reset font',
    previewFontResetShort: 'Default',
    previewFontRefreshShort: 'Refresh',
    previewFontMissing: 'Not found in the font list',
    previewFontLoading: 'Loading system fonts…',
    previewPresetFont: 'Use preset font',
    previewCodeTypographyFallback: 'Invalid code font size or line height; readable defaults applied.',
    previewFontPlaceholder: 'Use default font',
    previewFontUnavailable: 'System font list unavailable; keeping current choices',
    previewGenerating: 'Loading preview…',
    previewFailed: 'Preview generation failed', previewTools: 'Preview tools', exportDocument: 'Export as…',
    exportHtml: 'Export as HTML', exportPdf: 'Export as PDF', exportDocx: 'Export as Word', exportAsHtml: 'Export as HTML',
    exportAsPdf: 'Export as PDF', exportAsDocx: 'Export as Word document', exportHtmlWithContents: 'Export as HTML with Contents',
    exportPdfWithContents: 'Export as PDF with Contents', exportDocxWithContents: 'Export as Word with Contents', exportZip: 'Export as ZIP with attachments', findAndReplace: 'Find and replace', more: 'Settings',
    moreTools: 'Settings', toolbarOverflow: 'More tools', supportHeading: 'Feedback & support', feedbackPrompt: 'Having trouble or ideas?', reportIssue: 'Feedback', sponsorProject: 'Support the project', sponsorAction: 'Sponsor',
    editorAppearance: 'UI theme', editorFontSize: 'Font size',
    custom: 'Custom', decreaseFontSize: 'Decrease font size', increaseFontSize: 'Increase font size',
    interfaceLanguage: 'Language', showLineNumbers: 'Show line numbers',
    foldLongCodeBlocks: 'Fold long code blocks',
    foldLongCodeBlocksDescription: 'In Live mode, code blocks longer than 18 lines show only the first 10 lines by default. Expand them to see the rest.',
    stickyTableHeader: 'Keep table headers visible in Live mode',
    findAndReplacePanel: 'Find and replace', find: 'Find', replace: 'Replace',
    regex: { label: 'Regular expression', pending: 'Searching…', preview: 'Regular expressions are available in Live and Source.',
      invalid: 'Invalid regular expression', limit: 'Pattern, document or result exceeds the safety limit.',
      timeout: 'Search timed out. Simplify the expression.', unavailable: 'The search worker could not start.',
      replacement: 'Use $1, $<name>, $& or $$ in replacements.' },
    clearFind: 'Clear Find', clearReplace: 'Clear Replace', wholeWord: 'Whole word',
    caseSensitive: 'Case sensitive', previousMatch: 'Previous match', nextMatch: 'Next match',
    closeFind: 'Close Find', replaceCurrentMatch: 'Replace current match',
    replaceAllMatches: 'Replace all matches', noMatches: 'No matches', enterText: 'Enter text',
    reviewReplacements: 'Review replacements', closeReplacementReview: 'Close review',
    selectAllReplacements: 'Select all', cancelReplacementReview: 'Cancel',
    replacementReviewNote: (replacement: string, regex: boolean) => !replacement ? 'Delete the selected matches.'
      : regex ? '' : 'Replace the selected matches with “' + replacement + '”.',
    replacementReviewSelection: (selected: number, total: number) => `${selected} of ${total} selected`,
    replacementReviewLine: (line: number) => `Line ${line}`, replacementReviewStale: 'The document changed. Review the matches again.',
    replaced: 'Replaced', findMatches: (count: number) => `${count} matches`,
    replacedCurrent: (current: number, total: number) => `Replaced • ${current}/${total}`,
    replacedRemaining: (count: number) => `Replaced • ${count} remaining`,
    replacedMatches: (count: number) => `Replaced ${count} matches`,
    documentOutline: 'Document outline', outline: 'Outline', outlineCollapseTopTwo: 'Collapse to level 1',
    outlineExpandAll: 'Expand all', outlineSwitchFixed: 'Switch to fixed outline',
    outlineSwitchFloating: 'Switch to floating outline', outlineSwitchLeft: 'Switch to left side',
    outlineSwitchRight: 'Switch to right side', outlineClose: 'Close outline',
    outlineResize: 'Drag to resize outline',
    outlineEmptyHeading: '(Empty heading)',
    outlineExpand: 'Expand', outlineCollapse: 'Collapse', outlineNoHeadings: 'No headings', outlineLoading: 'Preparing outline…', untitled: 'Untitled',
    backToTop: 'Back to top',
    editorToolbar: 'Editor toolbar', formatting: 'Formatting', markdownMode: 'Markdown mode',
    live: 'Live', source: 'Source', liveLoading: 'Loading Live view…', sourceLoading: 'Loading Source view…', split: 'Split', preview: 'Preview',
    sidePreview: 'Side preview', sidePreviewMore: 'Preview options', exitSidePreview: 'Exit side preview',
    showSidePreview: 'Show side preview', hideSidePreview: 'Hide side preview',
    disableSynchronizedScrolling: 'Disable scroll sync',
    enableSynchronizedScrolling: 'Enable scroll sync',
    inlineMarkdownFormatting: 'Inline markdown formatting', bold: 'Bold', italic: 'Italic',
    lineover: 'Strikethrough', highlight: 'Highlight', inlineCode: 'Inline code', kbd: 'Keyboard style',
    underline: 'Underline', markTaskComplete: 'Mark task as complete',
    markTaskIncomplete: 'Mark task as incomplete', clearLinkUrl: 'Clear link URL',
    jumpWithinDocument: 'Jump within document', openLink: 'Open link',
    linkDestination: (href: string) => 'Go to: ' + href,
    missingWikiLink: 'Wiki link target not found locally', missingLocalLink: 'Local file link target not found',
    expandDetails: 'Expand details', collapseDetails: 'Collapse details',
    jumpToFootnote: (number: number) => `Jump to footnote ${number}`,
    jumpToFootnoteReference: (number: number) => `Jump to footnote reference ${number}`,
    indentedCodeBlockLabel: 'Indented code block',
    moreBlockActions: 'More actions', copyMarkdown: 'Copy as Markdown',
    exportSvg: 'Export SVG', exportSvgFailed: 'Could not export this diagram as SVG.',
    replaceImage: 'Replace…', replaceImageFailed: 'Could not replace this image.', copyImageAddress: 'Copy image address',
    copyAbsolutePath: 'Copy absolute path',
    copyCode: 'Copy source', copyImage: 'Copy as image', copyingImage: 'Copying image…', copiedImage: 'Image copied', copyImageFailed: 'Could not copy image. Try again.', copied: 'copied', copy: 'copy', selectAllCode: 'Select all', all: 'all',
    pasteOptions: 'Paste options', pasteKeepFormatting: 'Keep supported formatting', pasteKeepText: 'Keep text only',
    pasteKeepTargets: 'Keep original link targets', pasteFromFolder: 'Adjust links from folder…',
    codeLines: (count: number) => `${count} lines`,
    showMoreCode: (count: number) => `Show ${count} more lines of code`,
    blockReadingArea: 'Block reading area. Enter to edit, arrow keys to leave.',
    showMoreLines: (count: number) => `Show ${count} more lines`, showLessCode: 'Show less code', showLess: 'Show less',
    mermaidBlockControls: (line: number) => `Mermaid block controls at line ${line}`,
    mermaidEditor: (line: number) => `Mermaid editor at line ${line}`,
    editMermaidSplit: 'Switch to split view', showMermaidSource: 'Switch to source',
    showMermaidPreview: 'Switch to preview',
    formulaBlockControls: (line: number) => `Formula block controls at line ${line}`,
    formulaEditor: (line: number) => `Formula editor at line ${line}`,
    editFormulaSplit: 'Switch to split view', showFormulaSource: 'Switch to source',
    showFormulaPreview: 'Switch to preview',
    loading: 'Loading…', zoomIn: 'Zoom in', zoomOut: 'Zoom out', resetZoom: 'Reset zoom',
    morePreviewControls: 'More preview controls',
    fullscreen: 'View fullscreen', exitFullscreen: 'Exit fullscreen',
    mermaidError: (message: string) => `Mermaid error: ${message}`,
    editMermaidSource: 'Edit', hideMermaidSource: 'Finish editing',
    mermaidSideBySide: 'Switch to side-by-side layout', mermaidStacked: 'Switch to stacked layout',
    mermaidSideBySideAction: 'Switch to columns', mermaidStackedAction: 'Switch to rows',
    mermaidCurrentPreview: 'Current diagram', mermaidResizePreview: 'Resize source and preview',
    mermaidNarrowLayout: 'Stacked layout is used in a narrow editor',
    previousImage: 'Previous image', nextImage: 'Next image', locateImage: 'Show in document', imageLoadFailed: 'Could not load image.',
    openWithSystemApp: 'Open with system app', fullscreenImage: 'Fullscreen image', refreshImage: 'Refresh this image', refreshAllImages: 'Refresh all images', openImageInBrowser: 'Open in browser', refreshImageFailed: 'Could not refresh image. Try again.',
    colorLabel: (value: string) => `Color ${value}`,
    adjustColor: (value: string) => `Adjust color ${value}`,
    colorControls: (value: string) => `Color controls for ${value}`,
    hexColorValue: 'HEX color value', hue: 'Hue', saturation: 'Saturation',
    brightness: 'Brightness', opacity: 'Opacity', closeColorControls: 'Close color controls',
    cancelColorAdjustment: 'Cancel', applyColorAdjustment: 'Apply',
    unsupportedHtmlSource: 'Invalid or unsupported HTML; source retained',
    htmlFilteredContent: (items: string[]) => `Not used in the preview; source retained:\n${items.join('\n')}`,
    htmlUnsupportedTag: (name: string) => `Unsupported tag: ${name}`,
    htmlUnsupportedAttribute: (name: string) => `Unsupported attribute: ${name}`,
    htmlUnsupportedStyle: (name: string) => `Unsupported style: ${name}`,
    htmlInvalidValue: (name: string) => `Invalid or unsupported value: ${name}`,
    htmlBlockedUrl: (name: string) => `Blocked link or image address: ${name}`,
    formatBlock: 'Format', formattingMath: 'Formatting formula…', formattedMath: 'Formula formatted',
    mathFormatUnchanged: 'No layout changes needed',
    mathFormattedProtected: 'Formatted with some original content preserved',
    mathFormatBoundary: 'Cannot determine formula layout boundaries; source retained',
    mathFormatUnsafe: 'Layout changes would affect formula rendering; source retained',
    mathFormatUnsupported: 'This formula cannot be rendered; source retained',
    mathFormatInvalid: 'Formula syntax is incomplete or invalid; source retained',
    mathFormatUnavailable: 'Place the caret or selection inside one formula block',
    formattingHtml: 'Formatting HTML…', formattedHtml: 'HTML formatted',
    htmlFormatUnchanged: 'No layout changes needed',
    htmlFormattedProtected: 'Formatted with some original content preserved',
    htmlFormatBoundary: 'Cannot determine protected HTML boundaries; source retained',
    htmlFormatUnsafe: 'Formatting would change HTML content or meaningful spacing; source retained',
    htmlFormatInvalid: 'HTML is incomplete or invalid; source retained',
    htmlFormatChanged: 'Editing position or content changed; format again to retry',
    htmlFormatUnavailable: 'Place the caret or selection inside one HTML fragment',
    acceptCurrent: 'Accept Current', acceptIncoming: 'Accept Incoming', acceptBoth: 'Accept Both',
    currentVersion: (label: string) => `Current: ${label},`,
    incomingVersion: (label: string) => `Incoming: ${label}`,
    alertLabel: (type: string) => type,
    manageTableWidths: 'Adjust table column widths',
    tableWidthsHint: 'Adjust column widths in exported tables.\nThe Markdown stays unchanged.',
    githubTableWidthsHint: 'Widths apply only in Live and Word exports.\nThe Markdown stays unchanged.',
    tableActions: 'Table actions', returnToTableHeader: 'Click to return to table header',
    tableInsert: 'Insert', tableMove: 'Move', tableDelete: 'Delete', tableBack: 'Back',
    deleteTable: 'Delete table', sortTableAscending: 'Sort ascending', sortTableDescending: 'Sort descending',
    tableAlign: 'Align',
    insertRowAbove: 'Insert row above', insertRowBelow: 'Insert row below', moveRowUp: 'Move row up', moveRowDown: 'Move row down',
    deleteRow: 'Delete row', insertColumnLeft: 'Insert column left', insertColumnRight: 'Insert column right',
    moveColumnLeft: 'Move column left', moveColumnRight: 'Move column right',
    deleteColumn: 'Delete column', alignColumnLeft: 'Align selected column left',
    alignColumnCenter: 'Align selected column center', alignColumnRight: 'Align selected column right',
    insertRowAboveShort: 'Row above', insertRowBelowShort: 'Row below',
    insertColumnLeftShort: 'Column left', insertColumnRightShort: 'Column right',
    moveRowUpShort: 'Row up', moveRowDownShort: 'Row down',
    moveColumnLeftShort: 'Column left', moveColumnRightShort: 'Column right',
    deleteRowShort: 'Row', deleteColumnShort: 'Column',
    alignColumnLeftShort: 'Left', alignColumnCenterShort: 'Center', alignColumnRightShort: 'Right',
    heading: 'Heading',
    headingLevels: 'Heading levels', headingLevel: (level: number) => `Heading ${level}`,
    bulletList: 'Bullet list', numberedList: 'Numbered list', task: 'Task list',
    showOutline: 'Show outline', hideOutline: 'Hide outline',
    codeBlock: 'Code block', quote: 'Blockquote', horizontalRule: 'Horizontal rule',
    link: 'Link', wikiLink: 'Wiki link', image: 'Image', table: 'Insert table',
    lineNumber: 'Line', goToLine: 'Go to line', alignSourceToPreview: 'Align to preview', alignPreviewToSource: 'Align to source', save: 'Save', saveDocument: 'Save document', saveUnsavedChanges: 'Save · Unsaved changes',
    saveAs: 'Save as…', saveAsFailed: 'Save As failed', undo: 'Undo', redo: 'Redo',
    retrySaveAs: 'Retry save as…',
    saveAsResultUnknown: 'Save As result not confirmed',
    saveAsResultUnknownMessage: 'Saving may still be in progress. Check the Save As dialog and destination file before trying again.',
    historyFailed: 'Undo/Redo could not finish',
    historyFailedMessage: 'Check the current document before continuing. You can save a copy to keep its current contents.',
    reloadDiskVersion: 'Reload (discard unsaved changes)', reloadDiskVersionDoubleClick: 'Confirm reload (discard unsaved changes)',
    constrainContentWidth: 'Constrain Content Width', constrainWidth: 'Limit document width',
    constrainWidthHint: 'When enabled, limits the displayed document width in Live and Source modes.',
    contentMaxWidthLabel: 'Maximum width',
    contentMaxWidthDescription: 'Set a limit of 400–2400 px for Live and Source modes. Text fits the pane if it is narrower.',
    contentMaxWidthRange: 'Enter a whole number from 400 to 2400.',
    disableConstrainedWidth: 'Disable Constrained Width',
    resumeFromLastPosition: 'Resume from last position', resumeReadingPositionLabel: 'Restore the last reading position',
    currentEdits: 'Last Saved Version', recentSave: 'Before Latest Edits',
    versionHistory: 'Version History', viewHistory: 'View Version History…', returnToEditor: 'Back to editor',
    historyCompareCurrent: 'vs. current document',
    historyDocument: 'Document', historySnapshots: 'Snapshots', historyCommits: 'Git commits',
    historyAtOpen: 'When history opened, including unsaved edits',
    historySaved: 'Saved on disk', historyBefore: 'Saved before these edits',
    recoverySnapshot: 'Before restore',
    historySaveAs: 'Save this version as…', historyRestore: 'Restore to current document',
    historyRestoreTitle: 'Restore this version?',
    historyRestoreNote: 'Restoring replaces the current document, including unsaved edits. Save a copy first to keep it.',
    historyCancel: 'Cancel', historyRestoreDirect: 'Restore directly', historyRestoreCopy: 'Save copy & restore…',
    historyStale: 'Document changed or unavailable. Reopen version history.',
    deleteSnapshot: 'Delete snapshot', captureSnapshot: 'New snapshot',
    confirmDeleteSnapshot: 'Delete?', deleteSnapshotWarning: 'Deletion cannot be undone.',
    yesterday: 'Yesterday',
    historyViewing: 'Viewing',
    historyActivePane: 'Active',
    historyActivePaneHint: 'Outline, Find and Go to Line follow this pane',
    historyCompare: 'Add comparison version', historyExitComparison: 'Exit comparison', comparisonPrefix: 'vs.',
    historySetBase: 'Set as base',
    historySetBaseHint: 'Use the right version as the base and move it to the left',
    historyCloseBase: 'Close the left pane and keep reading the right version',
    historyCloseTarget: 'Close the right pane and keep reading the left version',
    historyFindBase: 'Find in left pane',
    historyFindTarget: 'Find in right pane',
    historyChanges: 'Go to change',
    historyBase: 'Base',
    historyTarget: 'Target',
    historyPrevious: 'Previous change',
    historyNext: 'Next change',
    historyCurrent: 'Current document', historyReadOnly: 'Read-only', historyEmpty: 'No earlier versions available',
    historyUnavailable: 'Could not load this version. Select another version or retry.',
    gitHead: 'Latest commit',
    compareWithVersion: 'Compare Against', displaySettings: 'Display Settings', editorSettings: 'Editor Settings',
    quickSettings: 'Quick settings', allSettings: 'All settings',
    documentSettings: 'Document settings', openingDocumentsSettings: 'When opening documents', interfaceSettings: 'Interface settings',
    historyLatestCommit: 'Latest file commit when history opened',
    followGitHead: 'Follow the latest commit', moreVersions: 'Show more', retryGitHistory: 'Retry', untitledCommit: 'Untitled commit',
    manualSnapshot: 'Manual Snapshot',
    compareWithDocument: 'Compare with a document version',
    compareWithSnapshot: 'Compare with a snapshot',
    compareWithCommit: 'Compare with a Git commit',
    gitHeadStatus: (status: GitHeadDisplayStatus) => ({
      'git-unavailable': 'Git Unavailable',
      'not-repo': 'Not a Git Repo',
      ignored: 'Ignored by Git',
      untracked: 'Untracked File',
      'no-commits': 'No Commits',
      'not-file': 'Not a Local File',
      'too-large': 'File Too Large',
      binary: 'Binary File',
      error: 'Temporary Error'
    })[status],
    showChangeLocations: 'Mark Change Locations',
    showBeforeChangeContent: 'Show original in Source',
    noChanges: 'No Changes', noComparison: 'No comparison',
    comparisonUnavailable: 'Unable to Compare',
    comparisonUnavailableReason: (reason: ChangesReviewUnavailableReason) => ({
      'git-unavailable': 'Git Unavailable',
      'not-repo': 'Not a Git Repo',
      ignored: 'Ignored by Git',
      'not-file': 'Not a Local File',
      'too-large': 'File Too Large',
      binary: 'Binary File',
      error: 'Temporary Error',
      'no-baseline': 'No Comparison Version',
      timeout: 'Comparison Timed Out'
    })[reason],
    addedCount: (count: number) => `${count} added`, deletedCount: (count: number) => `${count} deleted`,
    changesComparedWith: (summary: string, baseline: string) => `${summary} compared with ${baseline}`,
    dismissNotification: 'Dismiss notification',
    tablePasteLimit: 'Paste canceled. The resulting table can have up to 10,000 cells and the clipboard up to 5,000,000 characters. Split the table or paste as plain text.',
    commentSelectionBlocked: 'The selection contains a comment or code. Narrow the selection and try again.',
    noticeInfoTitle: 'Status',
    noticeWarningTitle: 'Action needed',
    noticeErrorTitle: 'Editor issue',
    noticeLiveModeUnavailableTitle: 'Live Mode unavailable',
    noticeEditorUpdateFailedTitle: 'Editor update failed',
    noticeLiveRenderIssueTitle: 'Live rendering interrupted',
    noticeEditorLoadFailedTitle: 'Editor failed to load',
    noticeDocumentSyncFailedTitle: 'Document sync failed',
    changeRejectedNotice: 'VS Code did not apply the edit. Your draft is still here. Retry saving or save a copy.',
    saveFailureTitle: 'Could not save the document',
    saveFailureNotice: {
      'save-failed': 'Could not verify the saved file. Check the file before retrying, or save a copy.',
      'stale-revision': 'The document changed before saving. Review the changes and retry, or save a copy.',
      'save-rejected': 'VS Code declined the save. Retry or save a copy.',
      'save-read-failed': 'Could not read the file back after saving. Check the file before retrying.',
      'save-mismatch': 'The saved text differs from your draft. Check the file or save a separate copy.'
    },
    saveUnconfirmedTitle: 'Save not confirmed',
    saveUnconfirmedNotice: 'The save may still be in progress. Check the file before trying again.',
    retrySave: 'Retry save',
    noticeExternalConflictTitle: 'External change detected',
    noticeReloadDiskFailedTitle: 'Disk reload failed',
    noticeExternalFileModifiedTitle: 'File changed on disk',
    noticeExternalFileDeletedTitle: 'File deleted on disk',
    noticeExternalFileUnreadableTitle: 'Could not verify disk version',
    noticePasteImageFailedTitle: 'Image paste failed',
    retryLiveMode: 'Retry',
    retryDocumentUpdate: 'Retry Update',
    retryDocumentUpdateFailed: 'The update still could not be shown.',
    retryImagePaste: 'Retry Paste',
    retryImagePasteFailed: 'The image still could not be inserted.',
    restartEditor: 'Restart Editor',
    saveCopy: 'Save Copy',
    noticeActionFailed: 'Action failed:',
    switchToSourceMode: 'Switch to Source',
    liveModeFailure: 'Live mode failed to render this document. Switched to Source mode.',
    editorUpdateFailure: 'The editor could not show the latest document content. Retry the update.',
    transientUpdateFailure: 'Live mode hit a transient render error while updating. Try again.',
    transientModeFailure: 'Live mode hit a transient render error. Staying in current mode; try again.',
    transientLoadFailure: 'Live mode hit a transient render error while loading. Try reopening or switching modes.',
    pasteImageFailure: (message: string) => `Could not paste image: ${message}`,
    properties: 'Properties',
    resyncFailureNotice: 'Could not resynchronize the document. Local edits were kept; save a copy to protect them.',
    externalConflictNotice: 'The document changed while a local edit was still being applied. Local edits were kept; save a copy before resolving the conflict.',
    reloadDiskFailureNotice: 'Could not reload the latest version from disk. Unsaved edits were kept; save a copy to protect them.',
    externalFileModifiedNotice: 'The file changed on disk. Unsaved edits were kept; save a copy before deciding how to proceed.',
    externalFileDeletedNotice: 'The file was deleted from disk. Unsaved edits were kept; save a copy to protect them.',
    externalFileUnreadableNotice: 'Could not read the disk version. Unsaved edits remain in the editor; save a copy to protect them.'
  }),
  'zh-CN': Object.freeze({
    auto: '自动', light: '浅色', dark: '深色', previewTitle: 'Markdown 预览',
    previewAppearance: '预览主题', previewSourceColoring: '预览源码着色', boldHeadings: '标题加粗', showComments: 'HTML 注释', previewCommentsShow: '显示', previewCommentsHide: '隐藏',
    boldHeadingsDescription: '在实时和源码模式下加粗标题。预览时沿用预设的标题样式。',
    latexMathDelimiters: 'LaTeX 风格公式定界符',
    latexMathDelimitersShort: 'LaTeX 风格公式',
    latexMathDelimitersDescription: '开启后，将 \\(...\\) 识别为行内公式，将 \\[...\\] 识别为块级公式。',
    previewCodeColors: '代码着色', previewCodeColorsOn: '开', previewCodeColorsOff: '关',
    previewPreset: '预览预设', previewPresetInfo: '预设说明', previewWidth: '正文宽度', previewWidthResponsive: '适配面板', previewWidthReference: '参考宽度',
    previewPresetManage: '自定义预设…', previewOnlyLight: '此预设仅支持浅色主题', previewOnlyDark: '此预设仅支持深色主题',
    previewThemeSupport: '主题支持', previewCurrentTheme: '当前主题', previewControlEditable: '可调整', previewControlFixed: '固定',
    previewControlStyles: '由样式决定', previewControlUnsupported: '不支持调整', previewPresetError: '预设错误',
    previewUnsupportedOption: '此预设不支持此选项', previewFixedFontFamily: '字体由此预设的样式决定',
    previewFixedWidth: '正文宽度由此预设固定', previewFixedAppearance: '主题由此预设固定',
    previewFixedCodeColorsOn: '此预设固定开启代码着色', previewFixedCodeColorsOff: '此预设固定关闭代码着色',
    previewFixedCommentsShow: '此预设固定显示 HTML 注释', previewFixedCommentsHide: '此预设固定隐藏 HTML 注释',
    exportZipHint: '将 Markdown 原文和引用的本地附件打包。\n网络链接保持不变。',
    exportHtmlHint: '按当前预览样式导出 HTML。',
    exportHtmlWithContentsHint: '按当前预览样式导出 HTML。\n根据文档标题生成目录侧栏。',
    exportPdfHint: '按当前预览样式导出 PDF。',
    exportPdfWithContentsHint: '按当前预览样式导出 PDF。\n根据文档标题生成目录页和书签。',
    exportDocxHint: '使用固定样式导出可编辑的 Word 文档。',
    exportDocxWithContentsHint: '使用固定样式导出可编辑的 Word 文档。\n根据文档标题生成可更新的目录。',
    previewFontFamily: '正文字体',
    previewCodeFontFamily: '代码字体',
    previewFontSearch: '搜索字体',
    previewFontClearSearch: '清空字体搜索',
    previewFontEmpty: '未找到匹配字体',
    previewFontRefresh: '刷新字体列表',
    previewFontReset: '还原默认字体',
    previewFontResetShort: '默认',
    previewFontRefreshShort: '刷新',
    previewFontMissing: '列表中未找到',
    previewFontLoading: '正在读取系统字体…',
    previewPresetFont: '使用预设字体',
    previewCodeTypographyFallback: '代码字号或行高无效，已恢复可读的默认值。',
    previewFontPlaceholder: '使用默认字体',
    previewFontUnavailable: '无法读取系统字体列表，保留当前候选',
    previewGenerating: '正在加载预览…',
    previewFailed: '预览生成失败', previewTools: '预览工具', exportDocument: '导出为…', exportHtml: '导出为 HTML',
    exportPdf: '导出为 PDF', exportDocx: '导出为 Word', exportAsHtml: '导出为 HTML', exportAsPdf: '导出为 PDF',
    exportAsDocx: '导出为 Word 文档', exportHtmlWithContents: '导出为 HTML（含目录）', exportPdfWithContents: '导出为 PDF（含目录）',
    exportDocxWithContents: '导出为 Word（含目录）', exportZip: '导出为 ZIP（含附件）',
    findAndReplace: '查找和替换', more: '设置', moreTools: '设置', toolbarOverflow: '更多工具',
    supportHeading: '反馈与支持', feedbackPrompt: '遇到问题或有建议？', reportIssue: '去反馈', sponsorProject: '支持项目', sponsorAction: '去赞助',
    editorAppearance: '界面主题', editorFontSize: '字号', custom: '自定义',
    decreaseFontSize: '减小字号', increaseFontSize: '增大字号',
    interfaceLanguage: '界面语言', showLineNumbers: '显示行号',
    foldLongCodeBlocks: '折叠长代码块',
    foldLongCodeBlocksDescription: '实时模式下，超过 18 行的代码块默认只显示前 10 行，可手动展开。',
    stickyTableHeader: '在实时模式下显示浮动表头',
    findAndReplacePanel: '查找和替换', find: '查找',
    replace: '替换', clearFind: '清除查找内容', clearReplace: '清除替换内容',
    regex: { label: '正则表达式', pending: '查找中…', preview: '正则查找仅在实时和源码模式可用。',
      invalid: '正则表达式无效', limit: '表达式、文档或结果超出安全上限。',
      timeout: '查找超时，请简化表达式。', unavailable: '无法启动查找线程。',
      replacement: '替换时可使用 $1、$<名称>、$& 或 $$。' },
    wholeWord: '全字匹配', caseSensitive: '区分大小写', previousMatch: '上一个匹配项',
    nextMatch: '下一个匹配项', closeFind: '关闭查找', replaceCurrentMatch: '替换当前匹配项',
    replaceAllMatches: '替换全部匹配项', noMatches: '无匹配项', enterText: '请输入文本',
    reviewReplacements: '审阅替换', closeReplacementReview: '关闭审阅',
    selectAllReplacements: '全选', cancelReplacementReview: '取消',
    replacementReviewNote: (replacement: string, regex: boolean) => !replacement ? '将删除选中的匹配内容。'
      : regex ? '' : '将选中的匹配内容替换为“' + replacement + '”。',
    replacementReviewSelection: (selected: number, total: number) => `已选 ${selected} 项，共 ${total} 项`,
    replacementReviewLine: (line: number) => `第 ${line} 行`, replacementReviewStale: '文档已更改，请重新审阅匹配项。',
    replaced: '已替换', findMatches: (count: number) => `${count} 个匹配项`,
    replacedCurrent: (current: number, total: number) => `已替换 • ${current}/${total}`,
    replacedRemaining: (count: number) => `已替换 • 剩余 ${count} 个`,
    replacedMatches: (count: number) => `已替换 ${count} 个匹配项`,
    documentOutline: '文档目录', outline: '目录', outlineCollapseTopTwo: '折叠到一级标题',
    outlineExpandAll: '展开全部', outlineSwitchFixed: '切换到固定目录',
    outlineSwitchFloating: '切换到浮动目录', outlineSwitchLeft: '切换到左侧',
    outlineSwitchRight: '切换到右侧', outlineClose: '关闭目录',
    outlineResize: '拖动调整目录宽度',
    outlineEmptyHeading: '(空标题)',
    outlineExpand: '展开', outlineCollapse: '折叠', outlineNoHeadings: '暂无标题', outlineLoading: '正在生成目录…', untitled: '未命名',
    backToTop: '回到顶部',
    editorToolbar: '编辑器工具栏', formatting: '格式', markdownMode: 'Markdown 模式',
    live: '实时', source: '源码', liveLoading: '正在加载实时视图…', sourceLoading: '正在加载源码视图…', split: '分栏', preview: '预览',
    sidePreview: '侧边预览', sidePreviewMore: '预览选项', exitSidePreview: '退出侧边预览',
    showSidePreview: '显示侧边预览', hideSidePreview: '关闭侧边预览',
    disableSynchronizedScrolling: '关闭同步滚动',
    enableSynchronizedScrolling: '启用同步滚动',
    inlineMarkdownFormatting: '行内 Markdown 格式',
    bold: '加粗', italic: '斜体', lineover: '删除线', highlight: '高亮', inlineCode: '行内代码',
    kbd: '按键样式', underline: '下划线', markTaskComplete: '标记任务为已完成',
    markTaskIncomplete: '标记任务为未完成', clearLinkUrl: '清除链接地址',
    jumpWithinDocument: '在文档内跳转', openLink: '打开链接',
    linkDestination: (href: string) => '跳转到：' + href,
    missingWikiLink: '本地未找到 Wiki 链接目标', missingLocalLink: '未找到本地文件链接目标',
    expandDetails: '展开详细信息', collapseDetails: '折叠详细信息',
    jumpToFootnote: (number: number) => `跳转到脚注 ${number}`,
    jumpToFootnoteReference: (number: number) => `跳转到脚注引用 ${number}`,
    indentedCodeBlockLabel: '缩进代码块',
    moreBlockActions: '更多操作', copyMarkdown: '复制为 Markdown',
    exportSvg: '导出 SVG', exportSvgFailed: '无法将此图表导出为 SVG。',
    replaceImage: '替换…', replaceImageFailed: '无法替换此图片。', copyImageAddress: '复制图片地址',
    copyAbsolutePath: '复制绝对路径',
    copyCode: '复制源码', copyImage: '复制为图片', copyingImage: '正在复制图片…', copiedImage: '已复制图片', copyImageFailed: '无法复制图片，请重试。', copied: '已复制', copy: '复制', selectAllCode: '全选', all: '全选',
    pasteOptions: '粘贴选项', pasteKeepFormatting: '保留常用格式', pasteKeepText: '仅保留文字',
    pasteKeepTargets: '保持原链接指向', pasteFromFolder: '按原目录调整链接…',
    codeLines: (count: number) => `${count} 行`,
    showMoreCode: (count: number) => `显示其余 ${count} 行代码`,
    blockReadingArea: '块阅读区域，按 Enter 编辑，方向键离开',
    showMoreLines: (count: number) => `显示其余 ${count} 行`, showLessCode: '收起代码', showLess: '收起',
    mermaidBlockControls: (line: number) => `第 ${line} 行 Mermaid 块控件`,
    mermaidEditor: (line: number) => `第 ${line} 行 Mermaid 编辑器`,
    editMermaidSplit: '切换为分栏', showMermaidSource: '切换为源码',
    showMermaidPreview: '切换为预览',
    formulaBlockControls: (line: number) => `第 ${line} 行公式块控件`,
    formulaEditor: (line: number) => `第 ${line} 行公式编辑器`,
    editFormulaSplit: '切换为分栏', showFormulaSource: '切换为源码',
    showFormulaPreview: '切换为预览',
    loading: '正在加载…', zoomIn: '放大', zoomOut: '缩小', resetZoom: '重置缩放',
    morePreviewControls: '更多预览操作',
    fullscreen: '全屏查看', exitFullscreen: '退出全屏',
    editMermaidSource: '编辑', hideMermaidSource: '完成编辑',
    mermaidSideBySide: '切换为左右布局', mermaidStacked: '切换为上下布局',
    mermaidSideBySideAction: '切换为左右', mermaidStackedAction: '切换为上下',
    mermaidCurrentPreview: '当前图表', mermaidResizePreview: '调整源码与预览宽度',
    mermaidNarrowLayout: '编辑区较窄，使用上下布局',
    mermaidError: (message: string) => {
      const translated = message
        .replace(/^Parse error on line (\d+):/m, '第 $1 行存在语法错误：')
        .replace(/^Lexical error on line (\d+)\.\s*Unrecognized text\./m, '第 $1 行包含无法识别的文本。')
        .replace(/^Expecting (.+), got (.+)$/m, '期望 $1，实际为 $2')
        .replace(/^No diagram type detected matching given configuration for text:/m, '无法识别图表类型，请检查开头的图表声明：')
        .replace(/^Syntax error in text\.?/m, '图表源码存在语法错误。');
      if (translated !== message) return `Mermaid 错误：${translated}`;
      const runtimeMessages: Record<string, string> = {
        'Mermaid runtime URL unavailable': '图表运行资源地址不可用。',
        'Loaded Mermaid runtime unavailable': '图表运行资源加载后不可用。',
        'Mermaid runtime failed to load': '图表运行资源加载失败。',
        'Unsupported Mermaid editor config': '不支持当前图表配置。'
      };
      return `Mermaid 错误：${runtimeMessages[message] ?? `暂时无法渲染图表。\n原始错误：${message}`}`;
    },
    previousImage: '上一张', nextImage: '下一张', locateImage: '定位原文', imageLoadFailed: '无法加载图片。',
    openWithSystemApp: '使用系统应用打开', fullscreenImage: '全屏查看图片', refreshImage: '刷新当前图片', refreshAllImages: '刷新全部图片', openImageInBrowser: '用浏览器打开', refreshImageFailed: '无法刷新图片，请重试。',
    colorLabel: (value: string) => `颜色 ${value}`,
    adjustColor: (value: string) => `调整颜色 ${value}`,
    colorControls: (value: string) => `${value} 的颜色调整器`,
    hexColorValue: 'HEX 色值', hue: '色相', saturation: '饱和度',
    brightness: '明度', opacity: '透明度', closeColorControls: '关闭颜色调整器',
    cancelColorAdjustment: '取消', applyColorAdjustment: '应用',
    unsupportedHtmlSource: 'HTML 标记无效或不受支持，已保留源码',
    htmlFilteredContent: (items: string[]) => `预览未采用以下内容，源码已保留：\n${items.join('\n')}`,
    htmlUnsupportedTag: (name: string) => `不支持的标签：${name}`,
    htmlUnsupportedAttribute: (name: string) => `不支持的属性：${name}`,
    htmlUnsupportedStyle: (name: string) => `不支持的样式：${name}`,
    htmlInvalidValue: (name: string) => `值无效或不受支持：${name}`,
    htmlBlockedUrl: (name: string) => `已拦截的链接或图片地址：${name}`,
    formatBlock: '格式化', formattingMath: '正在格式化公式…', formattedMath: '公式已格式化',
    mathFormatUnchanged: '无需调整布局',
    mathFormattedProtected: '已格式化，部分原文保留',
    mathFormatBoundary: '无法确定公式的布局边界，已保留原文',
    mathFormatUnsafe: '布局调整会改变公式渲染结果，已保留原文',
    mathFormatUnsupported: '此公式暂时无法渲染，已保留原文',
    mathFormatInvalid: '公式语法未完成或无效，已保留原文',
    mathFormatUnavailable: '请将光标或选区放在一个块状公式内',
    formattingHtml: '正在格式化 HTML…', formattedHtml: 'HTML 已格式化',
    htmlFormatUnchanged: '无需调整布局',
    htmlFormattedProtected: '已格式化，部分原文保留',
    htmlFormatBoundary: '无法确定 HTML 的保护边界，已保留原文',
    htmlFormatUnsafe: '格式化会改变 HTML 内容或有意义的空白，已保留原文',
    htmlFormatInvalid: 'HTML 未完成或语法无效，已保留原文',
    htmlFormatChanged: '编辑位置或内容已变化，请重新格式化',
    htmlFormatUnavailable: '请将光标或选区放在一个 HTML 片段内',
    acceptCurrent: '接受当前更改', acceptIncoming: '接受传入更改', acceptBoth: '接受两者',
    currentVersion: (label: string) => `当前：${label}，`,
    incomingVersion: (label: string) => `传入：${label}`,
    alertLabel: (type: string) => ({ NOTE: '备注', TIP: '提示', IMPORTANT: '重要', WARNING: '警告', CAUTION: '注意' }[type] ?? type),
    manageTableWidths: '调整表格列宽',
    tableWidthsHint: '可调整导出文件中的表格列宽，\n不会修改 Markdown 原文。',
    githubTableWidthsHint: '列宽调整仅对实时编辑和 Word 导出生效，\n不会修改 Markdown 原文。',
    tableActions: '整表操作', returnToTableHeader: '点击回到表头',
    tableInsert: '插入', tableMove: '移动', tableDelete: '删除', tableBack: '返回',
    deleteTable: '删除表格', sortTableAscending: '升序排列', sortTableDescending: '降序排列',
    tableAlign: '对齐',
    insertRowAbove: '在上方插入行', insertRowBelow: '在下方插入行', moveRowUp: '上移行', moveRowDown: '下移行',
    deleteRow: '删除行', insertColumnLeft: '在左侧插入列', insertColumnRight: '在右侧插入列',
    moveColumnLeft: '左移列', moveColumnRight: '右移列',
    deleteColumn: '删除列', alignColumnLeft: '所选列左对齐',
    alignColumnCenter: '所选列居中对齐', alignColumnRight: '所选列右对齐',
    insertRowAboveShort: '上方加行', insertRowBelowShort: '下方加行',
    insertColumnLeftShort: '左侧加列', insertColumnRightShort: '右侧加列',
    moveRowUpShort: '行上移', moveRowDownShort: '行下移',
    moveColumnLeftShort: '列左移', moveColumnRightShort: '列右移',
    deleteRowShort: '行', deleteColumnShort: '列',
    alignColumnLeftShort: '左对齐', alignColumnCenterShort: '居中', alignColumnRightShort: '右对齐',
    heading: '标题', headingLevels: '标题级别',
    headingLevel: (level: number) => `${level} 级标题`, bulletList: '无序列表',
    numberedList: '有序列表', task: '任务列表', showOutline: '展开目录',
    hideOutline: '收起目录', codeBlock: '代码块', quote: '引用',
    horizontalRule: '分隔线', link: '链接', wikiLink: 'Wiki 链接', image: '图片', table: '插入表格',
    lineNumber: '行号', goToLine: '跳转到行', alignSourceToPreview: '按预览对齐', alignPreviewToSource: '按源码对齐', save: '保存', saveDocument: '保存文档', saveUnsavedChanges: '保存 · 有未保存的更改',
    saveAs: '另存为…', saveAsFailed: '另存为失败', undo: '撤销', redo: '重做',
    retrySaveAs: '重试另存为…',
    saveAsResultUnknown: '尚未确认另存为结果',
    saveAsResultUnknownMessage: '保存可能仍在进行。请先检查另存为对话框和目标文件，确认后再重试。',
    historyFailed: '撤销或重做未能完成',
    historyFailedMessage: '请先检查当前文档内容，再继续编辑。你可以另存副本保留当前内容。',
    reloadDiskVersion: '重新加载（放弃未保存内容）', reloadDiskVersionDoubleClick: '确认重新加载（放弃未保存内容）',
    constrainContentWidth: '限制内容宽度', constrainWidth: '限制文档宽度',
    constrainWidthHint: '开启后，限制实时和源码模式下的文档显示宽度。',
    contentMaxWidthLabel: '最大文档宽度',
    contentMaxWidthDescription: '实时和源码模式下可设为 400～2400 像素。窗口较窄时，正文随窗口缩窄。',
    contentMaxWidthRange: '请输入400～2400之间的整数。',
    disableConstrainedWidth: '取消内容宽度限制',
    resumeFromLastPosition: '打开时恢复上一次阅读位置', resumeReadingPositionLabel: '恢复上一次阅读位置',
    currentEdits: '最近保存版本', recentSave: '本轮修改前版本',
    versionHistory: '历史版本', viewHistory: '查看历史版本…', returnToEditor: '返回编辑',
    historyCompareCurrent: '与当前文档对比',
    historyDocument: '文档', historySnapshots: '快照', historyCommits: 'Git 提交',
    historyAtOpen: '进入历史版本时的正文，包含未保存的修改',
    historySaved: '磁盘上的已保存内容', historyBefore: '本轮修改前保存的内容',
    recoverySnapshot: '恢复前快照',
    historySaveAs: '将此版本另存为…', historyRestore: '还原到当前文档',
    historyRestoreTitle: '还原到此版本？',
    historyRestoreNote: '还原会替换当前内容，包括未保存的修改。若要保留，请先另存当前文档。',
    historyCancel: '取消', historyRestoreDirect: '直接还原', historyRestoreCopy: '另存后还原…',
    historyStale: '文档已变化或不可编辑，请重新打开历史版本。',
    deleteSnapshot: '删除快照', captureSnapshot: '新建快照',
    confirmDeleteSnapshot: '确认删除', deleteSnapshotWarning: '删除后无法撤销。',
    yesterday: '昨天',
    historyViewing: '正在查看',
    historyActivePane: '已激活',
    historyActivePaneHint: '目录、查找和跳行跟随此栏',
    historyCompare: '添加对比版本', historyExitComparison: '退出比较', comparisonPrefix: '对比',
    historySetBase: '设为基准',
    historySetBaseHint: '以右侧版本为基准，移到左侧并重新计算增删',
    historyCloseBase: '关闭左栏，继续阅读右侧版本',
    historyCloseTarget: '关闭右栏，继续阅读左侧版本',
    historyFindBase: '在左栏查找',
    historyFindTarget: '在右栏查找',
    historyChanges: '跳转到更改',
    historyBase: '基准',
    historyTarget: '对比',
    historyPrevious: '上一处更改',
    historyNext: '下一处更改',
    historyCurrent: '当前文档', historyReadOnly: '只读', historyEmpty: '暂无更早的版本',
    historyUnavailable: '无法读取此版本，请切换版本或重试。',
    gitHead: '最新提交',
    compareWithVersion: '比较方式', displaySettings: '显示设置', editorSettings: '编辑器设置',
    quickSettings: '快速设置', allSettings: '全部设置',
    documentSettings: '文档设置', openingDocumentsSettings: '打开文档时', interfaceSettings: '界面设置',
    historyLatestCommit: '打开历史页时此文件的最新提交',
    followGitHead: '有新提交时自动跟随', moreVersions: '显示更多', retryGitHistory: '重试', untitledCommit: '无标题提交',
    manualSnapshot: '手动快照',
    compareWithDocument: '与文档版本比较',
    compareWithSnapshot: '与快照比较',
    compareWithCommit: '与 Git 提交比较',
    gitHeadStatus: (status: GitHeadDisplayStatus) => ({
      'git-unavailable': 'Git 不可用',
      'not-repo': '非 Git 仓库',
      ignored: 'Git 已忽略',
      untracked: '未跟踪文件',
      'no-commits': '暂无提交',
      'not-file': '非本地文件',
      'too-large': '文件过大',
      binary: '二进制文件',
      error: '暂不可用'
    })[status],
    showChangeLocations: '标记更改位置',
    showBeforeChangeContent: '源码中显示修改前内容', noChanges: '无更改', noComparison: '不比较',
    comparisonUnavailable: '无法比较',
    comparisonUnavailableReason: (reason: ChangesReviewUnavailableReason) => ({
      'git-unavailable': 'Git 不可用',
      'not-repo': '非 Git 仓库',
      ignored: 'Git 已忽略',
      'not-file': '非本地文件',
      'too-large': '文件过大',
      binary: '二进制文件',
      error: '暂不可用',
      'no-baseline': '暂无比较版本',
      timeout: '比较超时'
    })[reason],
    addedCount: (count: number) => `新增 ${count} 行`, deletedCount: (count: number) => `删除 ${count} 行`,
    changesComparedWith: (summary: string, baseline: string) => `${summary}，与${baseline}对比`,
    dismissNotification: '关闭通知',
    tablePasteLimit: '未粘贴。粘贴后的表格最多可有 10,000 个单元格，剪贴板内容最多 5,000,000 个字符。请拆分表格或粘贴为纯文本。',
    commentSelectionBlocked: '选区包含已有注释或代码，请缩小选区后重试。',
    noticeInfoTitle: '状态',
    noticeWarningTitle: '需要处理',
    noticeErrorTitle: '编辑器问题',
    noticeLiveModeUnavailableTitle: '实时模式不可用',
    noticeEditorUpdateFailedTitle: '编辑器更新失败',
    noticeLiveRenderIssueTitle: '实时渲染暂时中断',
    noticeEditorLoadFailedTitle: '编辑器加载失败',
    noticeDocumentSyncFailedTitle: '文档同步失败',
    changeRejectedNotice: 'VS Code 未应用这次编辑。本地草稿已保留，可以重试保存或另存副本。',
    saveFailureTitle: '文档保存失败',
    saveFailureNotice: {
      'save-failed': '未能确认文件已正确保存。请检查文件后重试，或另存副本。',
      'stale-revision': '保存前文档已发生变化。请核对改动后重试，或另存副本。',
      'save-rejected': 'VS Code 未接受本次保存。请重试或另存副本。',
      'save-read-failed': '保存后无法重新读取文件。请检查文件内容后再重试。',
      'save-mismatch': '保存后的文件与当前草稿不一致。请核对文件，或将草稿另存为副本。'
    },
    saveUnconfirmedTitle: '尚未确认保存结果',
    saveUnconfirmedNotice: '保存可能仍在进行中，请先检查目标文件再重试。',
    retrySave: '重试保存',
    noticeExternalConflictTitle: '检测到外部修改',
    noticeReloadDiskFailedTitle: '磁盘重新加载失败',
    noticeExternalFileModifiedTitle: '磁盘文件已修改',
    noticeExternalFileDeletedTitle: '磁盘文件已删除',
    noticeExternalFileUnreadableTitle: '无法核验磁盘版本',
    noticePasteImageFailedTitle: '图片粘贴失败',
    retryLiveMode: '重试',
    retryDocumentUpdate: '重试更新',
    retryDocumentUpdateFailed: '重试后仍无法显示最新内容。',
    retryImagePaste: '重试粘贴',
    retryImagePasteFailed: '仍无法插入图片。',
    restartEditor: '重启编辑器',
    saveCopy: '另存副本',
    noticeActionFailed: '操作失败：',
    switchToSourceMode: '切换到源码',
    liveModeFailure: '实时模式无法渲染此文档，已切换到源码模式。',
    editorUpdateFailure: '编辑器无法显示最新文档内容，请重试更新。',
    transientUpdateFailure: '实时模式更新时遇到临时渲染错误，请重试。',
    transientModeFailure: '实时模式遇到临时渲染错误，将保持当前模式；请重试。',
    transientLoadFailure: '实时模式加载时遇到临时渲染错误，请重新打开文件或切换模式。',
    pasteImageFailure: (message: string) => `无法粘贴图片：${message}`,
    properties: 'Properties',
    resyncFailureNotice: '无法重新同步文档，已保留本地编辑，可另存副本保全内容。',
    externalConflictNotice: '文档发生外部变化时，本地编辑尚未应用完成。当前编辑已保留，可先另存副本。',
    reloadDiskFailureNotice: '无法从磁盘重新加载最新版本，已保留本地编辑，可另存副本保全内容。',
    externalFileModifiedNotice: '磁盘文件已被外部修改。未保存的编辑已保留，可先另存副本再决定如何处理。',
    externalFileDeletedNotice: '磁盘文件已被外部删除。未保存的编辑已保留，可另存副本保全内容。',
    externalFileUnreadableNotice: '无法读取磁盘版本。未保存的编辑仍在编辑器中，可另存副本以保全内容。'
  })
});

export function getUiStrings(language: UiLanguage): UiStrings {
  return CATALOG[language];
}
