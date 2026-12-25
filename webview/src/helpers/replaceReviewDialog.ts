import { findIcons } from '../adapters/commandIcons';
import { createSelectionReviewDialog } from '../adapters/reviewDialog';
import type { ReplaceReview } from '../application/replaceReview';
import type { UiStrings } from '../application/uiLanguage';

const rowHeight = 40;
const overscan = 4;
const maximumUnvirtualizedRows = 32;
// A longer virtual list still needs a scroll range Chromium can lay out.
const maximumScrollHeight = 10_000_000;

export function createReplaceReviewDialog(getStrings: () => UiStrings, onApply: (replaced: number | null) => void) {
  const modal = createSelectionReviewDialog('replace-review-dialog', findIcons.review, closeReview);
  const { dialog, all, confirm } = modal;
  const viewport = document.createElement('div');
  viewport.className = 'replace-review-viewport';
  viewport.tabIndex = 0;
  viewport.setAttribute('role', 'region');
  viewport.setAttribute('aria-labelledby', modal.heading.id);
  const list = document.createElement('ul');
  list.style.setProperty('--replace-review-row-height', `${rowHeight}px`);
  viewport.append(list);
  modal.body.append(viewport);

  let review: ReplaceReview | null = null;
  let virtual = false;
  let allSelected = true;
  const exceptions = new Set<number>();
  const rows = new Map<number, { row: HTMLLIElement; checkbox: HTMLInputElement }>();
  const isSelected = (index: number) => allSelected !== exceptions.has(index);

  const updateStatus = () => {
    if (!review) return;
    const selected = allSelected ? review.count - exceptions.size : exceptions.size;
    modal.updateSelection(selected, review.count, getStrings().replacementReviewSelection(selected, review.count));
  };
  const setSelection = (selected: boolean) => {
    allSelected = selected;
    exceptions.clear();
    for (const { checkbox } of rows.values()) checkbox.checked = selected;
    updateStatus();
  };

  const scrollScale = (count: number) => {
    const height = count * rowHeight;
    const visible = viewport.clientHeight;
    return height > maximumScrollHeight ? (height - visible) / (maximumScrollHeight - visible) : 1;
  };

  const renderWindow = () => {
    if (!review) return;
    const { count } = review;
    if (!virtual && rows.size === count) return;
    const top = viewport.scrollTop * scrollScale(count);
    const start = virtual ? Math.max(0, Math.floor(top / rowHeight) - overscan) : 0;
    const end = virtual ? Math.min(count, Math.ceil((top + viewport.clientHeight) / rowHeight) + overscan) : count;
    list.style.setProperty('--replace-review-scroll-offset', `${viewport.scrollTop - top}px`);
    for (const [index, { row }] of rows) {
      if ((index < start || index >= end) && !row.contains(document.activeElement)) {
        row.remove();
        rows.delete(index);
      }
    }
    let next = list.firstElementChild;
    for (let index = start; index < end; index++) {
      while (next && Number((next as HTMLElement).dataset.matchIndex) < index) next = next.nextElementSibling;
      if (rows.has(index)) continue;
      const match = review.match(index);
      const row = document.createElement('li');
      row.dataset.matchIndex = String(index);
      row.classList.toggle('is-striped', index % 2 === 1);
      row.style.setProperty('--replace-review-row-position', `${index * rowHeight}px`);
      row.setAttribute('aria-posinset', String(index + 1));
      row.setAttribute('aria-setsize', String(count));
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = isSelected(index);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked === allSelected) exceptions.delete(index); else exceptions.add(index);
        updateStatus();
      });
      const line = document.createElement('span');
      line.className = 'replace-review-line';
      line.textContent = getStrings().replacementReviewLine(match.line);
      const text = document.createElement('span');
      text.className = 'replace-review-text';
      const before = document.createElement('span');
      before.textContent = match.before;
      const matchText = document.createElement('span');
      matchText.className = 'replace-review-match';
      const highlighted = document.createElement('mark');
      highlighted.className = 'meo-search-match';
      highlighted.textContent = match.replacement === undefined ? match.matched
        : (match.matched || '∅') + ' → ' + (match.replacement.length > 120 ? match.replacement.slice(0, 120) + '…' : match.replacement || '∅');
      matchText.append(highlighted);
      const after = document.createElement('span');
      after.textContent = match.after;
      text.append(before, matchText, after);
      const revealClippedExcerpt = (anchor: HTMLElement) => {
        if (!virtual) return;
        const clipped = [before, matchText, after].some(part => part.scrollWidth > part.clientWidth + 1);
        if (clipped) {
          anchor.dataset.tooltipKind = 'description';
          anchor.dataset.tooltipPositioning = 'dialog-side';
          anchor.dataset.tooltip = `${match.before}${match.matched}${match.after}`;
        } else delete anchor.dataset.tooltip;
      };
      text.addEventListener('pointerover', () => revealClippedExcerpt(text));
      checkbox.addEventListener('focus', () => revealClippedExcerpt(checkbox));
      label.append(checkbox, line, text);
      row.append(label);
      rows.set(index, { row, checkbox });
      list.insertBefore(row, next);
    }
  };
  const resize = new ResizeObserver(renderWindow);
  viewport.addEventListener('scroll', renderWindow, { passive: true });
  viewport.addEventListener('keydown', event => {
    const focused = (event.target as Element).closest<HTMLElement>('li[data-match-index]');
    if (!review || !focused || event.altKey || event.ctrlKey || event.metaKey) return;
    let index = Number(focused.dataset.matchIndex);
    if (event.key === 'ArrowUp') index--;
    else if (event.key === 'ArrowDown') index++;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = review.count - 1;
    else return;
    event.preventDefault();
    index = Math.max(0, Math.min(review.count - 1, index));
    if (!virtual) { rows.get(index)?.checkbox.focus(); return; }
    const scale = scrollScale(review.count), top = viewport.scrollTop * scale;
    const rowTop = index * rowHeight, bottom = rowTop + rowHeight;
    if (rowTop < top) viewport.scrollTop = Math.floor(rowTop / scale);
    else if (bottom > top + viewport.clientHeight) viewport.scrollTop = Math.ceil((bottom - viewport.clientHeight) / scale);
    renderWindow();
    rows.get(index)?.checkbox.focus({ preventScroll: true });
  });

  function closeReview() {
    if (!review) return;
    modal.dispose();
    resize.disconnect();
    list.replaceChildren();
    rows.clear();
    review = null;
    exceptions.clear();
  }

  all.addEventListener('change', () => setSelection(all.checked));
  confirm.addEventListener('click', () => {
    if (!review) return;
    const result = review.apply(isSelected);
    closeReview();
    onApply(result?.replaced ?? null);
  });

  return {
    open(nextReview: ReplaceReview, replacement: string, regex: boolean) {
      if (dialog.open) return;
      review = nextReview;
      virtual = review.count > maximumUnvirtualizedRows;
      list.toggleAttribute('data-virtual', virtual);
      allSelected = true;
      const strings = getStrings();
      modal.setLabels({
        title: strings.reviewReplacements, close: strings.closeReplacementReview,
        note: strings.replacementReviewNote(replacement, regex), selectAll: strings.selectAllReplacements,
        cancel: strings.cancelReplacementReview, confirm: strings.replace
      });
      list.style.height = virtual ? `${Math.min(review.count * rowHeight, maximumScrollHeight)}px` : '';
      updateStatus();
      modal.show();
      viewport.scrollTop = 0;
      renderWindow();
      resize.observe(viewport);
    },
    close: closeReview
  };
}
