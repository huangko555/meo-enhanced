import { createHash } from 'node:crypto';
import { validTableLayoutState, type TableLayoutState } from '../foundation/tableLayouts';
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

const layoutsKey = 'tableLayouts.v1';
type LayoutOptions = Pick<TableLayoutState, 'remember'> & { clear: boolean };
const optionListeners = new Set<(options: LayoutOptions) => void>();

export function createVscodeTableLayoutMemory(context: vscode.ExtensionContext, document: vscode.TextDocument) {
  const uri = getStableDocumentKey(document);
  const key = uri && createHash('sha256').update(JSON.stringify([vscode.workspace.workspaceFile?.toString(),
    vscode.workspace.getWorkspaceFolder(document.uri)?.uri.toString(), uri])).digest('hex');
  const read = (value: unknown) => {
    const stored = value as { remember?: boolean; documents?: [string, TableLayoutState['layouts']][] };
    return { remember: stored?.remember !== false,
      documents: Array.isArray(stored?.documents) ? stored.documents.filter(entry => Array.isArray(entry)
        && typeof entry[0] === 'string' && validTableLayoutState({ remember: true, layouts: entry[1] })) : [] };
  };
  return {
    subscribe(listener: (options: LayoutOptions) => void) {
      optionListeners.add(listener);
      return () => { optionListeners.delete(listener); };
    },
    readInitial(): TableLayoutState {
      const { remember, documents } = read(context.globalState.get(layoutsKey));
      return { remember, layouts: remember && key ? documents.find(([id]) => id === key)?.[1] ?? [] : [] };
    },
    remember: (state: TableLayoutState, clear: boolean) => updateWorkspaceState(context.globalState, layoutsKey, value => {
      const { remember } = state;
      const previous = read(value);
      if (clear || remember !== previous.remember) {
        for (const listener of optionListeners) listener({ remember, clear });
      }
      const documents = clear ? [] : previous.documents.filter(([id]) => id !== key || !remember);
      if (remember && !clear && key && state.layouts.length) documents.unshift([key, state.layouts]);
      return { remember, documents: documents.slice(0, maxDocuments) };
    })
  };
}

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
