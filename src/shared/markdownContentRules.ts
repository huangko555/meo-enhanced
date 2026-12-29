/** Project Markdown semantics, independent of parser tokens and presentation. */

/** Preserve U+3000 as text while retaining the parser's other trim rules. */
export function trimMarkdownParagraph(text: string, from = 0, to = text.length): string {
  while (from < to && /[^\S\u3000]/.test(text[from]!)) from++;
  while (to > from && /[^\S\u3000]/.test(text[to - 1]!)) to--;
  return text.slice(from, to);
}

export function markdownOrderedListMarker(text: string) {
  const match = /^(\d{1,9})[.)](?:[ \t]+(.*)|$)/.exec(text);
  return match ? { number: Number(match[1]), hasContent: /[^ \t]/.test(match[2] ?? '') } : null;
}

export function orderedListInterruptsParagraph(text: string, containerEnded: boolean): boolean {
  const marker = markdownOrderedListMarker(text);
  return Boolean(marker && (containerEnded || marker.number === 1 && marker.hasContent));
}

/** After a cell break, only text indented past the marker belongs to that item. */
export function continuesTableCellListItem(lineIndent: number, markerIndent: number): boolean {
  return lineIndent > markerIndent;
}

export { isMarkdownTableDelimiter, canRepairMarkdownTableDelimiter } from '../foundation/markdownTableRow';

/** Compare already-consumed container prefixes, leaving ordinary lazy prose
 * intact. Quote spacing may vary; list indentation still has to be present. */
export function markdownContainerHasEnded(first: string, next: string, quotes: number, lists: number): boolean {
  const initial = first.split('>'), current = next.split('>');
  if (current.length - 1 < quotes) return true;
  if (!lists) return false;
  const explicitLists = (first.match(/(?:[-+*]|\d{1,9}[.)])[ \t]+/g) ?? []).length;
  const columns = (text: string) => [...text].reduce((column, char) => char === '\t' ? column + 4 - column % 4 : column + 1, 0);
  return initial.some((segment, index) => {
    // The first space/tab after > belongs to the quote marker.
    const body = index ? segment.replace(/^[ \t]/, '') : segment;
    const following = index ? (current[index] ?? '').replace(/^[ \t]/, '') : current[index] ?? '';
    const needsIndent = explicitLists < lists || /(?:[-+*]|\d{1,9}[.)])[ \t]+/.test(body);
    return needsIndent && columns(following) < columns(body);
  });
}
