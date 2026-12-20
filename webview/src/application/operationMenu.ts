import type { EditorCommandId } from '../../../src/foundation/editingPreferences';
import { commandContext } from '../../../src/application/editingPreferences';
import { shortcutSections } from './settingsCatalog';

export const documentActions: readonly (EditorCommandId | 'foldMenu')[] = [
  'checkDocument', 'viewHistory', 'navigateBack', 'navigateForward', 'lastEdit', 'organizeAttachments', 'outline',
  'toggleSection', 'foldMenu', 'goToLine', 'sidePreview', 'scrollSync', 'manageTableWidths', 'exportDocument'
];
export const exportActions = ['exportZip', 'exportHtml', 'exportHtmlWithContents', 'exportPdf', 'exportPdfWithContents',
  'exportDocx', 'exportDocxWithContents'] as const;
export const foldActions = ['foldAll', 'foldLevel2', 'foldLevel3', 'foldLevel4', 'foldLevel5', 'foldLevel6'] as const;
export const bulkFoldActions = ['foldAll', 'unfoldAll', ...foldActions.slice(1)] as const;
export const editorActions: readonly (EditorCommandId | 'tableMenu')[] = [
  'plain', 'headingUp', 'headingDown', 'taskDone', 'formatHtml', 'convert', 'cellBreak', 'tableMenu',
  'copyMarkdown', 'copyCsv', 'openTableMenu', 'editCell', 'expandSelection', 'shrinkSelection', 'nextOccurrence', 'skipOccurrence',
  'addCursor', 'splitCursors', 'lineComment', 'selectionComment', 'previousIssue', 'nextIssue', 'issueActions', 'mode', 'preview'
];
export const tableActions = shortcutSections.table.filter(id => commandContext(id) === 'table' && !editorActions.includes(id));
const excludedIds = [
  'quickActions', 'copy', 'cut', 'paste', 'selection', 'home', 'enter', 'tab', 'escape', 'delete', 'indent', 'tableNav'
] as const;
export const excludedActions = new Set<EditorCommandId>(excludedIds);
export type ActionCommandId = Exclude<EditorCommandId, typeof excludedIds[number]>;
export function isActionCommand(id: EditorCommandId): id is ActionCommandId {
  return !excludedActions.has(id);
}

// The host supplies Uri.toString() and checks file existence again before planning edits.
export function canOrganizeLocalAttachments(uri: string | null, editable: boolean): boolean {
  return editable && /^file:\/\/\/(?!%2f|%5c)[^/\\]/i.test(uri ?? '');
}

export function unavailableReason(id: EditorCommandId): readonly [string, string] {
  if (id === 'organizeAttachments') return ['需要可编辑的本地文档', 'Requires an editable local file'];
  if (id === 'openTableMenu') return ['需要在实时表格中编辑或选中单元格', 'Edit or select cells in a Live table'];
  if (id === 'completeHtml') return ['需要在 HTML 源码中启用自动补全', 'Requires HTML source with autocomplete enabled'];
  if (id === 'editCell') return ['需要实时表格中的多行单元格', 'Requires a multiline Live table cell'];
  if (id === 'sortAscending' || id === 'sortDescending') return ['需要实时表格中至少两行数据', 'Requires two Live table data rows'];
  if (commandContext(id) === 'table') return ['仅在适用的表格单元格内可用', 'Requires an eligible table cell'];
  if (id === 'sidePreview') return ['仅源码模式可用', 'Requires Source mode'];
  if (['scrollSync', 'alignSource', 'alignPreview'].includes(id)) return ['需要可用的侧边预览', 'Requires side preview'];
  if (id === 'toggleSection' || id.startsWith('fold') || id === 'unfoldAll') return ['需要对应章节', 'Requires a matching section'];
  if (id === 'undo' || id === 'redo') return ['没有对应的编辑历史', 'No matching edit history'];
  if (id === 'formatHtml') return ['需要 HTML 或块公式源码', 'Requires HTML or math block source'];
  if (id === 'taskDone') return ['需要任务项', 'Requires a task'];
  if (id === 'convert') return ['请选择可转换的表格文本', 'Select delimited text'];
  if (['previousIssue', 'nextIssue', 'issueActions'].includes(id)) return ['需要对应的规范问题', 'Requires a lint issue'];
  return ['当前位置不可用', 'Unavailable here'];
}
