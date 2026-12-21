import type { GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { UiStrings } from '../application/uiLanguage';
import { newestCommitFirst, recentVersionLimit, versionLines } from './versionOption';
import { createRequestPrefix } from './requestIdentity';

export type GitHistoryIntent = GitHistoryRequest | { type: 'closeGitHistory' };

export function createGitCommitSection(
  strings: () => UiStrings,
  selected: () => GitHistoryEntry | null,
  send: (intent: GitHistoryIntent) => void,
  closePicker: () => void,
  position: () => void
) {
  const panel = document.createElement('div');
  panel.className = 'git-history-panel';
  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  const footer = document.createElement('button');
  footer.type = 'button';
  footer.className = 'preview-dropdown-option preview-dropdown-footer';
  panel.append(list, footer);
  const entries: GitHistoryEntry[] = [];
  const rows = new Map<string, HTMLButtonElement>();
  let collapsed = true;
  let hasHidden = false;
  let more = false;
  let pending: GitHistoryRequest | undefined;
  let timer: number | undefined;
  let failure: Extract<GitHistoryResult, { kind: 'error' }>['reason'] | undefined;

  function clearList() {
    list.replaceChildren();
    entries.length = 0;
    rows.clear();
    collapsed = true;
    hasHidden = false;
    more = false;
  }

  function close() {
    window.clearTimeout(timer);
    pending = undefined;
    clearList();
    failure = undefined;
    send({ type: 'closeGitHistory' });
  }

  const updateFooter = () => {
    const text = strings();
    footer.hidden = !pending && !failure && !more && !hasHidden && rows.size > 0;
    footer.disabled = !!pending || (!more && !failure && !hasHidden);
    footer.textContent = pending ? text.loading : failure ? text.gitHeadStatus(failure) + ' · ' + text.retryGitHistory
      : more || hasHidden ? text.moreVersions : text.gitHeadStatus('no-commits');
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
      clearList();
      updateFooter();
    }, 15000);
    if (message.action === 'select') footer.disabled = true;
    else updateFooter();
    send(message);
  };
  const load = () => request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'list', offset: entries.length });

  const select = (oid: string | null) =>
    request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'select', oid });

  const addOption = (entry: GitHistoryEntry) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'preview-dropdown-option';
    option.dataset.tooltipGroup = '';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(entry.oid === selected()?.oid));
    option.append(versionLines(entry.subject || strings().untitledCommit, entry.author, entry.date, strings()));
    option.addEventListener('click', () => {
      if (entry.oid === selected()?.oid) closePicker();
      else select(entry.oid);
    });
    rows.set(entry.oid, option);
    return option;
  };

  function showEntries() {
    const pin = selected();
    // The selected commit can be on a later page. It never advances the Git cursor.
    const visible = entries.filter((entry, index) => !collapsed || index < recentVersionLimit || entry.oid === pin?.oid);
    hasHidden = visible.length < entries.length;
    if (pin && !visible.some(entry => entry.oid === pin.oid)) {
      visible.push(pin);
      visible.sort(newestCommitFirst);
    }
    let firstNew: HTMLButtonElement | undefined;
    for (const [index, entry] of visible.entries()) {
      let row = rows.get(entry.oid);
      if (!row) {
        row = addOption(entry);
        firstNew ??= row;
      }
      const current = list.children.item(index);
      if (current !== row) list.insertBefore(row, current);
    }
    updateFooter();
    return firstNew;
  }

  footer.addEventListener('click', () => {
    if (failure) clearList();
    if (!hasHidden) return load();
    collapsed = false;
    showEntries()?.focus();
  });
  return {
    panel, close, select,
    open() {
      list.setAttribute('aria-label', strings().compareWithCommit);
      load();
    },
    accept(message: GitHistoryResult) {
      if (message.requestId !== pending?.requestId || message.kind === 'text') return;
      window.clearTimeout(timer);
      pending = undefined;
      if (message.kind === 'selected') return closePicker();
      if (message.kind === 'error') {
        failure = message.reason;
        updateFooter();
        return;
      }
      const append = entries.length > 0;
      if (append) collapsed = false;
      entries.push(...message.entries);
      entries.sort(newestCommitFirst);
      more = message.more;
      const first = showEntries();
      if (append && first) {
        first.focus({ preventScroll: true });
        first.scrollIntoView({ block: 'nearest' });
      }
    }
  };
}
