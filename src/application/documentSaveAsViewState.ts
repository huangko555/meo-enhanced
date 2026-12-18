import type { TableLayoutState } from '../foundation/tableLayouts';
import { normalizeDocumentText } from '../foundation/documentText';
import type { DocumentViewState } from '../foundation/documentViewState';

/** One-shot handoff while native Save As replaces an editor, before its command returns. */
export function createDocumentSaveAsViewStateHandoff() {
  type Handoff = DocumentViewState & { tableLayoutState?: TableLayoutState };
  const pending = new Map<string, { text: string; state: Handoff }>();
  return {
    stage(documentKey: string, text: string, state: Handoff): () => void {
      const entry = { text: normalizeDocumentText(text), state };
      pending.set(documentKey, entry);
      return () => { if (pending.get(documentKey) === entry) pending.delete(documentKey); };
    },
    take(documentKey: string, text: string | (() => string)): Handoff | null {
      const entry = pending.get(documentKey);
      if (!entry || entry.text !== normalizeDocumentText(typeof text === 'string' ? text : text())) return null;
      pending.delete(documentKey);
      return entry.state;
    }
  };
}
