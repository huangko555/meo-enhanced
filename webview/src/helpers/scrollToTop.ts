import { commandIcons } from '../adapters/commandIcons';
import { createElement } from 'lucide';
import { getUiStrings, type UiLanguage } from '../application/uiLanguage';

type ScrollElement = Element & { scrollTop: number };

export function createDocumentScrollToTopController(
  uiLanguage: UiLanguage,
  onNavigateToTop?: () => boolean
) {
  const strings = getUiStrings(uiLanguage);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'document-scroll-top';
  button.dataset.tooltip = strings.backToTop;
  button.setAttribute('aria-label', strings.backToTop);
  button.appendChild(createElement(commandIcons.backToTop, {
    width: 18,
    height: 18,
    'data-icon': 'arrow-up-to-line',
    'aria-hidden': 'true'
  }));
  button.hidden = true;

  let scrollElement: ScrollElement | null = null;
  let scrollEventTarget: EventTarget | null = null;

  const sync = () => {
    button.hidden = !scrollElement || scrollElement.scrollTop <= 0.5;
  };
  const onScroll = () => sync();

  const setScrollElement = (element: Element | null, eventTarget: EventTarget | null = element) => {
    scrollEventTarget?.removeEventListener('scroll', onScroll);
    scrollElement = element && 'scrollTop' in element ? element as ScrollElement : null;
    scrollEventTarget = scrollElement ? eventTarget : null;
    scrollEventTarget?.addEventListener('scroll', onScroll, { passive: true });
    sync();
  };

  button.addEventListener('pointerdown', (event) => event.preventDefault());
  button.addEventListener('click', () => {
    if (!scrollElement) {
      return;
    }
    if (onNavigateToTop?.() !== true) {
      scrollElement.scrollTop = 0;
    }
    sync();
  });

  return {
    button,
    setScrollElement,
    sync,
    setUiLanguage(language: UiLanguage): void {
      const label = getUiStrings(language).backToTop;
      button.dataset.tooltip = label;
      button.setAttribute('aria-label', label);
    }
  };
}
