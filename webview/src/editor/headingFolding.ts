import { EditorSelection, EditorState, Prec, StateEffect, StateField, Transaction, type SelectionRange, type Text } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, WidgetType, gutter } from '@codemirror/view';
import { collectChapters, coveringFold, visibleFolds, type Chapter, type ChapterBlock, type HeadingFolds } from '../application/headingFolds';
import { syntaxTree } from '@codemirror/language';
import { headingLevelFromName, isCompleteMarkdownStructure, preparedMarkdownStructure } from './markdownStructure';
import { completedBackgroundMarkdownStructure, resolveMarkdownStructureAt } from './backgroundMarkdownStructure';
import { batchChangeMapper } from '../adapters/codeMirrorChangePositions';
import { uiLanguageFacet } from './uiLanguage';
import { foldedChapters, revealFoldedChapter } from './blockInteraction';
import { bindHeadingFoldHover } from './headingFoldHover';
import { getUiStrings } from '../application/uiLanguage';
import type { SyntaxNode } from '@lezer/common';
import type { EditorCommandId } from '../../../src/foundation/editingPreferences';

const setFolds = StateEffect.define<readonly Chapter[]>();
const treeFor = (state: EditorState) => completedBackgroundMarkdownStructure(state) ?? preparedMarkdownStructure(state) ?? syntaxTree(state);
type HeadingText = (state: EditorState, node: SyntaxNode) => string;
function* blocks(state: EditorState, tree: ReturnType<typeof treeFor>, frontEnd: number, headingText: HeadingText): Iterable<ChapterBlock> {
  // Only the final body block before a heading determines the chapter boundary.
  let bodyEnd = -1;
  for (let node = tree.topNode.firstChild; node; node = node.nextSibling) {
    if (node.from < frontEnd) continue;
    const level = headingLevelFromName(node.name);
    if (!level) { bodyEnd = node.to; continue; }
    if (bodyEnd >= 0) {
      const last = state.doc.lineAt(bodyEnd).number;
      yield { line: last, last, level: 0 };
      bodyEnd = -1;
    }
    const title = headingText(state, node);
    yield { line: state.doc.lineAt(node.from).number, last: state.doc.lineAt(node.to).number, level, title };
  }
  if (bodyEnd >= 0) {
    const last = state.doc.lineAt(bodyEnd).number;
    yield { line: last, last, level: 0 };
  }
}

class FoldEnd extends WidgetType {
  constructor(readonly line: number, readonly label: string) { super(); }
  eq(other: FoldEnd) { return this.line === other.line && this.label === other.label; }
  toDOM() {
    const end = document.createElement('span');
    end.className = 'meo-section-end';
    end.dataset.foldLine = String(this.line);
    end.title = this.label;
    end.setAttribute('aria-hidden', 'true');
    return end;
  }
}

// A visible selection can contain the whole replacement, including one at
// EOF. Only an endpoint inside its body needs to reveal the original text.
function needsReveal(doc: Text, item: Chapter, range: SelectionRange, search = false) {
  const start = doc.line(item.last).to, end = doc.line(item.end).to;
  if (range.empty) return range.head > start && range.head <= end;
  return range.to > start && range.from < end && (search || range.from > start || range.to < end);
}

function projection(state: EditorState, folds: readonly Chapter[], touched: number[] = []) {
  const visible = visibleFolds(folds);
  const label = getUiStrings(state.facet(uiLanguageFacet)).outlineExpand;
  const ranges = [];
  for (const item of visible) {
    // Setext keeps the underline on a separate row from the title.
    if (item.line !== item.last) ranges.push(Decoration.line({ class: 'meo-folded-title' }).range(state.doc.line(item.line).from));
    ranges.push(Decoration.replace({ widget: new FoldEnd(item.line, label), inclusive: false })
      .range(state.doc.line(item.last).to, state.doc.line(item.end).to));
  }
  const decorations = Decoration.set(ranges);
  return { folds, visible, decorations, touched };
}

