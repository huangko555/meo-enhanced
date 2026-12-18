export type TableColumnWidthMeasurements = {
  readonly widths: readonly number[];
  readonly typical: readonly number[];
};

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
