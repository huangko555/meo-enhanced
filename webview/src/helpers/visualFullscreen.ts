import { getUiStrings, type UiLanguage } from '../application/uiLanguage';
import { suppressRenderedBlockPointerFocus } from './renderedBlockActionFocus';
import { createGraphBlockControls } from './graphBlockControls';

export type VisualFullscreenExitCause = 'user-close' | 'escape' | 'dispose' | 'replacement' | 'mode' | 'external' | 'theme';
type Viewer = { close(cause: VisualFullscreenExitCause): void };
let activeViewer: Viewer | null = null;

/** Shared modal lifetime and focus ownership. Camera/pointer handling stays with the renderer. */
export function openVisualFullscreen(options: {
  kind: 'graph' | 'image';
  previewDocument?: Document;
  language: UiLanguage; pointerDriven?: boolean;
  decorate?: (element: HTMLElement) => void;
  onClose(cause: VisualFullscreenExitCause, pointer: boolean): void;
  mount(canvas: HTMLElement, controls: HTMLElement, close: () => void, signal: AbortSignal): { zoomIn(): void; zoomOut(): void; fit(): void; dispose(): void };
}) {
  activeViewer?.close('replacement');
  const image = options.kind === 'image';
  const prefix = image ? 'meo-md-image-fullscreen' : 'meo-mermaid-fullscreen';
  const overlay = document.createElement('div'); overlay.className = 'meo-fullscreen-scrim ' + prefix + '-scrim';
  overlay.setAttribute('role', 'dialog'); overlay.setAttribute('aria-modal', 'true'); overlay.tabIndex = -1;
  const container = document.createElement('div'); container.className = 'meo-fullscreen ' + prefix;
  const canvas = document.createElement('div'); canvas.className = 'meo-fullscreen-canvas' + (image ? '' : ' meo-graph-fullscreen-canvas');
  let closed = false, pointerDriven = options.pointerDriven ?? false;
  const events = new AbortController();
  const controls = createGraphBlockControls(document, options.language, {
    zoomIn: () => renderer.zoomIn(), zoomOut: () => renderer.zoomOut(), fit: () => renderer.fit(),
    close: () => viewer.close('user-close')
  });
  controls.element.classList.add(prefix + '-controls');
  container.append(canvas, controls.element); overlay.append(container);
  // A modal dialog makes the rest of the page inert, including body-level overlays.
  const frame = options.previewDocument?.defaultView?.frameElement;
  (frame?.closest('dialog:modal') ?? document.body).append(overlay);
  const renderer = options.mount(canvas, controls.element, () => viewer.close('user-close'), events.signal);
  const viewer = {
    refresh(language: UiLanguage) {
      controls.refresh(language); overlay.setAttribute('aria-label', getUiStrings(language)[image ? 'fullscreenImage' : 'fullscreen']);
      options.decorate?.(container); options.decorate?.(controls.element);
    },
    close(cause: VisualFullscreenExitCause) {
      if (closed) return; closed = true;
      const errors: unknown[] = [];
      for (const dispose of [() => events.abort(), () => renderer.dispose(), () => overlay.remove()]) {
        try { dispose(); } catch (error) { errors.push(error); }
      }
      if (activeViewer === viewer) activeViewer = null;
      try { options.onClose(cause, pointerDriven); } catch (error) { errors.push(error); }
      if (errors.length) throw new AggregateError(errors, 'Fullscreen cleanup failed');
    }
  };
  activeViewer = viewer; viewer.refresh(options.language);
  overlay.addEventListener('pointerdown', event => {
    if (event.button === 0) { pointerDriven = true; suppressRenderedBlockPointerFocus(overlay); }
  }, { signal: events.signal, capture: true });
  // Pointer capture can retarget a click after panning. Only a stationary
  // press originating on the bare backdrop should dismiss the viewer.
  let backdropPress: PointerEvent | undefined;
  canvas.addEventListener('pointerdown', event => {
    const backdrop = event.target === canvas || (event.target instanceof HTMLElement
      && event.target.classList.contains('meo-mermaid-svg-wrapper'));
    backdropPress = backdrop && event.button === 0 ? event : undefined;
  }, { signal: events.signal });
  canvas.addEventListener('pointercancel', () => { backdropPress = undefined; }, { signal: events.signal });
  canvas.addEventListener('pointermove', event => {
    if (backdropPress && Math.hypot(event.clientX - backdropPress.clientX, event.clientY - backdropPress.clientY) > 4) backdropPress = undefined;
  }, { signal: events.signal });
  canvas.addEventListener('pointerup', event => {
    if (backdropPress?.pointerId === event.pointerId && Math.hypot(event.clientX - backdropPress.clientX, event.clientY - backdropPress.clientY) <= 4) {
      viewer.close('user-close');
    }
    backdropPress = undefined;
  }, { signal: events.signal });
  overlay.addEventListener('wheel', event => event.preventDefault(), { passive: false, signal: events.signal });
  const focusable = (root: ParentNode): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('*')].flatMap(element =>
    element.shadowRoot ? focusable(element.shadowRoot)
      : element.matches('button:not(:disabled):not([hidden]),[role="button"][tabindex="0"]') ? [element] : []);
  document.addEventListener('keydown', event => {
    if (['Tab', 'Enter', ' '].includes(event.key)) pointerDriven = false;
    if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); viewer.close('escape'); }
    else if (event.key === 'Tab') {
      const buttons = focusable(overlay);
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      const current = buttons.indexOf(active as HTMLElement);
      event.preventDefault();
      const next = current < 0 ? (event.shiftKey ? buttons.length - 1 : 0)
        : (current + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
      buttons[next]?.focus({ preventScroll: true });
    }
  }, { signal: events.signal, capture: true });
  (pointerDriven ? overlay : controls.buttons.get('close')!).focus({ preventScroll: true });
  return viewer;
}
