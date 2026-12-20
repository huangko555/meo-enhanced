import { createElement, type IconNode } from 'lucide';
import { viewerIconSize, visualIcons } from '../../../src/shared/visualControls';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';

/** Shared visual vocabulary for standard camera actions, including contributed views. */
export function graphCameraIcon(id: string): IconNode | undefined {
  return id === 'zoom-in' || id === 'zoom-out' || id === 'fit' ? visualIcons[id] : undefined;
}

/** Graph gestures belong to one renderer; icons, order and labels belong to the host. */
export function createGraphBlockControls(doc: Document, language: UiLanguage, actions: {
  zoomIn?: () => void; zoomOut?: () => void; fit?: () => void;
  fullscreen?: (pointer: boolean) => void; close?: () => void;
}) {
  const element = doc.createElement('div');
  element.className = actions.close ? 'meo-visual-controls meo-fullscreen-controls' : 'meo-visual-controls meo-mermaid-zoom-controls';
  element.setAttribute('role', 'group');
  const buttons = new Map<string, HTMLButtonElement>();
  const size = actions.close ? viewerIconSize : 15;
  const specs = [
    ['zoom-out', 'zoomOut', actions.zoomOut], ['zoom-in', 'zoomIn', actions.zoomIn],
    ['fit', 'resetZoom', actions.fit], ['fullscreen', 'fullscreen', actions.fullscreen],
    ['close', 'exitFullscreen', actions.close]
  ] as const;
  element.addEventListener('pointerdown', event => { event.preventDefault(); event.stopPropagation(); });
  for (const [id, , run] of specs) {
    if (!run) continue;
    const button = doc.createElement('button'); button.type = 'button';
    button.className = actions.close ? 'meo-visual-control-btn' : 'meo-visual-control-btn meo-mermaid-zoom-btn'; button.dataset.action = id;
    if (id === 'fullscreen') button.classList.add('meo-mermaid-fullscreen-btn');
    if (id === 'close') button.classList.add('meo-mermaid-exit-btn');
    button.append(doc.importNode(createElement(visualIcons[id], { width: size, height: size, 'aria-hidden': 'true' }), true));
    button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); run(event.detail > 0); });
    buttons.set(id, button); element.append(button);
  }
  const refresh = (language: UiLanguage) => {
    const strings = getUiStrings(language); element.setAttribute('aria-label', strings.previewTools);
    for (const [id, label] of specs) {
      const button = buttons.get(id); if (!button) continue;
      button.setAttribute('aria-label', strings[label]); button.dataset.tooltip = strings[label];
    }
  };
  refresh(language);
  return { element, buttons, refresh };
}
