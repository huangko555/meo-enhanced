import { ChevronDown, ChevronUp, createElement } from 'lucide';
import type { DocumentDiff } from '../../../src/foundation/documentDiff';
import { versionComparison } from '../application/versionComparison';
import type { UiStrings } from '../application/uiLanguage';

interface Pane {
  lines: number;
  getScrollElement(): HTMLElement;
  markLines(lines: Uint8Array, kind: 'added' | 'deleted'): void;
  scrollAnchor(): { line: number; fraction: number };
  align(line: number, fraction: number): void;
  scrollToLine(line: number): void;
}

export function createVersionComparisonView(bar: HTMLElement, left: Pane, right: Pane,
  strings: () => UiStrings, focusTarget: boolean, activate: (side: 'base' | 'target') => void) {
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const position = document.createElement('span');
  position.className = 'history-diff-position';
  let baseActive = !focusTarget;
  let result: ReturnType<typeof versionComparison> | null | undefined;
  let index = -1;
  const lifetime = new AbortController();
  const { signal } = lifetime;

  function navigation(direction: number) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'format-button';
    button.append(createElement(direction < 0 ? ChevronUp : ChevronDown, { width: 15, height: 15 }));
    button.addEventListener('click', () => {
      if (!result?.stops.length) return;
      const count = result.stops.length;
      index = index < 0 ? direction < 0 ? count - 1 : 0 : (index + direction + count) % count;
      const stop = result.stops[index];
      left.scrollToLine(stop.left);
      right.scrollToLine(stop.right);
      position.textContent = (index + 1) + '/' + count;
    });
    return button;
  }

  const previous = navigation(-1);
  const next = navigation(1);
  bar.append(status, position, previous, next);

  function render() {
    const s = strings();
    previous.setAttribute('aria-label', previous.dataset.tooltip = s.historyPrevious);
    next.setAttribute('aria-label', next.dataset.tooltip = s.historyNext);
    previous.hidden = next.hidden = !result?.stops.length;
    if (!result || !result.stops.length) {
      status.textContent = result === undefined ? s.loading : result === null ? s.comparisonUnavailable : s.noChanges;
      return;
    }
    const added = document.createElement('span');
    added.className = 'history-added';
    added.textContent = '+' + result.added;
    const removed = document.createElement('span');
    removed.className = 'history-deleted';
    removed.textContent = '−' + result.removed;
    status.replaceChildren(added, removed);
    const summary = s.addedCount(result.added) + ', ' + s.deletedCount(result.removed);
    status.setAttribute('aria-label', summary);
    status.dataset.tooltip = summary;
    previous.dataset.tooltip = s.historyPrevious + ' · ' + summary;
    next.dataset.tooltip = s.historyNext + ' · ' + summary;
  }

  // Only a pane the user is interacting with drives the other scroll position.
  function selectSide(side: 'base' | 'target') {
    if (baseActive === (side === 'base')) return;
    baseActive = side === 'base';
    activate(side);
  }
  function link(pane: Pane, other: Pane, base: boolean) {
    const scroll = pane.getScrollElement();
    const select = () => selectSide(base ? 'base' : 'target');
    for (const event of ['pointerdown', 'focusin', 'wheel']) {
      scroll.addEventListener(event, select, { capture: true, passive: true, signal });
    }
    scroll.addEventListener('scroll', () => {
      if (!result || baseActive !== base) return;
      const { line, fraction } = pane.scrollAnchor();
      other.align((base ? result.toRight : result.toLeft)[line] || line, fraction);
    }, { passive: true, signal });
  }
  link(left, right, true);
  link(right, left, false);
  render();
  return {
    render, selectSide,
    publish(diff: DocumentDiff | null) {
      result = !diff || diff.failed || diff.hitTimeout ? null : versionComparison(diff, left.lines, right.lines);
      if (result) {
        left.markLines(result.left, 'deleted');
        right.markLines(result.right, 'added');
      }
      render();
    },
    dispose() {
      lifetime.abort();
      bar.replaceChildren();
    }
  };
}
