import { ChevronDown, ChevronUp, createElement } from 'lucide';
import type { DocumentDiff } from '../../../src/foundation/documentDiff';
import { overlayScrollbar } from './overlayScrollbar';
import { comparisonScrollPosition, versionComparison } from '../application/versionComparison';
import type { UiStrings } from '../application/uiLanguage';

interface Pane {
  lines: number;
  getScrollElement(): HTMLElement;
  clearMarks(): void;
  lineExcerpt(line: number): string;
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
  const fraction = document.createElement('span');
  position.append(fraction);
  let baseActive = !focusTarget;
  let result: ReturnType<typeof versionComparison> | null | undefined;
  let index = -1;
  const lifetime = new AbortController();
  const { signal } = lifetime;

  const counts = document.createElement('button');
  counts.type = 'button';
  counts.className = 'history-counts';
  counts.setAttribute('aria-expanded', 'false');
  const list = document.createElement('div');
  list.className = 'preview-dropdown-panel history-change-list';
  const pageSize = 30;
  list.hidden = true;
  overlayScrollbar(list);
  function hideList() {
    list.hidden = true;
    counts.setAttribute('aria-expanded', 'false');
    list.replaceChildren();
  }
  function goTo(change: number) {
    if (!result?.stops.length) return;
    index = change;
    const stop = result.stops[index];
    left.scrollToLine(stop.left);
    right.scrollToLine(stop.right);
    fraction.textContent = (index + 1) + '/' + result.stops.length;
  }
  function showChanges(start: number) {
    if (!result) return;
    const stops = result.stops;
    const s = strings();
    // Bound DOM and source reads even for a file with thousands of changes.
    const end = Math.min(start + pageSize, stops.length);
    list.replaceChildren();
    const item = (label: string, run: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'preview-dropdown-option';
      button.textContent = label;
      button.addEventListener('click', run);
      list.append(button);
      return button;
    };
    if (start) item('↑ ' + (start - pageSize + 1) + '–' + start + ' / ' + stops.length, () => showChanges(start - pageSize));
    for (let i = start; i < end; i++) {
      const stop = stops[i];
      const added = !!result.right[stop.right];
      const line = added ? stop.right : stop.left;
      const label = (added ? '+ ' : '− ') + s.replacementReviewLine(line);
      const button = item(label, () => { hideList(); goTo(i); counts.focus(); });
      const excerpt = document.createElement('span');
      excerpt.textContent = (added ? right : left).lineExcerpt(line);
      button.append(excerpt);
      if (index === i) button.setAttribute('aria-current', 'true');
    }
    if (end < stops.length) item('↓ ' + (end + 1) + '–' + Math.min(end + pageSize, stops.length) + ' / ' + stops.length, () => showChanges(end));
    list.hidden = false;
    counts.setAttribute('aria-expanded', 'true');
    (list.querySelector<HTMLButtonElement>('[aria-current]') ?? list.querySelector('button'))?.focus();
  }
  counts.addEventListener('click', () => list.hidden ? showChanges(Math.max(0, Math.floor(index / pageSize)) * pageSize) : hideList());
  bar.append(list);
  bar.addEventListener('focusout', event => {
    if (!bar.contains(event.relatedTarget as Node | null)) hideList();
  }, { signal });
  bar.addEventListener('keydown', event => {
    if (list.hidden) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      hideList();
      counts.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const buttons = [...list.querySelectorAll('button')];
      const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    }
  }, { signal });
  function navigation(direction: number) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'format-button';
    button.append(createElement(direction < 0 ? ChevronUp : ChevronDown, { width: 15, height: 15 }));
    button.addEventListener('click', () => {
      if (!result?.stops.length) return;
      const count = result.stops.length;
      hideList();
      goTo(index < 0 ? direction < 0 ? count - 1 : 0 : (index + direction + count) % count);
    });
    return button;
  }

  const previous = navigation(-1);
  const next = navigation(1);
  bar.append(status, position, previous, next);

  function render() {
    const s = strings();
    hideList();
    previous.setAttribute('aria-label', previous.dataset.tooltip = s.historyPrevious);
    next.setAttribute('aria-label', next.dataset.tooltip = s.historyNext);
    position.hidden = previous.hidden = next.hidden = !result?.stops.length;
    if (!result || !result.stops.length) {
      status.textContent = result === undefined ? s.loading : result === null ? s.comparisonUnavailable : s.noChanges;
      return;
    }
    // Reserve the widest fraction before the first jump, including across digit boundaries.
    const total = result.stops.length;
    position.dataset.size = total + '/' + total;
    fraction.textContent = (index < 0 ? '–' : index + 1) + '/' + total;
    const added = document.createElement('span');
    added.className = 'history-added';
    added.textContent = '+' + result.added;
    const removed = document.createElement('span');
    removed.className = 'history-deleted';
    removed.textContent = '−' + result.removed;
    counts.replaceChildren(added, removed);
    status.replaceChildren(counts);
    const summary = s.addedCount(result.added) + ', ' + s.deletedCount(result.removed);
    status.setAttribute('aria-label', summary);
    counts.setAttribute('aria-label', s.historyChanges + ' · ' + summary);
    counts.dataset.tooltip = s.historyChanges;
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
      const target = comparisonScrollPosition(base ? result.toRight : result.toLeft, line, fraction);
      other.align(target.line, target.fraction);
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
      if (result) {
        left.clearMarks();
        right.clearMarks();
      }
      bar.replaceChildren();
    }
  };
}
