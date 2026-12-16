import type { ChangeDesc, Transaction } from '@codemirror/state';
import { cachedDocumentTextProjection, readDocumentTextProjection } from '../application/documentTextProjection';

// Only scan a whole revision when its size is bounded by the number of
// edits. Sparse changes, including a single large paste, stay incremental.
export function isDenseEdit(changes: ChangeDesc): boolean {
  let count = 0;
  changes.iterChangedRanges(() => { count++; });
  return count >= 2048 && changes.newLength <= 64 * count;
}

type Facts = { conflictStart: boolean; orderedMarker: boolean; possibleCode: boolean };
const facts = new WeakMap<Transaction, Facts | null>();

/** Negative checks only. A possible marker always goes through the normal
 * parser. Keep neither full strings nor per-change ranges on history entries. */
export function denseEditFacts(transaction: Transaction): Facts | null {
  const cached = facts.get(transaction);
  if (cached !== undefined) return cached;
  const { changes } = transaction;
  if (!isDenseEdit(changes)) {
    facts.set(transaction, null);
    return null;
  }
  const hasCode = (text: string) => text.includes('```') || text.includes('~~~') || text.includes('    ') || text.includes('\t');
  // Dense changes already send the full new revision to the syntax worker.
  // Share that projection with search instead of iterating every line first.
  const previous = transaction.startState.doc;
  const before = cachedDocumentTextProjection(previous);
  const text = readDocumentTextProjection(transaction.newDoc);
  const conflictStart = text.startsWith('<<<<<<<') || text.includes('\n<<<<<<<');
  // Keep indentation and quote prefixes on one line even across long runs
  // of blank lines. A year at the end of prose cannot start an ordered list.
  const orderedMarker = /(?:^|\n)(?:[^\S\n]|>)*\d+[.)]/.test(text);
  let possibleCode = hasCode(text);
  // Pending highlighting and line projection can still use the old tree.
  // Do not scan an arbitrarily large deleted document to rule out code.
  possibleCode ||= changes.length > 2 * changes.newLength;
  if (!possibleCode) {
    if (before !== undefined) possibleCode = hasCode(before);
    else for (const line of previous.iterLines()) {
      if (hasCode(line)) { possibleCode = true; break; }
    }
  }
  const result = { conflictStart, orderedMarker, possibleCode };
  facts.set(transaction, result);
  return result;
}
