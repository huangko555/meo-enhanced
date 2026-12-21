import type { GitHistoryRequest, GitHistoryResult } from '../protocol/git';
import { readCommitBaseline, readFileHistory, type FileCommit } from './fileHistory';
import type { GitBaselinePayload } from './types';

// One open menu owns a stable tip and the paths Git reported at each revision.
// Never accept a path or an arbitrary revision from the Webview.
export function createGitCommitPicker(
  getMetadata: () => Promise<GitBaselinePayload>,
  apply: (choice: GitBaselinePayload | null, current: () => boolean) => Promise<void>
) {
  let metadata: GitBaselinePayload | undefined;
  let entries: FileCommit[] = [];
  let lastPage: { offset: number; more: boolean } | undefined;
  let generation = 0;

  const close = () => {
    generation++;
    metadata = undefined;
    lastPage = undefined;
    entries = [];
  };

  const handle = async (request: GitHistoryRequest): Promise<GitHistoryResult | undefined> => {
    const id = ++generation;
    const current = () => id === generation;
    const reply = { type: 'gitHistoryResult' as const, requestId: request.requestId };
    const failed = { ...reply, kind: 'error', reason: 'error' } as const;
    try {
      if (request.action === 'list') {
        const { offset } = request;
        if (offset === 0) {
          entries = [];
          lastPage = undefined;
          metadata = undefined;
          const tip = await getMetadata();
          if (!current()) return;
          if (!tip.available) {
            const reason = tip.reason;
            return { ...failed, reason: reason === 'not-repo' || reason === 'git-unavailable' ? reason : 'error' };
          }
          metadata = tip;
        }
        if (!metadata) return failed;
        // A response may time out after the host has already advanced the cursor.
        // Replay just the last page from this session without appending it twice.
        if (offset !== lastPage?.offset) {
          if (offset !== entries.length) return failed;
          const page = await readFileHistory(metadata, offset, offset ? 10 : 5);
          if (!current()) return;
          entries.push(...page.entries);
          lastPage = { offset, more: page.more };
        }
        return { ...reply, kind: 'page', more: lastPage.more,
          entries: entries.slice(offset).map(({ oid, author, subject, date }) => ({ oid, author, subject, date })) };
      }

      let choice: GitBaselinePayload | null = null;
      if (request.oid !== null) {
        const commit = entries.find(entry => entry.oid === request.oid);
        if (!commit || !metadata) return failed;
        choice = await readCommitBaseline(metadata, commit);
        if (!current()) return;
        if (typeof choice.baseText !== 'string') {
          const reason = choice.reason;
          return { ...failed, reason: reason === 'too-large' || reason === 'binary' ? reason : 'error' };
        }
        if (request.action === 'read') return { ...reply, kind: 'text', text: choice.baseText };
      }
      await apply(choice, current);
      if (current()) return { ...reply, kind: 'selected' };
    } catch {
      if (current()) return failed;
    }
  };
  return { handle, close };
}
