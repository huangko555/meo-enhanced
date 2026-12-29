import { insertCurrentTimeExampleId, insertCurrentTimeExampleName, type CustomShortcut, type CustomShortcutAction, type EditorCommandId, type InputAssistance } from '../../../src/foundation/editingPreferences';
import { DEFAULT_EDITOR_CONTENT_WIDTH } from '../../../src/foundation/editorContentWidth';
import { getUiStrings, type UiLanguage } from './uiLanguage';
export const settingsCategories = {
  general: ['常规', 'General'],
  appearance: ['外观', 'Appearance'],
  typing: ['输入辅助', 'Input assistance'],
  images: ['图片与附件', 'Images & files'],
  presets: ['预览预设', 'Preview presets'],
  shortcuts: ['快捷键', 'Shortcuts'],
  extensions: ['扩展功能', 'Extensions'],
  about: ['关于', 'About']
} as const;
export type SettingsTab = keyof typeof settingsCategories;

export const aboutCatalog = [
  { id: 'project', section: 'aboutProject', title: ['项目主页', 'Project home'],
    description: ['在 VS Code 中，专注于 Markdown 写作。', 'A Markdown editor for VS Code.'],
    href: 'https://github.com/huangko555/meo-enhanced', keywords: ['关于 项目 版本 版本信息 免费开源 源码 系统 系统版本 复制 复制版本信息 环境 远程 架构', 'about project version information free open source repository GitHub VS Code VSCode system OS copy version info environment remote architecture'] },
  { id: 'feedback', section: 'aboutFeedback', title: ['问题反馈', 'Give feedback'],
    description: ['欢迎分享使用中遇到的问题，以及让编辑器更好用的想法。', 'Share a problem you encountered or an idea to improve the editor.'],
    href: 'https://github.com/huangko555/meo-enhanced/issues/new', keywords: ['反馈 问题 建议 帮助 支持', 'feedback issue bug suggestion help support'] },
  { id: 'afdian', section: 'aboutSupport', title: ['爱发电（支付宝 / 微信支付）', 'Afdian (Alipay / WeChat Pay)'],
    description: ['可自选金额。单次支持请选择 1 个月，并在付款前确认金额与续费设置。', 'Choose your own amount. For a one-time tip, select one month and check the amount and renewal settings before paying.'],
    href: 'https://afdian.com/a/meoenhanced', keywords: ['赞助 支持持续开发 打赏 捐赠 爱发电 支付宝 微信', 'sponsor support development donate donation tip Afdian Alipay WeChat Pay'] },
  { id: 'kofi', section: 'aboutSupport', title: ['Ko-fi', 'Ko-fi'],
    description: ['一次性打赏，可自选金额。', 'One-time tips with an amount you choose.'],
    href: 'https://ko-fi.com/meoenhanced', keywords: ['赞助 支持持续开发 打赏 捐赠 国际', 'sponsor support development donate donation tip international Ko-fi'] }
] as const;

export const whitespaceChoices = [
  ['follow', '跟随 VS Code', 'Follow VS Code'],
  ['none', '不显示', 'None'],
  ['selection', '仅选中区域', 'Selection'],
  ['trailing', '仅行尾', 'Trailing'],
  ['boundary', '边界空白', 'Boundary'],
  ['all', '全部显示', 'All']
] as const;

export const appearanceCatalog = [
  { id: 'fontSize', title: ['字号', 'Font size'], description: ['用于编辑、预览和导出。选择“自动”时跟随 VS Code 编辑器字号。', 'Applies to editing, preview and export. Auto uses the VS Code font size.'], keywords: ['字号大小 字体大小 文字大小 放大 缩小 缩放 自动字号 自定义字号 排版', 'font size text size zoom scale larger smaller auto custom typography'], advanced: false },
  { id: 'mouseWheelZoom', title: ['滚轮调整字号', 'Mouse wheel font size'], description: ['调整后切换为自定义字号。', 'Adjusting the font size switches Auto to Custom.'], keywords: ['Ctrl + 滚轮调整字号 Cmd + 滚轮调整字号 鼠标 滚轮 滚动 缩放 放大 缩小 字号 字体大小 启用 禁用 开启 关闭', 'Ctrl + wheel font size Cmd + wheel font size mouse wheel scroll zoom enable disable on off'], advanced: false },
  { id: 'lineHeight', title: ['行间距', 'Line spacing'], description: ['适用于实时模式、源码模式和默认预览预设。', 'Applies to Live, Source and the Default preview preset.'], keywords: ['行距 行间距 行高 Live Source 1.5 倍 疏密 紧凑 宽松 排版 倍数', 'line height line-height spacing leading density compact loose typography multiplier'], advanced: false, beta: true },
  { id: 'renderWhitespace', title: ['显示空白字符', 'Render whitespace'], description: ['在源码模式下，将空格显示为 ·，将制表符显示为 →。', 'In Source, show spaces as · and tabs as →.'], keywords: ['呈现空白字符 空格点 缩进 连续空格 行首 行尾 半角空格 ' + whitespaceChoices.map(choice => choice[1]).join(' '), 'editor.renderWhitespace whitespace spaces tabs indentation leading consecutive trailing ' + whitespaceChoices.map(choice => choice[2]).join(' ')], advanced: false },
  { id: 'liveWhitespace', title: ['在实时模式中也显示空白字符', 'Show whitespace in Live'], description: ['使用与源码模式相同的显示方式。', 'Use the same whitespace setting as Source.'], keywords: ['呈现空白字符 空格 制表符 缩进 实时预览', 'render whitespace spaces tabs indentation live preview'], advanced: false },
  { id: 'mode', title: ['界面主题', 'UI theme'], description: ['自动模式跟随 VS Code 主题。', 'Auto follows the VS Code theme.'], keywords: ['模式 主题 深色 暗色 夜间 浅色 亮色 自动 跟随 外观', 'mode theme dark night light auto appearance'], advanced: false },
  { id: 'surface', title: ['界面背景', 'UI background'], description: ['工具栏、面板和弹出菜单。', 'Toolbars, panels and pop-up menus.'], keywords: ['背景 底色 面板 菜单', 'background surface panel menu'], advanced: false },
  { id: 'documentBackground', title: ['文档背景', 'Document background'], description: ['用于实时模式、源码模式、文档目录和默认预览预设。', 'Background for Live, Source, outline and default preview.'], keywords: ['正文 文档 背景 底色 画布', 'document content background canvas live source'], advanced: false },
  { id: 'text', title: ['界面文字', 'UI text'], description: ['控件文字与图标共用的颜色。', 'Shared text and icon color for controls.'], keywords: ['前景 字体 图标 文字', 'foreground text font icon'], advanced: false },
  { id: 'caret', title: ['光标颜色', 'Cursor color'], description: [], keywords: ['光标 插入点 游标 实时 源码 文本', 'cursor caret insertion point Live Source text'], advanced: false },
  { id: 'accent', title: ['操作强调', 'Action accent'], description: ['开关、焦点与操作状态的强调色。', 'Accent for switches, focus and action states.'], keywords: ['强调 开关 焦点 选中', 'accent switch focus selected'], advanced: false },
  { id: 'textEmphasis', title: ['标题与列表', 'Headings and lists'], description: ['用于实时模式下的标题和列表标记、目录高亮及菜单匹配文字。默认沿用源码模式的标题颜色。', 'Live headings, list markers, outline emphasis and menu matches. Follows Source heading color by default.'], keywords: ['内容强调 标题 列表 圆点 编号 目录 斜杠 匹配', 'content emphasis heading list bullet number outline slash match'], advanced: false },
  { id: 'link', title: ['链接', 'Links'], description: ['用于实时模式下的正文链接、表格链接、脚注引用及其浅色背景。默认沿用源码模式的链接颜色。', 'Live text and table links, footnote references and tint. Follows Source link color by default.'], keywords: ['链接 超链接 脚注 引用 底色', 'link hyperlink footnote reference tint'], advanced: false },
  { id: 'success', title: ['成功', 'Success'], description: [], keywords: ['成功 状态 高级 文字 图标', 'success status advanced text icons'], advanced: true },
  { id: 'warning', title: ['警告', 'Warning'], description: [], keywords: ['警告 状态 高级 文字 图标', 'warning status advanced text icons'], advanced: true },
  { id: 'danger', title: ['危险', 'Danger'], description: ['用于错误提示和危险操作的文字及图标。', 'Text and icons for errors and destructive actions.'], keywords: ['危险 错误 状态 高级', 'danger error status advanced'], advanced: true }
] as const;
export const previewPresetSearchKeywords = {
  list: ['预览 预设 自定义 内置 启用 显示 隐藏 导出预设 Preview presets custom built-in enable show hide export preset'],
  import: ['预览 预设 导入 更新 文件夹 ID Preview presets import update folder'],
  guide: ['预览 预设 制作 指南 帮助 示例 GitHub Preview presets creation guide help authoring examples']
} as const;
export const checkCountLabel = (count: number, language: UiLanguage) => language === 'zh-CN'
  ? count + ' 项结果' : count + (count === 1 ? ' finding' : ' findings');
