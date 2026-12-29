import { RangeSetBuilder, type Text } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import type { EditorWhitespace, WhitespaceMode } from '../../../src/foundation/editorWhitespace';

const space = Decoration.mark({ class: 'meo-whitespace-space' });
const tab = Decoration.mark({ class: 'meo-whitespace-tab' });

// A visible range can stop inside a folded line or a very long wrapped line.
function reachesLineEdge(doc: Text, from: number, to: number): boolean {
  for (const part of doc.iterRange(from, to)) {
    if (part === '\n') return true;
    if (/[^ \t]/.test(part)) return false;
  }
  return true;
}

function markers(view: EditorView, mode: WhitespaceMode): DecorationSet {
  const { doc, selection } = view.state;
  if (mode === 'selection' && selection.ranges.every(range => range.empty)) return Decoration.none;
  const result = new RangeSetBuilder<Decoration>();
  function scan(from: number, to: number) {
    const text = doc.sliceString(from, to);
    for (const match of text.matchAll(/[ \t]+/g)) {
      const start = match.index;
      const end = start + match[0].length;
      const trailing = (mode === 'trailing' || mode === 'boundary')
        && (end < text.length ? text[end] === '\n' : reachesLineEdge(doc, to, doc.length));
      if (mode === 'trailing' && !trailing) continue;
      const interior = mode === 'boundary' && !trailing
        && !(start > 0 ? text[start - 1] === '\n' : reachesLineEdge(doc, from, 0));
      for (let i = start; i < end; i++) {
        if (interior && text[i] === ' ') {
          const before = text[i - 1] ?? doc.sliceString(Math.max(0, from - 1), from);
          const after = text[i + 1] ?? doc.sliceString(to, Math.min(doc.length, to + 1));
          if (before !== ' ' && after !== ' ') continue;
        }
        result.add(from + i, from + i + 1, text[i] === '\t' ? tab : space);
      }
    }
  }
  for (const { from, to } of view.visibleRanges) {
    if (mode !== 'selection') scan(from, to);
    else for (const range of selection.ranges) {
      if (range.from >= to) break;
      if (!range.empty && range.to > from) scan(Math.max(from, range.from), Math.min(to, range.to));
    }
  }
  return result.finish();
}

export function whitespaceExtension(settings: EditorWhitespace, editorMode: 'live' | 'source') {
  const mode = settings.preference === 'follow' ? settings.vscode : settings.preference;
  if (mode === 'none' || (editorMode === 'live' && !settings.live)) return [];
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) { this.decorations = markers(view, mode); }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged || (mode === 'selection' && update.selectionSet)) {
        this.decorations = markers(update.view, mode);
      }
    }
  }, { decorations: plugin => plugin.decorations });
}
