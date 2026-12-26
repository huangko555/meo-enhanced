import { EditorState, StateEffect, StateField, Transaction, type Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';
import { mapLiveWidgetPositions, liveWidgetPositionsIndependent, liveWidgetPresentationLayers, updateLivePresentationRanges } from '../editor/liveWidgetPositions';
import { renderedBlockPreviewHeight, renderedBlockPreview } from './renderedBlockPreview';
import { isLiveInputDerivedWorkPending, requestLiveInputDerivedWorkOnFrame, usesLargeDocumentDerivedWorkBudget } from '../editor/liveInputDerivedWork';
import { getViewportController } from './viewportController';
import { commitObservedEditorSize } from '../editor/layoutMeasurement';

type Band = { from: number; to: number; input?: Range<Decoration> };
const overscanLines = 80;
const readingMargin = 20;
const denseOverscanLines = 30;
const setPresentationBand = StateEffect.define<Band>();
function initialBand(state: EditorState, viewport?: Band): Band {
  const { doc, selection } = state;
  const head = selection.main.head;
  // Scrolling need not move the caret. Seed the same bounded window around
  // the reading surface, even if the caret is many screens away.
  const line = viewport && viewport.to <= doc.length && (head < viewport.from || head > viewport.to)
    ? Math.floor((doc.lineAt(viewport.from).number + doc.lineAt(viewport.to).number) / 2)
    : doc.lineAt(head).number;
  return lineBand(state, line);
}

function lineBand({ doc }: Pick<EditorState, 'doc'>, line: number): Band {
  return { from: doc.line(Math.max(1, line - overscanLines)).from,
    to: doc.line(Math.min(doc.lines, line + overscanLines)).to };
}

function hasMultiplePendingBlocks(decorations: DecorationSet, from: number, to: number): boolean {
  let count = 0;
  decorations.between(from, to, (_from, _to, value) => {
    if (value.spec.block && isLiveViewportPlaceholder(value.spec.widget) && ++count === 2) return false;
  });
  return count >= 2;
}

const presentationBand = StateField.define<Band>({
  create: state => initialBand(state),
  update(band, transaction) {
    const replacement = transaction.effects.find(effect => effect.is(setPresentationBand));
    if (replacement) return replacement.value;
    if (transaction.docChanged) return { from: transaction.changes.mapPos(band.from, -1), to: transaction.changes.mapPos(band.to, 1) };
    if (band.input && (transaction.reconfigured || transaction.selection
      && (transaction.selection.main.head < band.input.from || transaction.selection.main.head > band.input.to)))
      return { from: band.from, to: band.to };
    return band;
  }
});

export const isLiveViewportPresentationEffect = (effect: StateEffect<unknown>) => effect.is(setPresentationBand);
export const getLivePresentationBand = (state: EditorState): Band | undefined => state.field(presentationBand, false);

/** Resolve the same bounded window for both deferred and direct navigation. */
export function distantPresentationBand(state: EditorState, position: number) {
  const band = getLivePresentationBand(state);
  if (!band || position >= band.from && position <= band.to) return;
  return lineBand(state, state.doc.lineAt(position).number);
}

export function navigationPresentationEffect(state: EditorState, position: number) {
  const next = distantPresentationBand(state, position);
  return next && setPresentationBand.of(next);
}

// The viewport may be far from the focused caret after a wheel gesture.
// A real input reveal moves the reading window in the same transaction.
// Background edits and selection changes alone must not move the reader.
const revealInputBand = EditorState.transactionExtender.of(transaction => {
  if (!transaction.docChanged || !transaction.scrollIntoView) return null;
  const before = transaction.startState, { main } = before.selection;
  const band = getLivePresentationBand(before);
  if (!band || main.head >= band.from && main.head <= band.to || before.selection.ranges.length !== 1
    || transaction.newSelection.ranges.length !== 1 || !transaction.changes.touchesRange(main.from, main.to)
    || transaction.effects.some(isLiveViewportPresentationEffect)) return null;
  if (!(transaction.annotation(Transaction.userEvent) === 'input' || transaction.isUserEvent('input.type')
    || transaction.isUserEvent('input.paste') || transaction.isUserEvent('delete'))) return null;
  const doc = transaction.newDoc;
  return { effects: setPresentationBand.of(lineBand({ doc }, doc.lineAt(transaction.newSelection.main.head).number)) };
});

/** Offscreen presentation owns height and source coverage, with no mutable UI
 * or embedded absolute source positions. CodeMirror maps these ranges itself. */
class ViewportWidgetPlaceholder extends WidgetType {
  readonly [liveWidgetPositionsIndependent] = true;
  readonly [renderedBlockPreviewHeight]: unknown;
  readonly [renderedBlockPreview]: unknown;
  private readonly height: number;
  private readonly breaks: number;
  get estimatedHeight() { return this.height; }
  get lineBreaks() { return this.breaks; }
  constructor(widget: Pick<WidgetType, 'estimatedHeight' | 'lineBreaks'>, readonly block: boolean) {
    super();
    this.height = widget.estimatedHeight;
    this.breaks = widget.lineBreaks;
    this[renderedBlockPreviewHeight] = (widget as any)[renderedBlockPreviewHeight];
    this[renderedBlockPreview] = (widget as any)[renderedBlockPreview];
  }
  [mapLiveWidgetPositions]() { return this; }
  eq(other: WidgetType) {
    return other instanceof ViewportWidgetPlaceholder && other.block === this.block
      && other.estimatedHeight === this.estimatedHeight && other.lineBreaks === this.lineBreaks;
  }
  toDOM() {
    const element = document.createElement(this.block ? 'div' : 'span');
    element.className = 'meo-live-viewport-placeholder';
    element.setAttribute('aria-hidden', 'true');
    if (this.estimatedHeight > 0) {
      element.style.height = `${this.estimatedHeight}px`;
      if (!this.block) element.style.display = 'inline-block';
    }
    return element;
  }
  ignoreEvent() { return true; }
}

export function isLiveViewportPlaceholder(widget: WidgetType | undefined): boolean {
  return widget instanceof ViewportWidgetPlaceholder;
}

/** Structural geometry can be retained without constructing the rich widget. */
export function createLiveViewportPlaceholder(estimatedHeight: number, previous?: WidgetType, preview = false): WidgetType {
  return new ViewportWidgetPlaceholder(previous ?? {
    estimatedHeight, lineBreaks: 0, [renderedBlockPreview]: preview
  } as Pick<WidgetType, 'estimatedHeight' | 'lineBreaks'>, true);
}

/** Cross-root renderers can still emit widgets beyond the current band. Keep
 * their geometry without retaining those UI instances in the window value. */
export function restrictLiveWidgetPresentation(ranges: Range<Decoration>[], state: EditorState, band = getLivePresentationBand(state)): void {
  if (!band) return;
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index], widget = range.value.spec.widget as WidgetType | undefined;
    if (!widget || range.to >= band.from && range.from <= band.to) continue;
    const spec = { ...range.value.spec, widget: new ViewportWidgetPlaceholder(widget, !!range.value.spec.block) };
    ranges[index] = (range.from === range.to ? Decoration.widget(spec) : Decoration.replace(spec)).range(range.from, range.to);
  }
}

