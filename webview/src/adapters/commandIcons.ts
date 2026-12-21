import {
  IndentIncrease, IndentDecrease, ListIndentIncrease, ListIndentDecrease, AlignLeft,
  type IconNode, AArrowDown, AArrowUp, ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpToLine,
  BetweenHorizontalEnd, BetweenHorizontalStart, Bold, BookOpen, Brackets, BrushCleaning, ChevronDown,
  ChevronUp, ChevronsDown, ChevronsDownUp, ChevronsUp, ChevronsUpDown, Clipboard, CircleX,
  Code, Copy, CornerDownLeft, Ellipsis, Eye, FileCheck2, FileInput, FilePenLine, FolderInput,
  FolderTree, Hash, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Highlighter, History, Image,
  Italic, Keyboard, LayoutTemplate, Link, List, ListChecks, ListCollapse, ListFilter, ListOrdered,
  ListTree, Maximize, MessageSquare, MessageSquareText, Minimize, Minus, PanelTop, Pencil, Quote,
  Redo2, Replace, Search, SlidersHorizontal, Sigma, SquareCheck, SquareCode, Strikethrough, Subscript,
  Palette, Superscript, Table2, TableProperties, Terminal, TextCursorInput, TextSearch, TextSelect,
  Trash2, Underline, Undo2, BookOpenText, SkipForward, ArrowLeftToLine, ArrowRightToLine, Pin, PinOff, Unlink
} from 'lucide';
import type { ActionCommandId, exportActions } from '../application/operationMenu';
import type { TableShortcutId } from '../application/tableCommand';
export type ActionIcon = IconNode | (() => SVGElement | HTMLImageElement);

export const historyIcons = {
  exitComparison: CircleX,
  restore: FileInput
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
  undo: Undo2, redo: Redo2, plain: Clipboard, find: Search, replace: Replace,
  findPrevious: ArrowUp, findNext: ArrowDown, checkDocument: FileCheck2, viewHistory: History, organizeAttachments: FolderInput,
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
