import type { DocumentReference } from './documentReferences';

export function relativeReference(ref: DocumentReference) {
  if (ref.syntax !== 'markdown') return false;
  try {
    const name = decodeURIComponent(ref.target.split(/[?#]/, 1)[0]);
    return !!name && !/^(?:[\\/~]|[a-z][\w+.-]*:)|[\0\r\n]/i.test(name);
  } catch { return false; }
}

type Resolution = { path: string } | { skip: 'missing' | 'unverified' | 'definition' | 'limit' };
export type PasteLinkRow = { original: string; resolution: Resolution };

/** Count occurrences, but resolve and preview each distinct path only once. */
export async function planPasteLinks(text: string, refs: readonly DocumentReference[], allowDefinitions: boolean,
  budget: number, resolve: (ref: DocumentReference) => Promise<Resolution>, signal?: AbortSignal) {
  const results = new Map<string, Resolution>();
  const rows: PasteLinkRow[] = [], parts: string[] = [];
  let cursor = 0, changed = 0, skipped = 0, unchanged = 0, length = text.length;
  let definitionsSkipped = false, limited = false;
  for (const ref of refs) {
    if (signal?.aborted) return null;
    if (ref.definition && !allowDefinitions) {
      if (!definitionsSkipped) rows.push({ original: ref.target, resolution: { skip: 'definition' } });
      definitionsSkipped = true;
      skipped++;
      continue;
    }
    const key = Number(ref.image) + ':' + ref.target;
    let resolution = results.get(key);
    if (!resolution) {
      if (results.size >= 300) {
        if (!limited) rows.push({ original: ref.target, resolution: { skip: 'limit' } });
        limited = true;
        skipped++;
        continue;
      }
      resolution = await resolve(ref);
      if (signal?.aborted) return null;
      results.set(key, resolution);
      rows.push({ original: ref.target, resolution });
    }
    if ('skip' in resolution) { skipped++; continue; }
    if (!resolution.path) { unchanged++; continue; }
    const pathLength = text.slice(ref.from, ref.to).split(/[?#]/, 1)[0].length;
    length += resolution.path.length - pathLength;
    if (length > budget) return 'overflow';
    parts.push(text.slice(cursor, ref.from), resolution.path);
    cursor = ref.from + pathLength;
    changed++;
  }
  parts.push(text.slice(cursor));
  return { text: parts.join(''), changed, skipped, unchanged, rows };
}
