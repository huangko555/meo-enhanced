import type { PreviewDocumentManifest, PreviewDocumentOperation, PreviewDocumentResult } from '../../../src/foundation/previewDocument';

export type PreviewGalleryEntry = { block: number; line: number; ordinal: number; alt: string; source: string };

// Decoding replaces the deferred image node. Both forms count toward the same
// occurrence, even when multiple images share a Markdown line and URL.
export function imageInBlock(roots: HTMLElement[], ordinal: number) {
  const selector = 'img[data-meo-deferred-image-src], img[data-meo-preview-image-source]';
  return roots.flatMap(root => root.matches(selector) ? [root] : [...root.querySelectorAll<HTMLElement>(selector)])[ordinal];
}

/** Ask the existing windowed renderer only for blocks with possible image
 * syntax. Inert templates preserve the renderer's ordering and URL handling
 * without mounting sections, loading assets or moving the reading viewport. */
export async function collectUnmountedImages(
  manifest: PreviewDocumentManifest | undefined, text: string | null, mounted: Set<number>,
  request: (id: string, operation: PreviewDocumentOperation) => Promise<PreviewDocumentResult>,
  signal: AbortSignal
) {
  const result: PreviewGalleryEntry[] = [];
  if (!manifest || !text) return result;
  const lines = new Set<number>();
  let line = 1;
  for (const match of text.matchAll(/\n|!\[|<img\b/gi)) {
    if (match[0] === '\n') line++;
    else lines.add(line);
  }
  const indices: number[] = [];
  for (const block of manifest.blocks) {
    if (mounted.has(block.index) || block.kind === 'fence' || block.kind === 'code_block') continue;
    for (let i = block.sourceLine; i <= block.sourceEndLine; i++) {
      if (lines.has(i)) { indices.push(block.index); break; }
    }
  }
  const template = document.createElement('template');
  for (let i = 0; i < indices.length && !signal.aborted; i += 32) {
    const batch = await request(manifest.id, { kind: 'blocks', indices: indices.slice(i, i + 32) });
    if (signal.aborted || batch.kind !== 'blocks') break;
    for (const chunk of batch.chunks) {
      template.innerHTML = chunk.html;
      const images = template.content.querySelectorAll<HTMLImageElement>('img[data-meo-deferred-image-src]');
      for (const [ordinal, image] of images.entries()) {
        const source = image.dataset.meoDeferredImageSrc;
        if (!source || image.closest('[hidden]')) continue;
        const line = Number(image.closest<HTMLElement>('[data-source-line]')?.dataset.sourceLine)
          || manifest.blocks[chunk.index].sourceLine;
        result.push({ block: chunk.index, line, ordinal, alt: image.alt, source });
      }
    }
  }
  return result;
}
