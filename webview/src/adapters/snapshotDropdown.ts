import { createElement, Camera, Trash2, Check } from 'lucide';
import type { SnapshotAction, SnapshotInfo, SnapshotValue } from '../../../src/protocol/documentVersions';
import type { RequestResult } from '../../../src/protocol/requestResult';
import type { UiStrings } from '../application/uiLanguage';
import { createSplitButton } from './splitButton';
import { snapshotDetail, snapshotLabel, recentVersionLimit, versionLines } from './versionOption';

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
  let items: SnapshotInfo[] = [];
  let generation = 0;
  const icon = (shape: typeof Camera) => createElement(shape, { width: 16, height: 16, 'aria-hidden': 'true' });
  function render() {
    const s = options.strings();
    list.replaceChildren();
    const visible = items.filter((item, i) => expanded || i < recentVersionLimit || item.updatedAt === options.selected());
    more.hidden = visible.length === items.length;
    more.textContent = s.moreVersions;
    for (const item of visible) {
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'changes-review-snapshot-select';
      choose.setAttribute('role', 'menuitemradio');
      const checked = options.selected() === item.updatedAt;
      choose.setAttribute('aria-checked', String(checked));
      choose.append(versionLines(snapshotLabel(item, s), snapshotDetail(item, s), item.updatedAt, s, item));
      if (checked) choose.append(icon(Check));
      choose.addEventListener('click', () => {
        options.close();
        if (!checked) void options.request({ action: 'select', updatedAt: item.updatedAt });
      });
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'changes-review-split-action';
      remove.setAttribute('role', 'menuitem');
      remove.dataset.tooltip = s.deleteSnapshot;
      remove.setAttribute('aria-label', s.deleteSnapshot + ' · ' + choose.textContent);
      remove.append(icon(Trash2));
      remove.addEventListener('click', () => void load({ action: 'delete', updatedAt: item.updatedAt }));
      list.append(createSplitButton(choose, remove, 'menu'));
    }
    options.changed();
  }
  async function load(action: SnapshotAction) {
    const id = ++generation;
    const result = await options.request(action);
    if (generation !== id) return;
    if (!result.ok) {
      if (action.action === 'list') list.textContent = options.strings().historyUnavailable;
    } else if (!result.value.cancelled) {
      items = result.value.snapshots;
      render();
      if (action.action === 'delete') create.focus({ preventScroll: true });
    }
  }
  function open() {
    expanded = false;
    more.hidden = true;
    const s = options.strings();
    panel.setAttribute('aria-label', s.historySnapshots);
    create.replaceChildren(icon(cameraPlus), s.captureSnapshot);
    list.textContent = s.loading;
    void load({ action: 'list' });
  }
  create.addEventListener('click', () => { options.close(); options.create(); });
  return {
    panel, open, close() { generation++; list.replaceChildren(); },
    selected: () => items.find(item => item.updatedAt === options.selected())
  };
}
