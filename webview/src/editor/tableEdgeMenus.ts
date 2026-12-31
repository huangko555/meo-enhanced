import { ChevronLeft, ChevronRight, Copy } from 'lucide';
import { tableCommandIcons } from '../adapters/tableCommandIcons';
import { overlayScrollbar } from '../adapters/overlayScrollbar';
import { tableSelectionDrag } from './tableSelectionDrag';
import { measureFixedContainingBlockMapping } from './fixedChromeDomGeometry';
import { projectFixedChromeGeometry } from './fixedChromeGeometry';
import { trackHoverMenu } from '../adapters/hoverMenu';
import { canRunTableAction, tableShortcutCommands, type TableCommand, type TableCommandTarget } from '../application/tableCommand';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { action, columnPriorityActions, manageTableWidths, resetTableWidths, headerApproach, trackHeaderAbove, menuIcon,
  positionTableMenu, tableControlHost, tableHandleIcon, updateColumnMarker, type ColumnMenuSource } from './tableColumnMenu';

type Edge = 'column' | 'row';
type State = {
  active: boolean;
  axis: Edge | null;
  target: TableCommandTarget;
  rows: number;
  columns: number;
  alignments: readonly (string | null)[];
};
type Commands = {
  preserveFocus(pointerId: number): void;
  state(): State;
  select(scope: Scope): boolean;
  nearest(x: number, y: number): HTMLTableCellElement | null;
  preview(scope: Scope | null): void;
  cell(row: number, column: number): HTMLTableCellElement | undefined;
  command(command: TableCommand, target: TableCommandTarget): void;
  copy(): void;
};

export type TableEdgeScope = { edge: Edge; first: number; last: number };
type Scope = TableEdgeScope;
type HeaderBand = { left: number; right: number; top: number };

// A handle outside the selection acts on just its own row or column.
function scopeFor(edge: Edge, index: number, state: State): Scope {
  // A whole column spans every row, but switching axes selects just the clicked row.
  const range = state.axis && state.axis !== edge ? null : state.target.selection;
  const row = edge === 'row';
  const from = range && (row ? range.fromRow : range.fromColumn);
  const to = range && (row ? range.toRow : range.toColumn);
  const selected = from !== null && to !== null && index >= from && index <= to;
  const first = selected ? from : index;
  const last = selected ? to : index;
  return { edge, first, last };
}

function actionHint({ edge, first, last }: Scope, zh: boolean) {
  const count = last - first + 1;
  const row = edge === 'row';
  if (zh) return (row ? '行操作' : '列操作') + (count > 1 ? `（${count}${row ? '行' : '列'}）` : '');
  return (row ? 'Row actions' : 'Column actions') + (count > 1 ? ` (${count} ${row ? 'rows' : 'columns'})` : '');
}