export const settingsText = (language: UiLanguage, chinese: string, english: string) => language === 'zh-CN' ? chinese : english;
export function customShortcutTitle(shortcut: Pick<CustomShortcut, 'id' | 'name' | 'useDefaultName'>, language: UiLanguage): string {
  return shortcut.id === insertCurrentTimeExampleId && shortcut.useDefaultName
    ? settingsText(language, '示例 · 插入当前时间', insertCurrentTimeExampleName)
    : shortcut.name;
}
export function customShortcutActionTitle(action: CustomShortcutAction, language: UiLanguage): string {
  if (action.type === 'command') return commandTitle(action.command, language);
  if (action.type === 'snippet') return settingsText(language, ...customShortcutActionTitles.snippet);
  const mode = getUiStrings(language)[action.mode];
  return settingsText(language, '切换到' + mode + '模式', 'Switch to ' + mode);
}
export const generalSections = ['interface', 'display', 'table', 'opening', 'math', 'checks'] as const;
export const typingSections = ['candidates', 'symbols', 'structure', 'paste'] as const;
export type TypingSection = typeof typingSections[number];
export const sectionTitles = {
  customShortcuts: ['自定义动作', 'Custom actions'],
  appearanceMode: ['界面模式', 'Interface mode'], appearanceTypography: ['文档排版', 'Document typography'], appearanceColors: ['基础颜色', 'Basic colors'], appearanceAdvanced: ['高级颜色', 'Advanced colors'],
  checks: ['文档检查', 'Document check'],
  math: ['公式语法', 'Math syntax'],
  display: ['文档设置', 'Document settings'], opening: ['打开文档时', 'Opening documents'], interface: ['界面设置', 'Interface'],
  presetList: ['预设列表', 'Preset list'], presetFiles: ['导入与制作', 'Import and authoring'],
  aboutProject: ['MEO Enhanced', 'MEO Enhanced'], aboutFeedback: ['问题与建议', 'Questions and ideas'], aboutSupport: ['支持持续开发', 'Support development'],
  symbols: ['符号与选区', 'Symbols and selections'], structure: ['列表与结构', 'Lists and structure'], paste: ['粘贴', 'Pasting'], candidates: ['输入候选', 'Suggestions'],
  document: ['文档与编辑', 'Document and editing'], format: ['文字格式', 'Text formatting'], blocks: ['段落与块', 'Paragraphs and blocks'],
  table: ['表格', 'Tables'], selection: ['选择与光标', 'Selections and cursors'], lines: ['行操作与注释', 'Lines and comments'], navigation: ['导航与折叠', 'Navigation and folding'], views: ['视图与设置', 'Views and settings']
} as const;
export const customShortcutScopeTitles = {
  global: ['编辑器全局', 'Editor-wide'],
  editor: ['编辑区（实时和源码模式）', 'Editing area (Live / Source)'],
  live: ['仅实时模式编辑区', 'Live editing area only'],
  source: ['仅源码模式编辑区', 'Source editing area only']
} as const;
export const customShortcutSearchKeywords = [
  '自定义快捷键 自定义命令 快捷键 按键 绑定 多段按键 动作 命令 模板 片段 序列',
  'custom shortcuts custom commands keybindings keyboard chord action command template snippet sequence'
] as const;
export const customShortcutActionTitles = {
  snippet: ['插入片段', 'Insert snippet'],
  mode: ['切换到指定模式', 'Switch to a specific mode']
} as const;
export const typingCatalog: readonly { key: keyof InputAssistance; section: TypingSection; title: readonly [string, string]; description?: readonly [string, string]; detail?: readonly [string, string] }[] = [
  { key: 'selectionToolbar', section: 'symbols', title: ['选区工具栏', 'Selection toolbar'], description: ['选中文字后显示常用格式工具栏。', 'Show common formatting actions when text is selected.'] },
  { key: 'selectInlineCodeOnDoubleClick', section: 'symbols', title: ['双击选中整段行内代码', 'Select entire inline code on double-click'], description: ['在实时和源码模式下选中全部内容，不含两侧的反引号。', 'Select the contents without the surrounding backticks in Live and Source modes.'] },
  { key: 'wrapSelection', section: 'symbols', title: ['用符号包裹选中文字', 'Wrap selected text with symbols'], detail: ['支持 () [] {} <>、引号、* _ ~ $ ^ =、` 和 ``，以及（）【】“”‘’《》「」『』。= 输入两次形成高亮。反引号长度会避开选中内容中的反引号。', 'Supports () [] {} <>, quotes, * _ ~ $ ^ =, ` and ``, plus Chinese brackets and quotes. Press = twice for highlight. Backtick length adapts to the selected text.'] },
  { key: 'pairMode', section: 'symbols', title: ['自动补全符号', 'Complete symbol pairs'], description: ['输入左符号或 <!-- 时补出闭合标记，光标留在中间。', 'Complete an opening symbol or <!-- and leave the cursor inside.'] },
  { key: 'skipMode', section: 'symbols', title: ['跳过已有右符号', 'Skip an existing closing symbol'] },
  { key: 'deleteMode', section: 'symbols', title: ['退格删除空符号对', 'Backspace in an empty pair'] },
  { key: 'lists', section: 'structure', title: ['自动续写列表', 'Continue lists automatically'], description: ['按 Enter 添加下一项。在空白项上再按 Enter 退出列表。', 'Enter continues lists and tasks. Enter on an empty item exits the list.'] },
  { key: 'renumberOrderedLists', section: 'structure', title: ['自动整理有序列表编号', 'Renumber ordered lists automatically'], description: ['关闭后保留原有编号，不影响列表续写。', 'Turn off to keep existing numbers without affecting list continuation.'] },
  { key: 'showPasteOptions', section: 'paste', title: ['显示粘贴选项', 'Show paste options'], description: ['粘贴后，单按 Ctrl 可展开或收起粘贴选项。', 'Press Ctrl on its own after pasting to open or close the menu.'] },
  { key: 'pasteHtml', section: 'paste', title: ['粘贴时保留常用格式', 'Keep common formatting when pasting'], description: ['将网页或文档中的标题、列表和文字格式转换为 Markdown。', 'Convert headings, lists and common text styles from HTML to Markdown.'] },
  { key: 'convertTables', section: 'paste', title: ['将粘贴的单元格转为 Markdown 表格', 'Paste spreadsheet cells as a Markdown table'], description: ['粘贴到正文时，第一行用作表头。CSV 文本请使用“转换选中表格文本”命令。', 'When pasting into the document body, the first row becomes the header. For CSV text, use “Convert selected table text”.'] },
  { key: 'pasteUrl', section: 'paste', title: ['粘贴网址时为选中文字添加链接', 'Link selected text when pasting a URL'], description: ['保留选中的文字作为链接名称。在代码中粘贴时保留网址原文。', 'The selected text becomes the link label. URLs pasted into code stay as plain text.'] },
  { key: 'documentSuggestions', section: 'candidates', title: ['文档、路径和标题候选', 'Document, path and heading suggestions'], description: ['输入链接或双链时，列出可插入的文档、路径和标题。', 'Show suggestions while writing a link or wiki link. Choose one to insert it.'] },
  { key: 'slash', section: 'candidates', title: ['斜杠命令', 'Slash commands'], description: ['在正文中输入 / 搜索命令。输入 /table3x4 可插入 4 列、3 行数据的表格。', 'Type / in prose to search commands. /table3x4 inserts 3 data rows × 4 columns.'] },
  { key: 'emoji', section: 'candidates', title: ['表情名称候选', 'Emoji name suggestions'], description: ['输入 :名称 并选择候选后插入表情；未选择时保留原文。', 'Type :name and choose a suggestion to insert an emoji. Unselected text stays literal.'] },
  { key: 'math', section: 'candidates', title: ['公式自动补全', 'Math autocomplete'], description: ['在公式内输入反斜杠和命令名称显示候选，选择后用 Tab 填写参数。', 'Type a backslash and command name in math to show suggestions. Use Tab to fill template arguments.'] },
  { key: 'html', section: 'candidates', title: ['HTML 自动补全', 'HTML autocomplete'], description: ['编辑 HTML 时显示标签、属性和预设属性值候选。', 'Suggest tags, attributes and predefined values while editing HTML.'] },
  { key: 'slashPreferAbove', section: 'candidates', title: ['候选菜单优先在上方显示', 'Prefer suggestion menus above'], description: ['减少与输入法候选窗口的重叠。', 'Helps keep suggestions clear of the IME candidate window.'] }
];
export const tablePasteContexts = [
  { title: ['正文', 'Prose'], description: ['开启时将 Excel 等复制的单元格转换为表格，关闭时保留文本。', 'When enabled, convert cells copied from Excel and other spreadsheets to a table. Otherwise, keep the text.'] },
  { title: ['已有表格', 'Existing table'], description: ['从当前单元格覆盖并按需扩展，可能替换已有内容；不受这个开关影响。', 'Fill from the current cell and expand as needed. This can overwrite existing content and applies regardless of this switch.'] },
  { title: ['代码', 'Code'], description: ['代码块和行内代码保留文本，不做格式转换。', 'Code blocks and inline code keep the text without format conversion.'] }
] as const;
export const shortcutDescriptions: Partial<Record<EditorCommandId, readonly [string, string]>> = {
  openTableMenu: ['在实时表格中打开行、列或整表操作菜单，保留当前选区。', 'Open row, column or table actions in a Live table without changing the selection.'],
  completeHtml: ['在 HTML 源码中显示候选，需要启用 HTML 自动补全。', 'Show suggestions inside HTML source when HTML autocomplete is enabled.'],
  undoSelection: ['仅恢复之前的选区或光标位置，不撤销正文。', 'Restore the previous selection or cursor position without undoing text edits.'],
  redoSelection: ['仅重做选区或光标变化，不改动正文。', 'Redo a selection or cursor change without editing text.'],
  toggleTabFocus: ['开启后，Tab 和 Shift+Tab 在控件之间移动焦点。', 'When enabled, Tab and Shift+Tab move focus between controls.'],
  blankBelow: ['在正文下方插入空行。编辑块公式时结束编辑。', 'Insert a blank line below the text, or finish editing a display formula.'],
  rowBelow: ['在当前表格行下方插入新行，光标保留在同一列。', 'Insert a table row below and stay in the current column.'],
  indentSelection: ['按当前语言的缩进规则调整所选行或当前行。', 'Reindent selected lines or the current line using the active language rules.'],
  sortAscending: ['在实时表格内按当前列的显示内容排序。', 'Sort a Live table by the displayed values of the current column.'],
  sortDescending: ['在实时表格内按当前列的显示内容排序。', 'Sort a Live table by the displayed values of the current column.'],
  editCell: ['在实时表格内编辑含多行内容的单元格。', 'Edit a multiline cell in a Live table.'],
  formatHtml: ['整理当前 HTML 片段或块状公式的缩进与换行；仅在块源码内生效。', 'Arrange indentation and line breaks in the current HTML fragment or formula block; available inside its source.'],
  copy: ['表格多格选区按行列复制，可粘贴到 Excel 等电子表格。', 'Copy selected table cells as rows and columns for pasting into spreadsheets such as Excel.'],
  plain: ['跳过富格式转换；合法 Markdown 仍按当前模式显示。', 'Bypass rich format conversion. Valid Markdown still displays according to the current mode.'],
  tableNav: ['在表格内切换单元格。Windows 上在末格按 Tab 新增一行。', 'Move between table cells. On Windows, Tab in the last cell adds a row.'],
  lineComment: ['注释当前行或选区涉及的完整行；在注释内执行可取消。', 'Comment the current line or all selected lines. Run inside a comment to remove its markers.'],
  selectionComment: ['注释所选文字；未选择时插入空注释。', 'Comment the selected text, or insert an empty comment at the cursor.'],
  copyCsv: ['复制选区或当前表格的单元格源码，以 CSV 编码。', 'Copy the cell source from the selection or current table, encoded as CSV.']
};
export function modeOptions(key: 'pairMode' | 'skipMode' | 'deleteMode', language: UiLanguage) {
  const labels = key === 'pairMode' ? [['按上下文补全', 'Complete where appropriate'], ['始终补全', 'Always complete'], ['不自动补全', 'Do not complete']]
    : key === 'skipMode' ? [['只跳过自动补出的右符号', 'Skip only automatically inserted symbols'], ['跳过所有匹配的右符号', 'Skip every matching symbol'], ['始终插入新符号', 'Always insert another symbol']]
    : [['只删除自动补出的空符号对', 'Delete only automatically inserted empty pairs'], ['删除所有空符号对', 'Delete every empty pair'], ['只删除一个字符', 'Delete one character']];
  return (['smart', 'always', 'off'] as const).map((value, index) => ({ value, label: settingsText(language, labels[index][0], labels[index][1]) }));
}
export const shortcutSections = {
  document: ['save', 'saveAs', 'undo', 'redo', 'copy', 'cut', 'paste', 'plain', 'delete', 'find', 'replace', 'checkDocument', 'viewHistory', 'organizeAttachments', 'findPrevious', 'findNext', 'manageTableWidths', 'exportDocument', 'exportZip', 'exportHtml', 'exportHtmlWithContents', 'exportPdf', 'exportPdfWithContents', 'exportDocx', 'exportDocxWithContents'],
  format: ['bold', 'italic', 'inlineCode', 'strike', 'highlight', 'underline', 'kbd', 'link', 'wikiLink', 'image', 'inlineMath', 'blockMath', 'boldItalic', 'superscript', 'subscript', 'linkTitle', 'autoLink', 'imageTitle'],
  blocks: ['heading1', 'heading2', 'heading3', 'heading4', 'heading5', 'heading6', 'headingUp', 'headingDown', 'bullet', 'ordered', 'taskList', 'taskDone', 'quote', 'codeBlock', 'rule', 'formatHtml', 'completeHtml', 'indent', 'indentMore', 'indentLess', 'indentList', 'outdentList', 'indentSelection', 'toggleTabFocus', 'enter', 'tab', 'headingId', 'lineBreak', 'definition'],
  table: ['insertTable', 'openTableMenu', 'convert', 'tableNav', 'cellBreak', 'rowAbove', 'rowBelow', 'rowDelete', 'moveRowUp', 'moveRowDown', 'columnBefore', 'columnAfter', 'columnDelete', 'moveColumnLeft', 'moveColumnRight', 'alignLeft', 'alignCenter', 'alignRight', 'copyMarkdown', 'copyCsv', 'sortAscending', 'sortDescending', 'editCell'],
  selection: ['all', 'selectLine', 'undoSelection', 'redoSelection', 'syntaxLeft', 'syntaxRight', 'selectSyntaxLeft', 'selectSyntaxRight', 'matchingBracket', 'selection', 'home', 'expandSelection', 'shrinkSelection', 'nextOccurrence', 'skipOccurrence', 'addCursor', 'splitCursors'],
  lines: ['lineComment', 'selectionComment', 'moveUp', 'moveDown', 'copyUp', 'copyDown', 'deleteLine', 'blankAbove', 'blankBelow'],
  navigation: ['navigateBack', 'navigateForward', 'lastEdit', 'goToLine', 'toggleSection', 'foldAll', 'unfoldAll', 'foldLevel', 'previousIssue', 'nextIssue', 'issueActions', 'backToTop', 'foldLevel2', 'foldLevel3', 'foldLevel4', 'foldLevel5', 'foldLevel6'],
  views: ['quickActions', 'mode', 'preview', 'openFileTree', 'resetWindowZoom', 'escape', 'outline', 'toggleToolbar', 'settings', 'liveMode', 'sourceMode', 'previewMode', 'sidePreview', 'scrollSync', 'alignPreview', 'alignSource', 'lineNumbers', 'contentWidth', 'fontLarger', 'fontSmaller', 'outlineMode', 'outlineSide', 'previewPreset', 'theme', 'shortcutSettings', 'presetSettings']
} as const satisfies Record<string, readonly EditorCommandId[]>;
function exportTitle(key: Extract<EditorCommandId, `export${string}`>): readonly [string, string] {
  return [getUiStrings('zh-CN')[key], getUiStrings('en')[key]];
}

