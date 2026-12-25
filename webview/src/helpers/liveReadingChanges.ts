import { IterMode, type Tree } from '@lezer/common';
import type { ChangeDesc, Line, Text } from '@codemirror/state';
import { readMarkdownContainerPrefixes } from '../../../src/foundation/markdownListPrefix';
import { splitMarkdownTableRow } from '../application/delimitedTable';
import { parseTableInlineSyntax } from './inlineMarkdownParser';

// Keep an existing list, quote or heading prefix byte-for-byte. A word can
// contain punctuation and inline emphasis, but cannot open a fence, definition,
// math, table or HTML region whose effect might extend to a distant window.
function prosePrefix(text: string): string | undefined {
  const start = readMarkdownContainerPrefixes(text).at(-1)?.to ?? 0;
  const body = text.slice(start);
  if (/[<>\\]|\[\^|\^\[|\]:/.test(body)) return;
  const prefix = /^( {0,3}(?:#{1,6}[ \t]+)?)(?=[*_]{0,3}[\p{L}\p{N}\p{Extended_Pictographic}])/u.exec(body);
  if (prefix) return text.slice(0, start + prefix[1].length);
}

// A definition cannot interrupt a paragraph. An edit immediately before
// it can change a link without touching the definition. Its label can also
// span multiple source lines. Check adjacent boundaries, including prefixes
// in a list or quote, without a scan to the end of a giant line.
function touchesReferenceBoundary(doc: Text, first: number, last: number): boolean {
  if (first > 1) {
    const previous = doc.line(first - 1);
    if (previous.length > 4_096 || /\]:[ \t]*$/.test(previous.text)) return true;
  }
  if (last === doc.lines) return false;
  const next = doc.line(last + 1);
  return next.length > 4_096 || next.text.includes(']:') || next.text.lastIndexOf('[') > next.text.lastIndexOf(']');
}

// Compare authored boundaries, not the number of plain lines. Enter, joining
// two lines, pasting paragraphs and undoing those operations are symmetric.
// Lists, quotes and headings keep their actual marker. Inline resources keep
// their delimiters and word boundaries, including whitespace next to a marker.
function proseBoundaries(doc: Text, first: number, last: number, tree?: Tree): string[] | undefined {
  // A destination can start on the line after "[label]:". Even replacing
  // plain words there can turn an unresolved reference into a live link.
  if (touchesReferenceBoundary(doc, first, last)) return;
  const boundaries: string[] = [];
  const cursor = tree?.cursor(IterMode.IgnoreMounts);
  for (let number = first; number <= last; number++) {
    const line = doc.line(number), text = line.text;
    if (!text) {
      // A blank inside a fence or another container still belongs to it.
      if (cursor && cursor.moveTo(line.from, 1).name !== 'Document') return;
      continue;
    }
    const prefix = prosePrefix(text);
    if (prefix === undefined) return;
    if (cursor) {
      let node = cursor.moveTo(line.from + prefix.length, 1).node;
      while (node.parent && !/^(?:Paragraph|ATXHeading[1-6]|SetextHeading[12]|Task)$/.test(node.name)) node = node.parent;
      if (!node.parent) return;
    }
    if (prefix.trim()) boundaries.push(prefix);
    if (/[$\[\]|`~]/.test(text.slice(prefix.length))) {
      boundaries.push(text.replace(/[\p{L}\p{N}\p{M}，。！？；、…]+/gu, 'a').replace(/a(?: +a)+/g, 'a'));
    }
  }
  return boundaries;
}

type ReadingChangeContext = { cellsOnly?: boolean; latexDelimiters?: boolean; beforeTree?: () => Tree };

function linePrefix(text: string): string | undefined {
  if (!text.trim()) return;
  const end = readMarkdownContainerPrefixes(text).at(-1)?.to ?? 0;
  return text.slice(0, end + /^[ \t]*/.exec(text.slice(end))![0].length);
}

// A list fence may end implicitly at the first unindented row. Changing
// that row can turn a later opening fence into a closing fence, or vice
// versa, even when the changed text contains no Markdown delimiters.
function changesFenceContainer(tree: () => Tree, first: Line, last: Line, next: string): boolean {
  if (first.number === last.number && !next.includes('\n') && linePrefix(first.text) === linePrefix(next)) return false;
  const syntax = tree();
  if (syntax.length < last.to) return true;
  const cursor = syntax.cursor(IterMode.IgnoreMounts);
  for (const pos of [Math.max(0, first.from - 1), first.to, last.to]) {
    let node = cursor.moveTo(pos, -1).node;
    while (node.parent && node.name !== 'FencedCode') node = node.parent;
    if (node.name === 'FencedCode' && node.parent?.name !== 'Document') return true;
  }
  return false;
}

// A diagram arrow can look like the end of an HTML comment. Reference
// syntax inside a verbatim payload is also inert. Require actual, unchanged
// outer delimiters, and reject any edit that could terminate the fence.
function withinCodeBody(tree: Tree, first: Line, last: Line, next: string): boolean {
  if (last.to > tree.length) return false;
  let node = tree.cursor(IterMode.IgnoreMounts).moveTo(first.to, -1).node;
  while (node.parent && node.name !== 'FencedCode' && node.name !== 'CodeBlock') node = node.parent;
  if (node.name !== 'FencedCode' && node.name !== 'CodeBlock') return false;
  if (node.parent?.name !== 'Document' || node.name === 'CodeBlock') {
    // A quote/list prefix or leading indentation is part of the enclosing
    // block. Only an edit inside one unchanged physical row is safe here.
    const old = linePrefix(first.text);
    if (first.number !== last.number || next.includes('\n') || old === undefined || old !== linePrefix(next)) return false;
    if (node.name === 'CodeBlock') return last.to <= node.to;
  }
  return !/^[ \t>]*(?:`{3,}|~{3,})[ \t]*$/m.test(next)
    && node.firstChild?.name === 'CodeMark' && node.firstChild.to < first.from
    && node.lastChild?.name === 'CodeMark' && node.lastChild.from > last.to;
}

const blockDelimiter = /`{3}|~{3}|<!|-->|<\/?(?:pre|script|style|textarea)\b|<\?|\?>|\]\]>/i;
// Do not retire a document's references on every keystroke in an HTML
// comment, diagram label or inline code sample. Retain tag names, numbered
// list markers, punctuation and whitespace, including real closing markers.
function blockShape(text: string): string {
  return text.replace(/<[/!?]?\[?[\p{L}\p{N}\p{M}]+|[0-9]+[.)]|[\p{L}\p{N}\p{M}]+/gu,
    part => part.startsWith('<') || /[.)]$/.test(part) ? part : 'x');
}

// A word can change the meaning of a marker without changing its spelling
// (e.g. editing an HTML code tag, or breaking a link destination). Use the
// same inline grammar as the cell, and compare only actual reference order.
function sameFootnoteContext(before: string, after: string, context: ReadingChangeContext): boolean {
  const present = (text: string) => /\[\^|\^\[/.test(text);
  if (!present(before) && !present(after)) return true;
  if (/\n|\^\[/.test(before) || /\n|\^\[/.test(after)) return false;
  if (!context.cellsOnly) {
    // A block-level definition or a change of enclosing block needs the
    // complete document. A plain text edit can retain its existing numbers.
    const prefix = (text: string) => prosePrefix(text.replace(/\[\^[^\]]+\]/g, 'x'));
    const previous = prefix(before);
    if (previous === undefined || previous !== prefix(after) || before.includes(']:') || after.includes(']:')) return false;
  }
  const markers = (text: string) => {
    if (!present(text)) return '';
    const ends = parseTableInlineSyntax(text, 0, context.latexDelimiters).footnoteEnds;
    return ends ? Array.from(ends, ([from, to]) => text.slice(from, to)).join('\n') : '';
  };
  const cells = (text: string) => context.cellsOnly ? splitMarkdownTableRow(text) : [text];
  const left = cells(before), right = cells(after);
  return left.length === right.length && left.every((text, col) =>
    text === right[col] || markers(text) === markers(right[col]));
}

// Editing only the words of a footnote definition doesn't change a label
// or number. New inline syntax or additional markers require a fresh parse.
const plainFootnoteBody = /^( {0,3}\[\^[\p{L}\p{N}_.-]+\]:[ \t]+)[\p{L}\p{N}][\p{L}\p{N}\p{M}，。！？；、…,.?! \t]*$/u;

/** Mapped controls in the current band also have to retire when their
 * definition or numbering changes. Inspect only the edited lines, including
 * a possible destination on the line after a reference label. */
export function changedReadingReferences(
  before: Text, after: Text, changes: ChangeDesc, context: ReadingChangeContext = {}
) {
  let remaining = 4_096, links = false, notes = false;
  const lines = (doc: Text, first: Line, last: Line) =>
    first.number === last.number ? first.text : doc.sliceString(first.from, last.to);
  changes.iterChangedRanges((from, to, nextFrom, nextTo) => {
    if (links && notes) return;
    // Paste and history can replace a group of definitions while changing
    // just one destination. Leave the identical definitions on either side
    // out of the invalidation, including their existing footnote numbers.
    if (from < to && nextFrom < nextTo) {
      if (to - from + nextTo - nextFrom > remaining) { links = !context.cellsOnly; notes = true; return; }
      const old = before.sliceString(from, to), current = after.sliceString(nextFrom, nextTo);
      if (old === current) { remaining -= old.length + current.length; return; }
      let left = 0, right = 0;
      const shared = Math.min(old.length, current.length);
      while (left < shared && old[left] === current[left]) left++;
      const maxRight = shared - left;
      while (right < maxRight && old[old.length - 1 - right] === current[current.length - 1 - right]) right++;
      from += left; nextFrom += left; to -= right; nextTo -= right;
      remaining -= (left + right) * 2;
    }
    const first = before.lineAt(from), last = before.lineAt(to);
    const nextFirst = after.lineAt(nextFrom), nextLast = after.lineAt(nextTo);
    remaining -= last.to - first.from + nextLast.to - nextFirst.from + 2;
    if (remaining < 0) { links = !context.cellsOnly; notes = true; return; }
    if (first.number === last.number && nextFirst.number === nextLast.number && first.text.includes('[^')) {
      const marker = plainFootnoteBody.exec(first.text)?.[1];
      if (marker && marker === plainFootnoteBody.exec(nextFirst.text)?.[1]) return;
    }
    const old = lines(before, first, last), next = lines(after, nextFirst, nextLast);
    // Only consult existing syntax when an edit could affect other blocks.
    const block = !context.cellsOnly && ((blockDelimiter.test(old) || blockDelimiter.test(next))
      && blockShape(old) !== blockShape(next)
      || !!context.beforeTree && changesFenceContainer(context.beforeTree, first, last, next));
    const mayChangeLinks = !links && !context.cellsOnly && (block || old.includes(']:') || next.includes(']:')
      || touchesReferenceBoundary(before, first.number, last.number)
      || touchesReferenceBoundary(after, nextFirst.number, nextLast.number));
    const mayChangeNotes = !notes && (block || !sameFootnoteContext(old, next, context));
    if (!mayChangeLinks && !mayChangeNotes) return;
    if (!context.cellsOnly && context.beforeTree && withinCodeBody(context.beforeTree(), first, last, next)) return;
    links ||= mayChangeLinks;
    notes ||= mayChangeNotes;
  });
  return links || notes ? { links, notes } : undefined;
}

/** References can resolve forwards or backwards, and footnote numbers depend
 * on other uses. Check edits on both sides of an untouched reading window.
 * This proof never marks the edited document's own syntax as complete. */
export function hasOnlyLocalReadingChanges(
  before: Text, after: Text, tree: Tree, changes: ChangeDesc, context: ReadingChangeContext = {}
): boolean {
  let safe = true, remaining = 4_096;
  changes.iterChangedRanges((from, to, nextFrom, nextTo) => {
    if (!safe) return;
    const first = before.lineAt(from), last = before.lineAt(to);
    const nextFirst = after.lineAt(nextFrom), nextLast = after.lineAt(nextTo);
    remaining -= Math.max(last.to - first.from, nextLast.to - nextFirst.from) + 1;
    if (remaining < 0) { safe = false; return; }
    if (to - from === nextTo - nextFrom && before.sliceString(from, to) === after.sliceString(nextFrom, nextTo)) return;
    if (context.cellsOnly) {
      // The table owner proves the cell boundaries, but an inline footnote
      // introduced or removed here can renumber a different reading window.
      safe = sameFootnoteContext(before.sliceString(first.from, last.to), after.sliceString(nextFirst.from, nextLast.to), context);
      return;
    }
    const updated = after.sliceString(nextFirst.from, nextLast.to);
    if (changesFenceContainer(() => tree, first, last, updated)) { safe = false; return; }
    const previous = proseBoundaries(before, first.number, last.number, tree);
    if (!previous && withinCodeBody(tree, first, last, updated)) return;
    const next = previous && proseBoundaries(after, nextFirst.number, nextLast.number);
    safe = !!previous && !!next && previous.length === next.length
      && previous.every((value, index) => value === next[index]);
  });
  return safe;
}
