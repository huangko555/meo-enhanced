import { hydrateGitBaselineText } from './baseline';
import { runGit } from './cli';
import type { GitBaselinePayload } from './types';

export type FileCommit = {
  oid: string;
  path: string;
  author: string;
  date: string;
  subject: string;
};

export async function readFileHistory(metadata: GitBaselinePayload, offset: number, limit = 50) {
  const { repoRoot, gitPath, headOid } = metadata;
  const entries: FileCommit[] = [];
  if (!repoRoot || !gitPath || !headOid || !metadata.tracked) return { entries, more: false };

  // Anchor every page to the same tip. --follow reports the path at each revision,
  // including the new name on a rename. NUL boundaries preserve whitespace in paths.
  const { stdout } = await runGit([
    '--literal-pathspecs', 'log', '--follow', '--no-show-signature', '--no-color',
    '--diff-filter=ACMRT', '--name-only', '-z', '--format=%H%x00%an%x00%cI%x00%s',
    // --skip counts unrelated commits before --follow filters the log.
    '-n', String(offset + limit + 1), headOid, '--', gitPath
  ], { cwd: repoRoot });
  const fields = stdout.toString('utf8').split('\0');
  for (let i = 0; i < fields.length - 1; i += 5) {
    const oid = fields[i]!;
    const name = fields[i + 4];
    if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid) || !name?.startsWith('\n') || name.length < 2) {
      throw new Error('Unexpected Git file history record');
    }
    entries.push({ oid, author: fields[i + 1]!, date: fields[i + 2]!, subject: fields[i + 3]!, path: name.slice(1) });
  }
  return { entries: entries.slice(offset, offset + limit), more: entries.length > offset + limit };
}

export function readCommitBaseline(metadata: GitBaselinePayload, commit: FileCommit): Promise<GitBaselinePayload> {
  const { oid, path, author, date, subject } = commit;
  return hydrateGitBaselineText({
    available: true, tracked: true, repoRoot: metadata.repoRoot, gitPath: path, headOid: oid,
    commit: { author, date, subject }
  });
}
