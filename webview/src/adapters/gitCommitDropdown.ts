import type { GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { UiStrings } from '../application/uiLanguage';
import { versionTime } from '../application/versionTime';
import { alignDropdown } from './toolbarDropdown';
import { overlayScrollbar } from './overlayScrollbar';
import { createRequestPrefix } from './requestIdentity';

export type GitHistoryIntent = GitHistoryRequest | { type: 'closeGitHistory' };

export function createGitCommitDropdown(
  anchor: HTMLButtonElement,
  strings: () => UiStrings,
  selected: () => GitHistoryEntry | null,
  send: (intent: GitHistoryIntent | { type: 'selectBaseline'; baseline: 'git-head' }) => void
) {
  const panel = document.createElement('div');
  panel.className = 'preview-dropdown-panel git-history-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  overlayScrollbar(list);
  const footer = document.createElement('button');
  footer.type = 'button';
  footer.className = 'preview-dropdown-option preview-dropdown-footer';
  panel.append(list, footer);
  document.body.append(panel);

  let count = 0;
  let more = false;
  let pending: GitHistoryRequest | undefined;
  let timer: number | undefined;
  let failure: Extract<GitHistoryResult, { kind: 'error' }>['reason'] | undefined;

  const position = () => {
    if (panel.hidden) return;
    const bounds = anchor.getBoundingClientRect();
    if (!bounds.width) return close();
    const below = window.innerHeight - bounds.bottom - 12;
    const above = bounds.top - 12;
    panel.style.maxHeight = Math.max(above, below, 0) + 'px';
    alignDropdown(panel, bounds);
    const up = panel.offsetHeight > below && above > below;
    panel.style.top = (up ? bounds.top - panel.offsetHeight - 4 : bounds.bottom + 4) + 'px';
  };

  function close(restore = false) {
    if (panel.hidden) return;
    window.clearTimeout(timer);
    pending = undefined;
    panel.hidden = true;
    list.replaceChildren();
    count = 0;
    more = false;
    failure = undefined;
    anchor.setAttribute('aria-expanded', 'false');
    if (restore) anchor.focus({ preventScroll: true });
    send({ type: 'closeGitHistory' });
  }

  const updateFooter = () => {
    const text = strings();
    footer.hidden = !pending && !failure && !more && count > 0;
    footer.disabled = !!pending || (!more && !failure);
    footer.textContent = pending ? text.loading : failure ? text.gitHeadStatus(failure) + ' · ' + text.retryGitHistory
      : more ? text.moreGitCommits : text.gitHeadStatus('no-commits');
    position();
  };

  const request = (message: GitHistoryRequest) => {
    // A slow history lookup must never block switching back to the latest commit.
    if (pending && (pending.action === 'select' || message.action !== 'select')) return;
    window.clearTimeout(timer);
    pending = message;
    failure = undefined;
    timer = window.setTimeout(() => {
      pending = undefined;
      failure = 'error';
      send({ type: 'closeGitHistory' });
      count = 0;
      list.replaceChildren();
      addOption();
      updateFooter();
    }, 15000);
    updateFooter();
    send(message);
  };
  const load = () => request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'list', offset: count });

  const addOption = (entry?: GitHistoryEntry) => {
    const oid = entry?.oid ?? null;
    const active = oid === (selected()?.oid ?? null);
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'preview-dropdown-option';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(active));
    const title = document.createElement('span');
    title.textContent = entry ? entry.subject || strings().untitledCommit : strings().gitHead;
    option.append(title);
    if (entry) {
      const date = document.createElement('time');
      date.dateTime = entry.date;
      const timestamp = versionTime(entry.date, strings().yesterday);
      date.textContent = timestamp.short;
      option.append(date);
      option.dataset.tooltip = [title.textContent, entry.author + ' · ' + timestamp.full].join('\n');
    } else {
      option.dataset.tooltip = strings().followGitHead;
    }
    option.addEventListener('click', () => {
      if (entry && active) {
        close(true);
        send({ type: 'selectBaseline', baseline: 'git-head' });
      } else {
        request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'select', oid });
      }
    });
    list.append(option);
    return option;
  };

  const open = () => {
    if (!panel.hidden) return;
    panel.hidden = false;
    list.setAttribute('aria-label', strings().gitHeadOption);
    anchor.setAttribute('aria-expanded', 'true');
    addOption();
    load();
  };

  footer.addEventListener('click', () => {
    if (failure) {
      count = 0;
      list.replaceChildren();
      addOption();
    }
    load();
  });
  const navigate = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      open();
      const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')];
      const index = buttons.indexOf(event.target as HTMLButtonElement);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const active = list.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      const next = index < 0 ? active ?? buttons[0] : buttons[(index + delta + buttons.length) % buttons.length];
      next?.focus();
    } else if (event.key === 'Tab' && !panel.hidden) {
      close(true);
    }
  };
  panel.addEventListener('keydown', navigate);

  return {
    panel, close, position, navigate,
    toggle() { if (panel.hidden) open(); else close(true); },
    accept(message: GitHistoryResult) {
      if (message.requestId !== pending?.requestId || message.kind === 'text') return;
      window.clearTimeout(timer);
      pending = undefined;
      if (message.kind === 'selected') return close(true);
      if (message.kind === 'error') {
        failure = message.reason;
        updateFooter();
        return;
      }
      const append = count > 0;
      count += message.entries.length;
      more = message.more;
      // Keep a pin older than the first page visible without duplicating it on later pages.
      const pin = selected();
      if (!append && pin && !message.entries.some(entry => entry.oid === pin.oid)) addOption(pin);
      const added = message.entries.filter(entry => !append || entry.oid !== pin?.oid).map(addOption);
      updateFooter();
      if (append && added[0]) {
        added[0].focus({ preventScroll: true });
        added[0].scrollIntoView({ block: 'nearest' });
      }
    },
    destroy() {
      close();
      panel.remove();
    }
  };
}
