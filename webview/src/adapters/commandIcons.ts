import {
  IndentIncrease, IndentDecrease, ListIndentIncrease, ListIndentDecrease, AlignLeft,
  type IconNode, AArrowDown, AArrowUp, ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpToLine,
  BetweenHorizontalEnd, BetweenHorizontalStart, Bold, BookOpen, Brackets, BrushCleaning, ChevronDown,
  ChevronUp, ChevronsDown, ChevronsDownUp, ChevronsUp, ChevronsUpDown, Clipboard, X,
  ClockArrowLeft, Code, Copy, CornerDownLeft, Ellipsis, Eye, FileCheck2, FilePenLine, FolderInput,
  FolderTree, Hash, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Highlighter, History, Image,
  Italic, Keyboard, LayoutTemplate, Link, List, ListChecks, ListCollapse, ListFilter, ListOrdered,
  ListTree, Maximize, MessageSquare, MessageSquareText, Minimize, Minus, PanelTop, Pencil, Quote,
  Redo2, Search, SlidersHorizontal, Sigma, SquareCheck, SquareCode, Strikethrough, Subscript,
  Palette, Superscript, Table2, TableProperties, Terminal, TextCursorInput, TextSearch, TextSelect,
  Trash2, Underline, Undo2, BookOpenText, SkipForward, ArrowLeftToLine, ArrowRightToLine, Pin, PinOff, Unlink
} from 'lucide';
import type { ActionCommandId, exportActions } from '../application/operationMenu';
import type { TableShortcutId } from '../application/tableCommand';
export type ActionIcon = IconNode | (() => SVGElement | HTMLImageElement);

export const historyIcons = {
  close: X,
  restore: ClockArrowLeft
};

// Stateful glyphs and the host's custom renderers are supplied by the toolbar.
export const stateIcons = {
  scrollSync: (enabled: boolean) => enabled ? Link : Unlink,
  outlineMode: (floating: boolean) => floating ? Pin : PinOff,
  outlineSide: (right: boolean) => right ? ArrowLeftToLine : ArrowRightToLine
};

export type ToolbarIcons = Record<keyof typeof stateIcons |
  'save' | 'saveAs' | 'sidePreview' | 'exportDocument' | 'contentWidth' | 'manageTableWidths' | 'resetWindowZoom' |
  typeof exportActions[number], ActionIcon>;

type StaticCommand = Exclude<ActionCommandId, TableShortcutId | keyof ToolbarIcons>;

const replaceArrows: IconNode = [['path', { d: 'M2 7h11l-4-4M13 17H2l4 4' }]];

export const findIcons = {
  wholeWord: [
    ['ellipse', { cx: '6.5', cy: '11', rx: '3.5', ry: '4' }],
    ['ellipse', { cx: '17.5', cy: '11', rx: '3.5', ry: '4' }],
    ['path', { d: 'M10 7v8M14 3v12M2 18v3h20v-3' }]
  ],
  caseSensitive: [
    ['path', { d: 'M1.5 19 7 5l5.5 14M3.5 14h7M22 10v9' }],
    ['ellipse', { cx: '18.5', cy: '14.5', rx: '3.5', ry: '4.5' }]
  ],
  regex: [
    ['circle', { cx: '5', cy: '18.5', r: '2.5', fill: 'currentColor', stroke: 'none' }],
    ['path', { d: 'M15 2v14M9 5.5l12 7M9 12.5l12-7' }]
  ],
  replaceAll: [...replaceArrows, ['path', { d: 'M19 7.5v9M15 9.75l8 4.5M15 14.25l8-4.5' }]],
  review: [
    ['path', { d: 'M2 4h19M2 10h6M2 16h5M18 17l4 4' }],
    ['circle', { cx: '14.5', cy: '14', r: '4.5' }]
  ],
  clear: X,
  close: [['path', { d: 'M5 5l14 14M19 5 5 19' }]]
} satisfies Record<string, IconNode>;