/** CodeMirror keeps a separate tile at the selection. Scrolling must not
 * replace its focused textarea by a height placeholder. Retain just this
 * mounted table, without expanding the reading band across the gap. */
function focusedTable(view: EditorView, band: Band, read?: (state: EditorState) => DecorationSet) {
  const input = view.dom.ownerDocument.activeElement;
  if (!read || !(input instanceof HTMLTextAreaElement) || !view.contentDOM.contains(input)) return;
  const row = Number(input.closest('tr')?.dataset.sourceLineNumber);
  if (!Number.isSafeInteger(row) || row < 1 || row > view.state.doc.lines) return;
  const pos = view.state.doc.line(row).from;
  if (pos >= band.from && pos <= band.to) return;
  const prior = getLivePresentationBand(view.state)?.input;
  if (prior && prior.from <= pos && prior.to >= pos) return prior;
  let table: Range<Decoration> | undefined;
  read(view.state).between(pos, pos, (from, to, value) => {
    if (value.spec.meoTable && !isLiveViewportPlaceholder(value.spec.widget)) table = value.range(from, to);
  });
  return table;
}

export function liveViewportDecorationLayers(field: StateField<DecorationSet>) {
  return EditorView.decorations.computeN([field, presentationBand], state => {
    const decorations = state.field(field), input = getLivePresentationBand(state)?.input;
    if (!input) return liveWidgetPresentationLayers(decorations);
    let placeholder: Decoration | undefined;
    decorations.between(input.from, input.from, (from, to, value) => {
      if (from === input.from && to === input.to && isLiveViewportPlaceholder(value.spec.widget)) placeholder = value;
    });
    return liveWidgetPresentationLayers(placeholder ? updateLivePresentationRanges(decorations, {
      filterFrom: input.from, filterTo: input.to,
      filter: (from, to, value) => from !== input.from || to !== input.to || value !== placeholder,
      add: [input]
    }) : decorations);
  });
}

