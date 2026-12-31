import type { TableLayouts } from '../application/tableLayouts';
import { createDividerDwell, dividerDragThreshold, minimumColumnWidth, targetAfterResize, trackDividerHover } from './tableDividers';
import type { ColumnMenuSource } from './tableColumnMenu';
import type { UiLanguage } from '../application/uiLanguage';
import { uiLanguageFacet } from './uiLanguage';
import type { Extension } from '@codemirror/state';
import { tableColumnOrder } from './tableCommandAdapter';
import { invertedEffects } from '@codemirror/commands';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import {
  draggedTableSizing,
  tableColumnWidthPolicy,
  type TableColumnWidthPolicyState,
  type TableColumnWidthPolicy
} from './tableColumnWidthPolicy';
import {
  isLiveInputDerivedWorkRefresh,
  requestLiveInputDerivedWork,
  requestLiveInputDerivedWorkOnFrame
} from './liveInputDerivedWork';
import { isExternalDocumentPresentation } from './externalDocumentPresentation';
import { tableColumnResizeHighlightProperty } from './tableColumnResizeHandle';
import { planAutomaticTableWidths } from '../application/automaticTableWidths';
import { readTypicalTableColumnWidths, windowedTableColumnWidths } from './tableColumnMeasurements';

export type TableColumnWidthAdapter = {
  acquire(): void;
  release(): void;
  dispose(): void;
};

export type CodeMirrorDomTableColumnWidthAdapter = {
  readonly adapter: TableColumnWidthAdapter;
  readonly extension: Extension;
};

export type CodeMirrorDomTableColumnWidthAdapterOptions = {
  readonly root: HTMLElement;
  readonly layouts?: TableLayouts;
  readonly bindTableMenus?: (table: HTMLTableElement, source: ColumnMenuSource, language: () => UiLanguage) => () => void;
  readonly policy?: TableColumnWidthPolicy;
  /** Captures the active cell before column writes trigger intrinsic row reflow. */
  readonly preserveLayout?: (table: HTMLTableElement, apply: () => void) => void;
  readonly onResizeStart?: (table: HTMLTableElement) => void;
  readonly onResizeEnd?: (table: HTMLTableElement) => void;
};

type TableLayoutFacts = {
  readonly widths: readonly number[];
  readonly availableWidth: number;
  readonly minimumWidths: readonly number[];
};

type PreviewSnapshot = {
  readonly widths: readonly number[];
  /** Latest manual column proportions; container projections must not redefine them. */
  readonly intentWidths: readonly number[];
  readonly typicalWidths?: readonly number[];
  readonly dominant?: number;
  readonly windowLayoutKey?: string;
  readonly minimumWidths: readonly number[];
  readonly availableWidth: number;
  readonly policyState: TableColumnWidthPolicyState;
  readonly preferredTotalWidth: number;
};

type WidthIntent = {
  from: number;
  to: number;
  table: HTMLTableElement;
  signature: string | null;
  layout?: string;
  source: 'automatic' | 'manual';
  snapshot: PreviewSnapshot;
};

type StartupBaseline = {
  from: number;
  to: number;
  table: HTMLTableElement;
  signature: string | null;
  widths: readonly number[];
  totalWidth: number;
};

type TableBinding = {
  readonly table: HTMLTableElement;
  readonly cleanup: () => void;
  project(): 'changed' | 'drag-pending' | 'stable';
};

type LifecycleEpoch = {
  alive: boolean;
  readonly projectionConsumer: object;
};

const tableSelector = 'table[data-table-column-width]';
const handleSelector = '[data-table-resize-column]';
const projectionEventName = 'meo-table-column-width-projected';
const columnOrderHistory = invertedEffects.of(transaction => transaction.effects
  .filter(effect => effect.is(tableColumnOrder))
  .map(({ value: { from, previousCount, order } }) => {
    const inverse = Array<number>(previousCount).fill(-1);
    order.forEach((index, position) => { if (index >= 0) inverse[index] = position; });
    return tableColumnOrder.of({ from: transaction.changes.invertedDesc.mapPos(from, -1),
      previousCount: order.length, order: inverse });
  }));
const resizingClassName = 'meo-table-column-resizing';
const fixedWidthClassName = 'meo-table-column-width-fixed';

const preferredDefaultColumnWidth = (table: HTMLTableElement): number => {
  const value = Number.parseFloat(table.dataset.tablePreferredColumnWidth ?? '');
  return Number.isFinite(value) && value > 0 ? value : 0;
};

function numberFromDataset(element: HTMLElement, key: 'tableFrom' | 'tableTo'): number | null {
  const value = Number(element.dataset[key]);
  return Number.isFinite(value) ? value : null;
}

function tableCollapsedOuterBorderWidth(table: HTMLTableElement): number {
  if (getComputedStyle(table).borderCollapse !== 'collapse') return 0;
  const cells = Array.from(table.tHead?.rows[0]?.cells ?? []);
  if (!cells.length) return 0;
  const leftBorder = Number.parseFloat(getComputedStyle(cells[0]).borderLeftWidth) || 0;
  const rightBorder = Number.parseFloat(getComputedStyle(cells[cells.length - 1]).borderRightWidth) || 0;
  return (leftBorder + rightBorder) / 2;
}

