import * as vscode from 'vscode';
import { readCommitBaseline, readFileHistory, type FileCommit } from './fileHistory';
import type { GitBaselinePayload } from './types';

type Item = vscode.QuickPickItem & ({ kindId: 'head' | 'more' } | { kindId: 'commit'; commit: FileCommit });

// undefined cancels without changing comparison, null resumes following HEAD.
export async function pickGitCommit(
  getMetadata: () => Promise<GitBaselinePayload>,
  selectedOid: string | undefined,
  chinese: boolean,
  signal: AbortSignal
): Promise<GitBaselinePayload | null | undefined> {
  const picker = vscode.window.createQuickPick<Item>();
  picker.title = chinese ? '选择此文件的 Git 提交' : 'Compare with a Git commit for this file';
  picker.placeholder = chinese ? '搜索已加载的提交信息、作者或哈希' : 'Search loaded commits by message, author or hash';
  picker.matchOnDescription = true;
  picker.matchOnDetail = true;
  const items: Item[] = [{
    kindId: 'head', label: chinese ? 'Git HEAD · 最新提交' : 'Git HEAD · Latest commit',
    description: !selectedOid ? '$(check)' : ''
  }];
  const failed = chinese ? '无法读取此文件的 Git 历史。' : 'Could not read Git history for this file.';
  const warn = (message: string) => { void vscode.window.showWarningMessage(message); };
  let closed = false;
  const cancel = () => picker.hide();
  signal.addEventListener('abort', cancel);
  try {
    return await new Promise<GitBaselinePayload | null | undefined>((resolve) => {
      const finish = (result?: GitBaselinePayload | null) => {
        if (closed) return;
        closed = true;
        resolve(result);
      };
      let metadata: GitBaselinePayload;
      const load = async () => {
        picker.busy = true;
        try {
          metadata ??= await getMetadata();
          if (closed) return;
          if (!metadata.available) {
            warn(metadata.reason === 'not-repo'
              ? (chinese ? '此文件不在 Git 仓库中。' : 'This file is outside a Git repository.') : failed);
            return finish();
          }
          const page = await readFileHistory(metadata, items.length - 1);
          if (closed) return;
          if (!page.entries.length && items.length === 1 && !selectedOid) {
            warn(chinese ? '此文件暂无 Git 提交。' : 'No Git commits for this file.');
            return finish();
          }
          for (const commit of page.entries) {
            items.push({
              kindId: 'commit', commit, label: commit.subject || commit.oid.slice(0, 8),
              description: (commit.oid === selectedOid ? '$(check) ' : '') + commit.date + ' · ' + commit.author,
              detail: commit.oid
            });
          }
          picker.keepScrollPosition = true;
          picker.items = page.more
            ? [...items, { kindId: 'more', alwaysShow: true, label: chinese ? '加载更早的提交…' : 'Load earlier commits…' }]
            : items;
        } catch {
          if (!closed) warn(failed);
          finish();
        } finally {
          if (!closed) picker.busy = false;
        }
      };
      picker.onDidHide(() => finish());
      picker.onDidAccept(async () => {
        const item = picker.selectedItems[0];
        if (closed || picker.busy || !item) return;
        if (item.kindId === 'more') return load();
        if (item.kindId !== 'commit') return finish(null);
        picker.busy = true;
        try {
          const result = await readCommitBaseline(metadata, item.commit);
          if (closed) return;
          if (typeof result.baseText === 'string') return finish(result);
          if (result.reason === 'too-large') warn(chinese ? '此提交中的文件过大，无法比较。' : 'This revision is too large to compare.');
          else if (result.reason === 'binary') warn(chinese ? '此提交中的文件为二进制文件。' : 'This revision is binary.');
          else warn(failed);
        } catch {
          if (!closed) warn(failed);
        }
        finish();
      });
      picker.show();
      void load();
    });
  } finally {
    signal.removeEventListener('abort', cancel);
    picker.dispose();
  }
}
