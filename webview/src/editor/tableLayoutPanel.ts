import { Check, ChevronDown, X, createElement } from 'lucide';
import { planAutomaticTableWidths } from '../../../src/foundation/automaticTableWidths';
import { createTableColumnWidthSamples } from '../../../src/foundation/tableColumnWidthSamples';
import type { ColumnWidth, TableSizing } from '../../../src/foundation/tableLayouts';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import type { TableLayouts } from '../application/tableLayouts';
import { bindSettingsConfirmation } from '../adapters/settingsConfirmation';
import { beginColumnDrag, bindTableDividers } from './tableDividers';
import { createTableSampleRenderer, type SampleServices } from './tableLayoutSample';

type Preview = {
  line: number;
  table: HTMLTableElement;
  grid: HTMLElement;
  edge: HTMLElement;
  widthPercent?: number;
  typical: number[];
  headers: string[];
  buttons: HTMLButtonElement[];
  tracks: HTMLTableColElement[];
  preferred: number[];
  reset: HTMLButtonElement;
  base: readonly ColumnWidth[];
  columns: readonly ColumnWidth[];
};

export function openDocumentTableLayout(readText: () => string, layouts: TableLayouts, language: UiLanguage,
  nativePreviewWidths: boolean, services: SampleServices, targetLine?: number) {
  if (document.querySelector('dialog.meo-table-layout')) return;
  const t = (zh: string, en: string) => language === 'zh-CN' ? zh : en;
  const text = readText();
  const tables = layouts.describe(text);
  const previews = new Map<HTMLTableElement, Preview>();
  const changes = new Map<number, readonly ColumnWidth[]>();
  const widths = new Map<number, number | undefined>();
  const lifecycle = new AbortController();
  const renderSample = createTableSampleRenderer(t('图片', 'Image'), lifecycle.signal, services);
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', label = '') => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = label;
    return el;
  };
  const button = (label: string, action: () => void, style = 'settings-button') => {
    const el = node('button', style, label);
    el.type = 'button';
    el.onclick = action;
    return el;
  };
  const dialog = node('dialog', 'meo-table-layout');
  dialog.setAttribute('aria-labelledby', 'meo-layout-heading');
  const header = node('header');
  const title = node('h2', '', getUiStrings(language).manageTableWidths);
  title.id = 'meo-layout-heading';
  const close = button('', () => dialog.close(), 'settings-button settings-subtle');
  close.setAttribute('aria-label', t('关闭', 'Close'));
  close.append(createElement(X, { width: 16, height: 16 }));
  const description = node('p', '', t('点击表头设置优先展开。', 'Choose a header to prioritize it. '));
  description.append(nativePreviewWidths
    ? t('使用 GitHub README 时，列宽仅用于实时编辑和 Word 导出，', 'With GitHub README, widths apply only to live editing and Word export. ')
    : t('列宽用于预览和导出，', 'Widths apply to preview and exports. '));
  description.append(node('strong', '', t('不会修改 Markdown。', 'Markdown stays unchanged.')));
  header.append(title, close, description);
  const list = node('div', 'meo-layout-list');
  const footer = node('footer');
  const resetAll = node('button', 'settings-button settings-subtle', t('全部恢复自动', 'Reset all tables'));
  const cancel = button(t('取消', 'Cancel'), () => dialog.close());
  const apply = button(t('应用', 'Apply'), () => {
    if (readText() !== text) {
      description.textContent = t('文档已更改，请关闭并重新打开此窗口。', 'The document changed. Close and reopen this dialog.');
      return;
    }
    layouts.applyChanges(changes, widths);
    dialog.close();
  }, 'settings-button meo-layout-apply');
  footer.append(resetAll, cancel, apply);
  dialog.append(header, list, footer, node('style', '', services.contentStyles));
  if (!tables.length) list.append(node('p', 'meo-layout-empty', t('当前文档没有 Markdown 表格。', 'This document has no Markdown tables.')));

  let anchor: HTMLButtonElement | undefined;
  const menu = node('div', 'meo-layout-actions');
  const dismiss = (focus = false) => {
    menu.remove();
    anchor?.setAttribute('aria-expanded', 'false');
    if (focus) anchor?.focus({ preventScroll: true });
    anchor = undefined;
  };
  const budget = (item: Preview) => item.grid.parentElement!.clientWidth - 5;
  const minimum = (item: Preview) => item.headers.length * 24;
  const paint = (item: Preview, { columns, widthPercent }: TableSizing = item) => {
    const available = budget(item);
    if (available <= 0) return;
    const plan = planAutomaticTableWidths(item.preferred, Math.max(minimum(item), available), 90,
      item.typical, columns, widthPercent);
    const width = plan.totalWidth;
    item.grid.style.width = width + 'px';
    item.edge.hidden = available <= minimum(item);
    item.edge.setAttribute('aria-valuemin', String(Math.min(100, Math.round(minimum(item) / available * 100))));
    item.edge.setAttribute('aria-valuenow', String(Math.min(100, Math.round(width / available * 100))));
    item.tracks.forEach((track, i) => { track.style.width = plan.widths[i] / width * 100 + '%'; });
  };
  const update = (item: Preview) => {
    item.reset.disabled = !item.widthPercent && item.columns.every(c => c === 'auto');
    item.buttons.forEach((control, i) => {
      const priority = item.columns[i] === 'expand';
      control.classList.toggle('is-priority', priority);
      const name = item.headers[i] || t('第 ' + (i + 1) + ' 列', 'Column ' + (i + 1));
      control.setAttribute('aria-label', name + (priority ? t('，优先展开', ', prioritized') : ''));
      control.querySelector(':scope > svg')?.remove();
      control.append(createElement(priority ? Check : ChevronDown, { width: 13, height: 13 }));
    });
    paint(item);
  };
  const refresh = () => {
    apply.disabled = !changes.size;
    resetAll.disabled = !Array.from(previews.values()).some(item => !item.reset.disabled);
  };
  const change = (item: Preview, columns: readonly ColumnWidth[], replaceBase = true) => {
    if (replaceBase) item.base = columns;
    item.columns = columns;
    const initial = layouts.get(item.line) ?? item.headers.map(() => 'auto');
    if (JSON.stringify(initial) === JSON.stringify(columns) && item.widthPercent === layouts.widthPercent(item.line)) {
      changes.delete(item.line);
      widths.delete(item.line);
    } else {
      changes.set(item.line, columns);
      widths.set(item.line, item.widthPercent);
    }
    update(item);
  };
  const reset = (item: Preview) => {
    item.widthPercent = undefined;
    change(item, item.headers.map(() => 'auto'));
  };
  const applyDrag = (table: HTMLTableElement, sizing?: TableSizing) => {
    const item = previews.get(table)!;
    if (sizing) {
      item.widthPercent = sizing.widthPercent;
      change(item, sizing.columns);
    } else reset(item);
    refresh();
  };
  const choose = (item: Preview, index: number) => {
    const control = item.buttons[index];
    const open = anchor !== control;
    dismiss();
    if (!open) return;
    anchor = control;
    control.setAttribute('aria-expanded', 'true');
    const enable = item.columns[index] !== 'expand';
    const name = item.headers[index];
    const matches: [Preview, number][] = [[item, index]];
    if (name && item.headers.lastIndexOf(name) === item.headers.indexOf(name)) {
      for (const other of previews.values()) {
        if (other === item) continue;
        const i = other.headers.indexOf(name);
        if (i >= 0 && other.headers.lastIndexOf(name) === i) matches.push([other, i]);
      }
    }
    const prioritize = (targets: [Preview, number][]) => {
      dismiss(true);
      for (const [entry, i] of targets) {
        const next = [...entry.columns];
        next[i] = enable ? 'expand' : entry.base[i] === 'expand' ? 'auto' : entry.base[i];
        change(entry, next.some(c => c === 'expand')
          ? next.map(c => typeof c === 'number' ? { share: c } : c) : next, false);
      }
      refresh();
    };
    menu.replaceChildren(button(enable ? t('优先展开此列', 'Prioritize this column') : t('取消此列优先', 'Remove priority'),
      () => prioritize([[item, index]]), ''));
    if (matches.length > 1) {
      const count = matches.length;
      menu.append(button(enable ? t('优先展开全部 ' + count + ' 个同名列', 'Prioritize all ' + count + ' matching columns')
        : t('取消全部 ' + count + ' 个同名列的优先', 'Remove priority from all ' + count + ' matches'), () => prioritize(matches), ''));
    }
    dialog.append(menu);
    positionMenu();
    menu.querySelector('button')!.focus({ preventScroll: true });
  };
  const positionMenu = () => {
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const viewport = list.getBoundingClientRect();
    const sample = anchor.closest('.meo-layout-sample')!.getBoundingClientRect();
    if (rect.bottom <= viewport.top || rect.top >= viewport.bottom || rect.right <= sample.left || rect.left >= sample.right) {
      dismiss();
      return;
    }
    const bounds = dialog.getBoundingClientRect();
    menu.style.left = Math.max(bounds.left + 6, Math.min(rect.left, bounds.right - menu.offsetWidth - 6)) + 'px';
    menu.style.top = (rect.bottom + menu.offsetHeight + 6 < bounds.bottom ? rect.bottom + 4 : rect.top - menu.offsetHeight - 4) + 'px';
  };
  const observedWidths = new WeakMap<Element, number>();
  let initialTarget: HTMLElement | undefined;
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const target = entry.target;
      if (target.classList.contains('meo-layout-sample')) {
        if (observedWidths.get(target) === entry.contentRect.width) continue;
        observedWidths.set(target, entry.contentRect.width);
        const item = previews.get(target.querySelector('table')!);
        if (item) paint(item);
      } else {
        const clip = target.parentElement!;
        clip.classList.toggle('is-clipped', entry.contentRect.height > clip.clientHeight + 0.5);
      }
    }
    // Wait for the sample widths to settle before using the heights of preceding tables.
    if (initialTarget && list.clientHeight) {
      const target = initialTarget;
      initialTarget = undefined;
      list.scrollTop += target.getBoundingClientRect().top - list.getBoundingClientRect().top
        - Number.parseFloat(getComputedStyle(list).paddingTop);
      target.querySelector<HTMLButtonElement>('.meo-layout-header')?.focus({ preventScroll: true });
    }
  });
  // Render the two visible rows first. For long tables, measure the rest in
  // short slices and publish each table's final estimate only once.
  const pending: Generator<void>[] = [];
  let immediateCells = 256;
  for (const [number, { line, title, rows, rowCount, alignment, remainingRows }] of tables.entries()) {
    const section = node('section');
    section.dataset.line = String(line);
    if (line === targetLine) {
      section.setAttribute('aria-current', 'true');
      initialTarget = section;
    }
    const caption = node('div', 'meo-layout-caption');
    const headers = rows[0];
    const wrapper = node('div', 'meo-layout-sample');
    const grid = node('div', 'meo-layout-grid');
    const edge = node('div', 'meo-layout-edge');
    edge.tabIndex = 0;
    edge.setAttribute('role', 'separator');
    edge.setAttribute('aria-orientation', 'vertical');
    edge.setAttribute('aria-label', t('调整整表宽度', 'Resize table'));
    edge.setAttribute('aria-valuemax', '100');
    const table = node('table');
    const group = node('colgroup');
    const tracks = headers.map(() => node('col'));
    group.append(...tracks);
    table.append(group);
    const head = table.createTHead().insertRow();
    const columns = layouts.get(line) ?? headers.map(() => 'auto' as const);
    const item: Preview = {
      line, table, grid, edge, headers, tracks, buttons: [], columns, base: columns,
      widthPercent: layouts.widthPercent(line), preferred: [], typical: [],
      reset: button(t('恢复自动', 'Reset widths'), () => { reset(item); refresh(); }, 'settings-button settings-subtle')
    };
    previews.set(table, item);
    const ordinal = t('表格 ', 'Table ') + (number + 1);
    const location = t('第 ' + line + ' 行', 'Line ' + line);
    const sectionTitle = title && tables[number - 1]?.title !== title;
    caption.append(node('span', 'meo-layout-number', ordinal));
    if (sectionTitle) {
      const heading = node('span', 'meo-layout-section');
      renderSample(heading, title);
      caption.append(heading);
    } else if (!title) caption.append(node('span', 'meo-layout-location', location));
    table.setAttribute('aria-label', [ordinal, title, location].filter(Boolean).join(', '));
    headers.forEach((name, i) => {
      const th = node('th');
      const control = button('', () => choose(item, i), 'meo-layout-header');
      control.setAttribute('aria-expanded', 'false');
      const label = node('span', 'meo-layout-label');
      item.preferred[i] = renderSample(label, name || t('第 ' + (i + 1) + ' 列', 'Column ' + (i + 1))) + 46;
      control.append(label);
      control.style.justifyContent = alignment[i] === 'right' ? 'flex-end' : alignment[i] === 'center' ? 'center' : 'flex-start';
      th.append(control);
      head.append(th);
      item.buttons.push(control);
    });
    const body = table.createTBody();
    const samples = headers.map(() => createTableColumnWidthSamples());
    for (const row of rows.slice(1)) {
      const tr = body.insertRow();
      headers.forEach((_, i) => {
        const cell = tr.insertCell();
        cell.style.textAlign = alignment[i] ?? 'left';
        const clip = node('div', 'meo-layout-clip');
        const content = node('div', 'meo-layout-content');
        samples[i].add(renderSample(content, row[i] ?? '') + 24);
        clip.append(content);
        cell.append(clip);
        observer.observe(content);
      });
    }
    const headerWidths = [...item.preferred];
    const measure = () => samples.forEach((sample, i) => {
      item.typical[i] = Math.max(headerWidths[i], sample.typical);
      item.preferred[i] = Math.max(headerWidths[i], sample.widest);
    });
    function* measureRest() {
      for (const row of remainingRows()) {
        for (let i = 0; i < samples.length; i++) {
          samples[i].add(renderSample(null, row[i] ?? '') + 24);
          yield;
        }
      }
      measure();
      if (grid.isConnected) paint(item);
    }
    const extraCells = (rowCount - body.rows.length) * headers.length;
    if (extraCells > immediateCells) {
      measure();
      pending.push(measureRest());
    } else {
      immediateCells -= extraCells;
      for (const _ of measureRest()) { /* Small tables finish before first paint. */ }
    }
    edge.onkeydown = event => {
      const step = event.shiftKey ? 40 : 8;
      const width = table.getBoundingClientRect().width;
      const next = event.key === 'ArrowRight' ? width + step : event.key === 'ArrowLeft' ? width - step
        : event.key === 'Home' ? minimum(item) : event.key === 'End' ? budget(item) : undefined;
      if (next === undefined) return;
      event.preventDefault();
      const sizing = beginColumnDrag(table, headers.length - 1, budget(item))(next - width);
      if (sizing) applyDrag(table, sizing);
    };
    grid.append(table, edge);
    wrapper.append(grid);
    caption.append(item.reset);
    section.append(caption, wrapper);
    const remaining = rowCount - body.rows.length;
    if (remaining > 0) {
      section.append(node('div', 'meo-layout-remaining', t('还有 ' + remaining + ' 行未显示',
        remaining + (remaining === 1 ? ' row not shown' : ' rows not shown'))));
    }
    list.append(section);
    observer.observe(wrapper);
    update(item);
  }
  let next = 0;
  const measureBatch = () => {
    if (!dialog.open) return;
    const until = performance.now() + 6;
    while (next < pending.length && performance.now() < until) {
      if (pending[next].next().done) next++;
    }
    if (next < pending.length) requestAnimationFrame(measureBatch);
    else list.removeAttribute('aria-busy');
  };
  if (pending.length) {
    list.setAttribute('aria-busy', 'true');
    requestAnimationFrame(measureBatch);
  }
  refresh();
  const unbindConfirmation = bindSettingsConfirmation(resetAll, {
    id: 'meo-reset-document-widths', language,
    message: () => t('将当前文档的所有表格恢复为自动列宽？', 'Reset widths for every table in this document?'),
    confirmLabel: t('全部恢复', 'Reset all'),
    run: () => { previews.forEach(reset); refresh(); }
  });
  const unbind = bindTableDividers(dialog, {
    available: table => budget(previews.get(table)!),
    language: () => language, enabled: table => previews.has(table),
    adjusted: table => !previews.get(table)!.reset.disabled,
    render: (table, sizing) => paint(previews.get(table)!, sizing),
    apply: applyDrag
  });
  const outside = (event: Event) => {
    if (event.target instanceof Node && !menu.contains(event.target) && !anchor?.contains(event.target)) dismiss();
  };
  dialog.addEventListener('pointerdown', outside);
  dialog.addEventListener('focusin', outside);
  dialog.addEventListener('scroll', positionMenu, true);
  const resized = () => dismiss();
  window.addEventListener('resize', resized);
  dialog.onkeydown = event => {
    event.stopPropagation();
    if (event.key === 'Escape' && anchor) { event.preventDefault(); dismiss(true); }
  };
  dialog.onclose = () => {
    lifecycle.abort();
    observer.disconnect();
    unbind();
    unbindConfirmation();
    window.removeEventListener('resize', resized);
    dialog.remove();
  };
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
