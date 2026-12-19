import { overlayScrollbar } from './overlayScrollbar';
import {
  createElement, type IconNode, AArrowDown, AArrowUp, AlignCenter, AlignLeft, AlignRight, ArrowDown,
  ArrowDownAZ, ArrowDownZA, ArrowLeft, ArrowLeftRight, ArrowRight, ArrowUp, ArrowUpToLine,
  BetweenHorizontalEnd, BetweenHorizontalStart, Bold, BookOpen, Brackets, BrushCleaning, ChevronDown,
  ChevronRight, ChevronUp, ChevronsDown, ChevronsDownUp, ChevronsUp, ChevronsUpDown, Clipboard,
  Code, Columns2, Command, Copy, CornerDownLeft, Ellipsis, Eye, FileCheck2, FilePenLine, FolderInput,
  FolderTree, Hash, Heading1, Heading2, Heading3, Heading4, Heading5, Heading6, Highlighter, Image,
  Italic, Keyboard, LayoutTemplate, Link, List, ListChecks, ListCollapse, ListFilter, ListOrdered,
  ListTree, Maximize, MessageSquare, MessageSquareText, Minimize, Minus, PanelTop, Pencil, Plus, Quote,
  Redo2, Replace, Rows2, Search, Settings, Sigma, SquareCheck, SquareCode, Strikethrough, Subscript,
  SunMoon, Superscript, Table2, TableProperties, Terminal, TextCursorInput, TextSearch, TextSelect,
  Trash2, Underline, Undo2, X, Zap
} from 'lucide';
import { type CustomShortcut, type EditorCommandId, type ShortcutOverrides } from '../../../src/foundation/editingPreferences';
import { bulkFoldActions, documentActions, editorActions, excludedActions, exportActions, foldActions, tableActions, unavailableReason } from '../application/operationMenu';
import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { actionRank, actionSpellings } from '../application/actionSearch';
import { commandTitle, commandTitles, customShortcutTitle, settingsText, shortcutSearchKeywords, shortcutSections, sectionTitles } from '../application/settingsCatalog';

type ActionIcon = IconNode | (() => SVGElement | HTMLImageElement);

// Keep the table menu's directional badges inside the action list's 16px icon slot.
function tableIcon(base: IconNode, badge: IconNode, x: number, y: number) {
  return () => {
    const icon = createElement(base, { width: 16, height: 16, 'aria-hidden': 'true' });
    icon.append(createElement(badge, { x, y, width: 13, height: 13, 'stroke-width': 3.5,
      class: badge === Plus ? 'meo-action-badge is-add' : 'meo-action-badge' }));
    return icon;
  };
}

const commandIcons: Partial<Record<EditorCommandId, ActionIcon>> = {
  undo: Undo2, redo: Redo2, plain: Clipboard, find: Search, replace: Replace,
  findPrevious: ArrowUp, findNext: ArrowDown, checkDocument: FileCheck2, organizeAttachments: FolderInput,
  bold: Bold, italic: Italic, inlineCode: Terminal, strike: Strikethrough, highlight: Highlighter,
  underline: Underline, kbd: Keyboard, link: Link, wikiLink: Brackets, image: Image,
  inlineMath: Sigma, blockMath: Sigma, superscript: Superscript, subscript: Subscript,
  linkTitle: Link, autoLink: Link, imageTitle: Image,
  heading1: Heading1, heading2: Heading2, heading3: Heading3, heading4: Heading4, heading5: Heading5, heading6: Heading6,
  headingUp: ChevronsUp, headingDown: ChevronsDown, headingId: Hash, lineBreak: CornerDownLeft,
  bullet: List, ordered: ListOrdered, taskList: SquareCheck, taskDone: ListChecks, quote: Quote,
  codeBlock: SquareCode, rule: Minus, formatHtml: BrushCleaning,
  insertTable: Table2, convert: TableProperties, cellBreak: CornerDownLeft, editCell: Pencil,
  rowAbove: tableIcon(Rows2, Plus, 5.5, -3), rowBelow: tableIcon(Rows2, Plus, 5.5, 14),
  columnBefore: tableIcon(Columns2, Plus, -3, 5.5), columnAfter: tableIcon(Columns2, Plus, 14, 5.5),
  rowDelete: tableIcon(Rows2, X, 13, 13), columnDelete: tableIcon(Columns2, X, 13, 13),
  moveRowUp: ArrowUp, moveRowDown: ArrowDown, moveColumnLeft: ArrowLeft, moveColumnRight: ArrowRight,
  alignLeft: AlignLeft, alignCenter: AlignCenter, alignRight: AlignRight,
  sortAscending: ArrowDownAZ, sortDescending: ArrowDownZA, copyMarkdown: Copy, copyCsv: Copy,
  all: TextSelect, expandSelection: Maximize, shrinkSelection: Minimize, nextOccurrence: TextSearch,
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
  theme: SunMoon, settings: Settings, shortcutSettings: Keyboard, presetSettings: LayoutTemplate, previewPreset: LayoutTemplate
};

