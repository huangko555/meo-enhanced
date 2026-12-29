/** Default flowcharts use the pinned DOM renderer and off-thread ELK layout.
 * Directives may select a different engine and must keep the normal lazy path. */
export function isDefaultFlowchart(source: string): boolean {
  return source.length <= 32_768 && /^\s*(?:flowchart|graph)\b/i.test(source) && !/%%\{/.test(source);
}

const openingFenceLimit = 2048;

function openingFlowchart(text: string) {
  const opening = /^ {0,3}(`{3,}|~{3,})[ \t]*mermaid[ \t]*\r?\n([\s\S]*?)^ {0,3}\1[ \t]*\r?$/im.exec(text.slice(0, openingFenceLimit));
  if (!opening || !isDefaultFlowchart(opening[2]!)) return;
  const end = opening.index + opening[0].length;
  if (end < text.length && text[end] !== '\n' && text[end] !== '\r') return;
  return opening;
}

/** Bound speculative Markdown parsing to the leading fence. The parser
 * still verifies its actual code marks and language before rendering. */
export function leadingFlowchartFence(text: string): string | undefined {
  const opening = openingFlowchart(text);
  return opening?.index === 0 ? opening[0] : undefined;
}

/** A bounded resource hint only. Never forward or render diagram source here. */
export function hasOpeningFlowchart(text: string, nearTop = false): boolean {
  // Fetch the ELK script while Live is opening, before the idle reading pass
  // asks for it. Only the download hint may look past the opening viewport.
  // Inspect one short fence even when the prefix contains many examples.
  if (!nearTop) {
    const start = text.slice(0, 8192).search(/^ {0,3}(?:`{3,}|~{3,})[ \t]*mermaid[ \t]*\r?$/im);
    if (start < 0) return false;
    // A short prefix can still span many screenfuls of short lines.
    let lines = 0;
    for (let i = 0; i < start; i++) {
      if (text[i] === '\n' && ++lines >= 512) return false;
    }
    // Include one lookahead character to reject a truncated closing marker.
    return !!openingFlowchart(text.slice(start, start + openingFenceLimit + 1));
  }
  const opening = openingFlowchart(text);
  if (!opening) return false;
  if (opening.index === 0) return true;
  // A small title or table can precede a visible diagram. Never start a
  // worker for an example inside another fence, HTML or a distant section.
  if (opening.index > 384) return false;
  const prefix = text.slice(0, opening.index).split(/\r?\n/);
  return prefix.length <= 9 && prefix.every(line => /^(?:\s*|#{1,6}[ \t]+[^<]*|\|[^<]*\|[ \t]*)$/.test(line));
}
