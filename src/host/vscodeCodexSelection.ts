import * as vscode from 'vscode';
import type { UiLanguage } from '../foundation/uiLanguage';
import type { CodexSelection, CodexSourceRange } from '../protocol/codexSelection';

const codexExtensionId = 'openai.chatgpt';

function checkSource(document: vscode.TextDocument, text: string, source: CodexSourceRange): vscode.Selection | null {
  if (source.end.line >= document.lineCount) return null;
  const start = new vscode.Position(source.start.line, source.start.character);
  const end = new vscode.Position(source.end.line, source.end.character);
  const range = new vscode.Selection(start, end);
  if (!document.validateRange(range).isEqual(range) || document.getText(range).replaceAll('\r\n', '\n') !== text) return null;
  return range;
}

async function attachSourceRange(
  panel: vscode.WebviewPanel, document: vscode.TextDocument, text: string, source: CodexSourceRange
): Promise<boolean> {
  const group = vscode.window.tabGroups.activeTabGroup;
  const original = group.activeTab;
  const uri = document.uri.toString();
  if (!panel.active || !(original?.input instanceof vscode.TabInputCustom) || original.input.uri.toString() !== uri) return false;
  const range = checkSource(document, text, source);
  if (!range) return false;

  const findTextTab = () => group.tabs.find(tab => tab.input instanceof vscode.TabInputText && tab.input.uri.toString() === uri);
  const previousTab = findTextTab();
  let editor: vscode.TextEditor | undefined;
  let previousSelections: readonly vscode.Selection[] | undefined;
  try {
    try {
      editor = await vscode.window.showTextDocument(document, { viewColumn: group.viewColumn, preview: previousTab?.isPreview ?? false });
    } catch {
      return false;
    }
    if (vscode.window.activeTextEditor !== editor || !group.activeTab || group.activeTab !== findTextTab()
      || !checkSource(document, text, source)) return false;

    previousSelections = editor.selections;
    editor.selection = range;
    await vscode.commands.executeCommand('chatgpt.addToThread');
    return true;
  } finally {
    const textTab = findTextTab();
    if (editor && previousSelections && editor.selections.length === 1 && editor.selection.isEqual(range)) {
      editor.selections = [...previousSelections];
    }
    if (textTab && group.activeTab === textTab && vscode.window.tabGroups.activeTabGroup === group && group.tabs.includes(original)) {
      panel.reveal(group.viewColumn, true);
    }
    // VS Code can revert a dirty text tab on close, even when the custom editor stays open.
    if (textTab && !previousTab && !document.isDirty && !textTab.isDirty && group.tabs.includes(original)) {
      await vscode.window.tabGroups.close(textTab, true);
    }
  }
}

export async function sendVscodeCodexSelection(options: {
  readonly document: vscode.TextDocument;
  readonly panel: vscode.WebviewPanel;
  readonly readSelection: () => Promise<CodexSelection | null>;
  readonly withNativeSelectionHandoff: (operation: () => Promise<boolean>) => Promise<boolean>;
  readonly language: UiLanguage;
}): Promise<void> {
  const { document, panel, readSelection, withNativeSelectionHandoff, language } = options;
  const chinese = language === 'zh-CN';
  const codex = vscode.extensions.getExtension(codexExtensionId);
  if (!codex) {
    void vscode.window.showWarningMessage(chinese ? '请安装并启用 Codex 扩展。' : 'Install and enable the Codex extension.');
    return;
  }
  if (document.uri.scheme !== 'file') {
    void vscode.window.showWarningMessage(chinese ? 'Codex 原生选区引用需要本地文件。' : 'Codex selection references require a local file.');
    return;
  }
  const selection = await readSelection();
  if (!selection) {
    void vscode.window.showWarningMessage(chinese ? '选区已失效，请重新选择文字。' : 'The selection is unavailable. Select the text again.');
    return;
  }

  try {
    await codex.activate();
    if (!await withNativeSelectionHandoff(() => attachSourceRange(panel, document, selection.text, selection.source))) {
      void vscode.window.showWarningMessage(chinese ? '无法定位 Codex 源码选区，请重新选择文字。' : 'Could not locate the source selection for Codex. Select the text again.');
    }
  } catch {
    void vscode.window.showErrorMessage(chinese ? '无法将选区添加到 Codex。' : 'Could not add the selection to Codex.');
  }
}
