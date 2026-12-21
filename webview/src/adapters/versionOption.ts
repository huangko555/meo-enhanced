import { alignDropdown } from './toolbarDropdown';
import { versionTime } from '../application/versionTime';
import type { UiStrings } from '../application/uiLanguage';
import type { SnapshotInfo } from '../../../src/protocol/documentVersions';

export const recentVersionLimit = 3;

export function newestCommitFirst(a: { date?: string | number }, b: { date?: string | number }) {
  const stamp = (date?: string | number) => typeof date === 'number' ? date : Date.parse(date ?? '') || 0;
  return stamp(b.date) - stamp(a.date);
}

export function snapshotLabel(item: SnapshotInfo, s: UiStrings) {
  return item.kind === 'manual' ? s.manualSnapshot : s.recoverySnapshot;
}

function menuText(text: string) {
  const line = document.createElement('span');
  line.textContent = line.dataset.tooltip = text;
  line.dataset.tooltipKind = 'fulltext';
  return line;
}

export function snapshotTime(item: SnapshotInfo, s: UiStrings, compact = false) {
  const { short, full } = versionTime(item.updatedAt, s.yesterday);
  const clock = full.slice(-5) + ':' + String(new Date(item.updatedAt).getSeconds()).padStart(2, '0');
  if (compact && short.includes(':')) return clock;
  return (short === s.yesterday ? s.yesterday : full.slice(0, 10)) + ' ' + clock;
}

export function snapshotOption(item: SnapshotInfo, s: UiStrings) {
  const label = document.createElement('span');
  label.className = 'version-history-label version-snapshot';
  const time = document.createElement('time');
  time.dateTime = new Date(item.updatedAt).toISOString();
  time.textContent = snapshotTime(item, s, true);
  label.append(menuText(snapshotLabel(item, s)), ' ', time);
  return label;
}

export function appendVersionLabel(row: HTMLButtonElement, title: string, detail?: string) {
  const label = document.createElement('span');
  label.className = 'version-history-label';
  label.textContent = title;
  row.append(label);
  if (detail) {
    row.dataset.tooltip = detail;
    row.dataset.tooltipKind = 'description';
    row.setAttribute('aria-description', detail);
  }
}

export function versionLines(title: string, description: string | undefined, date: string | number | undefined,
  s: UiStrings) {
  const lines = document.createElement('span');
  lines.className = 'version-history-lines';
  const info = document.createElement('small');
  if (description) info.append(menuText(description));
  const timestamp = versionTime(date, s.yesterday);
  if (timestamp.full) {
    const time = document.createElement('time');
    if (typeof date === 'string') time.dateTime = date;
    else if (date !== undefined) time.dateTime = new Date(date).toISOString();
    time.textContent = timestamp.short === s.yesterday ? s.yesterday + ' ' + timestamp.full.slice(-5) : timestamp.full;
    info.append(time);
  }
  lines.append(menuText(title), info);
  return lines;
}

export function createVersionDropdownPositioner(panel: HTMLElement) {
  let alignedWidth: number | undefined;
  return (bounds?: DOMRectReadOnly) => {
    if (!bounds) { alignedWidth = undefined; return; }
    // The trigger can resize while a selection or a diff is still being resolved.
    if (alignedWidth !== window.innerWidth) {
      alignDropdown(panel, bounds);
      alignedWidth = window.innerWidth;
    }
    const below = window.innerHeight - bounds.bottom - 12;
    const above = bounds.top - 12;
    panel.style.maxHeight = Math.max(above, below, 0) + 'px';
    const up = above > below && panel.offsetHeight > below;
    panel.style.top = (up ? bounds.top - panel.offsetHeight - 4 : bounds.bottom + 4) + 'px';
  };
}
