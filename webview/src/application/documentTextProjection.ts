// Full strings are disposable projections of persistent CodeMirror Text. Do not
// store one on every historical snapshot: undo can retain many old revisions.
type ImmutableText = Readonly<{ toString(): string }>;
const projections = new Map<ImmutableText, string>();
const maximumBytes = 8 * 1024 * 1024;
let retainedBytes = 0;
// Keep the single oversized exception only while a consumer still owns its
// snapshot. The parser can otherwise pin the entire opening tree after edits.
let oversized: WeakMap<ImmutableText, string> | undefined;

/** Optional lookahead must not flatten a prefix or evict the current document. */
export function cachedDocumentTextProjection(snapshot: ImmutableText): string | undefined {
  return oversized?.get(snapshot) ?? projections.get(snapshot);
}

/** All consumers of one immutable revision share its flattening, within a byte budget. */
export function readDocumentTextProjection(snapshot: ImmutableText): string {
  const large = oversized?.get(snapshot);
  if (large !== undefined) return large;
  const cached = projections.get(snapshot);
  if (cached !== undefined) {
    projections.delete(snapshot); projections.set(snapshot, cached);
    return cached;
  }
  const text = snapshot.toString();
  rememberDocumentTextProjection(snapshot, text);
  return text;
}

/** The producer has just constructed this exact immutable text from the string. */
export function rememberDocumentTextProjection(snapshot: ImmutableText, text: string): void {
  if (text.length * 2 > maximumBytes) {
    projections.clear();
    retainedBytes = 0;
    oversized = new WeakMap([[snapshot, text]]);
    return;
  }
  oversized = undefined;
  const previous = projections.get(snapshot);
  if (previous !== undefined) { retainedBytes -= previous.length * 2; projections.delete(snapshot); }
  projections.set(snapshot, text); retainedBytes += text.length * 2;
  while (retainedBytes > maximumBytes) {
    const oldest = projections.keys().next().value!;
    retainedBytes -= projections.get(oldest)!.length * 2; projections.delete(oldest);
  }
}
