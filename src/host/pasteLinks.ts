import * as path from 'node:path';
import * as vscode from 'vscode';
import type { DocumentReference } from '../application/documentReferences';
import { encodeMarkdownPath } from '../foundation/linkDestination';
import type { PasteLinkOperation, PasteLinkSource } from '../protocol/editorServices';
import { resolveMarkdownReference } from './markdownPathTargets';

type Services = {
  readReferences(text: string): Promise<readonly DocumentReference[]>;
  imageRoots(document: vscode.Uri): Promise<string[]>;
  resolveImage(target: string, document: vscode.Uri, roots: readonly string[]): Promise<vscode.Uri | null>;
};

// One short-lived entry per extension host. The clipboard only carries a random ID.
let copied: { copyId: string; text: string; document: vscode.Uri; timer: ReturnType<typeof setTimeout> } | undefined;

function relativeReference(ref: DocumentReference) {
  if (ref.syntax !== 'markdown') return false;
  try {
    const name = decodeURIComponent(ref.target.split(/[?#]/, 1)[0]);
    return !!name && !/^(?:[\\/~]|[a-z][\w+.-]*:)|[\0\r\n]/i.test(name);
  } catch { return false; }
}

export async function pastedLinks(request: PasteLinkOperation, document: vscode.Uri, services: Services, zh: boolean):
Promise<{ pasteSource: PasteLinkSource } | { text: string }> {
  const { copyId, text, operation } = request;
  const none = { pasteSource: 'none' } as const;
  if (document.scheme !== 'file' || document.authority) return none;
  if (operation === 'remember') {
    if (!copyId) return none;
    if (copied) clearTimeout(copied.timer);
    const timer = setTimeout(() => { copied = undefined; }, 10 * 60_000);
    timer.unref();
    copied = { document, copyId, text, timer };
    return none;
  }
  let source = copied && copied.copyId === copyId && copied.text === text ? copied.document : undefined;
  const destination = path.dirname(document.fsPath);
  if (source && path.dirname(source.fsPath) === destination) return none;
  const refs = (await services.readReferences(text)).filter(relativeReference);
  if (!refs.length) return none;
  if (operation === 'inspect') return { pasteSource: source ? 'internal' : 'external' };
  const t = (cn: string, en: string) => zh ? cn : en;
  if (!source) {
    if (copyId) {
      void vscode.window.showWarningMessage(t('复制来源已失效，请重新复制。', 'Copy source expired. Copy the text again.'));
      return none;
    }
    const folder = (await vscode.window.showOpenDialog({
      title: t('选择原 Markdown 文件所在的文件夹', 'Select the original Markdown file’s folder'),
      canSelectFolders: true, canSelectFiles: false, canSelectMany: false
    }))?.[0];
    if (!folder) return none;
    if (folder.scheme !== 'file' || folder.authority || path.parse(folder.fsPath).root !== path.parse(destination).root) {
      void vscode.window.showWarningMessage(t('请选择与当前文档同盘的本地文件夹。', 'Select a local folder on the same drive as this document.'));
      return none;
    }
    source = vscode.Uri.joinPath(folder, 'source.md');
  }
  const roots = new Map<vscode.Uri, Promise<string[]>>();
  async function resolve(ref: DocumentReference, doc: vscode.Uri, target: string) {
    if (!ref.image) return resolveMarkdownReference(target, doc);
    if (!roots.has(doc)) roots.set(doc, services.imageRoots(doc));
    return services.resolveImage(target, doc, await roots.get(doc)!);
  }
  async function rewrite(ref: DocumentReference, origin: vscode.Uri) {
    const file = await resolve(ref, origin, ref.target);
    if (!file || file.scheme !== 'file' || file.authority) return null;
    if ((await resolve(ref, document, ref.target))?.fsPath === file.fsPath) return '';
    const relative = path.relative(destination, file.fsPath);
    if (!relative || path.isAbsolute(relative)) return null;
    const next = encodeMarkdownPath(relative.split(path.sep).join('/'));
    return (await resolve(ref, document, next))?.fsPath === file.fsPath ? next : null;
  }
  const results = new Map<string, string | null>();
  const parts: string[] = [];
  let cursor = 0, changed = 0, skipped = 0;
  for (const ref of refs) {
    const key = Number(ref.image) + ':' + ref.target;
    if (!results.has(key) && results.size < 300) results.set(key, await rewrite(ref, source));
    const replacement = results.get(key);
    if (replacement == null) { skipped++; continue; }
    if (!replacement) continue;
    const raw = text.slice(ref.from, ref.to);
    parts.push(text.slice(cursor, ref.from), replacement, raw.slice(raw.split(/[?#]/, 1)[0].length));
    cursor = ref.to;
    changed++;
  }
  if (!changed) {
    void vscode.window.showInformationMessage(skipped
      ? t('未找到可调整的目标，已保留原链接。', 'No eligible targets found. Original links kept.')
      : t('链接已指向原文件，无需调整。', 'Links already point to the original files.'));
    return none;
  }
  const warning = skipped ? t(`已跳过 ${skipped} 处无法确认的链接。`, `Skipped ${skipped} unresolved links.`) : '';
  if (!copyId) {
    const apply = t('调整链接', 'Adjust links');
    const answer = await vscode.window.showInformationMessage(
      t(`调整刚粘贴的 ${changed} 处链接？`, `Adjust ${changed} pasted links?`),
      { modal: true, detail: [path.dirname(source.fsPath), warning].filter(Boolean).join('\n') }, apply);
    if (answer !== apply) return none;
  } else if (warning) void vscode.window.showWarningMessage(warning);
  return { text: parts.join('') + text.slice(cursor) };
}