export const commandTitles: Record<EditorCommandId, readonly [string, string]> = {
  organizeAttachments: ['整理文档附件', 'Organize attachments'],
  goToLine: ['跳转到行', 'Go to line'],
  toggleSection: ['折叠或展开当前章节', 'Toggle current section fold'],
  foldAll: ['折叠所有章节', 'Fold all sections'],
  unfoldAll: ['展开所有章节', 'Expand all sections'],
  foldLevel: ['按标题级别折叠…', 'Fold by heading level…'],
  outline: ['文档目录', 'Document outline'],
  toggleToolbar: ['切换完整或精简工具栏', 'Toggle full or compact toolbar'],
  settings: ['打开设置', 'Open settings'],
  previousIssue: ['上一个规范问题', 'Previous lint issue'],
  nextIssue: ['下一个规范问题', 'Next lint issue'],
  issueActions: ['显示当前规范问题的操作', 'Show lint actions'],
  findPrevious: ['上一个查找匹配项', 'Previous search result'],
  findNext: ['下一个查找匹配项', 'Next search result'],
  manageTableWidths: [getUiStrings('zh-CN').manageTableWidths, getUiStrings('en').manageTableWidths],
  exportDocument: ['导出文档…', 'Export document…'],
  exportZip: exportTitle('exportZip'),
  exportHtml: exportTitle('exportHtml'),
  exportHtmlWithContents: exportTitle('exportHtmlWithContents'),
  exportPdf: exportTitle('exportPdf'),
  exportPdfWithContents: exportTitle('exportPdfWithContents'),
  exportDocx: exportTitle('exportDocx'),
  exportDocxWithContents: exportTitle('exportDocxWithContents'),
  backToTop: ['回到顶部', 'Back to top'],
  foldLevel2: ['折叠至二级标题', 'Fold to heading level 2'],
  foldLevel3: ['折叠至三级标题', 'Fold to heading level 3'],
  foldLevel4: ['折叠至四级标题', 'Fold to heading level 4'],
  foldLevel5: ['折叠至五级标题', 'Fold to heading level 5'],
  foldLevel6: ['折叠至六级标题', 'Fold to heading level 6'],
  liveMode: ['切换到实时模式', 'Switch to Live'],
  sourceMode: ['切换到源码模式', 'Switch to Source'],
  previewMode: ['切换到预览模式', 'Switch to Preview'],
  sidePreview: ['切换侧边预览', 'Toggle side preview'],
  scrollSync: ['切换同步滚动', 'Toggle synchronized scrolling'],
  alignPreview: ['按源码对齐预览', 'Align preview to source'],
  alignSource: ['按预览对齐源码', 'Align source to preview'],
  lineNumbers: ['切换行号显示', 'Toggle line numbers'],
  contentWidth: ['切换文档限宽', 'Toggle content width limit'],
  fontLarger: ['增大编辑器字号', 'Increase editor font size'],
  fontSmaller: ['减小编辑器字号', 'Decrease editor font size'],
  outlineMode: ['切换固定或浮动目录', 'Toggle fixed or floating outline'],
  outlineSide: ['将目录切换到另一侧', 'Switch outline side'],
  previewPreset: ['切换预览预设…', 'Select preview preset…'],
  theme: ['切换界面主题…', 'Choose appearance…'],
  shortcutSettings: ['打开快捷键设置', 'Open shortcut settings'],
  presetSettings: ['打开预览预设设置', 'Open preview preset settings'],
  boldItalic: ['粗斜体', 'Bold and italic'],
  superscript: ['上标', 'Superscript'],
  subscript: ['下标', 'Subscript'],
  linkTitle: ['插入带提示的链接', 'Insert link with title'],
  autoLink: ['插入网址或邮箱', 'Insert auto link'],
  imageTitle: ['插入带提示的图片', 'Insert image with title'],
  headingId: ['插入标题锚点', 'Insert heading anchor'],
  lineBreak: ['插入段内换行', 'Insert hard line break'],
  definition: ['插入术语与定义', 'Insert definition list'],
  sortAscending: ['按当前列升序排列', 'Sort column ascending'],
  sortDescending: ['按当前列降序排列', 'Sort column descending'],
  undoSelection: ['撤销选区变化', 'Undo selection change'],
  redoSelection: ['重做选区变化', 'Redo selection change'],
  selectLine: ['选中当前行', 'Select current line'],
  matchingBracket: ['跳转到匹配括号', 'Go to matching bracket'],
  syntaxLeft: ['按语法结构向左移动', 'Move left by syntax'],
  syntaxRight: ['按语法结构向右移动', 'Move right by syntax'],
  selectSyntaxLeft: ['按语法结构向左选择', 'Select left by syntax'],
  selectSyntaxRight: ['按语法结构向右选择', 'Select right by syntax'],
  toggleTabFocus: ['切换 Tab 焦点导航', 'Toggle Tab focus mode'],
  indentMore: ['增加行缩进', 'Indent lines'],
  indentLess: ['减少行缩进', 'Outdent lines'],
  indentList: ['增加列表缩进', 'Indent list items'],
  outdentList: ['减少列表缩进', 'Outdent list items'],
  indentSelection: ['自动调整选区缩进', 'Reindent selection'],
  openTableMenu: ['打开表格操作菜单', 'Open table actions menu'],
  completeHtml: ['手动唤起 HTML 补全', 'Show HTML completions'],
  editCell: ['编辑整个单元格', 'Edit entire cell'],
  quickActions: ['快捷操作', 'Quick actions'],
  navigateBack: ['文档内后退', 'Go back in document'], navigateForward: ['文档内前进', 'Go forward in document'],
  lastEdit: ['返回最后编辑位置', 'Go to last edit'], checkDocument: ['检查文档', 'Check document'],
  viewHistory: [getUiStrings('zh-CN').viewHistory, getUiStrings('en').viewHistory],
  openFileTree: ['打开文件树', 'Open file tree'],
  resetWindowZoom: ['恢复窗口实际大小', 'Reset window zoom'],
  formatHtml: ['格式化当前块', 'Format current block'],
  save: ['保存', 'Save'], saveAs: ['另存为…', 'Save as…'], undo: ['撤销', 'Undo'], redo: ['重做', 'Redo'], find: ['查找', 'Find'], replace: ['替换', 'Replace'], all: ['全选', 'Select all'], copy: ['复制', 'Copy'], cut: ['剪切', 'Cut'], paste: ['粘贴', 'Paste'], plain: ['粘贴为纯文本', 'Paste as plain text'],
  bold: ['粗体', 'Bold'], italic: ['斜体', 'Italic'], inlineCode: ['行内代码', 'Inline code'], strike: ['删除线', 'Strikethrough'], highlight: ['高亮', 'Highlight'], underline: ['下划线', 'Underline'], kbd: ['按键样式', 'Keyboard style'], link: ['链接', 'Link'], wikiLink: ['双链', 'Wiki link'], image: ['图片', 'Image'], inlineMath: ['行内公式', 'Inline math'], blockMath: ['块公式', 'Math block'],
  heading1: ['一级标题', 'Heading 1'], heading2: ['二级标题', 'Heading 2'], heading3: ['三级标题', 'Heading 3'], heading4: ['四级标题', 'Heading 4'], heading5: ['五级标题', 'Heading 5'], heading6: ['六级标题', 'Heading 6'], headingUp: ['提升标题级别', 'Promote heading'], headingDown: ['降低标题级别', 'Demote heading'], bullet: ['无序列表', 'Bullet list'], ordered: ['有序列表', 'Numbered list'], taskList: ['任务列表', 'Task list'], taskDone: ['切换任务完成状态', 'Toggle task completion'], quote: ['引用', 'Blockquote'], codeBlock: ['代码块', 'Code block'], rule: ['分割线', 'Horizontal rule'], indent: ['缩进与取消缩进', 'Indent and outdent'],
  insertTable: ['插入表格', 'Insert table'], tableNav: ['单元格导航', 'Cell navigation'], cellBreak: ['单元格内换行', 'Line break in a cell'], rowAbove: ['上方插入行', 'Insert row above'], rowBelow: ['下方插入行', 'Insert row below'], rowDelete: ['删除行', 'Delete row'], columnBefore: ['左侧插入列', 'Insert column before'], columnAfter: ['右侧插入列', 'Insert column after'], columnDelete: ['删除列', 'Delete column'], moveRowUp: ['上移行', 'Move row up'], moveRowDown: ['下移行', 'Move row down'], moveColumnLeft: ['左移列', 'Move column left'], moveColumnRight: ['右移列', 'Move column right'], alignLeft: ['左对齐', 'Align left'], alignCenter: ['居中对齐', 'Align center'], alignRight: ['右对齐', 'Align right'], copyMarkdown: ['复制为 Markdown 表格', 'Copy as Markdown table'], copyCsv: ['复制为 CSV', 'Copy as CSV'], convert: ['转换选中表格文本', 'Convert selected table text'],
  selection: ['扩展文本选区', 'Extend text selection'], home: ['行首与行尾', 'Line start and end'], expandSelection: ['扩大语义选区', 'Expand syntax selection'], shrinkSelection: ['缩小语义选区', 'Shrink syntax selection'], nextOccurrence: ['选择下一处相同内容', 'Select next occurrence'], skipOccurrence: ['跳过当前匹配', 'Skip current occurrence'], addCursor: ['向下添加光标', 'Add cursor below'], splitCursors: ['为选中各行添加光标', 'Add cursors to selected lines'],
  lineComment: ['切换行注释', 'Toggle line comment'], selectionComment: ['切换选区注释', 'Toggle selection comment'],
  moveUp: ['上移当前行或块', 'Move line or block up'], moveDown: ['下移当前行或块', 'Move line or block down'], copyUp: ['向上复制行或块', 'Copy line or block above'], copyDown: ['向下复制行或块', 'Copy line or block below'], deleteLine: ['删除当前行或块', 'Delete line or block'], blankAbove: ['上方插入空行', 'Insert blank line above'], blankBelow: ['下方插入空行', 'Insert blank line below'], mode: ['切换实时与源码', 'Toggle Live and Source'], preview: ['切换预览', 'Toggle Preview'], enter: ['换行与续写', 'Newline and continuation'], tab: ['导航与缩进', 'Navigation and indentation'], escape: ['关闭当前操作', 'Dismiss current interaction'], delete: ['删除内容', 'Delete content']
};
export function commandTitle(command: EditorCommandId, language: UiLanguage): string { const [zh, en] = commandTitles[command]; return settingsText(language, zh, en); }

