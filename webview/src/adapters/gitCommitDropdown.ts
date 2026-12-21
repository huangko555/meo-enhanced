import type { GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { UiStrings } from '../application/uiLanguage';
import { recentVersionLimit, versionLines } from './versionOption';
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
  let remaining: GitHistoryEntry[] = [];
  let count = 0;
  let more = false;
  let pending: GitHistoryRequest | undefined;
  let timer: number | undefined;
  let failure: Extract<GitHistoryResult, { kind: 'error' }>['reason'] | undefined;

  function close() {
    window.clearTimeout(timer);
    pending = undefined;
    list.replaceChildren();
    count = 0;
    remaining = [];
    more = false;
    failure = undefined;
    send({ type: 'closeGitHistory' });
  }

  const updateFooter = () => {
    const text = strings();
    footer.hidden = !pending && !failure && !more && !remaining.length && count > 0;
    footer.disabled = !!pending || (!more && !failure && !remaining.length);
    footer.textContent = pending ? text.loading : failure ? text.gitHeadStatus(failure) + ' · ' + text.retryGitHistory
      : more || remaining.length ? text.moreVersions : text.gitHeadStatus('no-commits');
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
      remaining = [];
      updateFooter();
    }, 15000);
    updateFooter();
    send(message);
  };
  const load = () => request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'list', offset: count });

  const select = (oid: string | null) =>
    request({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'select', oid });

  const addOption = (entry: GitHistoryEntry) => {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'preview-dropdown-option';
    option.setAttribute('role', 'option');
    option.setAttribute('aria-selected', String(entry.oid === selected()?.oid));
    option.append(versionLines(entry.subject || strings().untitledCommit, entry.author, entry.date, strings()));
    option.addEventListener('click', () => {
      if (entry.oid === selected()?.oid) closePicker();
      else select(entry.oid);
    });
    list.append(option);
    return option;
  };

  footer.addEventListener('click', () => {
    if (failure) {
      count = 0;
      remaining = [];
      list.replaceChildren();
    }
    if (remaining.length) {
      const [first] = remaining.map(addOption);
      remaining = [];
      updateFooter();
      first?.focus();
    } else load();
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
      const append = count > 0;
      count += message.entries.length;
      more = message.more;
      const pin = selected();
      const entries = message.entries.filter(entry => entry.oid !== pin?.oid);
      if (!append && pin && !message.entries.slice(0, recentVersionLimit).some(entry => entry.oid === pin.oid)) addOption(pin);
      const shown = append ? entries : message.entries.slice(0, recentVersionLimit);
      if (!append) remaining = message.entries.slice(recentVersionLimit).filter(entry => entry.oid !== pin?.oid);
      const added = shown.map(addOption);
      updateFooter();
      if (append && added[0]) {
        added[0].focus({ preventScroll: true });
        added[0].scrollIntoView({ block: 'nearest' });
      }
    }
  };
}