function populateTable(actions: HTMLElement, edge: Edge, target: TableCommandTarget, commands: Commands,
  source: ColumnMenuSource, table: HTMLTableElement, line: number, language: UiLanguage,
  run: (apply: () => void) => void, signal: AbortSignal) {
  const s = getUiStrings(language);
  const zh = language === 'zh-CN';
  const divider = () => actions.append(document.createElement('hr'));
  const copy = action(zh ? '复制表格' : 'Copy table', () => run(commands.copy));
  copy.dataset.tableAction = 'copy-table';
  copy.prepend(menuIcon(Copy));
  actions.append(copy);
  if (source.layouts) {
    divider();
    if (edge === 'row') actions.append(resetTableWidths(source.layouts, line, language, run));
    actions.append(manageTableWidths(line, language, table, run));
  }
  divider();
  const remove = action(s.deleteTable, () => {
    if (remove.classList.contains('is-armed')) {
      run(() => commands.command('delete-table', { ...target, selection: null }));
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
  remove.replaceChildren(menuIcon(tableCommandIcons['delete-table']), caption);
  remove.dataset.tableAction = 'delete-table';
  actions.append(remove);
}

function populate(actions: HTMLElement, scope: Scope, state: State, commands: Commands,
  source: ColumnMenuSource, line: number, language: UiLanguage, run: (apply: () => void) => void) {
  const { edge, first, last } = scope;
  const { target } = state;
  const s = getUiStrings(language);
  const zh = language === 'zh-CN';
  const row = edge === 'row';
  const count = row ? last - Math.max(1, first) + 1 : last - first + 1;
  const divider = () => actions.append(document.createElement('hr'));
  const add = (label: string, command: TableCommand, parent = actions) => {
    const item = action(label, () => run(() => commands.command(command, target)));
    item.dataset.tableAction = command;
    item.prepend(menuIcon(tableCommandIcons[command]));
    const shortcut = Object.entries(tableShortcutCommands).find(([, value]) => value === command)?.[0];
    if (shortcut) {
      item.dataset.tooltip = label;
      item.dataset.tooltipCommand = shortcut;
    }
    item.disabled = !canRunTableAction(command, target, state.rows, state.columns);
    parent.append(item);
    return item;
  };
  const scoped = (single: string, chinese: string, english: string) => count < 2 ? single : zh ? chinese : english;
  if (row) {
    add(s.insertRowAbove, 'insert-row-above');
    add(s.insertRowBelow, 'insert-row-below');
    add(scoped(s.moveRowUp, `上移所选行（${count}行）`, `Move ${count} rows up`), 'move-row-up');
    add(scoped(s.moveRowDown, `下移所选行（${count}行）`, `Move ${count} rows down`), 'move-row-down');
  } else {
    add(s.insertColumnLeft, 'insert-column-left');
    add(s.insertColumnRight, 'insert-column-right');
    add(scoped(s.moveColumnLeft, `左移所选列（${count}列）`, `Move ${count} columns left`), 'move-column-left');
    add(scoped(s.moveColumnRight, `右移所选列（${count}列）`, `Move ${count} columns right`), 'move-column-right');
    divider();
    const align = document.createElement('div');
    align.className = 'meo-table-alignments';
    for (const [value, name] of [
      ['left', s.alignColumnLeftShort], ['center', s.alignColumnCenterShort], ['right', s.alignColumnRightShort]
    ] as const) {
      const button = add(name, `align-${value}`, align);
      button.ariaPressed = String(state.alignments.slice(first, last + 1).every(a => (a || 'left') === value));
    }
    actions.append(align);
    if (count === 1) {
      divider();
      add(s.sortTableAscending, 'sort-ascending');
      add(s.sortTableDescending, 'sort-descending');
    }
  }
  divider();
  if (!row && source.layouts) {
    actions.append(...columnPriorityActions(source.layouts, line, first, last, language, run),
      resetTableWidths(source.layouts, line, language, run));
  }
  const branch = document.createElement('button');
  branch.type = 'button';
  branch.dataset.tableAction = 'table-menu';
  branch.ariaExpanded = 'false';
  branch.append(s.tableActions, menuIcon(ChevronRight));
  actions.append(branch);
  divider();
  if (row) add(scoped(s.deleteRow, `删除 ${count} 行`, `Delete ${count} rows`), 'delete-row');
  else add(scoped(s.deleteColumn, `删除 ${count} 列`, `Delete ${count} columns`), 'delete-column');
  return branch;
}

function marker(edge: Edge) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'meo-table-edge meo-edge-' + edge + (edge === 'column' ? ' meo-column-marker' : '');
  button.append(tableHandleIcon());
  button.dataset.tableEdge = edge;
  button.dataset.hoverMenu = '';
  button.ariaExpanded = 'false';
  button.tabIndex = -1;
  button.onmousedown = e => e.preventDefault();
  return button;
}

// Probe just beyond the pointer instead of placing hit boxes over text or
// line numbers. Share the listeners across all tables in a scroller.
type Approach = (cell: HTMLTableCellElement) => void;
const approaches = new WeakMap<HTMLElement, { owners: Map<Element, Approach>; layer: HTMLElement; stopAbove(): void }>();
function bindApproach(viewport: HTMLElement, shell: HTMLElement, show: Approach) {
  let binding = approaches.get(viewport);
  if (!binding) {
    const owners = new Map<Element, Approach>();
    const stopAbove = trackHeaderAbove(viewport, document, cell => {
      const shell = cell.closest('.meo-md-html-table-shell');
      if (shell) owners.get(shell)?.(cell);
    });
    // A fixed button in the window portal swallows native wheel motion.
    // Share a scrollport layer outside the editable cells and their hit tests.
    const layer = document.createElement('div');
    layer.className = 'meo-table-edge-layer';
    viewport.append(layer);
    approaches.set(viewport, binding = { owners, layer, stopAbove });
    viewport.addEventListener('pointermove', approachTable, true);
  }
  const { owners, layer, stopAbove } = binding;
  owners.set(shell, show);
  return { layer, dispose() {
    owners.delete(shell);
    if (!owners.size) {
      stopAbove();
      layer.remove();
      viewport.removeEventListener('pointermove', approachTable, true);
      approaches.delete(viewport);
    }
  } };
}

function approachTable(event: PointerEvent) {
  if (event.buttons || event.pointerType === 'touch' || !(event.target instanceof Element)
    || event.target.closest('table, button, [data-table-resize-column]')) return;
  const owners = approaches.get(event.currentTarget as HTMLElement)?.owners;
  const { clientX: x, clientY: y } = event;
  const left = 48;
  const probe = (dx: number, dy: number) => {
    const hit = document.elementFromPoint(x + dx, y + dy);
    const selector = dy ? 'th[data-table-col]' : 'th[data-table-col], td[data-table-row]';
    // A visible handle or menu can cover the probe point, even though
    // the pointer itself is in the unobstructed margin.
    const cell = hit?.closest('.meo-table-edge, .meo-edge-menu')
      ? document.elementsFromPoint(x + dx, y + dy).find((el): el is HTMLTableCellElement => el.matches(selector))
      : hit?.closest<HTMLTableCellElement>(selector);
    const shell = cell?.closest('.meo-md-html-table-shell');
    const show = shell && owners?.get(shell);
    if (!cell || !show) return false;
    const first = (cell.parentElement as HTMLTableRowElement).cells[0];
    if (dx && x >= first.getBoundingClientRect().left) return false;
    if (dy && y >= cell.getBoundingClientRect().top) return false;
    show(dx ? first : cell);
    return true;
  };
  if (!probe(0, headerApproach) && !probe(left, 0)) probe(left, headerApproach);
}

/** One set of controls per engaged table. Sticky headers stay passive copies. */
export function bindTableEdgeMenus(shell: HTMLElement, table: HTMLTableElement, source: ColumnMenuSource,
  language: () => UiLanguage, commands: Commands) {
  const viewport = shell.closest<HTMLElement>('.cm-scroller')!;
  const sticky = shell.querySelector<HTMLElement>('.meo-md-html-table-sticky-chrome')!;
  const wrap = table.parentElement!;
  const lifetime = new AbortController();
  const options = { capture: true, signal: lifetime.signal };
  const controls = new Map<Edge, { button: HTMLButtonElement; scope: Scope; band?: HeaderBand }>();
  let hovered: HTMLTableCellElement | null = null;
  let overControls = false;
  let popup: { panel: HTMLElement; trigger: HTMLButtonElement; scope: Scope; top: number; left: number } | undefined;
  let submenu: { panel: HTMLElement; trigger: HTMLButtonElement; events: AbortController } | undefined;
  let refreshLanguage: (() => void) | undefined;
  let keyboardOwner: Element | null = null;
  let activeItem: HTMLButtonElement | undefined;
  let tracking: AbortController | undefined;
  let frame = 0;
  let heldPointer: number | undefined;
  let drag: Scope | undefined;
  let cancelPress: (() => void) | undefined;
  const refresh = () => {
    if (frame || lifetime.signal.aborted || (!tracking && !hovered &&
      !shell.matches('.is-interacting, :focus-within'))) return;
    frame = requestAnimationFrame(() => { frame = 0; project(); });
  };
  const closeSubmenu = () => {
    if (!submenu) return;
    const { panel, trigger, events } = submenu;
    submenu = undefined;
    events.abort();
    panel.remove();
    trigger.ariaExpanded = 'false';
    trigger.removeAttribute('aria-controls');
    popup?.panel.classList.remove('is-replaced');
    if (keyboardOwner) highlight(trigger);
  };
  const close = () => {
    if (!popup) return;
    closeSubmenu();
    keyboardOwner?.removeAttribute('aria-activedescendant');
    keyboardOwner?.removeAttribute('aria-controls');
    keyboardOwner = null;
    activeItem = undefined;
    refreshLanguage = undefined;
    popup.trigger.ariaExpanded = 'false';
    if (controls.get(popup.scope.edge)?.button !== popup.trigger) popup.trigger.remove();
    popup.panel.remove();
    overControls = false;
    popup = undefined;
    refresh();
  };
  const remove = (edge: Edge) => {
    controls.get(edge)?.button.remove();
    controls.delete(edge);
  };
  const reset = () => {
    cancelPress?.();
    close();
    for (const edge of controls.keys()) remove(edge);
    tracking?.abort();
    tracking = undefined;
    overControls = false;
  };
  const edges: Edge[] = ['row', 'column'];
  function beginKeyboardNavigation(panel: HTMLElement) {
    // Selection stays on the table, including when a pointer opened the menu.
    keyboardOwner = document.activeElement;
    panel.id = 'meo-table-menu';
    keyboardOwner?.setAttribute('aria-controls', panel.id);
  }
  function highlight(item: HTMLButtonElement) {
    activeItem?.removeAttribute('data-keyboard-active');
    activeItem?.removeAttribute('id');
    activeItem = item;
    item.id = 'meo-table-menu-item';
    item.dataset.keyboardActive = '';
    keyboardOwner?.setAttribute('aria-activedescendant', item.id);
  }
  function navigate(key: string) {
    if (!popup || !keyboardOwner) return;
    const buttons = Array.from((submenu ?? popup).panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (!buttons.length) return;
    const index = activeItem ? buttons.indexOf(activeItem) : key === 'ArrowUp' ? 0 : -1;
    const delta = key === 'ArrowUp' ? -1 : 1;
    const item = buttons[key === 'Home' ? 0 : key === 'End' ? buttons.length - 1
      : (index + delta + buttons.length) % buttons.length];
    highlight(item);
    item.scrollIntoView({ block: 'nearest' });
  }
  function open(edge: Edge, keyboard = false) {
    const control = controls.get(edge);
    if (!control || !source.isCurrent()) return;
    close();
    const { button, scope } = control;
    if (!commands.select(scope) || !source.isCurrent()) return;
    const state = commands.state();
    const line = source.lineFor(table);
    const panel = document.createElement('div');
    panel.className = 'meo-layout-actions meo-column-menu meo-edge-menu';
    panel.dataset.menuEdge = edge;
    panel.setAttribute('role', 'group');
    popup = { panel, trigger: button, scope, top: viewport.scrollTop, left: wrap.scrollLeft };
    if (keyboard) beginKeyboardNavigation(panel);
    button.ariaExpanded = 'true';
    panel.onmousedown = e => e.preventDefault();
    const run = (apply: () => void) => {
      if (popup?.panel !== panel) return;
      close();
      if (source.isCurrent() && source.lineFor(table) === line) apply();
    };
    delete button.dataset.tooltip;
    let lang = language();
    const render = () => {
      const reopen = !!submenu;
      closeSubmenu();
      lang = language();
      const actions = document.createElement('div');
      actions.className = 'meo-column-actions';
      overlayScrollbar(actions);
      const branch = populate(actions, scope, state, commands, source, line, lang, run);
      panel.replaceChildren(actions);
      panel.setAttribute('aria-label', button.getAttribute('aria-label')!);
      if (!panel.isConnected) tableControlHost(shell).append(panel);
      const minTop = positionTableMenu(panel, button, edge, edge === 'column' ? controls.get('row')?.button : undefined);
      const showTable = (hover: boolean) => {
        if (submenu || !branch.isConnected || popup?.panel !== panel) return;
        const child = document.createElement('div');
        child.className = 'meo-layout-actions meo-column-menu meo-table-submenu';
        child.style.maxHeight = panel.style.maxHeight;
        child.id = 'meo-table-submenu';
        child.dataset.menuEdge = 'table';
        child.setAttribute('role', 'group');
        child.ariaLabel = getUiStrings(lang).tableActions;
        const list = document.createElement('div');
        list.className = 'meo-column-actions';
        const lifetime = new AbortController();
        populateTable(list, edge, state.target, commands, source, table, line, lang, apply => {
          if (submenu?.panel === child) run(apply);
        }, lifetime.signal);
        child.append(list);
        panel.append(child);
        const parent = panel.getBoundingClientRect();
        const anchor = branch.getBoundingClientRect();
        const right = parent.right + child.offsetWidth <= innerWidth - 8;
        const stacked = !right && parent.left - child.offsetWidth < 8;
        // Never replace the command under a moving pointer on narrow screens.
        if (stacked && hover) { child.remove(); return; }
        if (stacked) {
          const back = action(lang === 'zh-CN' ? '返回' : 'Back', closeSubmenu);
          back.prepend(menuIcon(ChevronLeft));
          list.prepend(back, document.createElement('hr'));
          panel.classList.add('is-replaced');
        }
        const x = stacked ? Math.min(parent.left, innerWidth - child.offsetWidth - 8)
          : right ? parent.right : parent.left - child.offsetWidth;
        const y = stacked ? parent.top : anchor.top - list.offsetTop;
        child.style.left = Math.max(8, x) + 'px';
        child.style.top = Math.max(minTop, Math.min(innerHeight - child.offsetHeight - 8, y)) + 'px';
        overlayScrollbar(list);
        branch.ariaExpanded = 'true';
        branch.setAttribute('aria-controls', child.id);
        submenu = { panel: child, trigger: branch, events: lifetime };
        if (!stacked) {
          const stop = trackHoverMenu(branch, child, actions, closeSubmenu, { side: true, keyboard: () => !!keyboardOwner });
          lifetime.signal.addEventListener('abort', stop, { once: true });
        }
        if (keyboardOwner) highlight(list.querySelector<HTMLButtonElement>('[data-table-action=copy-table]')!);
      };
      branch.onpointerenter = event => { if (!event.buttons && event.pointerType !== 'touch') showTable(true); };
      branch.onclick = () => showTable(false);
      actions.onscroll = closeSubmenu;
      if (keyboardOwner) navigate('Home');
      if (reopen) showTable(false);
    };
    project();
    render();
    refreshLanguage = () => {
      if (lang !== language()) render();
    };
  }
  const inside = (target: Node) => popup?.panel.contains(target) || popup?.trigger.contains(target)
    || Array.from(controls.values()).some(({ button }) => button.contains(target));
  function bindHandle(button: HTMLButtonElement, edge: Edge) {
    let suppressClick = false;
    button.onclick = () => {
      if (suppressClick) return;
      if (popup?.trigger === button) close();
      else open(edge);
    };
    button.onpointerdown = down => {
      if (down.button !== 0 || !down.isPrimary) return;
      commands.preserveFocus(down.pointerId);
      suppressClick = false;
      if (down.pointerType === 'touch') return;
      const origin = popup?.trigger === button ? popup.scope : controls.get(edge)!.scope;
      const events = new AbortController();
      const opts = { capture: true, signal: events.signal };
      const update = (event: PointerEvent, scrolling = false) => {
        const cell = commands.nearest(event.clientX, event.clientY);
        if (!cell) return;
        const index = edge === 'column' ? cell.cellIndex : Number(cell.dataset.tableRow);
        const first = Math.min(origin.first, index), last = Math.max(origin.last, index);
        if (!drag) {
          // Leave clicks and presses dragged off the button on the other axis native.
          if (first === origin.first && last === origin.last) {
            if (scrolling) {
              suppressClick = true;
              close();
              project();
            }
            return;
          }
          suppressClick = true;
          close();
          hovered = null;
          button.classList.add('is-dragging');
          if (button.isConnected && event.isTrusted) button.setPointerCapture(down.pointerId);
        }
        feedback.showCount(event, language(), last - first + 1);
        if (drag?.first !== first || drag.last !== last) {
          drag = { edge, first, last };
          commands.preview(drag);
        } else if (!scrolling) return;
        project();
      };
      const feedback = tableSelectionDrag(table, edge, event => update(event, true));
      feedback.begin(down);
      const finish = (commit = false) => {
        cancelPress = undefined;
        events.abort();
        feedback.stop();
        if (!commit) suppressClick = true;
        if (!drag) {
          if (suppressClick) {
            hovered = null;
            overControls = false;
            refresh();
          }
          return;
        }
        drag = undefined;
        button.classList.remove('is-dragging');
        if (button.hasPointerCapture(down.pointerId)) button.releasePointerCapture(down.pointerId);
        commands.preview(null);
        overControls = false;
        if (commit) open(edge);
        else refresh();
      };
      cancelPress = () => finish();
      window.addEventListener('pointermove', event => {
        if (event.pointerId !== down.pointerId) return;
        if (!event.buttons) { finish(); return; }
        update(event);
        feedback.move(event, !!drag);
      }, opts);
      window.addEventListener('pointerup', event => {
        if (event.pointerId !== down.pointerId) return;
        if (drag) update(event);
        finish(true);
      }, opts);
      window.addEventListener('pointercancel', event => {
        if (event.pointerId === down.pointerId) finish();
      }, opts);
      button.addEventListener('lostpointercapture', cancelPress, opts);
      window.addEventListener('blur', () => {
        // Activation can blur mid-click. Cancel an actual drag or edge scroll,
        // but keep a pending click and disarm scrolling until the next move.
        if (suppressClick) finish();
        else {
          feedback.stop();
          feedback.begin(down);
        }
      }, { signal: events.signal });
      window.addEventListener('pointerdown', cancelPress, opts);
    };
  }
  function track() {
    if (tracking) return;
    tracking = new AbortController();
    const opts = { capture: true, signal: tracking.signal };
    // Focus can cycle through the host before, during or after a click.
    // CSS :hover and :active may both disappear during that handoff.
    window.addEventListener('pointermove', event => {
      if (cancelPress) return;
      const target = event.target as Node;
      const wasOver = overControls;
      overControls = !!inside(target);
      if (overControls || popup) return;
      if (hovered && !shell.contains(target)) {
        // Keep the current column even when its own handle covers the probe.
        const band = controls.get('column')?.band;
        if (band && !event.buttons && event.pointerType !== 'touch' && hovered.tagName === 'TH'
          && event.clientY >= band.top - headerApproach && event.clientY < band.top
          && event.clientX >= band.left && event.clientX < band.right) return;
        hovered = null;
        refresh();
      } else if (wasOver) refresh();
    }, opts);
    const dismiss = () => {
      overControls = false;
      hovered = null;
      close();
      refresh();
    };
    const dismissOnFocusChange = () => {
      if (!overControls) dismiss();
    };
    window.addEventListener('focusin', event => {
      if (event.target instanceof Element && event.target.closest('.meo-md-html-table-shell') !== shell
        && !inside(event.target)) dismissOnFocusChange();
    }, opts);
    window.addEventListener('blur', dismissOnFocusChange, { signal: tracking.signal });
    window.addEventListener('pointerdown', event => {
      if (inside(event.target as Node)) overControls = true;
      else dismiss();
    }, opts);
    window.addEventListener('keydown', event => {
      if (cancelPress && event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelPress();
        return;
      }
      if (popup && (keyboardOwner || event.target === table) && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey &&
        ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' '].includes(event.key)) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!keyboardOwner) beginKeyboardNavigation(popup.panel);
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          if (submenu) {
            if (event.key === 'ArrowLeft') closeSubmenu();
            return;
          }
          if (event.key === 'ArrowRight' && activeItem?.dataset.tableAction === 'table-menu') {
            activeItem.click();
            return;
          }
          const edge = popup.scope.edge;
          hovered = null;
          project();
          const available = edges.filter(item => controls.has(item));
          const offset = event.key === 'ArrowLeft' ? -1 : 1;
          if (available.length) open(available[(available.indexOf(edge) + offset + available.length) % available.length], true);
        } else if (event.key === 'Enter' || event.key === ' ') {
          if (!activeItem) navigate('Home');
          else if (!event.repeat) activeItem.click();
        } else navigate(event.key);
        return;
      }
      if (popup && event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (submenu) { closeSubmenu(); return; }
      }
      if (event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt') {
        dismiss();
      }
    }, opts);
    window.addEventListener('scroll', event => {
      if (cancelPress) return;
      // A textarea or sticky copy scrolling internally does not move the table.
      const target = event.target;
      // The last drag frame's scroll event can arrive after pointerup opened the menu.
      if (popup && (target === viewport || target === wrap) &&
        popup.top === viewport.scrollTop && popup.left === wrap.scrollLeft) return;
      if (target === window || (target instanceof Node && target.contains(table))) dismiss();
    }, opts);
    window.addEventListener('resize', dismiss, opts);
    const observer = new ResizeObserver(refresh);
    observer.observe(table);
    observer.observe(table.tHead!);
    const visibility = new MutationObserver(refresh);
    visibility.observe(sticky, { attributes: true, attributeFilter: ['class'] });
    tracking.signal.addEventListener('abort', () => visibility.disconnect(), { once: true });
    tracking.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  }
  function project() {
    if (!source.isCurrent()) { reset(); return; }
    // Focus and the selection can both be transient until the pointer is released.
    if (heldPointer !== undefined) return;
    // The table still uses elementFromPoint during pointerup, after window capture.
    for (const { button } of controls.values()) button.style.removeProperty('pointer-events');
    const state = commands.state();
    if (!hovered?.isConnected) hovered = null;
    if (!drag && !popup && !state.active && !hovered) {
      if (!overControls) reset();
      return;
    }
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
    refreshLanguage?.();
    const zh = language() === 'zh-CN';
    const at = (scope: Scope, x: number, y: number, name: string, band?: HeaderBand) => {
      const edge = scope.edge;
      // Keep the clicked handle and its command scope pinned. A second
      // handle can follow the pointer without retargeting the open menu.
      const current = controls.get(edge);
      if (popup?.scope.edge === edge && (!hovered ||
        (popup.scope.first === scope.first && popup.scope.last === scope.last))) {
        if (current?.button !== popup.trigger) {
          current?.button.remove();
          controls.set(edge, { button: popup.trigger, scope: popup.scope, band });
        }
        popup.trigger.setAttribute('aria-label', name);
        popup.panel.setAttribute('aria-label', name);
        return;
      }
      const button = current && current.button !== popup?.trigger ? current.button : marker(edge);
      if (!button.isConnected) bindHandle(button, edge);
      // Only a flush column handle crosses the toolbar boundary. Keep the
      // pressed button in its current host until pointer capture ends.
      const flush = edge === 'column' && head.top < view.top + 9;
      const host = cancelPress && button.parentElement ? button.parentElement
        : flush ? tableControlHost(shell) : approach.layer;
      if (button.parentElement !== host) host.append(button);
      if (host === approach.layer) {
        const mapping = measureFixedContainingBlockMapping(button);
        const local = mapping && projectFixedChromeGeometry(mapping, {
          rect: { left: x, top: y, width: 0, height: 0 }, vectors: []
        });
        if (local?.ok) {
          x = local.geometry.rect.left;
          y = local.geometry.rect.top;
        } else tableControlHost(shell).append(button);
      }
      button.classList.toggle('is-header-row', edge === 'row' && scope.last === 0);
      if (edge === 'column') updateColumnMarker(button, source.columnsFor(table), scope.first, scope.last, language());
      button.classList.toggle('is-flush', flush);
      button.style.left = x + 'px';
      button.style.top = y + 'px';
      if (button.getAttribute('aria-label') !== name) button.setAttribute('aria-label', name);
      const hint = actionHint(scope, zh);
      if (drag) delete button.dataset.tooltip;
      else if (button.dataset.tooltip !== hint) button.dataset.tooltip = hint;
      controls.set(edge, { button, scope, band });
    };
    const showHeader = head.top >= view.top - 1 && head.top < view.bottom && right > left;
    const col = drag ? (drag.edge === 'column' ? drag.first : null)
      : hovered && (hovered.tagName === 'TH' || (popup && popup.scope.edge !== 'column' && !state.active)) ? hovered.cellIndex
      : state.active ? state.axis === 'row' ? state.target.column : range?.fromColumn ?? state.target.column : null;
    if (showHeader && col !== null) {
      const scope = drag ?? scopeFor('column', col, state);
      const start = header.cells[scope.first], end = header.cells[scope.last];
      const x1 = Math.max(left, start?.getBoundingClientRect().left ?? Infinity);
      const x2 = Math.min(right, end?.getBoundingClientRect().right ?? -Infinity);
      if (x2 > x1) {
        const name = scope.first === scope.last ? start.innerText.trim() || (zh ? '第 ' + (col + 1) + ' 列' : 'Column ' + (col + 1))
          : actionHint(scope, zh);
        at(scope, (x1 + x2) / 2, head.top, name,
          head.top < view.top + headerApproach ? { left: x1, right: x2, top: head.top } : undefined);
      } else remove('column');
    } else if (!popup) remove('column');
    // The floating header is a navigation copy. Only real rows own row actions.
    const row = drag ? (drag.edge === 'row' ? drag.first : null)
      : hovered && !(floating && hovered.tagName === 'TH')
      ? hovered.tagName === 'TH' ? 0 : Number(hovered.dataset.tableRow)
      : state.active ? state.axis === 'column' ? state.target.row : range?.fromRow ?? state.target.row : null;
    if (row === null || !Number.isInteger(row)) {
      if (popup?.scope.edge !== 'row') remove('row');
      return;
    }
    const scope = drag ?? scopeFor('row', row, state);
    if (floating && scope.last === 0) { remove('row'); return; }
    const first = commands.cell(scope.first, 0);
    const last = commands.cell(scope.last, 0);
    const y1 = Math.max(floating ? head.bottom : view.top,
      first?.getBoundingClientRect().top ?? (last ? view.top : Infinity));
    const y2 = Math.min(view.bottom, last?.getBoundingClientRect().bottom ?? view.bottom);
    if (y2 <= y1) { remove('row'); return; }
    const name = actionHint(scope, zh);
    // The hit area ends at the grid, including the gap beside the visible button.
    at(scope, left, (y1 + y2) / 2, name);
  }
  const approach = bindApproach(viewport, shell, cell => {
    if (heldPointer !== undefined || hovered === cell) return;
    hovered = cell;
    refresh();
  });
  function openForSelection() {
    if (!commands.state().active || !source.isCurrent()) return false;
    hovered = null;
    project();
    const axis = commands.state().axis;
    const edge = axis && controls.has(axis) ? axis : edges.find(item => controls.has(item));
    if (!edge) return false;
    open(edge, true);
    return true;
  }
  shell.addEventListener('pointermove', event => {
    if (event.buttons || event.pointerType === 'touch') return;
    const target = event.target as Element;
    let cell = target.closest<HTMLTableCellElement>('th[data-table-col], td[data-table-row]');
    if (cell && target.closest('[data-table-resize-column]')) {
      // The left cell owns both halves of the grip. Keep the approach side
      // while following the pointer's row, without starting hover on a grip.
      if (!hovered) return;
      if (hovered.cellIndex === cell.cellIndex + 1) cell = cell.nextElementSibling as HTMLTableCellElement | null;
    }
    // At the document start the shell itself owns the gap above the header.
    if (target === shell && hovered?.tagName === 'TH' && event.clientY < wrap.getBoundingClientRect().top
      && event.clientX < table.getBoundingClientRect().right) return;
    if (popup && !cell) return;
    if (hovered === cell) return;
    hovered = cell;
    project();
  }, options);
  const release = (event: PointerEvent) => {
    // Window activation can briefly blur mid-press. Re-entry with no buttons
    // is the reliable signal when the release happened outside the Webview.
    if (event.type === 'pointermove' && event.buttons !== 0) return;
    if (event.pointerId !== heldPointer && !(event.type === 'pointerdown' && event.isPrimary)) return;
    heldPointer = undefined;
    window.removeEventListener('pointerdown', release, true);
    window.removeEventListener('pointermove', release, true);
    window.removeEventListener('pointerup', release, true);
    window.removeEventListener('pointercancel', release, true);
    table.removeEventListener('lostpointercapture', release, true);
    refresh();
  };
  shell.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target === shell || event.target === wrap) return;
    if (heldPointer !== undefined && heldPointer !== event.pointerId) return;
    heldPointer = event.pointerId;
    hovered = null;
    const target = event.target as Element;
    if (table.contains(target) && target.closest('td, th') && !target.closest('[data-table-resize-column]')) {
      // Leave the handles painted, but let selection hit testing reach cells underneath.
      for (const { button } of controls.values()) button.style.pointerEvents = 'none';
    } else reset();
    window.addEventListener('pointerdown', release, options);
    window.addEventListener('pointermove', release, options);
    window.addEventListener('pointerup', release, options);
    window.addEventListener('pointercancel', release, options);
    table.addEventListener('lostpointercapture', release, options);
  }, options);
  shell.addEventListener('focusin', refresh, options);
  shell.addEventListener('focusout', refresh, options);
  shell.addEventListener('meo-table-column-width-projected', refresh, options);
  if (shell.matches('.is-interacting, :focus-within')) refresh();
  return {
    refresh, openForSelection,
    canOpen: () => commands.state().active && source.isCurrent(),
    dispose() {
      approach.dispose();
      lifetime.abort();
      cancelAnimationFrame(frame);
      reset();
    }
  };
}
