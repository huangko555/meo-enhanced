import { randomUUID } from 'node:crypto';
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { UiLanguage } from '../foundation/uiLanguage';

const codexExtensionId = 'openai.chatgpt';
const attachmentLifetime = 24 * 60 * 60 * 1000;
const attachmentNamePattern = /^selection-[0-9a-f-]{36}\.md$/;

async function removeExpiredAttachments(directory: string): Promise<void> {
  const cutoff = Date.now() - attachmentLifetime;
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !attachmentNamePattern.test(entry.name)) continue;
    const path = join(directory, entry.name);
    if ((await stat(path)).mtimeMs < cutoff) await rm(path, { force: true });
  }
}

export async function sendVscodeCodexSelection(
  storage: vscode.Uri,
  readSelection: () => Promise<string | null>,
  language: UiLanguage
): Promise<void> {
  const chinese = language === 'zh-CN';
  const codex = vscode.extensions.getExtension(codexExtensionId);
  if (!codex) {
    void vscode.window.showWarningMessage(chinese ? '请安装并启用 Codex 扩展。' : 'Install and enable the Codex extension.');
    return;
  }
  const text = await readSelection();
  if (!text) {
    void vscode.window.showWarningMessage(chinese ? '选区已失效，请重新选择文字。' : 'The selection is unavailable. Select the text again.');
    return;
  }

  const directory = join(storage.fsPath, 'codex-selections');
  const attachment = join(directory, `selection-${randomUUID()}.md`);
  try {
    await codex.activate();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    // Codex can read the attachment when the user submits their draft later.
    void removeExpiredAttachments(directory).catch(() => undefined);
    await writeFile(attachment, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await vscode.commands.executeCommand('chatgpt.addFileToThread', vscode.Uri.file(attachment));
  } catch {
    await rm(attachment, { force: true }).catch(() => undefined);
    void vscode.window.showErrorMessage(chinese ? '无法将选区添加到 Codex。' : 'Could not add the selection to Codex.');
    return;
  }
  await vscode.commands.executeCommand('chatgpt.openSidebar');
}