class Arrow extends GutterMarker {
  constructor(readonly line: number, readonly closed: boolean, readonly level: number) { super(); }
  eq(other: Arrow) { return this.line === other.line && this.closed === other.closed && this.level === other.level; }
  toDOM(view: EditorView) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'meo-section-arrow';
    button.dataset.foldLine = String(this.line);
    button.style.setProperty('--meo-section-size', 'var(--meo-heading-' + this.level + '-size)');
    button.setAttribute('aria-expanded', String(!this.closed));
    localizeArrow(button, view.state);
    return button;
  }
}

function localizeArrow(button: HTMLElement, state: EditorState) {
  const strings = getUiStrings(state.facet(uiLanguageFacet));
  const label = button.getAttribute('aria-expanded') === 'false' ? strings.outlineExpand : strings.outlineCollapse;
  button.dataset.tooltip = label;
  button.setAttribute('aria-label', label);
}

export function createHeadingFolding(session: HeadingFolds, frontEnd: (state: EditorState) => number,
  headingText: HeadingText, beforeToggle: () => boolean,
  preserve: (pos: number, change: () => void, anchor: 'heading' | 'caret') => void) {
  let cache: { doc: EditorState['doc']; chapters: Chapter[] } | undefined;
  function chapters(state: EditorState) {
    if (cache?.doc === state.doc) return cache.chapters;
    const tree = preparedMarkdownStructure(state) ?? resolveMarkdownStructureAt(state, state.doc.length, 8);
    if (!isCompleteMarkdownStructure(tree, state.doc.length)) return null;
    cache = { doc: state.doc, chapters: collectChapters(blocks(state, tree, frontEnd(state), headingText)) };
    return cache.chapters;
  }

  const field = StateField.define<ReturnType<typeof projection>>({
    create: state => projection(state, session.folds.filter(item => item.end <= state.doc.lines)),
    update(value, tr) {
      for (const effect of tr.effects) if (effect.is(setFolds)) return projection(tr.state, effect.value);
      if (!value.folds.length || !tr.docChanged && !tr.selection) return value;
      let folds = value.folds;
      // Typing within one line leaves all chapter line numbers intact. Let
      // CodeMirror move the range set without rebuilding every folded widget.
      // With equal line counts a removed break implies an inserted one.
      // Inspect inserted text only, without a document seek per replacement.
      let remap = tr.startState.doc.lines !== tr.newDoc.lines;
      if (tr.docChanged && !remap) tr.changes.iterChanges((_from, _to, _a, _b, insert) => {
        if (insert.lines > 1) remap = true;
      }, true);
      if (remap) {
        const old = tr.startState.doc;
        const { mapPos: map } = batchChangeMapper(tr.changes, folds.length);
        const mapped: Chapter[] = [];
        for (const item of folds) {
          const heading = old.line(item.line);
          const line = tr.newDoc.lineAt(map(heading.from, 1)).number;
          const last = tr.newDoc.lineAt(map(item.line === item.last ? heading.to : old.line(item.last).to)).number;
          const end = tr.newDoc.lineAt(map(old.line(item.end).to)).number;
          // A replacement covering the whole chapter maps its start to the
          // right edge and its end to the left, so it cannot pass this check.
          if (line <= last && end > last) mapped.push({ line, last, end, level: item.level, key: item.key });
        }
        folds = mapped;
      }
      const touched: number[] = [];
      if (tr.selection) {
        const ranges = tr.newSelection.ranges;
        const visible = remap ? visibleFolds(folds) : value.visible;
        const search = tr.annotation(Transaction.userEvent) === 'select.search';
        const inside = (pos: number, range: SelectionRange) => {
          const item = coveringFold(visible, tr.newDoc.lineAt(pos).number);
          return item && needsReveal(tr.newDoc, item, range);
        };
        if (search || ranges.some(r => inside(r.from, r) || !r.empty && inside(r.to, r))) {
          folds = folds.filter(item => {
            if (!ranges.some(r => needsReveal(tr.newDoc, item, r, search))) return true;
            touched.push(item.line);
            return false;
          });
        }
      }
      if (folds !== value.folds) return projection(tr.state, folds, touched);
      return tr.docChanged ? { ...value, decorations: value.decorations.map(tr.changes), touched } : value;
    },
    provide: f => [
      foldedChapters.from(f, value => value.visible),
      revealFoldedChapter.of(line => session.reveal(line)),
      EditorView.decorations.from(f, value => value.decorations),
      EditorView.atomicRanges.of(view => view.state.field(f).decorations)
    ]
  });
  // CodeMirror can land on the far edge of an atom when moving vertically,
  // collapsing a selection or dragging from the title. Only normalize those
  // gestures. Search, explicit reveals and selections across chapters need
  // the original document offsets.
  const visibleSelection = EditorState.transactionFilter.of(tr => {
    if (!tr.selection || tr.docChanged) return tr;
    const event = tr.annotation(Transaction.userEvent);
    if (event !== 'select' && event !== 'select.pointer') return tr;
    const { visible } = tr.startState.field(field);
    if (!visible.length) return tr;
    const { doc } = tr.startState;
    let changed = false;
    const ranges = tr.selection.ranges.map(range => {
      if (!range.empty && event !== 'select.pointer') return range;
      // A native triple-click selects the visual row and its trailing break.
      const wholeLine = !range.empty && range.undirectional;
      const line = doc.lineAt(wholeLine ? range.to - 1 : range.head);
      if (range.head !== line.to && !(wholeLine && range.to === line.to + 1)) return range;
      const item = coveringFold(visible, line.number);
      if (!item || item.end !== line.number) return range;
      const title = doc.line(item.last);
      if (!range.empty && (range.anchor < title.from || range.anchor > title.to)) return range;
      changed = true;
      if (wholeLine) return EditorSelection.undirectionalRange(title.from, title.to);
      return range.empty || range.anchor === title.to ? EditorSelection.cursor(title.to, -1, undefined, range.goalColumn)
        : EditorSelection.range(range.anchor, title.to);
    });
    return changed ? [tr, { selection: EditorSelection.create(ranges, tr.selection.mainIndex) }] : tr;
  });
  // CodeMirror maps the blank space after a replacement to its far edge,
  // which is the last hidden line. Resolve the press before word selection
  // or automatic reveal can turn that hit into a selection inside the body.
  const foldedLineTail = EditorView.mouseSelectionStyle.of((view, event) => {
    const { state } = view;
    const { visible } = state.field(field);
    if (event.button !== 0 || !visible.length) return null;
    const row = event.target instanceof Element && event.target.closest('.cm-line');
    if (row && !row.querySelector('.meo-section-end')) return null;
    let end = view.posAtCoords({ x: event.clientX, y: event.clientY }, false);
    const line = state.doc.lineAt(end);
    const item = coveringFold(visible, line.number);
    if (!item || item.end !== line.number || end !== line.to) return null;
    let title = state.doc.line(item.last).to, initial = state.selection;
    return {
      update(update) {
        if (!update.docChanged) return;
        title = update.changes.mapPos(title);
        end = update.changes.mapPos(end);
        initial = initial.map(update.changes);
      },
      get(current, extend, multiple) {
        const pos = current === event ? end : view.posAtCoords({ x: current.clientX, y: current.clientY }, false);
        // Starting in the blank space and dragging away in either direction
        // should select only the text traversed, never the starting chapter.
        // A downward drag anchors at end. When Shift+click retracts it,
        // that edge must become the visible title caret again.
        const anchor = extend && initial.main.anchor !== end ? initial.main.anchor : pos > end ? end : title;
        const head = pos === end && anchor <= title ? title : pos;
        const range = anchor === head ? EditorSelection.cursor(head, -1) : EditorSelection.range(anchor, head);
        if (extend) return initial.replaceRange(range);
        return multiple ? initial.addRange(range) : EditorSelection.create([range]);
      }
    };
  });
  const arrows = gutter({
    class: 'meo-section-gutter',
    renderEmptyElements: false,
    lineMarkerChange: u => u.startState.field(field) !== u.state.field(field)
      || syntaxTree(u.state) !== syntaxTree(u.startState),
    lineMarker(view, block) {
      const state = view.state;
      const row = state.doc.lineAt(block.from);
      if (!row.length || row.from !== block.from) return null;
      const tree = treeFor(state);
      let node = tree.resolve(row.from, 1);
      while (node.parent && node.parent.name !== 'Document') node = node.parent;
      if (node.name === 'Document') node = node.childAfter(row.from) ?? node;
      const level = headingLevelFromName(node.name);
      if (!level || node.from > row.to || node.from < row.from || node.from < frontEnd(state)) return null;
      const next = node.nextSibling;
      if (!next || (headingLevelFromName(next.name) ?? 7) <= level) return null;
      const closed = !!coveringFold(state.field(field).visible, state.doc.lineAt(node.to).number + 1);
      return new Arrow(row.number, closed, level);
    }
  });

  function headingLineEnd(view: EditorView, visible: readonly Chapter[], extend: boolean) {
    const { selection, doc } = view.state;
    if (!selection.ranges.some(range => coveringFold(visible, doc.lineAt(range.head).number + 1))) return null;
    return EditorSelection.create(selection.ranges.map(range => {
      // Keep intermediate visual wrap stops. A second End at one of
      // those stops requests the end of the logical line.
      const line = doc.lineAt(range.head);
      let boundary = view.moveToLineBoundary(range, true);
      if (boundary.head === range.head) boundary = view.moveToLineBoundary(range, true, false);
      const target = boundary.head > line.to && coveringFold(visible, line.number + 1)
        ? EditorSelection.cursor(line.to, -1) : boundary;
      return extend ? EditorSelection.range(range.anchor, target.head, undefined, undefined, target.assoc) : target;
    }), selection.mainIndex);
  }

  function attach(view: EditorView) {
    let pending = 0;
    const controls = new AbortController();
    const signal = controls.signal;
    const toggle = (line: number, attempts = 0) => {
      const item = chapters(view.state)?.find(candidate => candidate.line === line);
      if (item) session.toggle(item);
      else if (attempts < 40 && cache?.doc !== view.state.doc) {
        const doc = view.state.doc;
        pending = window.setTimeout(() => { if (!signal.aborted && view.state.doc === doc) toggle(line, attempts + 1); }, 50);
      }
    };
    const target = (event: Event) => event.target instanceof Element
      && event.target.closest<HTMLElement>('.meo-section-gutter .meo-section-arrow[data-fold-line],.cm-line .meo-section-end[data-fold-line]');
    view.dom.addEventListener('mousedown', event => { if (target(event)) { event.preventDefault(); event.stopPropagation(); } }, { capture: true, signal });
    view.dom.addEventListener('click', event => {
      const button = target(event);
      if (!button) return;
      event.preventDefault(); event.stopPropagation();
      if (view.composing || !beforeToggle()) return;
      clearTimeout(pending);
      toggle(Number(button.dataset.foldLine));
    }, { capture: true, signal });
    bindHeadingFoldHover(view.dom, signal, target => {
      const row = target.closest('.cm-line');
      if (!row || !view.contentDOM.contains(row)) return null;
      const number = view.state.doc.lineAt(view.posAtDOM(row)).number;
      return view.dom.querySelector<HTMLElement>('.meo-section-arrow[data-fold-line="' + number + '"]');
    });
    // A physical key press that opens a section must not edit it on auto-repeat.
    const guarded = new Set<string>();
    view.dom.addEventListener('keyup', event => guarded.delete(event.key), { signal, capture: true });
    view.dom.addEventListener('keydown', event => {
      if (event.isComposing || view.composing || event.defaultPrevented || event.target !== view.contentDOM) return;
      const key = event.key;
      if (!event.repeat) guarded.delete(key);
      else if (guarded.has(key)) {
        event.preventDefault(); event.stopPropagation();
        return;
      }
      const edit = key === 'Backspace' || key === 'Delete' || key === 'Enter';
      const horizontal = key === 'ArrowRight' || key === 'ArrowLeft';
      if (!edit && (!horizontal && key !== 'End' && key !== 'ArrowUp' || event.altKey || event.metaKey
        || event.ctrlKey && key !== 'ArrowRight' || event.shiftKey && horizontal)) return;
      const { state } = view;
      const { visible } = state.field(field);
      if (!visible.length) return;
      if (key === 'End') {
        const selection = headingLineEnd(view, visible, event.shiftKey);
        if (!selection) return;
        event.preventDefault(); event.stopPropagation();
        if (!selection.eq(state.selection, true)) view.dispatch({ selection, scrollIntoView: true, userEvent: 'select' });
        return;
      }
      if (!edit) {
        const range = state.selection.main;
        if (state.selection.ranges.length !== 1 || !range.empty && !event.shiftKey) return;
        const line = state.doc.lineAt(range.head);
        const left = key !== 'ArrowRight';
        if (horizontal && range.head !== (left ? line.from : line.to)) return;
        const item = coveringFold(visible, line.number + (left ? -1 : 1));
        if (!item) return;
        let head = state.doc.line(item.last).to;
        let goal: number | undefined;
        if (key === 'ArrowUp') {
          // A tall Live heading can make the vertical scan skip the row
          // above entirely. Keep native movement inside wrapped lines.
          const moved = view.moveVertically(range, false);
          if (moved.head >= state.doc.line(item.last).from) return;
          const target = view.coordsAtPos(head, -1);
          if (!target) return;
          goal = moved.goalColumn;
          const x = goal === undefined ? view.coordsAtPos(range.head)?.left : view.contentDOM.getBoundingClientRect().left + goal;
          if (x !== undefined) {
            const hit = view.posAtCoords({ x, y: (target.top + target.bottom) / 2 }, false);
            head = Math.max(state.doc.line(item.last).from, Math.min(head, hit));
          }
        }
        if (key === 'ArrowRight' && item.end < state.doc.lines) head = state.doc.line(item.end + 1).from;
        event.preventDefault(); event.stopPropagation();
        const selection = event.shiftKey ? EditorSelection.range(range.anchor, head, goal) : EditorSelection.cursor(head, -1, undefined, goal);
        if (!range.eq(selection)) view.dispatch({ selection, scrollIntoView: true, userEvent: 'select' });
        return;
      }
      for (const range of state.selection.ranges) {
        if (!range.empty) continue;
        const line = state.doc.lineAt(range.head);
        const back = key === 'Backspace';
        if (range.head !== (back ? line.from : line.to)) continue;
        const item = coveringFold(visible, line.number + (back ? -1 : 1));
        if (!item) continue;
        event.preventDefault(); event.stopPropagation();
        guarded.add(key);
        session.toggle(item, 'caret');
        return;
      }
    }, { capture: true, signal });
    const unsubscribe = session.subscribe(({ folds, touched, anchor }, origin) => {
      if (origin === field) return;
      const state = view.state;
      const usable = folds.filter(item => item.end <= state.doc.lines);
      const hidden = visibleFolds(usable);
      const adjust = (pos: number, range: SelectionRange) => {
        const item = coveringFold(hidden, state.doc.lineAt(pos).number);
        return item && needsReveal(state.doc, item, range) ? state.doc.line(item.last).to : pos;
      };
      const next = EditorSelection.create(state.selection.ranges.map(range =>
        EditorSelection.range(adjust(range.anchor, range), adjust(range.head, range))), state.selection.mainIndex);
      const apply = () => view.dispatch({ effects: setFolds.of(usable),
        ...(!next.eq(state.selection) ? { selection: next } : {}), annotations: Transaction.addToHistory.of(false) });
      const line = touched === 'all' ? undefined : touched[0];
      if (anchor === 'caret' && view.hasFocus) preserve(next.main.head, apply, anchor);
      else if (anchor === 'heading' && line && line <= state.doc.lines && view.inView) preserve(state.doc.line(line).from, apply, anchor);
      else apply();
    });
    return () => {
      controls.abort();
      unsubscribe();
      if (pending) clearTimeout(pending);
      if (check) clearTimeout(check);
    };
  }

  let check = 0;
  const listener = EditorView.updateListener.of(update => {
    if (update.startState.facet(uiLanguageFacet) !== update.state.facet(uiLanguageFacet)) {
      for (const button of update.view.dom.querySelectorAll<HTMLElement>('.meo-section-gutter .meo-section-arrow')) {
        localizeArrow(button, update.state);
      }
    }
    if (update.docChanged) { cache = undefined; session.cancelRestore(); }
    const value = update.state.field(field);
    if (value.folds.length && (update.selectionSet || update.viewportChanged || value !== update.startState.field(field))
      && (update.state.selection.ranges.some(range => !range.empty)
        || update.startState.selection.ranges.some(range => !range.empty))) {
      for (const end of update.view.contentDOM.querySelectorAll<HTMLElement>('.meo-section-end')) {
        const pos = update.view.posAtDOM(end);
        end.classList.toggle('is-selected', update.state.selection.ranges.some(range => range.from <= pos && pos < range.to));
      }
    }
    if (value === update.startState.field(field) || update.transactions.some(tr => tr.effects.some(e => e.is(setFolds)))) return;
    if (value.folds !== update.startState.field(field).folds) session.publish(value.folds, value.touched, field);
    if (!update.docChanged || !value.folds.length) return;
    const view = update.view;
    const localEdit = update.startState.doc.lines === update.state.doc.lines && update.transactions.some(tr =>
      tr.isUserEvent('input') || tr.isUserEvent('delete') || tr.isUserEvent('undo') || tr.isUserEvent('redo'));
    clearTimeout(check);
    const validate = (attempts = 0) => {
      const previous = view.state.field(field).folds;
      if (!previous.length) return;
      const current = chapters(view.state);
      if (!current) {
        if (attempts < 50) check = window.setTimeout(() => validate(attempts + 1), 100);
        else session.publish([], 'all');
        return;
      }
      // A mapped line can now belong to a different title or parent.
      const remaining = new Map(previous.map(item => [item.line, item]));
      const next = current.filter(item => {
        const prior = remaining.get(item.line);
        // Editing a title also changes its descendants' persistence keys.
        // Keep mapped chapters in this session when their boundaries still
        // match, then remember the new paths for the next open.
        if (!prior) return false;
        if (prior.key !== item.key && !(localEdit && prior.key && item.key && prior.last === item.last
          && prior.end === item.end && prior.level === item.level)) return false;
        if (view.state.selection.ranges.some(range => needsReveal(view.state.doc, item, range))) return false;
        remaining.delete(item.line);
        return true;
      });
      if (next.length !== previous.length || next.some((item, i) => item.end !== previous[i]!.end
        || item.level !== previous[i]!.level || item.last !== previous[i]!.last || item.key !== previous[i]!.key))
        session.publish(next, [...remaining.keys()]);
    };
    check = window.setTimeout(validate, 120);
  });
  async function restore(view: EditorView, current: () => boolean) {
    // Join existing background parsing before the first reading anchor. Never
    // apply a late result to another revision, mode, or user interaction.
    const doc = view.state.doc;
    const deadline = performance.now() + 2500;
    while (session.restoring && current() && view.state.doc === doc && performance.now() < deadline) {
      const available = chapters(view.state);
      if (available) {
        session.restore(available, item => !view.state.selection.ranges.some(range => needsReveal(doc, item, range)));
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 16));
    }
    session.cancelRestore();
  }
  // Line commands run before the editor's own keymap. Reveal a folded
  // heading or swap target before moving individual source lines through it.
  let guardedCommand: EditorCommandId | undefined;
  function revealForLineCommand(view: EditorView, command: EditorCommandId, repeat: boolean) {
    if (!repeat) guardedCommand = undefined;
    else if (command === guardedCommand) return true;
    if (command !== 'moveUp' && command !== 'moveDown' && command !== 'copyUp' && command !== 'copyDown'
      && command !== 'deleteLine' && command !== 'blankBelow') return false;
    const { state } = view;
    const { visible } = state.field(field);
    if (!visible.length) return false;
    for (const range of state.selection.ranges) {
      const first = state.doc.lineAt(range.from).number;
      const last = state.doc.lineAt(range.empty ? range.to : range.to - 1).number;
      const item = coveringFold(visible, last + (command === 'moveDown' ? 1 : 0), true)
        ?? coveringFold(visible, first - (command === 'moveUp' ? 1 : 0), true);
      if (!item) continue;
      if (first <= item.line && last >= item.end) continue;
      guardedCommand = command;
      session.toggle(item, 'caret');
      return true;
    }
    return false;
  }
  return { extension: [Prec.highest([field, foldedLineTail]), visibleSelection, arrows, listener],
    attach, chapters, restore, revealForLineCommand };
}
