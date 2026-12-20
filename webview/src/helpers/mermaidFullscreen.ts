import { mountStaticSvgCanvas } from './staticSvgCanvas';
import { openVisualFullscreen, type VisualFullscreenExitCause } from './visualFullscreen';
import type { UiLanguage } from '../application/uiLanguage';

export type MermaidFullscreenExitCause = VisualFullscreenExitCause;
export type MermaidFullscreenViewer = {
  update(svg: string): void;
  refreshTheme(): void;
  close(cause: MermaidFullscreenExitCause): void;
};

/** Static SVG adapter; the modal and controls are shared with interactive graph renderers. */
export function openMermaidFullscreen(options: {
  previewDocument?: Document;
  svg: string; uiLanguage: UiLanguage; pointerDriven?: boolean;
  decorate?: (element: HTMLElement) => void;
  onClose: (cause: MermaidFullscreenExitCause, pointerDriven: boolean) => void;
}): MermaidFullscreenViewer {
  let updateSvg: (svg: string) => void;
  const modal = openVisualFullscreen({
    kind: 'graph', previewDocument: options.previewDocument,
    language: options.uiLanguage, pointerDriven: options.pointerDriven,
    decorate: options.decorate, onClose: options.onClose,
    mount(container) {
      const canvas = mountStaticSvgCanvas(container, options.svg); updateSvg = canvas.update;
      return canvas;
    }
  });
  return { update(svg) { updateSvg(svg); }, refreshTheme() { modal.refresh(options.uiLanguage); }, close: modal.close };
}