export function createCodeMirrorDomTableColumnWidthAdapter(
  options: CodeMirrorDomTableColumnWidthAdapterOptions
): CodeMirrorDomTableColumnWidthAdapter {
  const policy = options.policy ?? tableColumnWidthPolicy;
  const intents: WidthIntent[] = [];
  const startupBaselines: StartupBaseline[] = [];
  const bindings = new Map<HTMLTableElement, TableBinding>();
  let mutationObserver: MutationObserver | null = null;
  let currentEpoch: LifecycleEpoch | null = null;
  let currentView: EditorView | null = null;
  const layouts = options.layouts;
  let indexedDocument: EditorView['state']['doc'] | undefined;
  let mappedDocument: typeof indexedDocument;
  const sourceLine = (table: HTMLTableElement, synchronize = false, action = false) => {
    const doc = currentView?.state.doc;
    const from = numberFromDataset(table, 'tableFrom');
    if (!doc || from === null || from < 0 || from > doc.length) return 0;
    if (layouts && synchronize && doc !== indexedDocument && (action || doc !== mappedDocument)) {
      layouts.sync(doc.toString());
      indexedDocument = mappedDocument = doc;
    }
    return doc.lineAt(from).number;
  };
  let committingDrag: HTMLTableElement | undefined;
  let disposed = false;
  let reconcile: (epoch: LifecycleEpoch, notifyPendingDrag?: boolean) => void;

  const isCurrentEpoch = (epoch: LifecycleEpoch): boolean => (
    !disposed && epoch.alive && currentEpoch === epoch
  );

  const requestCurrentProjection = (epoch: LifecycleEpoch): void => {
    const operation = () => reconcile(epoch);
    const view = currentView;
    if (view) requestLiveInputDerivedWork(view, epoch.projectionConsumer, operation);
    else operation();
  };

  const requestCurrentProjectionOnFrame = (epoch: LifecycleEpoch): void => {
    const operation = () => reconcile(epoch, true);
    const view = currentView;
    if (view) requestLiveInputDerivedWorkOnFrame(view, epoch.projectionConsumer, operation);
    else requestAnimationFrame(operation);
  };

  const findIntent = (table: HTMLTableElement, allowSignatureFallback = false): WidthIntent | null => {
    const from = numberFromDataset(table, 'tableFrom');
    const to = numberFromDataset(table, 'tableTo');
    if (from === null || to === null) return null;
    const columnCount = table.querySelectorAll('thead th').length;
    const exact = intents.find((intent) => (
      intent.from === from && intent.to === to && intent.snapshot.widths.length === columnCount
    ));
    if (exact) return exact;
    if (!allowSignatureFallback) return null;
    const signature = table.dataset.tableSignature;
    if (!signature) return null;
    return intents
      .filter((intent) => (
        intent.signature === signature
        && intent.snapshot.widths.length === columnCount
        && Math.abs(intent.from - from) <= 8
        && (!intent.table.isConnected || intent.table === table)
      ))
      .sort((left, right) => (
        Number(right.table === table) - Number(left.table === table)
        || Math.abs(left.from - from) - Math.abs(right.from - from)
      ))[0] ?? null;
  };

  const availableWidth = (table: HTMLTableElement): number => {
    const container = table.parentElement ?? options.root;
    const style = getComputedStyle(container);
    const numeric = (value: string) => Number.parseFloat(value) || 0;
    const borderWidth = numeric(style.borderLeftWidth) + numeric(style.borderRightWidth);
    const paddingWidth = numeric(style.paddingLeft) + numeric(style.paddingRight);
    const scrollbarWidth = Math.max(0, container.offsetWidth - container.clientWidth - borderWidth);
    const contentWidth = container.getBoundingClientRect().width
      - borderWidth
      - paddingWidth
      - scrollbarWidth;
    return Math.max(0, contentWidth - tableCollapsedOuterBorderWidth(table));
  };

  const findStartupBaseline = (table: HTMLTableElement): StartupBaseline | null => {
    const from = numberFromDataset(table, 'tableFrom');
    const to = numberFromDataset(table, 'tableTo');
    if (from === null || to === null) return null;
    const columnCount = table.querySelectorAll('thead th').length;
    const exact = startupBaselines.find((baseline) => (
      baseline.from === from && baseline.to === to && baseline.widths.length === columnCount
    ));
    if (exact) return exact;
    const signature = table.dataset.tableSignature;
    if (!signature) return null;
    // This signature describes column structure, not table identity. Only recover
    // a nearby replacement; another mounted table must keep its own baseline.
    return startupBaselines
      .filter((baseline) => (
        baseline.signature === signature
        && baseline.widths.length === columnCount
        && Math.abs(baseline.from - from) <= 8
        && (!baseline.table.isConnected || baseline.table === table)
      ))
      .sort((left, right) => Math.abs(left.from - from) - Math.abs(right.from - from))[0] ?? null;
  };

  const acquireStartupBaseline = (table: HTMLTableElement): StartupBaseline | null => {
    const sourceTo = numberFromDataset(table, 'tableTo');
    if (currentView && sourceTo !== null && sourceTo > currentView.state.doc.length) return null;
    const existing = findStartupBaseline(table);
    if (existing) {
      const from = numberFromDataset(table, 'tableFrom');
      const to = numberFromDataset(table, 'tableTo');
      if (from !== null && to !== null) {
        existing.from = from;
        existing.to = to;
        existing.table = table;
        existing.signature = table.dataset.tableSignature ?? null;
      }
      return existing;
    }
    const from = numberFromDataset(table, 'tableFrom');
    const to = numberFromDataset(table, 'tableTo');
    if (from === null || to === null) return null;
    const widths = Array.from(table.querySelectorAll<HTMLElement>('thead th'))
      .map((cell) => cell.getBoundingClientRect().width);
    if (!widths.length || widths.some((width) => !Number.isFinite(width) || width <= 0)) return null;
    const baseline: StartupBaseline = {
      from,
      to,
      table,
      signature: table.dataset.tableSignature ?? null,
      widths,
      totalWidth: widths.reduce((sum, width) => sum + width, 0)
    };
    startupBaselines.push(baseline);
    return baseline;
  };

  const refreshUncommittedStartupBaseline = (table: HTMLTableElement): StartupBaseline | null => {
    const baseline = acquireStartupBaseline(table);
    if (!baseline) return null;
    const widths = Array.from(table.querySelectorAll<HTMLElement>('thead th'))
      .map((cell) => cell.getBoundingClientRect().width);
    if (!widths.length || widths.some((width) => !Number.isFinite(width) || width <= 0)) return baseline;
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    // A virtualized table may first enter the DOM while the document is narrow.
    // Before the first user width intent, retain the widest natural layout seen;
    // later container shrinkage must not redefine the restoration ceiling.
    if (totalWidth > baseline.totalWidth + 0.5) {
      baseline.widths = widths;
      baseline.totalWidth = totalWidth;
    }
    return baseline;
  };

  const setOverflowState = (table: HTMLTableElement, maximumWidth: number): void => {
    const minimumTotalWidth = minimumWidths(table).reduce((sum, width) => sum + width, 0);
    table.parentElement?.classList.toggle(
      'is-table-overflowing',
      minimumTotalWidth > maximumWidth + 0.5
    );
  };

  const minimumWidths = (table: HTMLTableElement): readonly number[] => (
    Array.from(table.querySelectorAll<HTMLElement>('thead th'), minimumColumnWidth)
  );

  const layoutFacts = (table: HTMLTableElement): TableLayoutFacts => ({
    widths: Array.from(table.querySelectorAll<HTMLElement>('thead th'))
      .map((cell) => cell.getBoundingClientRect().width),
    availableWidth: availableWidth(table),
    minimumWidths: minimumWidths(table)
  });

  const sameLayoutFacts = (left: TableLayoutFacts, right: TableLayoutFacts): boolean => (
    left.widths.length === right.widths.length
    && left.widths.every((width, index) => Math.abs(width - right.widths[index]) < 1)
    && Math.abs(left.availableWidth - right.availableWidth) < 1
    && left.minimumWidths.length === right.minimumWidths.length
    && left.minimumWidths.every((width, index) => width === right.minimumWidths[index])
  );

  const stickyTableFor = (table: HTMLTableElement): HTMLTableElement | null => (
    table.closest('.meo-md-html-table-shell')
      ?.querySelector<HTMLTableElement>('.meo-md-html-table-sticky-table') ?? null
  );

  const renderStickyColumns = (table: HTMLTableElement, widths: readonly number[]): void => {
    const stickyTable = stickyTableFor(table);
    if (!stickyTable) return;
    stickyTable.classList.toggle(fixedWidthClassName, true);
    stickyTable.style.width = `${widths.reduce((sum, width) => sum + width, 0)}px`;
    stickyTable.style.maxWidth = 'none';
    stickyTable.style.minWidth = '0';
    stickyTable.style.tableLayout = 'fixed';
    const columns = Array.from(stickyTable.querySelectorAll<HTMLTableColElement>('colgroup > col'));
    widths.forEach((width, index) => {
      if (columns[index]) columns[index].style.width = `${width}px`;
    });
  };

  const preserveLayout = (table: HTMLTableElement, apply: () => void): void => {
    if (options.preserveLayout) options.preserveLayout(table, apply);
    else apply();
  };

  const writeColumns = (table: HTMLTableElement, widths: readonly number[]) => {
    const columns = Array.from(table.querySelectorAll<HTMLTableColElement>('colgroup > col'));
    widths.forEach((width, index) => {
      if (columns[index]) columns[index].style.width = `${width}px`;
    });
    renderStickyColumns(table, widths);
  };

  const render = (table: HTMLTableElement, widths: readonly number[], totalWidth: number,
    overflow: 'measure' | 'fit' = 'measure'): void => preserveLayout(table, () => {
    table.classList.toggle(fixedWidthClassName, true);
    table.style.width = `${totalWidth}px`;
    table.style.maxWidth = 'none';
    table.style.minWidth = '0';
    table.style.tableLayout = 'fixed';
    writeColumns(table, widths);
    if (overflow === 'fit') table.parentElement?.classList.remove('is-table-overflowing');
    else setOverflowState(table, availableWidth(table));
  });

  const reset = (table: HTMLTableElement, natural = false): void => preserveLayout(table, () => {
    table.classList.toggle(fixedWidthClassName, false);
    table.style.width = natural ? 'max-content' : '';
    table.style.maxWidth = natural ? 'none' : '';
    table.style.minWidth = '';
    table.style.tableLayout = natural ? 'auto' : '';
    table.style.removeProperty('--meo-table-cell-inline-padding');
    table.parentElement?.classList.remove('is-table-overflowing');
    for (const column of table.querySelectorAll<HTMLTableColElement>('colgroup > col')) {
      column.style.width = '';
    }
    // Natural sizing is an intermediate read. The fitted widths are the
    // only ones the sticky header needs to display.
    if (!natural) renderStickyColumns(
      table,
      Array.from(table.querySelectorAll<HTMLElement>('thead th'))
        .map((cell) => cell.getBoundingClientRect().width)
    );
  });

  const project = (table: HTMLTableElement, epoch: LifecycleEpoch): void => {
    if (!isCurrentEpoch(epoch)) return;
    // Source ranges can move before a retained widget refreshes its metadata.
    // Preserve its previous projection until the DOM catches up, so an automatic
    // reset cannot overwrite the still-valid manual width intent.
    const from = numberFromDataset(table, 'tableFrom');
    const to = numberFromDataset(table, 'tableTo');
    // A retained widget may still describe the previous document while its replacement mounts.
    if (currentView && to !== null && to > currentView.state.doc.length) return;
    let intent = findIntent(table, true);
    // An edit at the last cell can extend the table or insert a line outside
    // it. Trust the rendered end once the mapped start agrees. A recycled DOM
    // node may also have belonged to a different table before a row insertion.
    if (intent && intent.from === from && to !== null) {
      intent.to = to;
      intent.table = table;
    } else if (intents.some(item => item.table === table && item.from !== from)) {
      return;
    }
    const line = layouts?.active ? sourceLine(table, true) : 0;
    const columns = layouts?.get(line);
    const layout = columns ? JSON.stringify([columns, layouts?.widthPercent(line)]) : undefined;
    if (intent && intent.layout !== layout) {
      intents.splice(intents.indexOf(intent), 1);
      intent = null;
    }
    const preferredColumnWidth = preferredDefaultColumnWidth(table);
    if (preferredColumnWidth > 0 && (!intent || intent.source === 'automatic')) {
      // A saved width is the initial projection, never the limit for the next drag.
      const facts = layoutFacts(table);
      const available = facts.availableWidth;
      // A windowed table can mount before the editor font settles. Reuse
      // accepted widths across content edits, but not across font changes.
      const windowed = windowedTableColumnWidths.get(table);
      if (available <= 0 || intent && intent.snapshot.windowLayoutKey === windowed?.layoutKey
        && sameLayoutFacts(intent.snapshot, facts)) return;
      let preferredWidths = intent?.snapshot.intentWidths;
      let typicalWidths = intent?.snapshot.typicalWidths;
      let dominant = intent?.snapshot.dominant;
      const metricsChanged = intent && !facts.minimumWidths.every((width, index) => width === intent.snapshot.minimumWidths[index]);
      if (windowed) {
        preferredWidths = windowed.widths;
        typicalWidths = windowed.typical;
        dominant = windowed.dominant;
      } else if (!preferredWidths || intent && (available > intent.snapshot.availableWidth + 0.5 || metricsChanged)) {
        // Sample natural content before fitting. Measuring an already compressed
        // table would bake the current viewport's proportions into future layouts.
        if (table.style.width !== 'max-content') reset(table, true);
        const baseline = refreshUncommittedStartupBaseline(table);
        preferredWidths = baseline?.widths ?? layoutFacts(table).widths;
        ({ typical: typicalWidths, dominant } = readTypicalTableColumnWidths(table, preferredWidths, preferredColumnWidth));
      }
      const preferredTotalWidth = preferredWidths.reduce((sum, width) => sum + Math.max(width, preferredColumnWidth), 0);
      const constrained = preferredTotalWidth > available + 0.5;
      const result = planAutomaticTableWidths(preferredWidths, available, preferredColumnWidth,
        typicalWidths, columns, layouts?.widthPercent(line), dominant);

      table.style.removeProperty('--meo-table-cell-inline-padding');
      const preview = table.querySelector<HTMLElement>('thead th .meo-md-html-table-cell-preview');
      if (preview) {
        const style = getComputedStyle(preview);
        const padding = Math.min(Number.parseFloat(style.paddingLeft) || 0, Number.parseFloat(style.paddingRight) || 0);
        const compact = Math.max(1, (Math.min(...result.widths) - (Number.parseFloat(style.fontSize) || 0) - 2) / 2);
        if (compact < padding) table.style.setProperty('--meo-table-cell-inline-padding', `${compact}px`);
      }
      render(table, result.widths, result.totalWidth, 'fit');
      storeIntent(table, {
        source: 'automatic', layout,
        snapshot: {
          widths: [...result.widths],
          intentWidths: [...preferredWidths],
          typicalWidths, dominant, windowLayoutKey: windowed?.layoutKey,
          minimumWidths: [...minimumWidths(table)],
          availableWidth: available,
          policyState: constrained
            ? { elastic: true, tracksAvailableWidth: true }
            : { elastic: false, tracksAvailableWidth: false },
          preferredTotalWidth
        }
      });
      return;
    }
    if (!intent) {
      reset(table);
      const startupBaseline = refreshUncommittedStartupBaseline(table);
      const currentFacts = layoutFacts(table);
      const currentTotalWidth = currentFacts.widths.reduce((sum, width) => sum + width, 0);
      const preferredColumnWidth = preferredDefaultColumnWidth(table);
      const preferredWidths = currentFacts.widths.map((width) => Math.max(width, preferredColumnWidth));
      const preferredTotalWidth = preferredWidths.reduce((sum, width) => sum + width, 0);
      const minimumTotalWidth = currentFacts.minimumWidths.reduce((sum, width) => sum + width, 0);
      const canFitReadableColumns = minimumTotalWidth <= currentFacts.availableWidth + 0.5;
      if (startupBaseline && currentFacts.availableWidth > 0
        && (currentTotalWidth > currentFacts.availableWidth + 0.5
          || preferredTotalWidth > currentTotalWidth + 0.5)
        && canFitReadableColumns) {
        const tracksAvailableWidth = preferredTotalWidth > currentFacts.availableWidth + 0.5;
        const startupPolicyState: TableColumnWidthPolicyState = tracksAvailableWidth
          ? { elastic: true, tracksAvailableWidth: true }
          : { elastic: false, tracksAvailableWidth: false };
        const result = policy.project({
          widths: preferredWidths,
          minimumWidths: currentFacts.minimumWidths,
          initialTotalWidth: preferredTotalWidth,
          maximumTrackedWidth: preferredTotalWidth,
          defaultWidthWasCapped: tracksAvailableWidth,
          availableWidth: currentFacts.availableWidth,
          preserveWidthIntent: false,
          ...startupPolicyState
        });
        render(table, result.widths, result.totalWidth);
        storeIntent(table, {
          source: 'automatic',
          snapshot: {
            widths: [...result.widths],
            intentWidths: [...preferredWidths],
            minimumWidths: [...currentFacts.minimumWidths],
            availableWidth: currentFacts.availableWidth,
            policyState: result.elastic
              ? { elastic: true, tracksAvailableWidth: result.tracksAvailableWidth }
              : { elastic: false, tracksAvailableWidth: false },
            preferredTotalWidth
          }
        });
        return;
      }
      setOverflowState(table, currentFacts.availableWidth);
      return;
    }
    let currentFacts: TableLayoutFacts;
    if (intent.source === 'automatic'
      && availableWidth(table) > intent.snapshot.availableWidth + 0.5) {
      // A retained or rebuilt webview can first bind while VS Code is still
      // restoring a narrow host slot. Re-sample automatic layouts without the
      // projected columns so that a later, wider host can raise that startup
      // ceiling. Manual drag intent must never pass through this path.
      reset(table);
      const startupBaseline = refreshUncommittedStartupBaseline(table);
      currentFacts = layoutFacts(table);
      const preferredColumnWidth = preferredDefaultColumnWidth(table);
      const preferredWidths = (startupBaseline?.widths ?? currentFacts.widths)
        .map((width) => Math.max(width, preferredColumnWidth));
      const preferredTotalWidth = preferredWidths.reduce((sum, width) => sum + width, 0);
      if (preferredTotalWidth > intent.snapshot.preferredTotalWidth + 0.5) {
        intent.snapshot = {
          ...intent.snapshot,
          intentWidths: preferredWidths,
          preferredTotalWidth
        };
      }
    } else {
      currentFacts = layoutFacts(table);
    }
    const currentPolicyState: TableColumnWidthPolicyState = intent.snapshot.policyState.elastic
      ? {
          elastic: true,
          tracksAvailableWidth: intent.snapshot.policyState.tracksAvailableWidth
        }
      : { elastic: false, tracksAvailableWidth: false };
    const preserveWidthIntent = sameLayoutFacts(intent.snapshot, currentFacts);
    const projectionWidths = (intent.source === 'automatic' || currentPolicyState.tracksAvailableWidth)
      && !preserveWidthIntent
      ? intent.snapshot.intentWidths
      : currentFacts.widths;
    const result = policy.project({
      widths: projectionWidths,
      minimumWidths: currentFacts.minimumWidths,
      initialTotalWidth: intent.snapshot.preferredTotalWidth,
      maximumTrackedWidth: intent.snapshot.preferredTotalWidth,
      defaultWidthWasCapped: false,
      availableWidth: currentFacts.availableWidth,
      preserveWidthIntent,
      ...currentPolicyState
    });
    render(table, result.widths, result.totalWidth);
    intent.table = table;
    intent.signature = table.dataset.tableSignature ?? null;
    intent.snapshot = {
      widths: [...result.widths],
      intentWidths: [...intent.snapshot.intentWidths],
      minimumWidths: [...currentFacts.minimumWidths],
      availableWidth: currentFacts.availableWidth,
      policyState: result.elastic
        ? {
            elastic: true,
            tracksAvailableWidth: result.tracksAvailableWidth
          }
        : { elastic: false, tracksAvailableWidth: false },
      preferredTotalWidth: intent.snapshot.preferredTotalWidth
    };
  };

  const storeIntent = (
    table: HTMLTableElement,
    next: Omit<WidthIntent, 'from' | 'to' | 'table' | 'signature'>
  ): void => {
    const from = numberFromDataset(table, 'tableFrom');
    const to = numberFromDataset(table, 'tableTo');
    if (from === null || to === null || disposed || currentView && to > currentView.state.doc.length) return;
    const existing = intents.findIndex((intent) => (
      intent.from === from && intent.to === to
      && intent.snapshot.widths.length === next.snapshot.widths.length
    ));
    const value = {
      from,
      to,
      table,
      signature: table.dataset.tableSignature ?? null,
      ...next
    };
    if (existing >= 0) intents[existing] = value;
    else intents.push(value);
  };

  const unsubscribe = layouts?.subscribe((lines, resetLines) => {
    const doc = currentView?.state.doc;
    if (doc && resetLines?.size) {
      // Editing deliberately retains geometry. An explicit reset must also
      // forget the widest startup sample, even if the widget is off screen.
      for (const entries of [intents, startupBaselines]) {
        let kept = 0;
        for (const entry of entries) {
          if (entry.from <= doc.length && resetLines.has(doc.lineAt(entry.from).number)) continue;
          entries[kept++] = entry;
        }
        entries.length = kept;
      }
    }
    for (const [table, binding] of bindings) {
      const line = sourceLine(table);
      if (table === committingDrag || lines && !lines.has(line)) continue;
      if (resetLines?.has(line)) windowedTableColumnWidths.get(table)?.remeasure();
      if (binding.project() === 'changed') table.dispatchEvent(new CustomEvent(projectionEventName));
    }
  });

  const bind = (table: HTMLTableElement, epoch: LifecycleEpoch): TableBinding => {
    const cleanups: Array<() => void> = [];
    const lifecycle = { alive: true };
    let dragCleanup: (() => void) | null = null;
    let dragPreviewActive = false;
    let dragLayoutFactsDirty = false;
    let initialResizePending = true;
    let projectedContainerWidth: number | null = null;
    table.dataset.tableColumnWidthOwner = 'adapter';
    const committedIntent = findIntent(table, true);
    // A fresh automatic table has no width to restore. Measure its contents
    // directly instead of first laying out a viewport-compressed copy.
    if (!committedIntent && preferredDefaultColumnWidth(table) > 0 && !windowedTableColumnWidths.has(table)) {
      reset(table, true);
    } else acquireStartupBaseline(table);
    if (committedIntent) {
      const currentFrom = numberFromDataset(table, 'tableFrom');
      const currentTo = numberFromDataset(table, 'tableTo');
      if (currentFrom !== null && currentTo !== null) {
        committedIntent.from = currentFrom;
        committedIntent.to = currentTo;
        committedIntent.table = table;
        committedIntent.signature = table.dataset.tableSignature ?? null;
      }
      // A replacement first restores the committed presentation. Policy then
      // receives freshly measured DOM facts; stored layout fields never enter its request.
      render(
        table,
        committedIntent.snapshot.widths,
        committedIntent.snapshot.widths.reduce((sum, width) => sum + width, 0)
      );
    }

    const isCurrentBinding = () => lifecycle.alive
      && isCurrentEpoch(epoch)
      && table.isConnected
      && options.root.contains(table);
    const handleRoot = table.closest<HTMLElement>('.meo-md-html-table-shell') ?? table;
    const dwell = createDividerDwell();
    let hoveredColumn: string | undefined;
    const handleAt = (target: EventTarget | null) => {
      const handle = target instanceof Element ? target.closest<HTMLElement>(handleSelector) : null;
      return handle && handleRoot.contains(handle) ? handle : null;
    };
    const highlight = (column: string | undefined, immediate = true) => {
      if (hoveredColumn === column && (!immediate || column === undefined)) return;
      dwell.cancel();
      if (hoveredColumn !== undefined && hoveredColumn !== column) {
        handleRoot.style.removeProperty(tableColumnResizeHighlightProperty(hoveredColumn));
      }
      hoveredColumn = column;
      if (column === undefined) {
        table.ownerDocument.removeEventListener('pointerover', updateHover, true);
        table.ownerDocument.removeEventListener('scroll', clearHover, true);
        window.removeEventListener('blur', clearHover);
      } else {
        const show = () => {
          if (isCurrentBinding()) handleRoot.style.setProperty(tableColumnResizeHighlightProperty(column), '""');
        };
        if (immediate) show();
        else dwell.schedule(show);
        // A replaced floating header can lose its pointerout before it reaches the shell.
        table.ownerDocument.addEventListener('pointerover', updateHover, true);
        table.ownerDocument.addEventListener('scroll', clearHover, true);
        window.addEventListener('blur', clearHover);
      }
    };
    const clearHover = () => {
      if (!dragPreviewActive) highlight(undefined);
    };
    const updateHover = (event: PointerEvent) => {
      if (dragPreviewActive || event.pointerType === 'touch') return;
      const target = event.type === 'pointerout' ? event.relatedTarget : event.target;
      highlight(event.buttons ? undefined : handleAt(target)?.dataset.tableResizeColumn, false);
    };
    const scheduleProjection = (entries: readonly ResizeObserverEntry[]) => {
      if (!isCurrentBinding()) return;
      // observe() always delivers the current size once. The binding was
      // projected by the same reconcile leaf, so that notification is not a
      // second invalidation.
      if (initialResizePending) {
        initialResizePending = false;
        const observedWidth = entries[0]?.contentRect.width;
        if (projectedContainerWidth !== null && observedWidth !== undefined
          && Math.round(observedWidth) === Math.round(projectedContainerWidth)) return;
      }
      requestCurrentProjectionOnFrame(epoch);
    };

    const language = () => currentView!.state.facet(uiLanguageFacet);
    const hint = trackDividerHover(table.ownerDocument, language);
    if (options.bindTableMenus) cleanups.push(options.bindTableMenus(table, {
      layouts, columnsFor: () => layouts?.get(sourceLine(table)),
      lineFor: () => sourceLine(table, true, true), isCurrent: isCurrentBinding
    }, language));
    let dragged = false;
    const hoverDivider = (event: PointerEvent) => {
      const handle = handleAt(event.target);
      if (handle && !dragPreviewActive && !event.buttons && event.pointerType !== 'touch') {
        highlight(handle.dataset.tableResizeColumn, false);
      }
      if (!layouts || dragPreviewActive || !handle) { hint.hide(); return; }
      hint.schedule(handle, event, isCurrentBinding);
    };
    const onDouble = (event: MouseEvent) => {
      if (event.button !== 0 || !handleAt(event.target) || !layouts) return;
      event.preventDefault();
      event.stopPropagation();
      hint.hide();
      // A rapid follow-up drag can also produce a native dblclick on release.
      if (dragged) return;
      layouts.resetTable(sourceLine(table, true, true));
    };
    handleRoot.addEventListener('pointermove', hoverDivider, true);
    const leaveDivider = (event: PointerEvent) => {
      // Chromium reports a transition to the newly visible ::after as an exit
      // and re-entry on the same handle. Keep the reset timer running.
      if (event.target === event.relatedTarget) return;
      hint.hide();
    };
    handleRoot.addEventListener('pointerout', leaveDivider, true);
    handleRoot.addEventListener('pointerdown', hint.hide, true);
    handleRoot.addEventListener('dblclick', onDouble, true);
    cleanups.push(() => {
      hint.hide();
      handleRoot.removeEventListener('pointermove', hoverDivider, true);
      handleRoot.removeEventListener('pointerout', leaveDivider, true);
      handleRoot.removeEventListener('pointerdown', hint.hide, true);
      handleRoot.removeEventListener('dblclick', onDouble, true);
    });

    const start = (event: PointerEvent): void => {
      if (!isCurrentBinding() || event.button !== 0) return;
      const handle = handleAt(event.target);
      if (!handle) return;
      const column = Number(handle.dataset.tableResizeColumn);
      const cells = Array.from(table.querySelectorAll<HTMLElement>('thead th'));
      if (!Number.isInteger(column) || !cells[column]) return;
      event.preventDefault();
      event.stopPropagation();
      dragCleanup?.();
      dragged = false;

      const stored = findIntent(table);
      const startupBaseline = acquireStartupBaseline(table);
      const startFacts = layoutFacts(table);
      const initialTotalWidth = table.getBoundingClientRect().width;
      const preferredTotalWidth = stored?.snapshot.preferredTotalWidth
        ?? startupBaseline?.totalWidth
        ?? Math.max(initialTotalWidth, table.scrollWidth);
      const startMaximumTotalWidth = availableWidth(table);
      const defaultWidthWasCapped = initialTotalWidth >= startMaximumTotalWidth - 1;
      let startPolicyState: TableColumnWidthPolicyState;
      if (stored?.snapshot.policyState.elastic) {
        startPolicyState = {
          elastic: true,
          tracksAvailableWidth: stored.snapshot.policyState.tracksAvailableWidth
        };
      } else if (stored) startPolicyState = { elastic: false, tracksAvailableWidth: false };
      else if (defaultWidthWasCapped) startPolicyState = { elastic: true, tracksAvailableWidth: true };
      else startPolicyState = { elastic: false, tracksAvailableWidth: false };
      const startX = event.clientX;
      let lastPreview: PreviewSnapshot | null = null;
      let latestClientX = startX;
      const pointerBoundary = table.closest<HTMLElement>('.cm-editor') ?? options.root;
      dragLayoutFactsDirty = false;

      const renderDragPreview = (): void => {
        if (!isCurrentBinding()) return;
        const facts = layoutFacts(table);
        const result = policy.resize({
          widths: startFacts.widths,
          minimumWidths: facts.minimumWidths,
          column,
          requestedDelta: latestClientX - startX,
          maximumTotalWidth: facts.availableWidth,
          ...startPolicyState
        });
        const snapshot: PreviewSnapshot = {
          widths: [...result.widths],
          // A drag is the only operation that changes the user's preferred
          // proportions. Elastic container projections scale this basis but
          // leave it intact, while the startup total remains the growth cap.
          intentWidths: [...result.widths],
          minimumWidths: [...facts.minimumWidths],
          availableWidth: facts.availableWidth,
          policyState: result.elastic
            ? {
                elastic: true,
                tracksAvailableWidth: result.tracksAvailableWidth
              }
            : { elastic: false, tracksAvailableWidth: false },
          preferredTotalWidth
        };
        lastPreview = snapshot;
        dragged = true;
        // Keep the live drag intent available to a replacement widget. A DOM rebuild
        // may otherwise project the last committed width over the active pointer preview.
        storeIntent(table, {
          source: 'manual',
          snapshot
        });
        render(table, result.widths, result.totalWidth);
        table.dispatchEvent(new CustomEvent(projectionEventName));
      };

      const removeDragListeners = (keepGuide = false) => {
        window.removeEventListener('keydown', cancel, true);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', finish, true);
        window.removeEventListener('pointercancel', finish, true);
        pointerBoundary.removeEventListener('pointerleave', finish);
        pointerBoundary.removeEventListener('lostpointercapture', finish);
        options.root.classList.remove(resizingClassName);
        pointerBoundary.classList.remove(resizingClassName);
        dragPreviewActive = false;
        dragCleanup = null;
        if (!keepGuide) highlight(undefined);
        const capture = layouts ? handle : pointerBoundary;
        if (capture.hasPointerCapture?.(event.pointerId)) {
          capture.releasePointerCapture(event.pointerId);
        }
        options.onResizeEnd?.(table);
      };
      const cancel = (key: KeyboardEvent) => {
        if (key.key !== 'Escape') return;
        key.preventDefault();
        key.stopImmediatePropagation();
        removeDragListeners();
        const active = findIntent(table);
        if (active) intents.splice(intents.indexOf(active), 1);
        if (stored) intents.push(stored);
        render(table, startFacts.widths, startFacts.widths.reduce((a, b) => a + b, 0));
        table.dispatchEvent(new CustomEvent(projectionEventName));
      };
      const finish = (finishEvent?: PointerEvent) => {
        if (finishEvent && finishEvent.pointerId !== event.pointerId) return;
        // Keep the active hit area through the release hit test so a second drag can start in place.
        removeDragListeners(true);
        if (!isCurrentBinding() || !table.isConnected) { highlight(undefined); return; }
        // A click without movement must not reapply an older projection.
        const committedSnapshot = lastPreview ?? startFacts;
        if (lastPreview) {
          const sizing = draggedTableSizing(lastPreview.widths, lastPreview.availableWidth);
          if (layouts) {
            committingDrag = table;
            try { layouts.applySizing(sourceLine(table, true, true), sizing); }
            finally { committingDrag = undefined; }
          }
          storeIntent(table, {
            source: 'manual', layout: layouts ? JSON.stringify([sizing.columns, sizing.widthPercent]) : undefined,
            snapshot: lastPreview
          });
          table.dispatchEvent(new CustomEvent(projectionEventName));
        }
        const currentFacts = layoutFacts(table);
        const needsReconcile = dragLayoutFactsDirty || !sameLayoutFacts(committedSnapshot, currentFacts);
        dragLayoutFactsDirty = needsReconcile;
        if (needsReconcile) {
          requestCurrentProjectionOnFrame(epoch);
        }
        highlight(handleAt(targetAfterResize(table.ownerDocument, finishEvent))?.dataset.tableResizeColumn);
      };
      const move = (moveEvent: PointerEvent) => {
        if (!isCurrentBinding() || moveEvent.pointerId !== event.pointerId) return;
        if (moveEvent.pointerType === 'mouse' && (moveEvent.buttons & 1) === 0) {
          finish(moveEvent);
          return;
        }
        moveEvent.preventDefault();
        if (!lastPreview && Math.abs(moveEvent.clientX - startX) < dividerDragThreshold) return;
        latestClientX = moveEvent.clientX;
        renderDragPreview();
      };

      dragPreviewActive = true;
      dragCleanup = removeDragListeners;
      highlight(handle.dataset.tableResizeColumn);
      options.root.classList.add(resizingClassName);
      pointerBoundary.classList.add(resizingClassName);
      options.onResizeStart?.(table);
      window.addEventListener('keydown', cancel, true);
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', finish, true);
      window.addEventListener('pointercancel', finish, true);
      pointerBoundary.addEventListener('pointerleave', finish);
      pointerBoundary.addEventListener('lostpointercapture', finish);
      try {
        // Capture on the actual handle so two clicks still generate a dblclick
        // at that divider. The editor boundary owns the bubbling loss event.
        (layouts ? handle : pointerBoundary).setPointerCapture(event.pointerId);
      } catch {
        // Keep pointerup/cancel/leave fallbacks for hosts that reject capture.
      }
    };

    // Capture before the passive Sticky Header layer can consume cloned-cell events.
    handleRoot.addEventListener('pointerdown', start, true);
    handleRoot.addEventListener('pointerover', updateHover);
    handleRoot.addEventListener('pointerout', updateHover);
    cleanups.push(() => {
      handleRoot.removeEventListener('pointerdown', start, true);
      handleRoot.removeEventListener('pointerover', updateHover);
      handleRoot.removeEventListener('pointerout', updateHover);
      highlight(undefined);
    });

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(scheduleProjection);
      observer.observe(table.parentElement ?? options.root);
      cleanups.push(() => observer.disconnect());
    }

    return {
      table,
      project() {
        const nextContainerWidth = availableWidth(table);
        // Preview hides the live editor without releasing its width adapter.
        // A hidden table measures as zero-width; treating that as a real layout
        // constraint would replace the readable columns with their minimum widths.
        if (nextContainerWidth <= 0 || table.getClientRects().length === 0) {
          projectedContainerWidth = nextContainerWidth;
          return 'stable';
        }
        const previousContainerWidth = projectedContainerWidth;
        if (dragPreviewActive) {
          const intent = findIntent(table);
          if (intent && !sameLayoutFacts(intent.snapshot, layoutFacts(table))) {
            dragLayoutFactsDirty = true;
          }
          projectedContainerWidth = nextContainerWidth;
          return 'drag-pending';
        }
        // The first projection always notifies the owner. Comparing two
        // extra sets of cell bounds would force layout before that handoff.
        if (previousContainerWidth === null) {
          project(table, epoch);
          projectedContainerWidth = nextContainerWidth;
          return 'changed';
        }
        const beforeWidths = Array.from(table.querySelectorAll<HTMLElement>('thead th'))
          .map((cell) => cell.getBoundingClientRect().width);
        const beforeTotalWidth = table.getBoundingClientRect().width;
        project(table, epoch);
        dragLayoutFactsDirty = false;
        projectedContainerWidth = nextContainerWidth;
        const afterWidths = Array.from(table.querySelectorAll<HTMLElement>('thead th'))
          .map((cell) => cell.getBoundingClientRect().width);
        const afterTotalWidth = table.getBoundingClientRect().width;
        const changed = Math.round(previousContainerWidth) !== Math.round(projectedContainerWidth)
          || Math.abs(afterTotalWidth - beforeTotalWidth) >= 1
          || afterWidths.some((width, index) => Math.abs(width - (beforeWidths[index] ?? 0)) >= 1);
        return changed ? 'changed' : 'stable';
      },
      cleanup() {
        if (!lifecycle.alive) return;
        lifecycle.alive = false;
        dragCleanup?.();
        for (const cleanup of cleanups) cleanup();
        delete table.dataset.tableColumnWidthOwner;
      }
    };
  };

  reconcile = (epoch: LifecycleEpoch, notifyPendingDrag = false): void => {
    if (!isCurrentEpoch(epoch)) return;
    const current = new Set(options.root.querySelectorAll<HTMLTableElement>(tableSelector));
    for (const [table, binding] of bindings) {
      if (current.has(table)) continue;
      binding.cleanup();
      bindings.delete(table);
    }
    for (const table of current) {
      let binding = bindings.get(table);
      const isNewBinding = !binding;
      if (!binding) {
        binding = bind(table, epoch);
        bindings.set(table, binding);
      }
      if (!isCurrentEpoch(epoch) || !table.isConnected || !options.root.contains(table)) continue;
      const projection = binding.project();
      if (isNewBinding || projection === 'changed' || (notifyPendingDrag && projection === 'drag-pending')) {
        table.dispatchEvent(new CustomEvent(projectionEventName));
      }
    }
  };

  const prepareAttachedTable = (table: HTMLTableElement, epoch: LifecycleEpoch): void => {
    if (bindings.has(table) || !isCurrentEpoch(epoch) || !table.isConnected || !options.root.contains(table)) return;
    const binding = bind(table, epoch);
    bindings.set(table, binding);
    binding.project();
    table.dispatchEvent(new CustomEvent(projectionEventName));
  };

  const mapIntents = (update: ViewUpdate): void => {
    if (disposed) return;
    let shouldReconcile = false;
    for (const transaction of update.transactions) {
      const edit = transaction.effects.find(effect => effect.is(tableColumnOrder))?.value;
      const move = edit && edit.order.length === edit.previousCount ? edit : undefined;
      if (transaction.docChanged || move) {
        const before = transaction.startState.doc;
        if (edit && (layouts?.active || layouts?.canUndo)) {
          if (before !== mappedDocument) layouts.sync(before.toString());
          layouts.remapColumns(transaction.newDoc.lineAt(edit.from).number, edit.previousCount, edit.order);
          mappedDocument = transaction.newDoc;
        }
        if (move) {
          const { from, order } = move;
          const line = transaction.newDoc.lineAt(from).number;
          const permute = <T>(values: readonly T[]) => order.map(index => values[index]);
          const intent = intents.find(item => item.from === from && item.snapshot.widths.length === order.length);
          if (intent) {
            const snapshot = intent.snapshot;
            intent.snapshot = { ...snapshot, widths: permute(snapshot.widths),
              intentWidths: permute(snapshot.intentWidths), minimumWidths: permute(snapshot.minimumWidths),
              typicalWidths: snapshot.typicalWidths && permute(snapshot.typicalWidths),
              dominant: snapshot.dominant === undefined ? undefined : order.indexOf(snapshot.dominant) };
            // Move the retained colgroup in the same paint as the cells.
            // A large document may defer the normal remeasurement until idle.
            if (bindings.has(intent.table) && intent.table.isConnected) writeColumns(intent.table, intent.snapshot.widths);
            const columns = layouts?.get(line);
            intent.layout = columns ? JSON.stringify([columns, layouts?.widthPercent(line)]) : undefined;
          }
          const baseline = startupBaselines.find(item => item.from === from && item.widths.length === order.length);
          if (baseline) baseline.widths = permute(baseline.widths);
        } else if (!edit && layouts?.active && before === mappedDocument && !isExternalDocumentPresentation(transaction)) {
          const after = transaction.newDoc;
          const mapped = layouts.mapLines(line => {
            if (line >= before.lines) return;
            const start = before.line(line).from;
            const end = before.line(line + 1).to;
            const next = transaction.changes.mapPos(start, 1);
            if (transaction.changes.touchesRange(start, end) &&
              before.sliceString(start, end) !== after.sliceString(next, transaction.changes.mapPos(end, -1))) return;
            return after.lineAt(next).number;
          });
          if (mapped) mappedDocument = after;
        }
        for (const intent of intents) {
          const mappedFrom = transaction.changes.mapPos(intent.from, move?.from === intent.from ? -1 : 1);
          const mappedTo = transaction.changes.mapPos(intent.to, 1);
          if (isExternalDocumentPresentation(transaction)
            && intent.table.isConnected && options.root.contains(intent.table)) {
            const currentFrom = numberFromDataset(intent.table, 'tableFrom');
            const currentTo = numberFromDataset(intent.table, 'tableTo');
            if (currentFrom !== null && currentTo !== null) {
              // ViewPlugin updates can run before or after a retained table
              // widget refreshes its source metadata. Adopt refreshed metadata
              // when it has moved; otherwise map the still-stale DOM range
              // through this transaction so a replacement can recover the
              // same width intent by its new document position.
              const metadataWasRefreshed = currentFrom !== intent.from || currentTo !== intent.to;
              intent.from = metadataWasRefreshed ? currentFrom : mappedFrom;
              intent.to = metadataWasRefreshed ? currentTo : mappedTo;
              continue;
            }
          }
          intent.from = mappedFrom;
          intent.to = mappedTo;
        }
        for (const baseline of startupBaselines) {
          baseline.from = transaction.changes.mapPos(baseline.from, move?.from === baseline.from ? -1 : 1);
          baseline.to = transaction.changes.mapPos(baseline.to, 1);
        }
        for (let index = intents.length - 1; index >= 0; index -= 1) {
          if (intents[index].from >= intents[index].to) intents.splice(index, 1);
        }
        for (let index = startupBaselines.length - 1; index >= 0; index -= 1) {
          if (startupBaselines[index].from >= startupBaselines[index].to) startupBaselines.splice(index, 1);
        }
      }
      if (transaction.docChanged || move || isLiveInputDerivedWorkRefresh(transaction)) {
        shouldReconcile = true;
      }
    }
    if (shouldReconcile && currentEpoch) {
      requestCurrentProjection(currentEpoch);
    }
  };

  const release = (): void => {
    const epoch = currentEpoch;
    if (!epoch) return;
    currentEpoch = null;
    epoch.alive = false;
    mutationObserver?.disconnect();
    mutationObserver = null;
    for (const binding of bindings.values()) binding.cleanup();
    bindings.clear();
  };

  const projectAttachments = (records: MutationRecord[], epoch: LifecycleEpoch) => {
    if (!isCurrentEpoch(epoch)) return;
    // The first layout belongs to mounting, before this DOM can be painted.
    // Waiting for input settlement exposes natural widths, then fits them a
    // second time. Only newly attached tables need this synchronous leaf;
    // content/resize invalidation keeps the existing coalesced consumer.
    for (const record of records) for (const node of record.addedNodes) {
      if (!(node instanceof Element)) continue;
      if (node.matches(tableSelector)) prepareAttachedTable(node as HTMLTableElement, epoch);
      for (const table of node.querySelectorAll<HTMLTableElement>(tableSelector)) prepareAttachedTable(table, epoch);
    }
    // Virtual scrolling also mounts text, gutters and passive sticky chrome.
    // Only source-table content or table attachment changes invalidate widths;
    // container size changes retain their ResizeObserver path.
    const tableChanged = records.some(record => (
      record.target instanceof Element && record.target.closest(tableSelector)
    ) || [...record.addedNodes, ...record.removedNodes].some(node => (
      node instanceof Element && (node.matches(tableSelector) || node.querySelector(tableSelector))
    )));
    if (tableChanged) requestCurrentProjection(epoch);
  };

  const adapter: TableColumnWidthAdapter = {
    acquire() {
      if (disposed || currentEpoch) return;
      const epoch = { alive: true, projectionConsumer: {} };
      currentEpoch = epoch;
      mutationObserver = new MutationObserver(records => projectAttachments(records, epoch));
      mutationObserver.observe(options.root, { childList: true, subtree: true });
      requestCurrentProjection(epoch);
    },
    release,
    dispose() {
      if (disposed) return;
      release();
      disposed = true;
      unsubscribe?.();
      intents.splice(0, intents.length);
      startupBaselines.splice(0, startupBaselines.length);
    }
  };

  return {
    adapter,
    extension: [columnOrderHistory, ViewPlugin.define((view) => {
      currentView = view;
      return {
        update: mapIntents,
        destroy() {
          if (currentView === view) currentView = null;
        }
      };
    }), EditorView.updateListener.of(update => {
      // Navigation can mount and synchronously remeasure a virtual table in
      // one task. Waiting for the observer microtask lets its natural widths
      // change the height map before we have fitted the columns.
      if (!update.viewportChanged || !currentEpoch || !mutationObserver) return;
      const records = mutationObserver.takeRecords();
      if (records.length) projectAttachments(records, currentEpoch);
    })]
  };
}
