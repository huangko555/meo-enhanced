export type TableColumnWidthMeasurements = {
  readonly widths: readonly number[];
  readonly typical: readonly number[];
  readonly dominant?: number;
};

/** Sample the same body rows in a rendered table, a virtual table and an export.
 * Callers with a streaming source can feed just the requested rows as they pass. */
export function createTableTextSample(columns: number, bodyRows: number, measureTypical = false) {
  const collectText = (columns === 3 || columns === 4) && bodyRows >= 2;
  const count = collectText || measureTypical ? Math.min(24, bodyRows) : 0;
  const rows: number[] = [];
  if (!collectText || count === bodyRows) {
    for (let i = 0; i < count; i++) rows.push(Math.round(i * (bodyRows - 1) / Math.max(1, count - 1)));
  } else {
    // Sample adjacent pairs so alternating rows always get equal representation.
    // Vary the offset within each band to avoid locking onto longer cycles.
    const pairs = count / 2;
    for (let i = 0; i < pairs; i++) {
      const start = Math.floor(i * bodyRows / pairs);
      const end = Math.floor((i + 1) * bodyRows / pairs);
      const offset = (i * 0.61803398875) % 1; // golden ratio step, deterministic across renders
      const first = i === pairs - 1 ? bodyRows - 2 : start + Math.floor(offset * (end - start - 1));
      rows.push(first, first + 1);
    }
  }
  const wins = [0, 0, 0, 0];
  let cursor = 0;
  return {
    rows, collectText,
    get nextRow() { return rows[cursor]; },
    add(cells: readonly string[], toText?: (source: string) => string) {
      cursor++;
      let first = 0, second = 0, winner = -1;
      for (let i = 0; i < columns; i++) {
        let length = 0;
        // Integer units avoid rounding at the 2:1 boundary. Cap the work on
        // pasted blobs without scanning the entire string.
        const cell = cells[i] ?? '';
        let raw = cell.slice(0, 2048);
        // Complete a clipped Markdown destination so a long image URL or
        // embedded image cannot be mistaken for visible prose.
        if (toText && raw.length < cell.length && raw.lastIndexOf('](') > raw.lastIndexOf(')')) raw += ')';
        const text = toText ? toText(raw) : raw;
        for (const char of text.trim().replace(/\s+/g, ' ')) {
          length += char.charCodeAt(0) > 255 ? 20 : 11;
        }
        if (length > first) { second = first; first = length; winner = i; }
        else second = Math.max(second, length);
      }
      if (first >= 40 * 20 && first >= 2 * second) wins[winner]++;
    },
    get dominant() {
      if (!collectText || cursor !== count) return undefined;
      const winner = wins.findIndex(value => value * 4 >= count * 3);
      return winner < 0 ? undefined : winner;
    }
  };
}

/** Text used by column measurements when no rendered cell is available. */
export function tableCellText(source: string): string {
  return stripTableWidthHtml(source
    .replace(/(^|[^\\])<br\s*\/?>/gi, '$1\n')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(?:\*\*|__|~~|==|`)/g, '')).trim();
}

/** Remove tags while retaining the visible label of a Markdown autolink. */
export function stripTableWidthHtml(text: string): string {
  return text.replace(/<([^<>]+)>/g, (_, body: string) => (
    /^(?:[a-z][a-z0-9+.-]+:[^\s<>]+|[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+)$/i.test(body) ? body : ''
  ));
}

/** Distinguish one unusually wide cell from a column that is routinely wide. */
export function createTableColumnWidthSamples() {
  let count = 0;
  let widest = 0;
  let secondWidest = 0;
  let total = 0;
  return {
    add(width: number) {
      if (width <= 0) return;
      count++;
      total += width;
      if (width >= widest) {
        secondWidest = widest;
        widest = width;
      } else {
        secondWidest = Math.max(secondWidest, width);
      }
    },
    get count() { return count; },
    get widest() { return widest; },
    get typical() {
      if (count < 4) return widest;
      if (widest > secondWidest * 2) return secondWidest;
      // Compare sustained wrapping demand, not just the single widest pair.
      // A square-root weight approximates the drop in line count per extra pixel.
      // Keep short labels at their natural width and bound the discount.
      if (widest <= 360) return widest;
      return Math.max(widest * 0.55, Math.sqrt(widest * (total / count)));
    }
  };
}
