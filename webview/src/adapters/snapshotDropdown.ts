import { createElement, Camera, Trash2, Check } from 'lucide';
import type { SnapshotAction, SnapshotInfo, SnapshotValue } from '../../../src/protocol/documentVersions';
import type { RequestResult } from '../../../src/protocol/requestResult';
import type { UiStrings } from '../application/uiLanguage';
import { createSplitButton } from './splitButton';
import { recentVersionLimit, snapshotOption } from './versionOption';

const cameraPlus: typeof Camera = [
  ...Camera.filter(([shape]) => shape !== 'circle'),
  ['path', { d: 'M8.5 13h7M12 9.5v7' }]
];

export function createSnapshotSection(options: {
  strings(): UiStrings;
  selected(): number | null;
  request(action: SnapshotAction): Promise<RequestResult<SnapshotValue>>;
  create(): void;
  changed(): void;
  close(): void;
}) {
  const panel = document.createElement('div');
  panel.className = 'snapshot-panel';
  panel.setAttribute('role', 'group');
  const list = document.createElement('div');
  list.className = 'snapshot-entries';
  let expanded = false;
  const create = document.createElement('button');
  create.type = 'button';
  create.className = 'preview-dropdown-option';
  create.dataset.action = 'create-snapshot';
  create.setAttribute('role', 'menuitem');
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'preview-dropdown-option preview-dropdown-footer';
  more.addEventListener('click', () => {
    expanded = true;
    render();
    list.querySelectorAll<HTMLButtonElement>('.changes-review-snapshot-select')[recentVersionLimit]?.focus();
  });
  panel.append(create, list, more);
  let items: SnapshotInfo[] | undefined;
  let renderedSelection: number | null = null;
  let generation = 0;
  let cancelDeletion: (() => void) | undefined;
  const icon = (shape: typeof Camera) => createElement(shape, { width: 16, height: 16, 'aria-hidden': 'true' });
  function deleteButton(item: SnapshotInfo, label: string, s: UiStrings) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'changes-review-split-action';
    remove.setAttribute('role', 'menuitem');
    remove.dataset.tooltipPlacement = 'top';
    remove.dataset.tooltipLiveUpdate = 'true';
    const trash = icon(Trash2);
    let timer: number;
    function reset() {
      window.clearTimeout(timer);
      cancelDeletion = undefined;
      delete remove.dataset.emphasis;
      remove.dataset.tooltip = s.deleteSnapshot;
      remove.setAttribute('aria-label', s.deleteSnapshot + ' · ' + label);
      remove.replaceChildren(trash);
    }
    reset();
    remove.addEventListener('click', () => {
      if (cancelDeletion === reset) {
        reset();
        remove.disabled = true;
        void load({ action: 'delete', updatedAt: item.updatedAt }).finally(() => { remove.disabled = false; });
        return;
      }
      cancelDeletion?.();
      remove.focus({ preventScroll: true });
      remove.dataset.emphasis = 'danger';
      remove.dataset.tooltip = s.deleteSnapshotWarning;
      remove.setAttribute('aria-label', s.confirmDeleteSnapshot + ' · ' + label + ' · ' + s.deleteSnapshotWarning);
      remove.replaceChildren(s.confirmDeleteSnapshot);
      cancelDeletion = reset;
      timer = window.setTimeout(reset, 3000);
    });
    remove.addEventListener('blur', () => { if (cancelDeletion === reset) reset(); });
    remove.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
      if (event.key === 'Escape' && cancelDeletion === reset) {
        event.preventDefault();
        event.stopPropagation();
        reset();
      }
    });
    return remove;
  }
  function render() {
    if (!items) return;
    const s = options.strings();
    cancelDeletion?.();
    list.replaceChildren();
    renderedSelection = options.selected();
    const visible = items.filter((item, i) => expanded || i < recentVersionLimit || item.updatedAt === renderedSelection);
    more.hidden = visible.length === items.length;
    more.textContent = s.moreVersions;
    for (const item of visible) {
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'changes-review-snapshot-select';
      choose.dataset.tooltipGroup = '';
      choose.setAttribute('role', 'menuitemradio');
      const checked = renderedSelection === item.updatedAt;
      choose.setAttribute('aria-checked', String(checked));
      choose.append(snapshotOption(item, s));
      if (checked) choose.append(icon(Check));
      choose.addEventListener('click', () => {
        options.close();
        if (!checked) void options.request({ action: 'select', updatedAt: item.updatedAt });
      });
      list.append(createSplitButton(choose, deleteButton(item, choose.textContent, s), 'menu'));
    }
    options.changed();
  }
  async function load(action: SnapshotAction) {
    const id = ++generation;
    const result = await options.request(action);
    if (generation !== id) return;
    if (!result.ok) {
      if (action.action === 'list') {
        items = undefined;
        more.hidden = true;
        list.textContent = options.strings().historyUnavailable;
        options.changed();
      }
    } else if (!result.value.cancelled) {
      const next = result.value.snapshots;
      if (action.action === 'list' && renderedSelection === options.selected() && items?.length === next.length &&
        items.every((item, i) => item.updatedAt === next[i].updatedAt && item.kind === next[i].kind)) return;
      items = next;
      render();
      if (action.action === 'delete') create.focus({ preventScroll: true });
    }
  }
  function open() {
    expanded = false;
    more.hidden = true;
    const s = options.strings();
    panel.setAttribute('aria-label', s.compareWithSnapshot);
    create.replaceChildren(icon(cameraPlus), s.captureSnapshot);
    // Reopening should not collapse the snapshot group and move Git rows under the pointer.
    if (items) render();
    else list.textContent = s.loading;
    void load({ action: 'list' });
  }
  create.addEventListener('click', () => { options.close(); options.create(); });
  return {
    panel, open, close() { generation++; cancelDeletion?.(); list.replaceChildren(); },
    selected: () => items?.find(item => item.updatedAt === options.selected())
  };
}
