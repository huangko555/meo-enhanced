/** Body lines are (last, end]. Keep child choices even while their parent is closed. */
export type Chapter = { line: number; level: number; last: number; end: number };
export type ChapterBlock = { line: number; last: number; level: number };
export type FoldUpdate = { readonly folds: readonly Chapter[]; readonly touched: 'all' | readonly number[] };

export function collectChapters(blocks: Iterable<ChapterBlock>): Chapter[] {
  const result: Chapter[] = [], stack: Chapter[] = [];
  let last = 0;
  for (const block of blocks) {
    if (block.level) {
      while (stack.length && stack[stack.length - 1]!.level >= block.level) stack.pop()!.end = last;
      const chapter = { ...block, end: block.last };
      result.push(chapter);
      stack.push(chapter);
    }
    last = block.last;
  }
  for (const chapter of stack) chapter.end = last;
  return result.filter(item => item.end > item.last);
}

export function visibleFolds(folds: readonly Chapter[]): Chapter[] {
  const result: Chapter[] = [];
  let end = 0;
  for (const item of folds) if (item.line > end) { result.push(item); end = item.end; }
  return result;
}

/** Binary search the disjoint visible ranges. */
export function coveringFold(visible: readonly Chapter[], line: number): Chapter | undefined {
  let low = 0, high = visible.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (visible[mid]!.last < line) low = mid + 1;
    else high = mid;
  }
  const item = visible[low - 1];
  return item && line <= item.end ? item : undefined;
}

export function currentChapter(chapters: readonly Chapter[], line: number) {
  for (let i = chapters.length - 1; i >= 0; --i) {
    const chapter = chapters[i]!;
    if (chapter.line <= line && chapter.end >= line) return chapter;
  }
  return undefined;
}

/** One instance per open panel. No serialized state or document changes. */
export class HeadingFolds {
  private listeners = new Set<(update: FoldUpdate, origin?: object) => void>();
  private snapshot: readonly Chapter[] = [];
  get folds() { return this.snapshot; }
  subscribe(listener: (update: FoldUpdate, origin?: object) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  publish(folds: readonly Chapter[], touched: FoldUpdate['touched'], origin?: object) {
    this.snapshot = folds;
    for (const notify of this.listeners) notify({ folds, touched }, origin);
  }
  toggle(item: Chapter) {
    const rest = this.folds.filter(other => other.line !== item.line);
    if (rest.length === this.folds.length) {
      rest.push(item);
      rest.sort((a, b) => a.line - b.line);
    }
    this.publish(rest, [item.line]);
  }
  setLevel(chapters: readonly Chapter[], level: number) {
    this.publish(chapters.filter(item => item.level >= level), 'all');
  }
  reveal(line: number) {
    const touched: number[] = [];
    for (const item of this.folds) if (line > item.last && line <= item.end) touched.push(item.line);
    if (touched.length) this.publish(this.folds.filter(item => !touched.includes(item.line)), touched);
  }
}
