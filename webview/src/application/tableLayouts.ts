import { parser } from '@lezer/markdown';
import { markdownFrontmatterLineCount } from '../../../src/foundation/markdownFrontmatter';
import { splitMarkdownTableRow, canRepairMarkdownTableDelimiter } from '../../../src/foundation/markdownTableRow';
import { validColumnWidths, validTableWidth, type ColumnWidth, type RememberedLayout, type TableAnchor, type TableSizing,
  type TableLayout, type TableLayoutState } from '../../../src/foundation/tableLayouts';

// Two independent 32-bit accumulators keep raw headings and cell text out of storage.
function digest(text: string) {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ text.charCodeAt(i);
  }
  return [a, b].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

type TableSample = {
  line: number; title: string; rows: string[][]; rowCount: number; alignment: string[];
  remainingRows(): Iterable<string[]>;
};

// Only block boundaries matter here. Avoid parsing inline content for every
// cell, especially when a document contains a large data table.
const blocks = parser.configure({ parseInline: [{
  name: 'SkipInline', before: 'Escape', parse: context => context.end
}] });

function tableContext(lines: string[], start: number) {
  const hidden = new Set<number>();
  const headings = new Map<number, string>();
  // Most documents need only the fast delimiter scan. Indentation may belong
  // to a list instead of code, so let the Markdown grammar resolve it.
  if (lines.some(line => /^(?: {4}|\t|[ \t>]*(?:<|`{3}|~{3}|(?:=+|-+)[ \t]*$))/.test(line))) {
    const body = lines.slice(start).join('\n');
    let line = start, offset = 0;
    const lineAt = (position: number) => {
      while (line < lines.length && offset + lines[line].length < position) offset += lines[line++].length + 1;
      return line;
    };
    blocks.parse(body).iterate({ enter({ name, from, to }) {
      if (name.startsWith('SetextHeading')) {
        headings.set(lineAt(from), body.slice(from, body.lastIndexOf('\n', to - 1)).trim());
        return false;
      }
      if (!/^(?:FencedCode|CodeBlock|CommentBlock|HTMLBlock|ProcessingInstruction)$/.test(name)) return;
      const first = lineAt(from), last = lineAt(to - 1);
      for (let i = first; i <= last; i++) hidden.add(i);
      return false;
    } });
  }
  return { hidden, headings };
}

function scan(text: string, describe?: (sample: TableSample) => void) {
  if (!text.includes('|')) return [];
  const lines = text.split(/\r?\n/);
  const start = markdownFrontmatterLineCount(lines);
  const { hidden, headings } = tableContext(lines, start);
  const tables: TableAnchor[] = [];
  const counts = new Map<string, number>();
  let section = digest(''), title = '';
  for (let i = start; i < lines.length; i++) {
    if (hidden.has(i)) continue;
    const row = lines[i].replace(/^\s*(?:>\s*)*/, '');
    const heading = headings.get(i);
    if (heading) { section = digest(heading); title = heading; }
    if (/^#{1,6}\s/.test(row)) { section = digest(row.trim()); title = row.replace(/^#+\s+/, '').trim(); }
    if (!row.includes('|') || !canRepairMarkdownTableDelimiter((lines[i + 1] ?? '').replace(/^\s*(?:>\s*)*/, ''))) continue;
    const headers = splitMarkdownTableRow(row).map(digest);
    if (!headers.length) continue;
    const line = i + 1;
    i++;
    const first = i + 1;
    while (lines[i + 1]?.includes('|') && !hidden.has(i + 1) && !/^\s*(?:`{3,}|~{3,}|#{1,6}\s)/.test(lines[i + 1])) i++;
    const end = i + 1;
    describe?.({
      line, title, rowCount: end - first,
      alignment: splitMarkdownTableRow(lines[first - 1]).map(cell =>
        cell.endsWith(':') ? cell.startsWith(':') ? 'center' : 'right' : 'left'),
      rows: [row, ...lines.slice(first, Math.min(first + 2, end))].map(splitMarkdownTableRow),
      *remainingRows() {
        for (let index = first + 2; index < end; index++) yield splitMarkdownTableRow(lines[index]);
      }
    });
    const body = digest(lines.slice(first, Math.min(first + 3, i + 1)).join('\n'));
    const key = headers.join('');
    counts.set(key, (counts.get(key) ?? 0) + 1);
    tables.push({ line, headers, section, body, siblings: 1 });
  }
  return tables.map(t => ({ ...t, siblings: counts.get(t.headers.join(''))! }));
}

function mapColumns(old: RememberedLayout, table: TableAnchor): ColumnWidth[] | null {
  // Naming a newly inserted blank header must not detach its neighbours,
  // even if several headers share a label. A move changes at least two slots.
  if (old.headers.length === table.headers.length) {
    let changed = 0;
    for (let i = 0; i < old.headers.length && changed < 2; i++) {
      if (old.headers[i] !== table.headers[i]) changed++;
    }
    if (changed < 2) return [...old.columns];
  }
  const used = new Set<number>();
  const columns = table.headers.map(header => {
    const index = old.headers.indexOf(header);
    if (index < 0 || used.has(index) || old.headers.lastIndexOf(header) !== index) return 'auto';
    used.add(index);
    return old.columns[index];
  });
  if (used.size < Math.max(old.headers.length, columns.length) - 1 || (!used.size && old.body !== table.body)) return null;
  return fitColumnPercentages(columns);
}

function fitColumnPercentages(columns: ColumnWidth[]) {
  if (!validColumnWidths(columns as unknown)) {
    const total = columns.reduce<number>((s, c) => s + (typeof c === 'number' ? c : 0), 0);
    const auto = columns.filter(c => typeof c !== 'number').length;
    const scale = 100 * (1 - auto / columns.length) / total;
    return columns.map(c => typeof c === 'number' ? c * scale : c);
  }
  return columns;
}

function resolve(saved: readonly RememberedLayout[], tables: readonly TableAnchor[]) {
  const matched = new Map<number, RememberedLayout>();
  const ambiguous = new Set<number>();
  const groups = new Map<string, TableAnchor[]>();
  const positions = new Map<number, TableAnchor>();
  for (const table of tables) {
    const key = table.headers.join('');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(table);
    positions.set(table.line, table);
  }
  for (const old of saved) {
    const same = groups.get(old.headers.join('')) ?? [];
    const content = same.filter(t => t.body === old.body);
    const candidates = content.length ? content : same;
    const section = candidates.filter(t => t.section === old.section);
    const pool = section.length ? section : candidates;
    const here = positions.get(old.line);
    const unique = pool.length === 1 && (content.length > 0 || old.siblings === 1
      || section.length === 1 && same.length === old.siblings);
    let table = unique ? pool[0] : pool.find(t => t.line === old.line
      && t.siblings === old.siblings && t.section === old.section);
    // A header edit in one of several same-schema tables must not jump to its sibling.
    if (!content.length && here?.section === old.section && !same.includes(here)
      && (here.body === old.body || same.length < old.siblings)) table = here;
    if (!table || ambiguous.has(table.line)) continue;
    const columns = mapColumns(old, table);
    if (!columns || !old.widthPercent && columns.every(c => c === 'auto')) continue;
    if (matched.has(table.line)) { matched.delete(table.line); ambiguous.add(table.line); }
    else matched.set(table.line, { ...table, columns, ...(old.widthPercent && { widthPercent: old.widthPercent }) });
  }
  return matched;
}

type ColumnTarget = { table: TableAnchor; index: number; last: number };

export function withColumnPriority(columns: readonly ColumnWidth[], first: number, last: number, enable: boolean, base = columns) {
  const next = [...columns];
  for (let i = first; i <= last; i++) next[i] = enable ? 'expand' : base[i] === 'expand' ? 'auto' : base[i];
  // Clearing a fully prioritized range used to convert fixed neighbours on the first column.
  if (first !== last || next.includes('expand')) {
    for (let i = 0; i < next.length; i++) {
      const width = next[i];
      if (typeof width === 'number') next[i] = { share: width };
    }
  }
  return next;
}

type LayoutListener = (lines?: ReadonlySet<number>, resetLines?: ReadonlySet<number>) => void;

/** One owner per editor page. Only explicit layout actions enter this undo slot. */
export class TableLayouts {
  private text?: string;
  private tables: TableAnchor[] = [];
  private saved: readonly RememberedLayout[] = [];
  private previous?: readonly RememberedLayout[];
  private current = new Map<number, RememberedLayout>();
  private listeners = new Set<LayoutListener>();
  private persist?: (state: TableLayoutState, clear: boolean) => void;
  remember = true;

  start(state: TableLayoutState | undefined, save: NonNullable<TableLayouts['persist']>) {
    this.remember = state?.remember ?? true;
    this.saved = state?.layouts ?? [];
    this.text = undefined;
    this.previous = undefined;
    this.current.clear();
    this.persist = save;
  }

  subscribe(listener: LayoutListener) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  private save(clear = false) {
    this.saved = [...this.current.values()];
    this.persist?.({ remember: this.remember, layouts: this.saved }, clear);
  }

  private notify(lines?: ReadonlySet<number>, resetLines?: ReadonlySet<number>) {
    for (const listener of this.listeners) listener(lines, resetLines);
  }

  receiveOptions(remember: boolean, clear: boolean) {
    if (!clear && remember === this.remember) return;
    this.remember = remember;
    const resetLines = clear ? new Set(this.current.keys()) : undefined;
    if (clear) {
      this.previous = undefined;
      this.current.clear();
      this.saved = [];
    }
    this.notify(clear ? undefined : new Set(), resetLines);
  }

  checkpoint(text: string) {
    if (!this.active || !this.remember) return;
    this.sync(text);
    this.saved = [...this.current.values()];
    this.persist?.({ remember: this.remember, layouts: this.saved }, false);
  }

  setOption(name: 'remember', value: boolean, text: string) {
    this.sync(text);
    this[name] = value;
    this.save();
    this.notify(new Set());
  }

  get active() { return this.saved.length > 0; }
  get canUndo() { return this.previous !== undefined; }
  get(line: number) { return this.current.get(line)?.columns; }
  widthPercent(line: number) { return this.current.get(line)?.widthPercent; }
  /** Map anchors through a local editor transaction. Re-scan only for structural
   * changes or an explicit action that needs all tables, including unmounted ones. */
  mapLines(map: (line: number) => number | undefined) {
    if (!this.current.size) return false;
    const mapped = new Map<number, RememberedLayout>();
    for (const entry of this.current.values()) {
      const line = map(entry.line);
      if (!line || mapped.has(line)) return false;
      mapped.set(line, line === entry.line ? entry : { ...entry, line });
    }
    this.text = undefined;
    this.current = mapped;
    this.saved = [...mapped.values()];
    return true;
  }

  // Structural edits belong to Markdown history. Rebase the width panel's
  // independent undo entry without spending it or matching duplicate labels.
  remapColumns(line: number, previousCount: number, order: readonly number[]) {
    const remap = (entry: RememberedLayout): RememberedLayout => {
      if (entry.line !== line || entry.columns.length !== previousCount) return entry;
      const headers = order.map(i => i < 0 ? digest('') : entry.headers[i]);
      const columns = fitColumnPercentages(order.map(i => i < 0 ? 'auto' : entry.columns[i]));
      return { ...entry, headers, columns };
    };
    const current = this.current.get(line);
    if (current) this.current.set(line, remap(current));
    this.saved = this.saved.map(remap);
    this.previous = this.previous?.map(remap);
    // Refresh content anchors on the next index request, off the edit path.
    this.text = undefined;
  }

  sync(text: string) {
    if (text === this.text) return;
    this.text = text;
    this.tables = scan(text);
    this.current = resolve(this.saved, this.tables);
    if (this.current.size === this.saved.length) this.saved = [...this.current.values()];
  }
  output(text: string): TableLayout[] | undefined {
    if (!this.active) return;
    const layouts = text === this.text ? this.current : resolve(this.saved, scan(text));
    return Array.from(layouts.values(), ({ line, columns, widthPercent }) =>
      ({ line, columns: [...columns], ...(widthPercent && { widthPercent }) }));
  }
  describe(text: string) {
    const items: TableSample[] = [];
    this.tables = scan(text, sample => items.push(sample));
    this.text = text;
    this.current = resolve(this.saved, this.tables);
    return items;
  }
  resetTable(line: number) {
    if (!this.tables.some(table => table.line === line)) return;
    // Re-measuring an automatic table is a view operation. Do not overwrite
    // the last undoable layout change or save an empty preference for it.
    if (this.current.has(line)) {
      this.previous = [...this.current.values()];
      this.current.delete(line);
      this.save();
    }
    const lines = new Set([line]);
    this.notify(lines, lines);
  }
  applySizing(line: number, sizing: TableSizing) {
    this.applyChanges(new Map([[line, sizing.columns]]), new Map([[line, sizing.widthPercent]]));
  }
  applyChanges(changes: ReadonlyMap<number, readonly ColumnWidth[]>, widths?: ReadonlyMap<number, number | undefined>) {
    const changed = new Set<number>();
    const resetLines = new Set<number>();
    const previous = [...this.current.values()];
    for (const table of this.tables) {
      const columns = changes.get(table.line);
      if (!columns || columns.length !== table.headers.length || !validColumnWidths(columns)) continue;
      const widthPercent = widths?.has(table.line) ? widths.get(table.line) : this.widthPercent(table.line);
      if (widthPercent !== undefined && !validTableWidth(widthPercent)) continue;
      if (!widthPercent && columns.every(c => c === 'auto')) {
        this.current.delete(table.line);
        resetLines.add(table.line);
      } else this.current.set(table.line, { ...table, columns: [...columns], ...(widthPercent && { widthPercent }) });
      changed.add(table.line);
    }
    if (changed.size) {
      this.previous = previous;
      this.save();
      this.notify(changed, resetLines);
    }
  }
  matches(line: number) {
    const key = this.tables.find(t => t.line === line)?.headers.join('');
    return this.tables.filter(t => t.line !== line && t.headers.join('') === key);
  }
  columnTargets(line: number, index: number, last = index): ColumnTarget[] {
    const source = this.tables.find(table => table.line === line);
    const key = source?.headers[index];
    if (!source || !key || last < index || !source.headers[last]) return [];
    const targets = [{ table: source, index, last }];
    if (last !== index) return targets;
    if (key === digest('') || source.headers.indexOf(key) !== source.headers.lastIndexOf(key)) return targets;
    for (const table of this.tables) {
      if (table === source) continue;
      const i = table.headers.indexOf(key);
      if (i >= 0 && table.headers.lastIndexOf(key) === i) {
        targets.push({ table, index: i, last: i });
      }
    }
    return targets;
  }
  applyPriority(source: ColumnTarget, enable: boolean, all: boolean) {
    // External edits can rename, move or duplicate a header while the menu is open.
    const matches = this.columnTargets(source.table.line, source.index, source.last);
    const current = matches[0]?.table;
    if (!current) return;
    for (let i = source.index; i <= source.last; i++) {
      if (current.headers[i] !== source.table.headers[i]) return;
    }
    const targets = all ? matches : matches.slice(0, 1);
    this.applyChanges(new Map(targets.map(({ table, index, last }) => {
      const columns = this.get(table.line) ?? table.headers.map(() => 'auto' as const);
      return [table.line, withColumnPriority(columns, index, last, enable)];
    })));
  }
  columnMatches(line: number, column: number, width: ColumnWidth) {
    const targets: { table: TableAnchor; columns: ColumnWidth[]; adjusted: boolean }[] = [];
    let incompatible = 0;
    // A dragged share is relative to its neighbours. Transfer the actual
    // percentage rather than reinterpreting that weight in a different table.
    const value = typeof width === 'object' ? width.share : width;
    for (const { table, index } of this.columnTargets(line, column).slice(1)) {
      const columns: ColumnWidth[] = [...(this.get(table.line) ?? table.headers.map(() => 'auto' as const))];
      const adjusted = columns[index] !== 'auto';
      columns[index] = value;
      // Never change other fixed widths to make room for this column.
      if (!validColumnWidths(columns)) { incompatible++; continue; }
      targets.push({ table, columns, adjusted });
    }
    return { targets, incompatible };
  }
  apply(line: number, columns: readonly ColumnWidth[],
    batch: 'none' | 'untouched' | 'all' | { column: number; overwrite: boolean } = 'none') {
    const table = this.tables.find(t => t.line === line);
    if (!table || columns.length !== table.headers.length || !validColumnWidths(columns)) return;
    const changes = new Map([[line, columns]]);
    if (typeof batch === 'object') {
      for (const target of this.columnMatches(line, batch.column, columns[batch.column]).targets) {
        if (!target.adjusted || batch.overwrite) changes.set(target.table.line, target.columns);
      }
    } else if (batch !== 'none') {
      for (const t of this.matches(line)) {
        if (batch === 'all' || !this.current.has(t.line)) changes.set(t.line, columns);
      }
    }
    this.applyChanges(changes);
  }
  undo() {
    if (!this.previous) return;
    this.current = resolve(this.previous, this.tables);
    this.previous = undefined;
    this.save();
    this.notify();
  }
  reset(all = false) {
    const resetLines = new Set(this.current.keys());
    this.previous = all ? undefined : [...this.current.values()];
    this.current.clear();
    this.save(all);
    this.notify(undefined, resetLines);
  }
}
