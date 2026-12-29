import * as path from 'node:path';
import { createHash } from 'node:crypto';
import * as vscode from 'vscode';
import type { DocumentReference } from '../application/documentReferences';
import { encodeMarkdownPath } from '../foundation/linkDestination';
import { planPasteLinks, relativeReference, type PasteLinkRow } from '../application/pasteLinkEdits';
import { maxEditorServiceText, type PasteLinkOperation, type PasteLinkSource } from '../protocol/editorServices';
import { markdownPathTarget, resolveMarkdownReference } from './markdownPathTargets';

type Services = {
  readReferences(text: string): Promise<readonly DocumentReference[]>;
  imageRoots(document: vscode.Uri): Promise<string[]>;
  resolveImage(target: string, document: vscode.Uri, roots: readonly string[]): Promise<vscode.Uri | null>;
};

// One short-lived entry per extension host. The clipboard only carries a random ID.
let copied: { copyId: string; length: number; digest: string; document: vscode.Uri; timer: ReturnType<typeof setTimeout> } | undefined;
const digest = (text: string) => createHash('sha256').update(text, 'utf16le').digest('hex');

async function exists(uri: vscode.Uri, image: boolean) {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return !image || !!(stat.type & vscode.FileType.File);
  } catch { return false; }
}

export async function pastedLinks(request: PasteLinkOperation, document: vscode.Uri, services: Services, zh: boolean, signal?: AbortSignal):
Promise<{ pasteSource: PasteLinkSource } | { text: string }> {
  const { copyId, text, operation } = request;
  const none = { pasteSource: 'none' } as const;
  if (signal?.aborted || document.scheme !== 'file' || document.authority) return none;
  if (operation === 'remember') {
    if (!copyId) return none;
    if (copied) clearTimeout(copied.timer);
    const timer = setTimeout(() => { copied = undefined; }, 10 * 60_000);
    timer.unref();
    copied = { document, copyId, length: text.length, digest: digest(text), timer };
    return none;
  }
  const known = copied && copied.copyId === copyId && copied.length === text.length && copied.digest === digest(text)
    ? copied.document : undefined;
  const destination = path.dirname(document.fsPath);
  if (known && path.dirname(known.fsPath) === destination) return none;
  const refs = (await services.readReferences(text)).filter(relativeReference);
  if (!refs.length || signal?.aborted) return none;
  if (operation === 'inspect') return { pasteSource: known ? 'internal' : 'external' };
  const t = (cn: string, en: string) => zh ? cn : en;
  if (!known && copyId) {
    void vscode.window.showWarningMessage(t('复制来源已失效，请重新复制。', 'Copy source expired. Copy the text again.'));
    return none;
  }
  const roots = new Map<vscode.Uri, Promise<string[]>>();
  async function resolve(ref: DocumentReference, doc: vscode.Uri, target: string) {
    if (signal?.aborted) return null;
    if (!known && doc !== document) {
      // External editors need not implement MEO's vault, workspace or extension fallbacks.
      const exact = markdownPathTarget(decodeURIComponent(target.split(/[?#]/, 1)[0]), doc);
      return await exists(exact, ref.image) ? exact : null;
    }
    if (!ref.image) return resolveMarkdownReference(target, doc);
    if (!roots.has(doc)) roots.set(doc, services.imageRoots(doc));
    const search = await roots.get(doc)!;
    if (signal?.aborted) return null;
    const image = await services.resolveImage(target, doc, search);
    return image && !signal?.aborted && await exists(image, true) ? image : null;
  }
  async function rewrite(ref: DocumentReference, origin: vscode.Uri): Promise<PasteLinkRow['resolution']> {
    const file = await resolve(ref, origin, ref.target);
    if (!file || file.scheme !== 'file' || file.authority) return { skip: 'missing' };
    if ((await resolve(ref, document, ref.target))?.fsPath === file.fsPath) return { path: '' };
    const relative = path.relative(destination, file.fsPath);
    if (!relative || path.isAbsolute(relative)) return { skip: 'unverified' };
    const next = encodeMarkdownPath(relative.split(path.sep).join('/'));
    return (await resolve(ref, document, next))?.fsPath === file.fsPath ? { path: next } : { skip: 'unverified' };
  }
  const apply = t('调整链接', 'Adjust links'), retry = t('重新选择', 'Choose again');
  while (!signal?.aborted) {
    let source = known;
    if (!source) {
      const folder = (await vscode.window.showOpenDialog({
        title: t('选择原 Markdown 文件所在的文件夹', 'Select the original Markdown file’s folder'),
        canSelectFolders: true, canSelectFiles: false, canSelectMany: false
      }))?.[0];
      if (!folder || signal?.aborted) return none;
      if (folder.scheme !== 'file' || folder.authority || path.parse(folder.fsPath).root !== path.parse(destination).root) {
        if (await vscode.window.showWarningMessage(t('请选择与当前文档同盘的本地文件夹。',
          'Select a local folder on the same drive as this document.'), { modal: true }, retry) === retry) continue;
        return none;
      }
      source = vscode.Uri.joinPath(folder, 'source.md');
    }
    const plan = await planPasteLinks(text, refs, !!request.allowDefinitions, maxEditorServiceText, ref => rewrite(ref, source), signal);
    if (!plan || signal?.aborted) return none;
    if (plan === 'overflow') {
      void vscode.window.showWarningMessage(t('调整后内容过长，已保留原链接。', 'Adjusted text is too long. Original links kept.'));
      return none;
    }
    const { changed, skipped, unchanged, rows } = plan;
    const same = t('链接已指向原文件，无需调整。', 'Links already point to the original files.');
    if (known || (!changed && !skipped)) {
      if (skipped) void vscode.window.showWarningMessage(t(`已跳过 ${skipped} 处无法确认的链接。`, `Skipped ${skipped} unresolved links.`));
      else if (!changed) void vscode.window.showInformationMessage(same);
      return changed ? { text: plan.text } : none;
    }
    const reasons = {
      missing: t('未找到有效目标', 'No valid target'), unverified: t('无法验证路径', 'Unverified path'),
      definition: t('无法排除引用名冲突', 'Possible reference conflict'), limit: t('超过 300 个目标', 'Target limit reached')
    };
    const lines = rows.flatMap(({ original, resolution }) => 'skip' in resolution
      ? [original + ' · ' + reasons[resolution.skip]]
      : resolution.path ? [original.split(/[?#]/, 1)[0] + ' → ' + resolution.path] : []);
    const summary = t(`调整 ${changed} 处，无需调整 ${unchanged} 处，跳过 ${skipped} 处`,
      `${changed} to adjust, ${unchanged} unchanged, ${skipped} skipped`);
    const title = changed ? t('调整刚粘贴的链接？', 'Adjust pasted links?') : t('未找到可调整的目标', 'No eligible targets found');
    const more = t('查看全部', 'View all');
    const preview = lines.slice(0, 4).map(line => line.length > 120 ? line.slice(0, 117) + '…' : line);
    const buttons = [...(changed ? [apply] : []), retry];
    if (lines.length > 4 || lines.some(line => line.length > 120)) buttons.push(more);
    while (!signal?.aborted) {
      const answer = await vscode.window.showInformationMessage(title,
        { modal: true, detail: [path.dirname(source.fsPath), summary, ...preview].join('\n') }, ...buttons);
      if (signal?.aborted) return none;
      if (changed && answer === apply) return { text: plan.text };
      if (answer === retry) break;
      if (answer !== more) return none;
      await vscode.window.showQuickPick(lines, { title: summary, placeHolder: t('查看路径，按 Esc 返回确认', 'Review paths. Press Esc to return') });
    }
  }
  return none;
}
