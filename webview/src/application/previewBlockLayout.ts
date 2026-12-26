import type { PreviewDocumentBlock } from '../../../src/foundation/previewDocument';

const unscaled = { toDOM: (offset: number) => offset, fromDOM: (offset: number) => offset };

// Window preparation, initial DOM projection and the active viewport use the
// same immutable manifest. Share estimates until a viewport measures real DOM.
const estimates = new WeakMap<readonly PreviewDocumentBlock[], {
  columns: number; lineHeight: number; heights: Float64Array; sums: Float64Array;
}>();

/** Logical block heights remain available after their DOM and resources are released. */
export function createPreviewBlockLayout(blocks: readonly PreviewDocumentBlock[], options: {
  width: number; fontSize: number; lineHeight: number;
}) {
  const columns = Math.max(16, options.width / (options.fontSize * 0.55));
  const saved = estimates.get(blocks);
  const reusable = saved?.columns === columns && saved.lineHeight === options.lineHeight;
  let heights = reusable ? saved.heights : new Float64Array(blocks.length);
  let sums = reusable ? saved.sums : new Float64Array(blocks.length + 1);
  let shared = reusable;
  let hidden: Uint8Array | undefined;
  let lastVisible = blocks.length - 1;
  const add = (index: number, delta: number) => {
    for (let cursor = index + 1; cursor < sums.length; cursor += cursor & -cursor) sums[cursor]! += delta;
  };
  const top = (index: number): number => {
    let value = 0;
    for (let cursor = Math.max(0, Math.min(blocks.length, index)); cursor > 0; cursor -= cursor & -cursor) value += sums[cursor]!;
    return value;
  };
  if (!reusable) for (const block of blocks) {
    const lines = Math.max(1, block.sourceEndLine - block.sourceLine + 1);
    const visualLines = Math.max(1, Math.ceil(block.sourceCharacters / columns));
    const height = block.kind === 'code_band' ? Math.max(lines, visualLines) * options.lineHeight
      : /^(?:fence|code_block)$/.test(block.kind) ? lines * options.lineHeight + 32
      : block.kind === 'heading_open' ? options.lineHeight * 1.7 + 24
      : /(?:table|list|blockquote|html|footnotes|frontmatter)/.test(block.kind)
        ? Math.max(lines, visualLines) * options.lineHeight + 16 : visualLines * options.lineHeight + 16;
    heights[block.index] = height;
    // Build the Fenwick tree bottom up. Each completed interval contributes
    // to its parent once. Later point measurements still use logarithmic add.
    const cursor = block.index + 1, parent = cursor + (cursor & -cursor);
    sums[cursor]! += height;
    if (parent < sums.length) sums[parent]! += sums[cursor]!;
  }
  if (!reusable && blocks.length >= 4096) {
    estimates.set(blocks, { columns, lineHeight: options.lineHeight, heights, sums });
    shared = true;
  }
  const at = (offset: number): number => {
    if (!blocks.length) return 0;
    let index = 0, sum = 0;
    let step = 1;
    while (step * 2 <= blocks.length) step *= 2;
    for (; step > 0; step >>>= 1) {
      const next = index + step;
      if (next <= blocks.length && sum + sums[next]! <= offset) { sum += sums[next]!; index = next; }
    }
    return Math.max(0, Math.min(lastVisible, index));
  };
  const measurementDelta = (index: number, height: number) => {
    if (index < 0 || index >= blocks.length || hidden?.[index] || !Number.isFinite(height) || height < 0) return 0;
    const delta = Math.max(1, height) - heights[index]!;
    return Math.abs(delta) < 0.5 ? 0 : delta;
  };
  return {
    top,
    at,
    setHidden(next: Uint8Array | undefined) {
      if (!next && !hidden) return;
      hidden = next;
      // Keep measured heights for reopening. Build a private prefix index once
      // for the whole action, without modifying estimates shared by other views.
      sums = new Float64Array(blocks.length + 1);
      lastVisible = 0;
      for (let i = 0; i < blocks.length; i++) {
        const cursor = i + 1, parent = cursor + (cursor & -cursor);
        if (!hidden?.[i]) { sums[cursor]! += heights[i]!; lastVisible = i; }
        if (parent < sums.length) sums[parent]! += sums[cursor]!;
      }
    },
    height: (index: number) => heights[index] ?? 0,
    total: () => top(blocks.length),
    /** Only omitted ranges can shrink. Mounted rows (including disjoint selection
     * and navigation targets) must advance by one CSS pixel per logical pixel. */
    project(sortedMounted: readonly number[], limit: number) {
      const total = top(blocks.length);
      if (total <= limit) return unscaled;
      const spans: { start: number; end: number; domStart: number }[] = [];
      let mounted = 0;
      for (let i = 0; i < sortedMounted.length; i++) {
        const start = top(sortedMounted[i]!);
        while (i + 1 < sortedMounted.length && sortedMounted[i + 1] === sortedMounted[i]! + 1) i++;
        const end = top(sortedMounted[i]! + 1);
        spans.push({ start, end, domStart: 0 });
        mounted += end - start;
      }
      if (mounted >= total) return unscaled;
      const scale = Math.min(1, Math.max(1, limit - mounted) / (total - mounted));
      let preceding = 0;
      for (const span of spans) {
        span.domStart = preceding + (span.start - preceding) * scale;
        preceding += span.end - span.start;
      }
      const map = (offset: number, inverse: boolean) => {
        let fixed = 0;
        for (const span of spans) {
          const start = inverse ? span.domStart : span.start;
          if (offset <= start) break;
          fixed += Math.min(offset - start, span.end - span.start);
        }
        return fixed + (offset - fixed) * (inverse ? 1 / scale : scale);
      };
      return { toDOM: (offset: number) => map(offset, false), fromDOM: (offset: number) => map(offset, true) };
    },
    needsMeasurement: (index: number, height: number) => measurementDelta(index, height) !== 0,
    measure(index: number, height: number) {
      const delta = measurementDelta(index, height);
      if (!delta) return false;
      if (shared) {
        heights = heights.slice();
        sums = sums.slice();
        shared = false;
      }
      heights[index] = Math.max(1, height);
      add(index, delta);
      return true;
    },
    window(offset: number, height: number) {
      const visibleFrom = at(offset);
      const visibleTo = Math.min(blocks.length, at(offset + height) + 1);
      const from = Math.max(at(Math.max(0, offset - height)), visibleFrom - 16);
      let to = Math.max(visibleTo, Math.min(blocks.length, at(offset + height * 2) + 1, from + 64));
      // A tall source fence can fill the entire overscan band before its
      // diagram is ready. Keep the following paragraph as a real layout
      // boundary across that replacement, within the same prefetch budget.
      if (to < from + 64 && blocks[to - 1]?.kind === 'fence' && heights[to - 1]! >= height
        && blocks[to]?.kind === 'paragraph_open' && heights[to]! <= height && !hidden?.[to]) to++;
      return { from, to };
    }
  };
}