export const commandIcons = {
  undoSelection: Undo2,
  redoSelection: Redo2,
  selectLine: TextSelect,
  matchingBracket: Brackets,
  syntaxLeft: ArrowLeft,
  syntaxRight: ArrowRight,
  selectSyntaxLeft: ArrowLeftToLine,
  selectSyntaxRight: ArrowRightToLine,
  toggleTabFocus: Keyboard,
  indentMore: IndentIncrease,
  indentLess: IndentDecrease,
  indentList: ListIndentIncrease,
  outdentList: ListIndentDecrease,
  indentSelection: AlignLeft,
  openTableMenu: Ellipsis,
  completeHtml: Code,
  undo: Undo2, redo: Redo2, plain: Clipboard, find: Search,
  replace: [...replaceArrows, ['path', { d: 'M16 10l3-3v10M16 17h6' }]],
  findPrevious: [['path', { d: 'M12 21V3M4 11l8-8 8 8' }]],
  findNext: [['path', { d: 'M12 3v18M4 13l8 8 8-8' }]],
  checkDocument: FileCheck2, viewHistory: History, organizeAttachments: FolderInput,
  boldItalic: Bold.map(([tag, attrs]) => [tag, { ...attrs, transform: 'translate(3 0) skewX(-12)' }]),
  bold: Bold, italic: Italic, inlineCode: Terminal, strike: Strikethrough, highlight: Highlighter,
  underline: Underline, kbd: Keyboard, link: Link, wikiLink: Brackets, image: Image,
  inlineMath: Sigma, blockMath: Sigma, superscript: Superscript, subscript: Subscript,
  linkTitle: Link, autoLink: Link, imageTitle: Image,
  heading1: Heading1, heading2: Heading2, heading3: Heading3, heading4: Heading4, heading5: Heading5, heading6: Heading6,
  headingUp: ChevronsUp, headingDown: ChevronsDown, headingId: Hash, lineBreak: CornerDownLeft,
  definition: BookOpenText, bullet: List, ordered: ListOrdered, taskList: SquareCheck, taskDone: ListChecks, quote: Quote,
  codeBlock: SquareCode, rule: Minus, formatHtml: BrushCleaning,
  insertTable: Table2, convert: TableProperties, cellBreak: CornerDownLeft, editCell: Pencil,
  copyMarkdown: Copy, copyCsv: Copy,
  all: TextSelect, expandSelection: Maximize, shrinkSelection: Minimize, nextOccurrence: TextSearch,
  skipOccurrence: SkipForward,
  splitCursors: [
    ['path', { d: 'M3 5h9M3 12h14M3 19h7M16 3v4M21 10v4M14 17v4' }]
  ],
  addCursor: TextCursorInput, lineComment: MessageSquare, selectionComment: MessageSquareText,
  moveUp: ArrowUp, moveDown: ArrowDown, copyUp: Copy, copyDown: Copy, deleteLine: Trash2,
  blankAbove: BetweenHorizontalStart, blankBelow: BetweenHorizontalEnd,
  navigateBack: ArrowLeft, navigateForward: ArrowRight, lastEdit: FilePenLine, goToLine: Hash,
  previousIssue: ChevronUp, nextIssue: ChevronDown, issueActions: Ellipsis, backToTop: ArrowUpToLine,
  foldAll: ChevronsDownUp, unfoldAll: ChevronsUpDown, toggleSection: ListCollapse, foldLevel: ListFilter,
  foldLevel2: Heading2, foldLevel3: Heading3, foldLevel4: Heading4, foldLevel5: Heading5, foldLevel6: Heading6,
  mode: ArrowLeftRight, preview: Eye, liveMode: FilePenLine, sourceMode: Code, previewMode: BookOpen,
  openFileTree: FolderTree, outline: ListTree, toggleToolbar: PanelTop, lineNumbers: Hash,
  alignSource: ArrowLeft, alignPreview: ArrowRight, fontLarger: AArrowUp, fontSmaller: AArrowDown,
  theme: Palette, settings: SlidersHorizontal, shortcutSettings: Keyboard, presetSettings: LayoutTemplate, previewPreset: LayoutTemplate
} satisfies Record<StaticCommand, IconNode>;
