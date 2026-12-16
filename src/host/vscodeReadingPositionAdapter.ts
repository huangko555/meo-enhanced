import * as vscode from 'vscode';
import { isHeadingFoldSnapshot } from '../foundation/headingFoldMemory';
import {
  createReadingPositionMemory,
  type ReadingPositionPort
} from '../application/readingPositionMemory';

export const READING_POSITION_WORKSPACE_STATE_KEY = 'readingPositionsByDocument.v2';
const workspaceStateWriteQueues = new WeakMap<object, Promise<void>>();

function updateWorkspaceState(state: vscode.Memento, key: string, transform: (current: unknown) => unknown) {
  const previous = workspaceStateWriteQueues.get(state) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(() => state.update(key, transform(state.get(key))));
  workspaceStateWriteQueues.set(state, next);
  return next;
}

const getStableDocumentKey = (document: vscode.TextDocument): string | null => {
  if (document.isUntitled || document.uri.scheme !== 'file') return null;
  return document.uri.with({ fragment: '', query: '' }).toString();
};

const foldsKey = 'headingFoldMemory.v1';
const maxDocuments = 300;
const maxWorkspaceFolds = 16_384;

/** Separate from reading position preferences. Newest documents come first. */
export function createVscodeHeadingFoldMemory(context: vscode.ExtensionContext, document: vscode.TextDocument) {
  const uri = getStableDocumentKey(document);
  if (!uri) return undefined;
  const read = (value: unknown) => Array.isArray(value) ? value.slice(0, maxDocuments) : [];
  return {
    readInitial(): readonly string[] {
      const keys = read(context.workspaceState.get(foldsKey)).find(entry => entry?.uri === uri)?.keys;
      return isHeadingFoldSnapshot(keys) ? keys : [];
    },
    remember: (keys: readonly string[]) => updateWorkspaceState(context.workspaceState, foldsKey, current => {
      const entries = keys.length ? [{ uri, keys }] : [];
      let remaining = maxWorkspaceFolds - keys.length;
      for (const entry of read(current)) {
        if (!entry || entry.uri === uri || typeof entry.uri !== 'string'
          || !isHeadingFoldSnapshot(entry.keys) || !entry.keys.length) continue;
        if (entries.length >= maxDocuments || entry.keys.length > remaining) break;
        entries.push({ uri: entry.uri, keys: entry.keys });
        remaining -= entry.keys.length;
      }
      return entries.length ? entries : undefined;
    })
  };
}

/** Adapts one stable VS Code document and workspaceState to the persistence owner. */
export function createVscodeReadingPositionAdapter(
  context: vscode.ExtensionContext,
  document: vscode.TextDocument,
  isEnabled: () => boolean
): ReadingPositionPort {
  return createReadingPositionMemory({
    documentKey: getStableDocumentKey(document),
    getDocumentLineCount: () => document.lineCount,
    isEnabled,
    storage: {
      read: () => context.workspaceState.get(READING_POSITION_WORKSPACE_STATE_KEY),
      update: transform => updateWorkspaceState(context.workspaceState, READING_POSITION_WORKSPACE_STATE_KEY, transform)
    }
  });
}
