import { maxRememberedFolds } from '../../../src/foundation/headingFoldMemory';

/** Body lines are (last, end]. Keep child choices even while their parent is closed. */
export type Chapter = { line: number; level: number; last: number; end: number; key?: string };
export type ChapterBlock = { line: number; last: number; level: number; title?: string };
export type FoldUpdate = {
  readonly folds: readonly Chapter[];
  readonly touched: 'all' | readonly number[];
  // Only a direct toggle owns positioning. Navigation and restoration bring their own target.
  readonly anchor?: 'heading' | 'caret';
};

// Derive a fixed-size path from each heading and its parent, independent of
// source offsets. Occurrence numbers are unsafe when siblings are reordered.
function pathKey(parent: string, level: number, title: string) {
  const path = parent + level + ':' + title.trim().replace(/\s+/g, ' ');
  let a = 0x811c9dc5, b = 0x9e3779b9;
  for (let i = 0; i < path.length; i++) {
    a = Math.imul(a ^ path.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ path.charCodeAt(i), 0x5bd1e995);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

export function collectChapters(blocks: Iterable<ChapterBlock>): Chapter[] {
  const result: Chapter[] = [], stack: Chapter[] = [];
  const seen = new Set<string>(), ambiguous = new Set<string>();
  let last = 0;
  for (const block of blocks) {
    if (block.level) {
      while (stack.length && stack[stack.length - 1]!.level >= block.level) stack.pop()!.end = last;
      const { line, level, last: titleEnd, title } = block;
      const parent = stack.at(-1);
      const key = title?.trim() && (!parent || parent.key) ? pathKey(parent?.key ?? '', level, title) : undefined;
      if (key) {
        if (seen.has(key)) ambiguous.add(key);
        seen.add(key);
      }
      const chapter = { line, level, last: titleEnd, end: titleEnd, key };
      result.push(chapter);
      stack.push(chapter);
    }
    last = block.last;
  }
  for (const chapter of stack) chapter.end = last;
  // Include empty headings in ambiguity checks, and invalidate descendants
  // of both the first and subsequent copies of a repeated parent.
  if (ambiguous.size) {
    let skipBelow = Infinity;
    for (const item of result) {
      if (item.level <= skipBelow) skipBelow = Infinity;
      if (item.key && ambiguous.has(item.key)) skipBelow = Math.min(skipBelow, item.level);
      if (skipBelow !== Infinity) item.key = undefined;
    }
  }
  return result.filter(item => item.end > item.last);
}

export function visibleFolds(folds: readonly Chapter[]): Chapter[] {
  const result: Chapter[] = [];
  let end = 0;
  for (const item of folds) if (item.line > end) { result.push(item); end = item.end; }
  return result;
}

/** Binary search the disjoint visible ranges. */
export function coveringFold(visible: readonly Chapter[], line: number, includeTitle = false): Chapter | undefined {
  let low = 0, high = visible.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    const item = visible[mid]!;
    if (includeTitle ? item.line <= line : item.last < line) low = mid + 1;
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

/** Live ranges belong to the panel. The Host remembers only unambiguous paths. */
export class HeadingFolds {
  private listeners = new Set<(update: FoldUpdate, origin?: object) => void>();
  private snapshot: readonly Chapter[] = [];
  private pending?: Set<string>;
  private remember?: (keys: string[]) => void;
  private lastKeys: readonly string[] = [];
  private queued = false;
  start(keys: readonly string[], remember: (keys: string[]) => void) {
    this.lastKeys = keys;
    this.pending = keys.length ? new Set(keys) : undefined;
    this.remember = remember;
  }
  get restoring() { return !!this.pending; }
  cancelRestore() { this.pending = undefined; }
  restore(chapters: readonly Chapter[], allow: (item: Chapter) => boolean = () => true) {
    const pending = this.pending;
    if (!pending) return;
    this.publish(chapters.filter(item => item.key && pending.has(item.key) && allow(item)), 'all');
  }
  private flush = () => {
    this.queued = false;
    const keys: string[] = [];
    for (const item of this.snapshot) {
      if (item.key) keys.push(item.key);
      if (keys.length === maxRememberedFolds) break;
    }
    if (keys.length === this.lastKeys.length && keys.every((key, index) => key === this.lastKeys[index])) return;
    this.lastKeys = keys;
    this.remember?.(keys);
  };
  get folds() { return this.snapshot; }
  subscribe(listener: (update: FoldUpdate, origin?: object) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  publish(folds: readonly Chapter[], touched: FoldUpdate['touched'], origin?: object, anchor?: FoldUpdate['anchor']) {
    this.cancelRestore();
    this.snapshot = folds;
    if (this.remember && !this.queued) {
      this.queued = true;
      queueMicrotask(this.flush);
    }
    for (const notify of this.listeners) notify({ folds, touched, anchor }, origin);
  }
  toggle(item: Chapter, anchor: FoldUpdate['anchor'] = 'heading') {
    const rest = this.folds.filter(other => other.line !== item.line);
    if (rest.length === this.folds.length) {
      rest.push(item);
      rest.sort((a, b) => a.line - b.line);
    }
    this.publish(rest, [item.line], undefined, anchor);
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
