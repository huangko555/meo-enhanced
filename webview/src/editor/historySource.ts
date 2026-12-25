import { Compartment, EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';
import { readDocumentTextProjection } from '../application/documentTextProjection';
import { editorSearch, type SearchOptions } from './searchPresentation';

// A history pane has no editing keymaps, live widgets, transaction sink or document history.
export function createHistorySource<T>(parent: HTMLElement, text: string, syntax: Extension,
  headingsFor: (state: EditorState) => T[] | null) {
  const changes = new Compartment();
  const view = new EditorView({ parent, doc: text, extensions: [
    EditorState.readOnly.of(true), EditorView.editable.of(false), EditorView.lineWrapping,
    // CodeMirror rewrites the editor class list on focus changes.
    EditorView.editorAttributes.of({ class: 'meo-mode-source' }),
    EditorView.contentAttributes.of({ tabindex: '0', 'aria-readonly': 'true' }),
    editorSearch.highlightExtension, syntax, changes.of([]), editorSearch.extension
  ] });
  const { doc } = view.state;
  let headings: T[] | null = null;

  function setSearchQuery(query: string, options: SearchOptions = {}) {
    if (options.regex && options.regex.key !== doc) return;
    const next = editorSearch.normalizeQuery(query, options);
    const current = editorSearch.query(view.state);
    if (current.regex === next.regex && current.text === next.text && current.wholeWord === next.wholeWord
      && current.caseSensitive === next.caseSensitive && (!options.regex || options.regex.matches === editorSearch.matches(view.state))) return;
    view.dispatch({ effects: [
      editorSearch.queryEffect(next),
      ...(options.regex ? [editorSearch.calculatedMatchesEffect(next, options.regex.matches)] : [])
    ] });
  }

  function find(query: string, backward: boolean, options: SearchOptions & { focusEditor?: boolean } = {}) {
    setSearchQuery(query, options);
    const matches = editorSearch.matches(view.state);
    const active = editorSearch.anchor(view.state);
    const selection = view.state.selection.main;
    if (!matches.length) return { found: false, current: 0, total: 0 };
    const index = editorSearch.nextIndex(matches, active?.start ?? selection.from, active?.end ?? selection.to, backward, !!active);
    const match = matches[index];
    view.dispatch({
      selection: { anchor: match.start, head: match.end },
      effects: [editorSearch.anchorEffect(match), EditorView.scrollIntoView(match.start, { y: 'center' })]
    });
    if (options.focusEditor !== false) view.focus();
    return { found: true, current: index + 1, total: matches.length };
  }

  const lineAt = (line: number) => doc.line(Math.min(doc.lines, Math.max(1, line)));
  return {
    lines: doc.lines,
    lineExcerpt(line: number) {
      const { from, to } = lineAt(line);
      return doc.sliceString(from, Math.min(to, from + 100)).trim();
    },
    clearMarks() {
      view.dispatch({ effects: changes.reconfigure([]) });
    },
    markLines(lines: Uint8Array, kind: 'added' | 'deleted') {
      const mark = Decoration.line({ class: 'history-' + kind });
      view.dispatch({ effects: changes.reconfigure(EditorView.decorations.of(current => {
        const visible = [];
        let last = 0;
        for (const { from, to } of current.visibleRanges) {
          const end = doc.lineAt(to).number;
          for (let n = Math.max(last + 1, doc.lineAt(from).number); n <= end; n++) {
            if (lines[n]) visible.push(mark.range(doc.line(n).from));
          }
          last = end;
        }
        return Decoration.set(visible);
      })) });
    },
    getSearchSnapshot: () => ({ key: doc, selection: view.state.selection, length: doc.length, read: () => readDocumentTextProjection(doc) }),
    getFindSelection() {
      const selection = window.getSelection();
      const native = selection && !selection.isCollapsed && view.contentDOM.contains(selection.anchorNode)
        && view.contentDOM.contains(selection.focusNode) ? selection : null;
      // Find owns the native selection while typing. Restoring focus recreates
      // the DOM range for the same CodeMirror match.
      const range = view.state.selection.main;
      const key = range.empty ? native?.getRangeAt(0) : range;
      if (key) return { key, read: () => native?.toString() ?? '' };
    },
    setSearchQuery,
    countMatches(query: string, options?: SearchOptions) {
      setSearchQuery(query, options);
      return editorSearch.matches(view.state).length;
    },
    findNext: (query: string, options?: SearchOptions) => find(query, false, options),
    findPrevious: (query: string, options?: SearchOptions) => find(query, true, options),
    getHeadings() {
      headings ??= headingsFor(view.state);
      return headings ?? [];
    },
    isOutlinePending: () => !headings,
    getViewportAnchorOffset: (ratio = 0.2) => view.lineBlockAtHeight(view.scrollDOM.scrollTop + view.scrollDOM.clientHeight * ratio).from,
    getVisibleDocumentRange() {
      const { scrollTop, clientHeight } = view.scrollDOM;
      const { from } = view.lineBlockAtHeight(scrollTop);
      const { to } = view.lineBlockAtHeight(scrollTop + clientHeight);
      return { from, to, fromLine: doc.lineAt(from).number, toLine: doc.lineAt(to).number };
    },
    getScrollElement: () => view.scrollDOM,
    scrollToLine(line: number) {
      view.dispatch({ effects: EditorView.scrollIntoView(lineAt(line).from, { y: 'start', yMargin: 0 }) });
    },
    scrollAnchor() {
      const block = view.lineBlockAtHeight(view.scrollDOM.scrollTop);
      return { line: doc.lineAt(block.from).number, fraction: (view.scrollDOM.scrollTop - block.top) / Math.max(1, block.height) };
    },
    align(line: number, fraction: number) {
      const block = view.lineBlockAt(lineAt(line).from);
      const top = line > doc.lines ? block.bottom : block.top + block.height * fraction;
      if (Math.abs(view.scrollDOM.scrollTop - top) > 0.5) view.scrollDOM.scrollTop = top;
    },
    focus: () => view.focus(),
    destroy: () => view.destroy()
  };
}
