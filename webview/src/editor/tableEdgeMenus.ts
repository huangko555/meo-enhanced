import { AlignCenter, AlignLeft, AlignRight, Table2, createElement } from 'lucide';
import { overlayScrollbar } from '../adapters/overlayScrollbar';
import { tableShortcutCommands, type TableCommand, type TableCommandTarget } from '../application/tableCommand';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { action, columnWidthActions, type ColumnMenuSource } from './tableColumnMenu';

type Edge = 'column' | 'row' | 'table';
type State = {
  active: boolean;
  target: TableCommandTarget;
  rows: number;
  columns: number;
  alignments: readonly (string | null)[];
  editCell: (() => void) | null;
};
type Commands = {
  state(): State;
  cell(row: number, column: number): HTMLTableCellElement | undefined;
  command(command: TableCommand, target: TableCommandTarget): void;
  clear(): void;
  copy(): void;
};

type Scope = { edge: Edge; first: number; last: number; target: TableCommandTarget };

// A handle outside the selection acts on just its own row or column.
function scopeFor(edge: Edge, index: number, state: State): Scope {
  const base = state.target;
  const range = base.selection;
  const row = edge === 'row';
  const from = range && (row ? range.fromRow : range.fromColumn);
  const to = range && (row ? range.toRow : range.toColumn);
  const selected = edge !== 'table' && from !== null && to !== null && index >= from && index <= to;
  const first = selected ? from : index;
  const last = selected ? to : index;
  return { edge, first, last, target: {
    ...base, selection: selected ? range : null,
    row: row ? first : state.active ? base.row : 0,
    column: edge === 'column' ? first : state.active ? base.column : 0
  } };
}

function populate(actions: HTMLElement, scope: Scope, state: State, commands: Commands,
  source: ColumnMenuSource, table: HTMLTableElement, line: number, language: UiLanguage,
  run: (apply: () => void) => void, signal: AbortSignal) {
  const { edge, first, last, target } = scope;
  const s = getUiStrings(language);
  const zh = language === 'zh-CN';
  const row = edge === 'row';
  const count = row ? last - Math.max(1, first) + 1 : last - first + 1;
  const divider = () => actions.append(document.createElement('hr'));
  const add = (label: string, command: TableCommand, enabled = true, parent = actions) => {
    const item = action(label, () => run(() => commands.command(command, target)));
    item.dataset.tableAction = command;
    const shortcut = Object.entries(tableShortcutCommands).find(([, value]) => value === command)?.[0];
    if (shortcut) {
      item.dataset.tooltip = label;
      item.dataset.tooltipCommand = shortcut;
    }
    item.disabled = !enabled;
    parent.append(item);
    return item;
  };
  const quantity = (label: string) => {
    if (count < 2) return label;
    return zh ? label.slice(0, -1) + ' ' + count + ' ' + label.slice(-1)
      : label.replace(row ? 'row' : 'column', count + (row ? ' rows' : ' columns'));
  };
  if (edge === 'table') {
    const copy = action(zh ? '复制表格' : 'Copy table', () => run(commands.copy));
    copy.dataset.tableAction = 'copy-table';
    actions.append(copy);
    divider();
    actions.append(...columnWidthActions(source.layouts, line, null, 0, language, table, run));
    divider();
    const remove = action(s.deleteTable, () => {
      if (remove.classList.contains('is-armed')) {
        run(() => commands.command('delete-table', target));
        return;
      }
      remove.classList.add('is-armed');
      caption.textContent = zh ? '确认删除整张表格' : 'Confirm table deletion';
      const timer = window.setTimeout(() => {
        remove.classList.remove('is-armed');
        caption.textContent = s.deleteTable;
      }, 3000);
      signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
    });
    const caption = document.createElement('span');
    caption.textContent = s.deleteTable;
    remove.replaceChildren(caption);
    remove.dataset.tableAction = 'delete-table';
    actions.append(remove);
    return;
  }
  if (row) {
    add(s.insertRowAbove, 'insert-row-above', first > 0);
    add(s.insertRowBelow, 'insert-row-below');
    divider();
    add(quantity(s.moveRowUp), 'move-row-up', first > 1);
    add(quantity(s.moveRowDown), 'move-row-down', count > 0 && last < state.rows);
  } else {
    add(s.insertColumnLeft, 'insert-column-left');
    add(s.insertColumnRight, 'insert-column-right');
    divider();
    add(quantity(s.moveColumnLeft), 'move-column-left', first > 0);
    add(quantity(s.moveColumnRight), 'move-column-right', last < state.columns - 1);
    divider();
    const align = document.createElement('div');
    align.className = 'meo-table-alignments';
    for (const [value, icon, name] of [
      ['left', AlignLeft, s.alignColumnLeftShort], ['center', AlignCenter, s.alignColumnCenterShort],
      ['right', AlignRight, s.alignColumnRightShort]
    ] as const) {
      const button = add(name, `align-${value}`, true, align);
      button.prepend(createElement(icon, { width: 14, height: 14, 'aria-hidden': 'true' }));
      button.ariaPressed = String(state.alignments.slice(first, last + 1).every(a => (a || 'left') === value));
    }
    actions.append(align);
    if (count === 1) {
      divider();
      add(s.sortTableAscending, 'sort-ascending', state.rows > 1);
      add(s.sortTableDescending, 'sort-descending', state.rows > 1);
    }
    const widths = columnWidthActions(source.layouts, line, first, last, language, table, run);
    if (widths.length) {
      divider();
      actions.append(...widths);
    }
  }
  const range = target.selection;
  if (range) {
    const cells = (range.toColumn - range.fromColumn + 1) * (range.toRow - range.fromRow + 1);
    divider();
    const clear = action(zh ? '清空 ' + cells + ' 个单元格' : 'Clear ' + cells + (cells === 1 ? ' cell' : ' cells'),
      () => run(commands.clear));
    clear.dataset.tableAction = 'clear-cells';
    actions.append(clear);
  } else if (state.editCell && (row ? state.target.row : state.target.column) === first) {
    divider();
    const edit = state.editCell;
    actions.append(action(s.tableEditEntireCell, () => run(edit)));
  }
  divider();
  if (row) add(quantity(s.deleteRow), 'delete-row', count > 0 && count < state.rows);
  else add(quantity(s.deleteColumn), 'delete-column', count < state.columns);
}

