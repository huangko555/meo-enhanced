import { createElement, Plus, Trash2, Check } from 'lucide';
import type { SnapshotAction, SnapshotInfo, SnapshotValue } from '../../../src/protocol/documentVersions';
import type { RequestResult } from '../../../src/protocol/requestResult';
import type { UiStrings } from '../application/uiLanguage';
import { overlayScrollbar } from './overlayScrollbar';
import { positionVersionDropdown, snapshotDetail, snapshotLabel, versionLines } from './versionOption';

export function createSnapshotDropdown(anchor: HTMLButtonElement, options: {
  strings(): UiStrings;
  selected(): number | null;
  request(action: SnapshotAction): Promise<RequestResult<SnapshotValue>>;
  create(): void;
  changed(): void;
}) {
  const panel = document.createElement('div');
  panel.className = 'preview-dropdown-panel snapshot-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'menu');
  const list = document.createElement('div');
  list.className = 'snapshot-entries';
  overlayScrollbar(list);
  const create = document.createElement('button');
  create.type = 'button';
  create.className = 'preview-dropdown-option';
  create.dataset.action = 'create-snapshot';
  create.setAttribute('role', 'menuitem');
  panel.append(create, list);
  document.body.append(panel);
  let items: SnapshotInfo[] = [];
  let generation = 0;
  const icon = (shape: typeof Plus) => createElement(shape, { width: 15, height: 15, 'aria-hidden': 'true' });
  const position = () => {
    if (!panel.hidden) positionVersionDropdown(panel, anchor.getBoundingClientRect());
  };
  function close(focus = false) {
    if (panel.hidden) return;
    generation++;
    panel.hidden = true;
    anchor.setAttribute('aria-expanded', 'false');
    options.changed();
    if (focus && anchor.isConnected) anchor.focus({ preventScroll: true });
  }
  function render() {
    const s = options.strings();
    list.replaceChildren();
    for (const item of items) {
      const row = document.createElement('div');
      row.className = 'changes-review-split-row';
      const choose = document.createElement('button');
      choose.type = 'button';
      choose.className = 'changes-review-snapshot-select';
      choose.setAttribute('role', 'menuitemradio');
      const checked = options.selected() === item.updatedAt;
      choose.setAttribute('aria-checked', String(checked));
      choose.append(versionLines(snapshotLabel(item, s), snapshotDetail(item, s), item.updatedAt, s, item));
      if (checked) choose.append(icon(Check));
      choose.addEventListener('click', () => {
        close(true);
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
      row.append(choose, remove);
      list.append(row);
    }
    position();
  }
  async function load(action: SnapshotAction) {
    const id = ++generation;
    const result = await options.request(action);
    if (generation !== id || panel.hidden) return;
    if (!result.ok) {
      if (action.action === 'list') list.textContent = options.strings().historyUnavailable;
    } else if (!result.value.cancelled) {
      items = result.value.snapshots;
      options.changed();
      render();
      const selected = list.querySelector<HTMLElement>('[aria-checked=true]');
      if (selected) selected.scrollIntoView({ block: 'nearest' });
      if (document.activeElement === create || action.action === 'delete') (selected ?? create).focus({ preventScroll: true });
    }
    position();
  }
  function open() {
    if (!panel.hidden) return;
    const s = options.strings();
    panel.setAttribute('aria-label', s.historySnapshots);
    create.replaceChildren(icon(Plus), s.captureSnapshot);
    list.textContent = s.loading;
    panel.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    options.changed();
    position();
    create.focus({ preventScroll: true });
    void load({ action: 'list' });
  }
  create.addEventListener('click', () => { close(true); options.create(); });
  function navigate(event: KeyboardEvent) {
    if (event.key === 'Tab' && !panel.hidden) return close(true);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (panel.hidden) return open();
    const buttons = [...panel.querySelectorAll('button')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + buttons.length + (event.key === 'ArrowUp' ? -1 : 1)) % buttons.length]?.focus();
  }
  panel.addEventListener('keydown', navigate);
  return {
    panel, open, close, navigate, position,
    selected: () => items.find(item => item.updatedAt === options.selected()),
    destroy() { generation++; panel.remove(); }
  };
}