const keyIcons = new Map([
  ['ArrowUp', ArrowUp], ['ArrowDown', ArrowDown], ['ArrowLeft', ArrowLeft], ['ArrowRight', ArrowRight],
  ['Enter', CornerDownLeft]
]);
function keycap(key: string) {
  const cap = document.createElement('kbd');
  const icon = keyIcons.get(key);
  if (icon) {
    cap.setAttribute('aria-label', key);
    cap.append(createElement(icon, { width: 12, height: 12, 'aria-hidden': 'true' }));
  } else cap.textContent = key === 'Plus' ? '+' : key;
  return cap;
}

export type QuickAction = {
  icon?: ActionIcon;
  titles: readonly [string, string];
  shortcut?: string;
  run(): unknown;
};
type Entry = QuickAction & { group: string; fields: readonly string[]; section?: readonly [string, string]; row?: HTMLElement; id?: EditorCommandId | 'foldMenu'; children?: Entry[]; unavailable?: string };

export function createQuickActions(options: {
  trigger: HTMLButtonElement;
  menuLabel: HTMLElement;
  customActions(): readonly CustomShortcut[];
  canRun(id: EditorCommandId): boolean;
  execute(id: EditorCommandId | CustomShortcut): void;
  language(): UiLanguage;
  hints(): ShortcutOverrides;
  presentation(): { titles: Partial<Record<EditorCommandId, QuickAction['titles']>>; levels: readonly number[];
    icons: Partial<Record<EditorCommandId, ActionIcon>>;
    canRun(id: EditorCommandId): boolean; featured(id: EditorCommandId): boolean };
  registerInput(input: HTMLInputElement): void;
  focusEditor(): void;
}) {
  const { trigger, menuLabel } = options;
  const dialog = document.createElement('dialog');
  dialog.id = 'meo-actions-panel';
  trigger.setAttribute('aria-controls', dialog.id);
  trigger.setAttribute('aria-expanded', 'false');
  dialog.className = 'meo-actions meo-quick-actions';
  const input = document.createElement('input');
  input.type = 'text'; input.autocomplete = 'off'; input.spellcheck = false;
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-expanded', 'true');
  input.setAttribute('aria-autocomplete', 'list'); input.autofocus = true;
  const searchBar = document.createElement('div'); searchBar.className = 'meo-actions-search';
  const searchIcon = createElement(Search, { width: 18, height: 18, 'aria-hidden': 'true' });
  const back = document.createElement('button');
  back.type = 'button'; back.className = 'format-button meo-actions-back';
  back.append(createElement(ArrowLeft, { width: 17, height: 17, 'aria-hidden': 'true' }));
  back.dataset.tooltipShortcut = 'Esc';
  back.addEventListener('click', backOrClose);
  const dismiss = document.createElement('button');
  dismiss.type = 'button'; dismiss.className = 'format-button';
  dismiss.append(createElement(X, { width: 16, height: 16, 'aria-hidden': 'true' }));
  dismiss.addEventListener('click', () => close());
  searchBar.append(searchIcon, input, dismiss);
  const list = document.createElement('div'); list.className = 'meo-actions-list'; list.id = 'meo-quick-actions';
  overlayScrollbar(list);
  list.setAttribute('role', 'listbox'); input.setAttribute('aria-controls', list.id);
  dialog.append(searchBar, list);
  document.body.append(dialog);
  options.registerInput(input);
  let entries: Entry[] = [], matches: Entry[] = [];
  let previous: HTMLElement | null = null;
  let selected = 0, composing = false;
  let catalog: Entry[] = [], unavailable: Entry[] = [];
  const stack: { entries: Entry[]; query: string; placeholder: string; index: number; scroll: number }[] = [];
  const text = (zh: string, en: string) => settingsText(options.language(), zh, en);
  function localize() {
    const name = commandTitle('quickActions', options.language());
    menuLabel.textContent = name;
    trigger.dataset.tooltip = name;
    trigger.setAttribute('aria-label', name);
    back.dataset.tooltip = text('返回上一级', 'Go back');
    back.setAttribute('aria-label', back.dataset.tooltip);
    if (dialog.open) close(false);
  }
  function close(restoreFocus = true) {
    if (!dialog.open) return;
    dialog.close();
    trigger.setAttribute('aria-expanded', 'false');
    // Native dialogs can restore a stale DOM range after a Live heading has
    // changed presentation. CodeMirror must reassert the accepted selection.
    if (restoreFocus) {
      if (previous?.isConnected && previous !== document.body && !previous.matches('.cm-content')) previous.focus({ preventScroll: true });
      else options.focusEditor();
    }
    previous = null; entries = []; matches = []; catalog = []; unavailable = []; stack.length = 0; list.replaceChildren();
  }
  function backOrClose() {
    if (composing) return;
    const page = stack.pop();
    if (!page) { close(); return; }
    entries = page.entries; input.value = page.query; input.placeholder = page.placeholder;
    render(); select(page.index, false); list.scrollTop = page.scroll;
    input.focus({ preventScroll: true });
  }
  function accept(item = matches[selected]) {
    if (!item || composing) return;
    if (item.unavailable) return;
    if (item.children) {
      stack.push({ entries, query: input.value, placeholder: input.placeholder, index: selected, scroll: list.scrollTop });
      entries = item.children;
      input.value = '';
      input.placeholder = text(...item.titles);
      render();
      return;
    }
    close();
    item.run();
  }
  function select(index: number, scroll: boolean) {
    if (!matches.length) { input.removeAttribute('aria-activedescendant'); return; }
    list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected', 'false');
    selected = (index + matches.length) % matches.length;
    const row = list.querySelector<HTMLElement>('#meo-action-' + selected)!;
    row.setAttribute('aria-selected', 'true'); input.setAttribute('aria-activedescendant', row.id);
    if (scroll) row.scrollIntoView({ block: 'nearest' });
  }
  function createRow(entry: Entry) {
    const row = document.createElement('div');
    row.setAttribute('role', 'option');
    const label = document.createElement('span'); label.textContent = text(...entry.titles);
    if (entry.id === 'checkDocument') {
      const hint = document.createElement('small');
      hint.textContent = 'markdownlint';
      label.append(' ', hint);
    }
    const icon = entry.icon ?? Command;
    row.append(typeof icon === 'function' ? icon() : createElement(icon, { width: 16, height: 16, 'aria-hidden': 'true' }), label);
    if (entry.id) row.dataset.command = entry.id;
    if (entry.unavailable) {
      row.setAttribute('aria-disabled', 'true');
      const reason = document.createElement('small'); reason.textContent = entry.unavailable; row.append(reason);
    }
    if (entry.shortcut) {
      const keys = document.createElement('span'); keys.className = 'meo-action-keys';
      row.setAttribute('aria-label', label.textContent + ', ' + entry.shortcut);
      for (const key of entry.shortcut.split(/\s*\+\s*|\s{2,}/)) keys.append(keycap(key));
      row.append(keys);
    }
    if (entry.children) row.append(createElement(ChevronRight, { width: 14, height: 14, 'aria-hidden': 'true' }));
    return row;
  }
  function render() {
    const leading = stack.length ? back : searchIcon;
    if (searchBar.firstElementChild !== leading) searchBar.firstElementChild!.replaceWith(leading);
    const query = input.value.trim();
    const search = (pool: Entry[], contiguous = true) => pool.flatMap(entry => {
      const rank = entry.section?.some(name => name.toLowerCase() === query.toLowerCase()) ? 0
        : actionRank(query, entry.fields, contiguous);
      return rank === null ? [] : [{ entry, rank }];
    }).sort((a, b) => a.rank - b.rank).map(match => match.entry);
    const pool = stack.length ? entries : catalog;
    matches = !query ? entries : search(pool);
    if (query && !matches.length) {
      // An exact disabled command (e.g. 上移行) must never execute a different fuzzy match on Enter.
      const restricted = stack.length ? [] : search(unavailable);
      const exact = restricted.filter(entry => entry.fields.some(field => field.toLowerCase() === query.toLowerCase()));
      matches = exact.length ? exact : search(pool, false);
      if (!matches.length) matches = restricted;
    }
    const fragment = document.createDocumentFragment();
    let group = '';
    for (const [index, entry] of matches.entries()) {
      if (!query && entry.group && entry.group !== group) {
        group = entry.group;
        const title = document.createElement('div'); title.className = 'meo-actions-group'; title.textContent = group;
        title.setAttribute('role', 'presentation'); fragment.append(title);
      }
      const row = entry.row ??= createRow(entry);
      row.setAttribute('aria-selected', 'false');
      row.id = 'meo-action-' + index;
      row.dataset.index = String(index);
      fragment.append(row);
    }
    if (!matches.length) {
      const empty = document.createElement('p'); empty.textContent = text('没有匹配的操作', 'No matching actions');
      empty.setAttribute('role', 'status'); fragment.append(empty);
    }
    list.replaceChildren(fragment); list.scrollTop = 0; select(0, false);
  }
  function selectRow(event: MouseEvent) {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[role=option]') : null;
    if (!row) return false;
    const index = Number(row.dataset.index);
    if (index !== selected) select(index, false);
    return true;
  }
  list.addEventListener('pointermove', selectRow);
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => { if (selectRow(event)) accept(); });
  function open(submenuId?: EditorCommandId) {
    if (dialog.open) return;
    const hints = options.hints();
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const snapshot = options.presentation();
    const byId = new Map<EditorCommandId, Entry>();
    const workspace = text('文档与视图', 'Document and view');
    const commands = text('编辑器命令', 'Editor commands');
    const custom = options.customActions().map(rule => {
      const titles = [customShortcutTitle(rule, 'zh-CN'), customShortcutTitle(rule, 'en')] as const;
      const shortcut = rule.strokes.join('  ');
      return { icon: Zap, titles, group: text('自定义动作', 'Custom actions'), shortcut,
        fields: [...titles, ...actionSpellings(titles[0]), shortcut], run: () => options.execute(rule) };
    });
    for (const [section, ids] of Object.entries(shortcutSections)) {
      const heading = sectionTitles[section as keyof typeof shortcutSections];
      for (const id of ids) {
        if (excludedActions.has(id)) continue;
        const titles = snapshot.titles[id] ?? commandTitles[id];
        const keys = hints[id] ?? [];
        const fields = [...titles, ...actionSpellings(titles[0]), ...(titles === commandTitles[id] ? [] : [...commandTitles[id], ...actionSpellings(commandTitles[id][0])]),
          id, ...shortcutSearchKeywords[id], ...keys, ...keys.map(k => k.replaceAll(' ', ''))];
        const entry: Entry = { id, section: heading, group: text(heading[0], heading[1]), titles, fields, shortcut: keys[0], icon: snapshot.icons[id] ?? commandIcons[id],
          run: () => { if (options.canRun(id)) options.execute(id); } };
        if (snapshot.canRun(id)) byId.set(id, entry);
        else unavailable.push({ ...entry, unavailable: text(...unavailableReason(id)) });
      }
    }
    const items = (ids: readonly EditorCommandId[]) => ids.flatMap(id => byId.get(id) ?? []);
    const submenu = (id: EditorCommandId, children: Entry[]) => {
      const entry = byId.get(id);
      if (entry && children.length) entry.children = children;
      else byId.delete(id);
    };
    submenu('foldLevel', snapshot.levels.flatMap(level => {
      const entry = byId.get(foldActions[level - 1]);
      if (!entry) return [];
      const titles = level === 1 ? ['折叠至一级标题', 'Fold to heading level 1'] as const : entry.titles;
      return [{ ...entry, titles, group: '' }];
    }));
    submenu('exportDocument', items(exportActions).map(item => ({ ...item, group: '' })));
    const allActions = [...custom, ...byId.values()];
    const foldTitles = ['章节折叠…', 'Section folding…'] as const;
    const bulk = items(bulkFoldActions).map(item => {
      const titles = item.id === 'foldAll' && snapshot.levels.includes(1)
        ? ['折叠所有章节（至一级标题）', 'Fold all sections (to level 1)'] as const : item.titles;
      return { ...item, titles, group: '' };
    });
    const foldMenu: Entry | undefined = bulk.length ? {
      id: 'foldMenu', titles: foldTitles, group: workspace, icon: ChevronsDownUp,
      fields: [...foldTitles, ...actionSpellings(foldTitles[0])], children: bulk, run() {}
    } : undefined;
    catalog = foldMenu ? [...allActions, foldMenu] : allActions;
    entries = [];
    for (const id of documentActions) {
      const entry = id === 'foldMenu' ? foldMenu : byId.get(id);
      if (entry) entries.push({ ...entry, group: workspace });
    }
    entries.push(...custom);
    for (const id of editorActions) {
      if (id === 'tableMenu') {
        const children = items(tableActions).map(item => ({ ...item, group: '' }));
        if (children.length) entries.push({ group: commands, titles: ['表格行列与对齐…', 'Table rows, columns and alignment…'],
          children, fields: [], icon: Table2, run() {} });
      } else {
        const entry = byId.get(id);
        if (entry && snapshot.featured(id)) entries.push({ ...entry, group: commands });
      }
    }
    entries.push({ group: '', titles: ['查看全部操作', 'View all actions'], children: allActions, fields: [], icon: ListFilter, run() {} });
    const title = commandTitle('quickActions', options.language());
    dialog.setAttribute('aria-label', title); input.setAttribute('aria-label', title);
    input.placeholder = text('搜索全部操作、拼音或快捷键…', 'Search all actions or shortcuts…');
    dismiss.setAttribute('aria-label', text('关闭快捷操作', 'Close quick actions'));
    input.value = ''; composing = false; render();
    if (submenuId) {
      // The level picker is still directly bindable. Escape returns to the flat folding menu's launcher.
      const target = byId.get(submenuId);
      const launcher = submenuId === 'foldLevel' ? 'foldMenu' : submenuId;
      const index = entries.findIndex(entry => entry.id === launcher);
      if (index >= 0 && target?.children) { selected = index; accept(target); }
    }
    trigger.setAttribute('aria-expanded', 'true');
    dialog.showModal(); input.focus({ preventScroll: true });
  }
  input.addEventListener('compositionstart', () => { composing = true; });
  input.addEventListener('compositionend', () => { composing = false; render(); });
  input.addEventListener('input', () => { if (!composing) render(); });
  input.addEventListener('keydown', event => {
    if (composing || event.isComposing || event.keyCode === 229) return;
    if (event.key === 'End' && !input.value) select(matches.length - 1, true);
    else if (event.key === 'Home' && !input.value) select(0, true);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') select(selected + (event.key === 'ArrowDown' ? 1 : -1), true);
    else if (event.key === 'Enter') accept();
    else if (event.key === 'Escape') backOrClose();
    else return;
    event.preventDefault(); event.stopPropagation();
  });
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    backOrClose();
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
  });
  localize();
  return {
    open, close, localize,
    toggle() { if (dialog.open) close(); else open(); },
    dispose() { close(false); dialog.remove(); }
  };
}