type SearchKeywords = readonly [string, string];
/** Search aliases belong to the setting, and are indexed in both languages. */
export const generalSearchKeywords = {
  markdownlint: ['Markdown 规范 语法 格式 校验 检查文档', 'markdownlint Markdown rules lint style check document'],
  lintTrigger: ['检查时机 输入 保存 手动 自动', 'markdownlint trigger on type save manual auto'],
  lintRules: ['全局规则 配置规则 markdownlint 忽略 推荐 官方默认 自定义', 'global configure rules markdownlint ignore recommended official defaults custom'],
  lintOnSave: ['保存时修复 自动修复 格式化', 'markdownlint fix on save automatic fixes'],
  writingSuggestions: ['写作建议 中英文 间距 标点 待办', 'writing suggestions spacing punctuation TODO'],
  latexDelimiters: ['公式 数学 LaTeX 定界符 分隔符 括号 反斜杠 ChatGPT', 'math formula LaTeX delimiters brackets backslash ChatGPT'],
  toolbarLayout: ['工具栏 菜单栏 完整 精简 插入', 'toolbar full compact insert'],
  lineNumbers: ['行号 行数 行编号 边栏', 'line numbers numbering gutter'],
  foldCode: ['代码折叠 收起代码 展开代码 长代码', 'code folding collapse expand long code'],
  width: ['内容宽度 文档宽度 限制文档宽度 最大文档宽度 页面宽度 最大宽度 限宽 版心 阅读宽度', 'content width limit document width page width max width reading width wrap'],
  widthValue: [`最大内容宽度 限制文档宽度 最大文档宽度 像素 自定义宽度 版心 阅读宽度 限宽 400 ${DEFAULT_EDITOR_CONTENT_WIDTH} 2400`, `maximum document width maximum content width limit document width max document width pixels px custom reading column 400 ${DEFAULT_EDITOR_CONTENT_WIDTH} 2400`],
  boldHeadings: ['标题加粗 标题字重 标题粗细', 'heading bold weight title thickness'],
  rememberWidths: ['在本地记住表格列宽 记住列宽 保存列宽 列宽记忆 恢复列宽 本地 优先展开', 'remember table widths locally save restore column widths priorities'],
  clearWidths: ['清除列宽 清除所有文档的列宽记忆 重置列宽 恢复自动列宽 取消优先展开', 'clear saved widths reset table column widths automatic priorities'],
  stickyHeader: ['表格浮动表头 表头固定 固定表头 冻结表头 表头吸顶 表格滚动 实时模式', 'live sticky header freeze pin table header scrolling'],
  defaultComparison: ['默认对比模式 对比版本 比较基线 变更标记 修改前 保存 Git', 'compare against diff baseline change markers saved version edits Git HEAD'],
  restorePosition: ['恢复阅读位置 恢复位置 记住位置 继续阅读 阅读进度 上次位置 上次阅读位置', 'restore remember position resume reading progress last location'],
  language: ['语言 中文 英文 英语 简体 翻译 本地化 自动', 'language Chinese English translation localization locale automatic'],
} as const satisfies Record<string, SearchKeywords>;
export const typingSearchKeywords: Readonly<Record<keyof InputAssistance, SearchKeywords>> = {
  selectionToolbar: ['浮动工具栏 选中工具条 格式工具栏 选区菜单', 'floating toolbar selection menu formatting popover'],
  selectInlineCodeOnDoubleClick: ['行内代码 内联代码 双击 全选 选词 选区 反引号', 'inline code double click select all word selection backticks'],
  wrapSelection: ['选中文字后包裹符号 符号包裹 环绕选区 成对包围 括号 引号 中文符号 高亮', 'surround selection enclosing brackets quotes Chinese pairs highlight'],
  pairMode: ['括号补全 引号补全 自动闭合 配对符号 成对输入 智能补全', 'auto close auto-close autocomplete bracket quote pairing smart completion'],
  skipMode: ['跳过括号 跳过引号 跳出符号 右括号 覆盖输入 移动光标 插入新符号', 'skip closing bracket quote overtype overwrite jump'],
  deleteMode: ['成对删除 配对删除 一起删除 空括号 退格 单个字符', 'paired deletion delete together empty brackets backspace character'],
  lists: ['列表续写 自动列表 有序 无序 任务 清单 回车', 'list continuation ordered unordered bullet tasks checklist enter'],
  renumberOrderedLists: ['自动编号 重新编号 重编号 自动整理 序号 保留编号 Markdown', 'auto numbering renumbering ordered list numbering preserve literal source list numbers'],
  showPasteOptions: ['粘贴 浮层 剪贴板 清除格式 仅保留文字 纯文本 Ctrl', 'paste clipboard popup menu remove formatting keep text only plain text Ctrl'],
  convertTables: ['默认将电子表格粘贴为表格 电子表格 Excel 表格转换 单元格 矩阵 多行多列 制表符', 'spreadsheet Excel cells table conversion tab separated TSV matrix'],
  pasteUrl: ['默认将粘贴的网址转为链接 网址粘贴 贴链接 超链接 网络地址 地址栏', 'paste URL hyperlink web address selected text link'],
  pasteHtml: ['默认保留常用格式 网页粘贴 富文本 保留格式 样式转换 HTML Markdown', 'paste rich text formatting HTML webpage Markdown conversion'],
  documentSuggestions: ['自动完成 文件候选 路径补全 标题补全 双向链接 双链 维基链接 锚点', 'autocomplete file path heading completion wiki link backlink anchor suggestions'],
  slash: ['斜线 斜杠 快速插入 命令菜单 命令面板 /table', 'slash quick insert command menu command palette /table'],
  slashPreferAbove: ['候选菜单 斜杠 路径 文档 标题 表情 公式 HTML 上方 向上 输入法 候选窗 排列 顺序', 'suggestion menus slash path document heading emoji math HTML above upward IME input method candidate order placement'],
  html: ['HTML 自动补全 标签 属性 属性值 网页 源码 候选 闭合标签', 'HTML autocomplete completion tag attribute value source suggestions closing tags'],
  math: ['公式 自动补全 数学 LaTeX TeX KaTeX 分式 根式 希腊字母 参数 模板', 'math autocomplete completion formula latex tex katex fraction square root greek snippet template arguments'],
  emoji: ['表情符号 颜文字 小黄脸 图标 笑脸 冒号', 'emoji emoticon smiley face colon shortcode suggestions']
};
export const imageLocationVariables = [
  ['fileDirname', '当前文档目录', 'Document directory'],
  ['fileBasename', '文档名，含扩展名', 'File name with extension'],
  ['fileBasenameNoExtension', '文档名，不含扩展名', 'File name without extension'],
  ['fileExtname', '扩展名，含点号', 'Extension including the dot']
] as const;
export const imageLocationSearchKeywords: SearchKeywords = [
  '附件保存位置 附件目录或路径规则 附件整理 整理当前文档附件 整理文档附件 整理附件 资源 存储 拖入 替换图片 图片保存 自动（默认） 按文档名分开（默认） 同目录文档共用 图片命名 自动重命名 文件名 日期时间 图片序号 文档名＋序号 文档名加序号 毫秒时间戳 保存示例 图片保存位置 图片存储 截图保存 自动保存图片 文档旁的文件夹 文档旁，按文档名分开 自定义路径（高级） 文件夹名称 图片目录或路径规则 选择文件夹… 图片目录 图片文件夹 自定义路径 高级路径 相对路径 绝对路径 文档旁 文档名 扩展名 路径变量 ${fileDirname} ${fileBasename} ${fileBasenameNoExtension} ${fileExtname} assets images '
    + imageLocationVariables.map(([, zh]) => zh).join(' '),
  'Attachment folder Attachment folder or path rule Organize attachments in this document resources drop drag replace image saving Separate by document (default) Shared folder Automatic (default) Image naming Date and time Image number Document name + number Timestamp in milliseconds Save example rename filename sequence Image save location Beside document (default) Beside document, by name Custom path (advanced) Folder name Image folder or path rule Choose folder… storage pasted screenshot save folder directory custom advanced path relative absolute beside document file name extension variables assets images '
    + 'Images & attachments ' + imageLocationVariables.map(([, , en]) => en).join(' ')
];
export const shortcutSearchKeywords: Readonly<Record<EditorCommandId, SearchKeywords>> = {
  undoSelection: ['光标 回退 选择历史', 'cursor selection history back'],
  redoSelection: ['光标 恢复 选择历史', 'cursor selection history forward'],
  selectLine: ['整行选择', 'select whole line'],
  matchingBracket: ['配对括号 跳转', 'matching brace bracket pair'],
  syntaxLeft: ['光标 上一节点', 'cursor previous syntax node'],
  syntaxRight: ['光标 下一节点', 'cursor next syntax node'],
  selectSyntaxLeft: ['扩展选区 上一节点', 'extend selection previous node'],
  selectSyntaxRight: ['扩展选区 下一节点', 'extend selection next node'],
  toggleTabFocus: ['键盘 退出编辑区 制表符', 'keyboard navigation accessibility tab focus'],
  indentMore: ['增加缩进 右移', 'increase indentation'],
  indentLess: ['减少缩进 反缩进 左移', 'decrease indentation unindent'],
  indentList: ['列表 降级 单元格', 'nest list table cell'],
  outdentList: ['列表 提级 单元格', 'unindent list table cell'],
  indentSelection: ['自动缩进 代码 排版', 'indent selection automatically code'],
  openTableMenu: ['表格菜单 行操作 列操作 菜单键 右键', 'table row column context menu'],
  completeHtml: ['自动补全 标签 属性 候选', 'manual suggest autocomplete tag attribute'],
  formatHtml: ['整理代码 排版 缩进 换行 HTML片段 块状公式 数学 LaTeX 源码 美化', 'format HTML fragment formula math LaTeX source code pretty print indentation line breaks'],
  save: ['存盘 写入文件', 'persist write file disk'],
  saveAs: ['另存 换名保存 新路径保存 保存到', 'save as save under new name new path save to'],
  undo: ['撤回 回退 上一步', 'revert rollback previous edit'],
  redo: ['恢复撤销 下一步', 'repeat undone edit restore'],
  find: ['搜索 检索 查找文字', 'search locate text'],
  replace: ['查找替换 批量替换', 'search substitute replace all'],
  all: ['选择全部 全文选中', 'select entire document everything'],
  copy: ['剪贴板 复制单元格 复制选区', 'clipboard duplicate selected cells'],
  cut: ['剪贴板 剪下 移走选区', 'clipboard remove selected text'],
  paste: ['剪贴板 贴上 插入复制内容', 'clipboard insert copied text'],
  plain: ['无格式粘贴 纯文本粘贴 清除粘贴格式', 'paste unformatted text without formatting'],
  bold: ['加粗 黑体 字重', 'strong heavy weight'],
  italic: ['倾斜 斜字 强调', 'italics emphasis slanted'],
  inlineCode: ['反引号 等宽 行内源码', 'backtick monospace code span'],
  strike: ['划掉 删去 中划线', 'strike through strike-through crossed out'],
  highlight: ['标记 荧光 背景色 双等号', 'mark marker background fluorescent =='],
  underline: ['下划 横线 底线', 'underlined bottom line'],
  kbd: ['键盘 按键 快捷键标签', 'keyboard keycap key label'],
  link: ['超链接 网址 网站地址', 'hyperlink URL web address'],
  wikiLink: ['双向链接 内部链接 维基链接', 'wikilink wiki-link backlink internal link'],
  image: ['插入图片 插图 照片 截图', 'insert picture photo screenshot img'],
  inlineMath: ['行内数学 行内公式 LaTeX TeX 美元符号', 'inline equation mathematics LaTeX TeX dollar'],
  blockMath: ['独立公式 显示公式 数学块 LaTeX TeX', 'display equation mathematics LaTeX TeX block'],
  heading1: ['标题1 H1 大标题', 'h1 level 1 title'],
  heading2: ['标题2 H2 二级标题', 'h2 level 2 title'],
  heading3: ['标题3 H3 三级标题', 'h3 level 3 title'],
  heading4: ['标题4 H4 四级标题', 'h4 level 4 title'],
  heading5: ['标题5 H5 五级标题', 'h5 level 5 title'],
  heading6: ['标题6 H6 六级标题', 'h6 level 6 title'],
  headingUp: ['升级标题 增大标题', 'raise heading level increase title'],
  headingDown: ['降级标题 减小标题', 'lower heading level decrease title'],
  bullet: ['项目符号 无序清单 圆点列表', 'unordered list bullets'],
  ordered: ['编号列表 数字列表 自动编号', 'ordered list numbering numbered'],
  taskList: ['待办 复选框 勾选 清单', 'todo to-do checkbox checklist'],
  taskDone: ['完成任务 打勾 取消勾选', 'check uncheck done complete task'],
  quote: ['引用块 引文 摘录', 'quote citation quoted block'],
  codeBlock: ['代码围栏 程序源码 代码片段', 'fenced code source snippet programming'],
  rule: ['分隔线 水平线 横线', 'separator divider horizontal line'],
  indent: ['缩进 反缩进 减少缩进 增加缩进 Tab', 'indentation unindent tab dedent'],
  insertTable: ['新建表格 添加表格 行列', 'create add new table rows columns'],
  tableNav: ['表格导航 下个单元格 上个单元格', 'table cell next previous navigation tab'],
  cellBreak: ['表格换行 单元格回车', 'table cell newline linebreak enter br'],
  rowAbove: ['前面加行 上面加行 新增行', 'add row above before'],
  rowBelow: ['后面加行 下面加行 新增行', 'add row below after'],
  rowDelete: ['移除表格行 删除整行', 'remove table row'],
  columnBefore: ['前面加列 左边加列 新增列', 'add column left before'],
  columnAfter: ['后面加列 右边加列 新增列', 'add column right after'],
  columnDelete: ['移除表格列 删除整列', 'remove table column'],
  moveRowUp: ['表格行上移 向上移动行', 'move table row up upwards'],
  moveRowDown: ['表格行下移 向下移动行', 'move table row down downwards'],
  moveColumnLeft: ['表格列左移 向左移动列', 'move table column left leftwards'],
  moveColumnRight: ['表格列右移 向右移动列', 'move table column right rightwards'],
  alignLeft: ['左边对齐 靠左', 'left aligned alignment'],
  alignCenter: ['中央对齐 水平居中', 'centered centred alignment'],
  alignRight: ['右边对齐 靠右', 'right aligned alignment'],
  copyMarkdown: ['复制表格源码 竖线表格', 'copy table source pipe Markdown'],
  copyCsv: ['导出CSV 逗号分隔 复制电子表格', 'comma separated spreadsheet export CSV'],
  convert: ['文本转表格 CSV TSV 制表符 逗号分隔', 'text to table CSV TSV delimited conversion'],
  selection: ['扩展选区 选中文字 键盘选区', 'extend selected text keyboard selection'],
  home: ['行首 行尾 开头 末尾', 'beginning start end of line'],
  expandSelection: ['语义选择 结构选区 扩大选中', 'grow syntax semantic structural selection'],
  shrinkSelection: ['语义选择 收缩选区 减小选中', 'reduce syntax semantic structural selection'],
  nextOccurrence: ['相同文字 多选 下个匹配', 'next match multiple selection same text'],
  skipOccurrence: ['忽略当前匹配 跳到下个匹配', 'skip next match occurrence'],
  addCursor: ['多光标 多重光标 竖向光标', 'multi cursor multicursor multiple carets below'],
  splitCursors: ['多光标 每行光标 拆分光标', 'multi cursor multicursor multiple carets split lines'],
  lineComment: ['行注释 取消注释 HTML注释', 'comment uncomment HTML line'],
  selectionComment: ['选区注释 取消注释 HTML注释', 'comment uncomment HTML selection'],
  moveUp: ['向上移动 换行顺序 调整段落', 'reorder move upwards line block'],
  moveDown: ['向下移动 换行顺序 调整段落', 'reorder move downwards line block'],
  copyUp: ['向上重复 克隆行 复制段落', 'duplicate clone line block above'],
  copyDown: ['向下重复 克隆行 复制段落', 'duplicate clone line block below'],
  deleteLine: ['移除当前行 删除段落', 'remove current line block paragraph'],
  blankAbove: ['上面空行 前面空行', 'blank empty line before above'],
  blankBelow: ['下面空行 后面空行', 'blank empty line after below'],
  mode: ['实时模式 源码模式 编辑模式', 'live source edit mode WYSIWYG'],
  preview: ['阅读模式 预览模式 查看渲染', 'reading preview rendered view mode'],
  organizeAttachments: ['整理图片 收集资源 整理附件 相对路径', 'copy images collect resources relative paths'],
  goToLine: ['行号 定位 跳行', 'jump line number'],
  toggleSection: ['切换折叠 收起 展开当前章节 折叠当前章节', 'toggle fold collapse expand current section'],
  foldAll: ['全部折叠 折叠全部 折叠至一级标题 折叠一级 一级折叠 折叠1', 'collapse all fold to heading level 1 H1'],
  unfoldAll: ['全部展开 展开全部', 'unfold all'],
  foldLevel: ['按级别收起 章节层级', 'collapse headings depth'],
  outline: ['显示目录 隐藏目录 大纲 目录树', 'table of contents toc show hide outline'],
  toggleToolbar: ['显示精简工具栏 显示完整工具栏 布局', 'use compact toolbar use full toolbar layout'],
  settings: ['设置 全部设置 偏好 偏好设置 配置', 'settings preferences configuration'],
  previousIssue: ['上一处规范问题 上一个问题 检查', 'markdownlint previous problem'],
  nextIssue: ['下一处规范问题 下一个问题 检查', 'markdownlint next problem'],
  issueActions: ['规范问题操作 修复建议', 'markdownlint quick fix'],
  findPrevious: ['查找上一个 搜索上一处', 'find previous match'],
  findNext: ['查找下一个 搜索下一处', 'find next match'],
  manageTableWidths: ['表格 列宽 管理 排版 优先展开 导出', 'table column widths manage priority expand export'],
  exportDocument: ['另存格式 输出', 'save as format'],
  exportZip: ['打包附件 压缩包', 'archive resources'],
  exportHtml: ['网页 导出网页', 'web page'],
  exportHtmlWithContents: ['网页 带目录 含目录 目录侧栏 回到顶部 调整列宽 全屏看图 图片缩放', 'web page toc with contents sidebar back to top resize columns fullscreen image zoom'],
  exportPdf: ['打印 文档', 'print document'],
  exportPdfWithContents: ['打印 带目录', 'print toc'],
  exportDocx: ['文档 输出', 'docx document'],
  exportDocxWithContents: ['文档带目录', 'docx toc'],
  backToTop: ['返回顶部 文档开头', 'scroll start'],
  foldLevel2: ['折叠二级 二级折叠 折叠2', 'H2 fold 2'],
  foldLevel3: ['折叠三级 三级折叠 折叠3', 'H3 fold 3'],
  foldLevel4: ['折叠四级 四级折叠 折叠4', 'H4 fold 4'],
  foldLevel5: ['折叠五级 五级折叠 折叠5', 'H5 fold 5'],
  foldLevel6: ['折叠六级 六级折叠 折叠6', 'H6 fold 6'],
  liveMode: ['实时编辑 所见即所得', 'live editor wysiwyg'],
  sourceMode: ['源代码 源码编辑', 'source markdown'],
  previewMode: ['只读 阅读', 'preview reading'],
  sidePreview: ['分屏 分栏 双栏 并排 显示侧边预览 关闭侧边预览', 'split side by side'],
  scrollSync: ['分栏 联动 滚动同步 启用同步滚动 关闭同步滚动', 'sync linked scrolling'],
  alignPreview: ['分栏 跟随源码', 'split follow source'],
  alignSource: ['分栏 跟随预览', 'split follow preview'],
  lineNumbers: ['显示行号 隐藏行号', 'show hide line numbering'],
  contentWidth: ['最大宽度 限制宽度', 'page maximum width'],
  fontLarger: ['放大文字 增大字号', 'larger text'],
  fontSmaller: ['缩小文字 减小字号', 'smaller text'],
  outlineMode: ['固定目录 浮动目录 大纲', 'pin outline'],
  outlineSide: ['左侧目录 右侧目录 大纲', 'left right sidebar'],
  previewPreset: ['预览样式 预览主题', 'preview style theme'],
  theme: ['明暗 颜色 主题 深色 浅色', 'theme dark light'],
  shortcutSettings: ['按键 绑定 偏好', 'keybindings hotkeys'],
  presetSettings: ['管理预览预设 偏好', 'manage presets'],
  boldItalic: ['加粗倾斜', 'bold italic emphasis'],
  superscript: ['指数 上角标', 'sup power'],
  subscript: ['下角标', 'sub index'],
  linkTitle: ['带标题链接 超链接', 'tooltip url'],
  autoLink: ['自动链接 邮件地址', 'email url autolink'],
  imageTitle: ['带标题图片 插图', 'tooltip picture'],
  headingId: ['标题编号 标题标识', 'heading id'],
  lineBreak: ['强制换行 硬换行', 'markdown break'],
  definition: ['定义列表 术语表', 'term glossary'],
  sortAscending: ['升序排序 表格', 'sort ascending table'],
  sortDescending: ['降序排序 表格', 'sort descending table'],
  editCell: ['整格编辑 表格多行', 'whole cell multiline'],
  quickActions: ['命令面板 操作 搜索', 'command palette actions'],
  navigateBack: ['上一个位置 后退', 'previous position history'], navigateForward: ['下一个位置 前进', 'next position history'],
  lastEdit: ['上次修改', 'previous change'], checkDocument: ['文档健康 检查 诊断 格式检查', 'health diagnostic issues markdownlint lint'],
  viewHistory: ['版本历史 历史版本 快照 提交 比较 对比 Git', 'history versions snapshot commit compare diff Git'],
  openFileTree: ['文件树 资源管理器 工作区 侧栏', 'file tree explorer workspace sidebar'],
  resetWindowZoom: ['实际大小 窗口缩放 重置 缩放比例', 'actual size reset window zoom scale'],
  enter: ['回车 新行 继续列表', 'return enter new line continue list'],
  tab: ['制表符 缩进 导航 单元格', 'tab indentation navigation cells'],
  escape: ['退出 取消 关闭 弹窗', 'escape cancel close popup dismiss'],
  delete: ['删除字符 向前删除', 'delete forward character remove']
};
export const nativeShortcutLabels: Partial<Record<EditorCommandId, string>> = {
  selection: 'Shift + ← / → / ↑ / ↓', home: 'Home / End'
};
export function normalizeSettingsSearch(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/\s*\+\s*/g, '+').trim();
}
/** Every search term must match the same item; display language does not select its keywords. */
export function settingsSearchMatches(query: string, ...parts: (string | undefined)[]): boolean {
  const terms = normalizeSettingsSearch(query).split(' ').filter(Boolean);
  const text = normalizeSettingsSearch(parts.join(' '));
  return terms.every(term => text.includes(term));
}