export function liveViewportPresentationExtensions(initialViewport?: Band, tables?: {
  decorations(state: EditorState): DecorationSet;
  commitLeaving(view: EditorView, firstLine: number, lastLine: number): void;
}) {
  const field = initialViewport ? presentationBand.init(state => initialBand(state, initialViewport)) : presentationBand;
  return [field, revealInputBand, ViewPlugin.define(view => {
    let disposed = false, queued = false;
    const readingConsumer = {};
    let compositionFrame: number | null = null;
    let cancelThumbWait: (() => void) | undefined;
    const returningToInput = () => {
      const { input } = getLivePresentationBand(view.state)!;
      // A new keystroke can reveal the retained input before the first draft's
      // Worker reply. Restore its own window, including headings, in this paint.
      return input && input.from <= view.viewport.to && input.to >= view.viewport.from;
    };
    const canPresent = () => {
      const viewport = getViewportController(view);
      return returningToInput() || !viewport?.hasNativeInputViewportOwner()
        && (!isLiveInputDerivedWorkPending(view.state) || viewport?.isUserScrolling());
    };
    const present = () => {
      const viewport = getViewportController(view);
      if (disposed || view.composing || !canPresent()) return;
      if (viewport?.hasPendingNavigationReveal() && !returningToInput()) {
        // A running frame consumer cannot enqueue itself. Retain the latest
        // reading request after it returns, even on a no-scroll landing.
        queueMicrotask(() => {
          if (!disposed) requestLiveInputDerivedWorkOnFrame(view, readingConsumer, present);
        });
        return;
      }
      // Keep native scrolling and the existing height map live. Intermediate
      // bands can be many screens apart; resume from the current viewport,
      // never a captured range or revision. This also covers queued overscan.
      const delay = viewport?.fastThumbPauseRemaining() ?? 0;
      if (viewport && delay > 0) {
        if (cancelThumbWait) return;
        const resume = () => { cancelThumbWait?.(); schedule(); };
        const cancelRelease = viewport.afterUserScroll(resume);
        const timer = window.setTimeout(resume, Math.ceil(delay));
        cancelThumbWait = () => {
          window.clearTimeout(timer);
          cancelRelease();
          cancelThumbWait = undefined;
        };
        return;
      }
      cancelThumbWait?.();
      const band = getLivePresentationBand(view.state)!;
      const { doc } = view.state;
      const first = doc.lineAt(view.viewport.from).number, last = doc.lineAt(view.viewport.to).number;
      const leading = doc.line(Math.max(1, first - readingMargin)).from < band.from;
      const trailing = doc.line(Math.min(doc.lines, last + readingMargin)).to > band.to;
      if (!leading && !trailing) return;
      let fromLine = Math.max(1, first - overscanLines), toLine = Math.min(doc.lines, last + overscanLines);
      // Promoting a run of placeholders measures all of their cells in one
      // height-map update. CodeMirror's buffers can already cross the old
      // band during continuous reading. Keep the whole buffered viewport
      // and ten lines beyond the refill threshold. Disjoint jumps retain
      // the full overscan in both directions.
      if (tables && viewport?.isUserScrolling() && view.viewport.from <= band.to && view.viewport.to >= band.from) {
        const decorations = tables.decorations(view.state);
        if (leading && hasMultiplePendingBlocks(decorations, doc.line(fromLine).from, band.from)) {
          fromLine = Math.max(fromLine, first - denseOverscanLines);
        }
        if (trailing && hasMultiplePendingBlocks(decorations, band.to, doc.line(toLine).to)) {
          toLine = Math.min(toLine, last + denseOverscanLines);
        }
      }
      tables?.commitLeaving(view, fromLine, toLine);
      // Cell breaks serialize inside one source line. Re-read offsets after
      // the commit, since a native draft may have changed the line lengths.
      const next = { from: view.state.doc.line(fromLine).from, to: view.state.doc.line(toLine).to };
      view.dispatch({ effects: setPresentationBand.of({ ...next, input: focusedTable(view, next, tables?.decorations) }) });
      // Prepared offscreen geometry can change the leading virtual gap without
      // mounting a block/ResizeObserver. Finish CodeMirror's anchoring in this
      // paint, rather than showing the new gap before its next-frame correction.
      commitObservedEditorSize(view);
    };
    const schedule = () => {
      if (queued || disposed) return;
      queued = true;
      queueMicrotask(() => {
        queued = false;
        if (disposed) return;
        // Never move the reading band through an active IME composition.
        if (view.composing) {
          if (compositionFrame === null) compositionFrame = window.requestAnimationFrame(() => {
            compositionFrame = null; schedule();
          });
          return;
        }
        if (!canPresent()) return;
        const band = getLivePresentationBand(view.state)!;
        const { from, to } = view.viewport;
        const first = view.state.doc.lineAt(from).number, last = view.state.doc.lineAt(to).number;
        const innerFrom = view.state.doc.line(Math.max(1, first - readingMargin)).from;
        const innerTo = view.state.doc.line(Math.min(view.state.doc.lines, last + readingMargin)).to;
        if (innerFrom >= band.from && innerTo <= band.to) return;
        // CodeMirror's viewport includes offscreen buffers. Their crossing must
        // not force another presentation into the native scroll task while the
        // actual reading surface is still covered by accepted content.
        if (usesLargeDocumentDerivedWorkBudget(view.state)) {
          let covered = from >= band.from && to <= band.to;
          if (!covered) {
            const bounds = view.scrollDOM.getBoundingClientRect(), top = view.documentTop;
            covered = view.lineBlockAtHeight(bounds.top - top).from >= band.from
              && view.lineBlockAtHeight(bounds.bottom - top).to <= band.to;
          }
          if (covered) {
            // Never spend the pending input frame on speculative overscan.
            // Only a user gesture exposing uncovered content can take over.
            if (isLiveInputDerivedWorkPending(view.state)) return;
            requestLiveInputDerivedWorkOnFrame(view, readingConsumer, present);
            return;
          }
        }
        // A real jump beyond accepted visible content remains immediate.
        present();
      });
    };
    schedule();
    return { update(update) {
      if (update.viewportChanged || update.docChanged
        || isLiveInputDerivedWorkPending(update.startState) && !isLiveInputDerivedWorkPending(update.state)) schedule();
    },
      destroy() {
        disposed = true;
        cancelThumbWait?.();
        if (compositionFrame !== null) window.cancelAnimationFrame(compositionFrame);
        compositionFrame = null;
      } };
  })];
}

export function livePresentationBandChanged(transaction: Transaction): boolean {
  return getLivePresentationBand(transaction.startState) !== getLivePresentationBand(transaction.state);
}
