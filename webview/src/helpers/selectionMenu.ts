import { createElement } from 'lucide';
import { commandIcons } from '../adapters/commandIcons';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';

export interface SelectionMenuElements {
  menu: HTMLDivElement;
  setUiLanguage(language: UiLanguage): void;
};

export type SelectionMenuState = {
  visible?: boolean;
  anchorX?: number;
  anchorY?: number;
  anchorBottomY?: number;
  align?: 'center' | 'start';
};

const createSelectionActionButton = (
  action: keyof typeof commandIcons | 'lineover',
  label: string,
  iconAttributes: Record<string, string | number> = {}
): HTMLButtonElement => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'selection-inline-button';
  button.dataset.action = action;
  const command = action === 'lineover' ? 'strike' : action;
  button.dataset.tooltipCommand = command;
  button.dataset.tooltip = label;
  button.setAttribute('aria-label', label);
  button.appendChild(createElement(commandIcons[command], { width: 16, height: 16, ...iconAttributes }));
  return button;
};

export const createSelectionMenu = (): SelectionMenuElements => {
  const menu = document.createElement('div');
  menu.className = 'selection-inline-menu';
  menu.setAttribute('role', 'toolbar');
  menu.setAttribute('aria-label', 'Inline markdown formatting');

  const selectionBoldBtn = createSelectionActionButton('bold', 'Bold', { 'stroke-width': 2.75 });
  const selectionItalicBtn = createSelectionActionButton('italic', 'Italic');
  const selectionLineoverBtn = createSelectionActionButton('lineover', 'Lineover');
  const selectionHighlightBtn = createSelectionActionButton('highlight', 'Highlight');
  const selectionInlineCodeBtn = createSelectionActionButton('inlineCode', 'Inline Code');
  const selectionLinkBtn = createSelectionActionButton('link', 'Link');
  const selectionWikiLinkBtn = createSelectionActionButton('wikiLink', 'Wiki Link');
  const selectionKbdBtn = createSelectionActionButton('kbd', 'Kbd');
  const selectionUnderlineBtn = createSelectionActionButton('underline', 'Underline');
  menu.append(
    selectionBoldBtn,
    selectionItalicBtn,
    selectionLineoverBtn,
    selectionHighlightBtn,
    selectionInlineCodeBtn,
    selectionLinkBtn,
    selectionWikiLinkBtn,
    selectionKbdBtn,
    selectionUnderlineBtn
  );

  const setUiLanguage = (language: UiLanguage): void => {
    const strings = getUiStrings(language);
    menu.setAttribute('aria-label', strings.inlineMarkdownFormatting);
    const labels: Readonly<Record<string, string>> = {
      bold: strings.bold,
      italic: strings.italic,
      lineover: strings.lineover,
      highlight: strings.highlight,
      inlineCode: strings.inlineCode,
      link: strings.link,
      wikiLink: strings.wikiLink,
      kbd: strings.kbd,
      underline: strings.underline
    };
    for (const button of menu.querySelectorAll<HTMLButtonElement>('[data-action]')) {
      const label = labels[button.dataset.action ?? ''];
      if (!label) continue;
      button.dataset.tooltip = label;
      button.setAttribute('aria-label', label);
    }
  };

  return { menu, setUiLanguage };
};

export const createSelectionMenuController = (
  elements: SelectionMenuElements,
  getEditor: () => any,
  isEnabled: () => boolean = () => true
) => {
  const hide = (): void => {
    if (elements.menu.classList.contains('is-visible')) elements.menu.classList.remove('is-visible', 'is-below');
  };

  const update = (selectionState: SelectionMenuState | null): void => {
    const editor = getEditor();
    if (!editor || !isEnabled() || !selectionState?.visible) {
      hide();
      return;
    }

    const margin = 8;
    const anchorY = selectionState.anchorY ?? margin;
    const anchorBottomY = selectionState.anchorBottomY ?? anchorY;
    // The fixed menu is outside the scroller. Its anchor can stay mounted
    // behind the toolbar or below the editor after scrolling.
    const viewport: DOMRect = editor.view.scrollDOM.getBoundingClientRect();
    const top = Math.max(0, viewport.top);
    const bottom = Math.min(window.innerHeight, viewport.bottom);
    if (bottom <= top || anchorBottomY <= top || anchorY >= bottom) {
      hide();
      return;
    }

    const menuHeight = elements.menu.offsetHeight;
    const shouldPlaceBelow = anchorY - margin - menuHeight < top + margin;
    const rawTop = shouldPlaceBelow ? anchorBottomY + margin : anchorY - margin;
    if (shouldPlaceBelow && rawTop + menuHeight > bottom) {
      hide();
      return;
    }

    const menuWidth = elements.menu.offsetWidth;
    const anchorX = selectionState.anchorX ?? 0;
    const rawLeft = selectionState.align === 'center' ? anchorX - (menuWidth / 2) : anchorX;
    const maxLeft = Math.max(margin, window.innerWidth - menuWidth - margin);
    const clampedLeft = Math.min(maxLeft, Math.max(margin, rawLeft));
    elements.menu.style.left = `${clampedLeft}px`;
    elements.menu.style.top = `${rawTop}px`;
    elements.menu.classList.toggle('is-below', shouldPlaceBelow);
    elements.menu.classList.toggle('is-visible', true);
  };

  const handleAction = (action: string): void => {
    if (!isEnabled()) return;
    const editor = getEditor();
    if (!editor) return;
    editor.insertFormat(action);
    editor.focus();
  };

  return {
    hide,
    update,
    handleAction,
    elements
  };
};

export type SelectionMenuController = ReturnType<typeof createSelectionMenuController>;