function marker(edge: Edge) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'meo-table-edge meo-edge-' + edge + (edge === 'column' ? ' meo-column-marker' : '');
  button.dataset.tableEdge = edge;
  button.dataset.hoverMenu = '';
  button.ariaExpanded = 'false';
  button.tabIndex = -1;
  button.onmousedown = e => e.preventDefault();
  if (edge === 'table') button.append(createElement(Table2, { width: 13, height: 13, 'aria-hidden': 'true' }));
  return button;
}

/** One set of controls per engaged table. Sticky headers stay passive copies. */
export function bindTableEdgeMenus(shell: HTMLElement, table: HTMLTableElement, source: ColumnMenuSource,
  language: () => UiLanguage, commands: Commands) {
  const viewport = shell.closest<HTMLElement>('.cm-scroller')!;
  const sticky = shell.querySelector<HTMLElement>('.meo-md-html-table-sticky-chrome')!;
  const wrap = table.parentElement!;
  const lifetime = new AbortController();
  const options = { capture: true, signal: lifetime.signal };
  const controls = new Map<Edge, { button: HTMLButtonElement; scope: Scope }>();
  let hovered: HTMLTableCellElement | null = null;
  let popup: { panel: HTMLElement; trigger: HTMLButtonElement; events: AbortController } | undefined;
  let tracking: AbortController | undefined;
  let frame = 0;
  let held = false;
  const refresh = () => {
    if (frame || lifetime.signal.aborted || (!tracking && !hovered &&
      !shell.matches('.is-interacting, :focus-within'))) return;
    frame = requestAnimationFrame(() => { frame = 0; project(); });
  };
  const close = () => {
    if (!popup) return;
    popup.events.abort();
    popup.trigger.ariaExpanded = 'false';
    popup.panel.remove();
    popup = undefined;
    refresh();
  };
  const remove = (edge: Edge) => {
    controls.get(edge)?.button.remove();
    controls.delete(edge);
  };
  const reset = () => {
    close();
    for (const edge of controls.keys()) remove(edge);
    tracking?.abort();
    tracking = undefined;
  };
  function open(edge: Edge) {
    const control = controls.get(edge);
    if (!control || !source.isCurrent()) return;
    if (popup) { close(); return; }
    const { button, scope } = control;
    const state = commands.state();
    const line = source.lineFor(table);
    const panel = document.createElement('div');
    panel.className = 'meo-layout-actions meo-column-menu meo-edge-menu';
    panel.dataset.menuEdge = edge;
    panel.setAttribute('role', 'group');
    const events = new AbortController();
    popup = { panel, trigger: button, events };
    button.ariaExpanded = 'true';
    panel.onmousedown = e => e.preventDefault();
    const run = (apply: () => void) => {
      if (popup?.panel !== panel) return;
      close();
      if (source.isCurrent() && source.lineFor(table) === line) apply();
    };
    delete button.dataset.tooltip;
    const render = () => {
      const lang = language();
      const actions = document.createElement('div');
      actions.className = 'meo-column-actions';
      overlayScrollbar(actions);
      populate(actions, scope, state, commands, source, table, line, lang, run, events.signal);
      panel.replaceChildren(actions);
      panel.setAttribute('aria-label', button.getAttribute('aria-label')!);
      panel.style.removeProperty('max-height');
      if (!panel.isConnected) document.body.append(panel);
      const r = button.getBoundingClientRect();
      const width = panel.getBoundingClientRect().width;
      const above = edge !== 'row' && window.innerHeight - r.bottom < panel.offsetHeight + 12
        && r.top > window.innerHeight - r.bottom;
      panel.classList.toggle('is-above', above);
      const space = edge === 'row' ? window.innerHeight - 16 : (above ? r.top : window.innerHeight - r.bottom) - 12;
      panel.style.maxHeight = Math.max(44, space) + 'px';
      const left = edge === 'row' ? r.right + 5 : edge === 'table' ? r.left : r.left + (r.width - width) / 2;
      const top = edge === 'row' ? r.top - 8 : above ? r.top - panel.offsetHeight - 4 : r.bottom + 4;
      panel.style.left = Math.max(8, Math.min(window.innerWidth - width - 8, left)) + 'px';
      panel.style.top = Math.max(8, Math.min(window.innerHeight - panel.offsetHeight - 8, top)) + 'px';
    };
    render();
    const observer = new MutationObserver(render);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    events.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    for (const key of controls.keys()) if (key !== edge) remove(key);
  }
  const inside = (target: Node) => popup?.panel.contains(target)
    || Array.from(controls.values()).some(({ button }) => button.contains(target));
  function track() {
    if (tracking) return;
    tracking = new AbortController();
    const opts = { capture: true, signal: tracking.signal };
    window.addEventListener('pointermove', event => {
      const target = event.target as Node;
      if (!popup && hovered && !shell.contains(target) && !inside(target)) {
        hovered = null;
        refresh();
      }
    }, opts);
    window.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.closest('.meo-md-html-table-shell') !== shell
        && !inside(event.target)) {
        hovered = null;
        close();
        refresh();
      }
    }, opts);
    window.addEventListener('pointerdown', event => {
      if (inside(event.target as Node)) return;
      close();
      hovered = null;
      refresh();
    }, opts);
    window.addEventListener('keydown', event => {
      if (popup && event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      if (event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt') {
        close();
        hovered = null;
        refresh();
      }
    }, opts);
    const reposition = () => { close(); hovered = null; refresh(); };
    window.addEventListener('scroll', event => {
      if (!popup?.panel.contains(event.target as Node)) reposition();
    }, opts);
    window.addEventListener('resize', reposition, opts);
    window.addEventListener('blur', reposition, opts);
    const observer = new ResizeObserver(refresh);
    observer.observe(table);
    observer.observe(table.tHead!);
    const visibility = new MutationObserver(refresh);
    visibility.observe(sticky, { attributes: true, attributeFilter: ['class'] });
    tracking.signal.addEventListener('abort', () => visibility.disconnect(), { once: true });
    tracking.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }
  function project() {
    if (held || !source.isCurrent() || shell.classList.contains('is-context-menu-open')) { reset(); return; }
    if (popup) return;
    const state = commands.state();
    if (!hovered?.isConnected) hovered = null;
    if (!state.active && !hovered) { reset(); return; }
    track();
    const view = viewport.getBoundingClientRect();
    const floating = sticky.classList.contains('is-visible');
    const surface = floating ? sticky : wrap;
    const header = surface.querySelector('thead tr') as HTMLTableRowElement | null;
    if (!header || !table.getClientRects().length) { reset(); return; }
    const bounds = surface.getBoundingClientRect();
    const head = header.getBoundingClientRect();
    const left = Math.max(view.left, bounds.left);
    const right = Math.min(view.right, bounds.right, table.getBoundingClientRect().right);
    const range = state.target.selection;
    const zh = language() === 'zh-CN';
    const at = (scope: Scope, x: number, y: number, name: string) => {
      const edge = scope.edge;
      const button = controls.get(edge)?.button ?? marker(edge);
      if (!button.isConnected) {
        button.onclick = () => open(edge);
        document.body.append(button);
      }
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      if (button.getAttribute('aria-label') !== name) button.setAttribute('aria-label', name);
      const hint = edge === 'column' ? (zh ? '列操作' : 'Column actions') : name;
      if (button.dataset.tooltip !== hint) button.dataset.tooltip = hint;
      controls.set(edge, { button, scope });
    };
    const showHeader = head.top >= view.top - 1 && head.top < view.bottom && right > left;
    if (showHeader) {
      at(scopeFor('table', 0, state), Math.max(view.left + 10, left - 8), head.top,
        getUiStrings(language()).tableActions);
    } else remove('table');
    const col = hovered?.tagName === 'TH' ? hovered.cellIndex
      : state.active ? range?.fromColumn ?? state.target.column : null;
    if (showHeader && col !== null) {
      const scope = scopeFor('column', col, state);
      const start = header.cells[scope.first], end = header.cells[scope.last];
      const x1 = Math.max(left, start?.getBoundingClientRect().left ?? Infinity);
      const x2 = Math.min(right, end?.getBoundingClientRect().right ?? -Infinity);
      if (x2 > x1) {
        const name = scope.first === scope.last ? start.innerText.trim() || (zh ? '第 ' + (col + 1) + ' 列' : 'Column ' + (col + 1))
          : (scope.last - scope.first + 1) + (zh ? ' 列' : ' columns');
        at(scope, (x1 + x2) / 2, head.top, name);
      } else remove('column');
    } else remove('column');
    const row = hovered?.tagName === 'TD' ? Number(hovered.dataset.tableRow)
      : state.active ? range?.fromRow ?? state.target.row : null;
    if (row === null || !Number.isInteger(row)) { remove('row'); return; }
    const scope = scopeFor('row', row, state);
    const first = commands.cell(scope.first, 0), last = commands.cell(scope.last, 0);
    const y1 = Math.max(scope.first && floating ? head.bottom : view.top,
      first?.getBoundingClientRect().top ?? (last ? view.top : Infinity));
    const y2 = Math.min(view.bottom, last?.getBoundingClientRect().bottom ?? view.bottom);
    if (y2 <= y1 || (!scope.last && floating)) { remove('row'); return; }
    const count = scope.last - Math.max(1, scope.first) + 1;
    const name = count > 1 ? count + (zh ? ' 行' : ' rows') : zh ? '行操作' : 'Row actions';
    at(scope, Math.max(view.left + 6, left), (y1 + y2) / 2, name);
  }
  shell.classList.add('has-table-edges');
  shell.addEventListener('pointermove', event => {
    if (event.buttons || event.pointerType === 'touch' || popup) return;
    const target = event.target as Element;
    const cell = target.closest('[data-table-resize-column]') ? null
      : target.closest<HTMLTableCellElement>('th[data-table-col], td[data-table-row]');
    if (hovered === cell) return;
    hovered = cell;
    project();
  }, options);
  shell.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    held = true;
    hovered = null;
    reset();
    const release = () => {
      held = false;
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      refresh();
    };
    window.addEventListener('pointerup', release, options);
    window.addEventListener('pointercancel', release, options);
  }, options);
  shell.addEventListener('focusin', refresh, options);
  shell.addEventListener('focusout', refresh, options);
  shell.addEventListener('meo-table-column-width-projected', refresh, options);
  if (shell.matches('.is-interacting, :focus-within')) refresh();
  return {
    refresh,
    dispose() {
      lifetime.abort();
      cancelAnimationFrame(frame);
      reset();
      shell.classList.remove('has-table-edges');
    }
  };
}
