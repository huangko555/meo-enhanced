import { ArrowLeft, ChevronDown, LockKeyhole, Search, X, createElement } from 'lucide';
import type { DocumentVersionsRequest, DocumentVersionsResult } from '../../../src/protocol/documentVersions';
import type { GitBaselinePayload, GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { ChangesReviewBaseline } from '../application/changesReview';
import type { UiStrings } from '../application/uiLanguage';
import { versionTime } from '../application/versionTime';
import { commandIcons } from './commandIcons';
import { createRequestPrefix } from './requestIdentity';
import { alignDropdown } from './toolbarDropdown';

type Version = {
  key: string;
  label: () => string;
  detail?: () => string;
  date?: number | string;
  text?: string;
};
type Request = DocumentVersionsRequest | GitHistoryRequest | { type: 'closeGitHistory' };

export function createVersionHistory(options: {
  send(request: Request): void;
  strings(): UiStrings;
  createReader(parent: HTMLElement, text: string): {
    find(query: string, reverse: boolean): boolean;
    focus(): void;
    destroy(): void;
  };
  returnToEditor(): void;
}) {
  const strings = options.strings;
  const dialog = document.createElement('dialog');
  dialog.className = 'version-history';
  const toolbar = document.createElement('div');
  toolbar.className = 'mode-toolbar version-history-toolbar';
  const icon = (shape: typeof ArrowLeft) => createElement(shape, { width: 16, height: 16, 'aria-hidden': 'true' });
  const button = (parent: HTMLElement, className: string, run: () => void) => {
    const control = document.createElement('button');
    control.type = 'button';
    control.className = className;
    control.addEventListener('click', run);
    parent.append(control);
    return control;
  };
  const back = button(toolbar, 'version-history-back', () => close(true));
  const heading = document.createElement('strong');
  toolbar.append(heading);
  const selector = button(toolbar, 'preview-toolbar-dropdown version-history-select', () => toggleMenu(menu.hidden));
  selector.setAttribute('aria-haspopup', 'listbox');
  selector.setAttribute('aria-expanded', 'false');
  const name = document.createElement('span');
  selector.append(name, icon(ChevronDown));
  const locked = document.createElement('span');
  locked.className = 'version-history-locked';
  toolbar.append(locked);
  const find = button(toolbar, 'format-button', () => toggleFind(findBar.hidden));
  find.append(icon(Search));

  const menu = document.createElement('div');
  menu.className = 'preview-dropdown-panel version-history-menu';
  menu.hidden = true;
  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  menu.append(list);
  const more = button(menu, 'preview-dropdown-option version-history-more', () => loadPage(offset));
  const findBar = document.createElement('div');
  findBar.className = 'version-history-find';
  findBar.hidden = true;
  const input = document.createElement('input');
  input.type = 'text';
  const matches = document.createElement('span');
  findBar.append(input, matches);
  const prev = button(findBar, 'format-button', () => runFind(true));
  const next = button(findBar, 'format-button', () => runFind(false));
  const dismiss = button(findBar, 'format-button', () => toggleFind(false));
  prev.append(icon(commandIcons.findPrevious));
  next.append(icon(commandIcons.findNext));
  dismiss.append(icon(X));
  const status = document.createElement('div');
  status.className = 'version-history-status';
  status.setAttribute('role', 'status');
  const surface = document.createElement('div');
  surface.className = 'version-history-body';
  dialog.append(toolbar, menu, findBar, status, surface);

  let view: ReturnType<typeof options.createReader> | undefined;
  let versions: Version[] = [];
  let selected: Version | undefined;
  let preferred: ChangesReviewBaseline | null;
  let initialGit = false;
  let localId: string | undefined;
  let gitRequest: GitHistoryRequest | undefined;
  let offset = 0;
  let hasMore = false;
  let retry = false;
  let localTimer: number | undefined;
  let gitTimer: number | undefined;
  let problem: 'historyUnavailable' | 'historyEmpty' | 'loading' | undefined;

  const position = () => {
    if (menu.hidden) return;
    const bounds = selector.getBoundingClientRect();
    alignDropdown(menu, bounds);
    menu.style.top = bounds.bottom + 4 + 'px';
    menu.style.maxHeight = Math.max(0, window.innerHeight - bounds.bottom - 12) + 'px';
  };

  function toggleMenu(open: boolean) {
    menu.hidden = !open;
    selector.setAttribute('aria-expanded', String(open));
    if (!open) return;
    position();
    (list.querySelector<HTMLButtonElement>('[aria-selected=true]') ?? list.querySelector('button'))?.focus();
  }

  function render() {
    const s = strings();
    const focused = menu.contains(document.activeElement);
    const key = focused && document.activeElement instanceof HTMLElement ? document.activeElement.dataset.version : null;
    dialog.setAttribute('aria-label', s.versionHistory);
    back.replaceChildren(icon(ArrowLeft), s.returnToEditor);
    heading.textContent = s.versionHistory;
    locked.replaceChildren(icon(LockKeyhole), s.historyReadOnly);
    name.textContent = selected?.label() ?? s.loading;
    const detail = [selected?.detail?.(), versionTime(selected?.date, s.yesterday).full].filter(Boolean).join(' · ');
    selector.dataset.tooltip = [name.textContent, detail].filter(Boolean).join('\n');
    list.setAttribute('aria-label', s.versionHistory);
    find.setAttribute('aria-label', s.find);
    find.dataset.tooltip = s.find;
    prev.dataset.tooltip = s.previousMatch;
    next.dataset.tooltip = s.nextMatch;
    input.placeholder = s.find;
    find.setAttribute('aria-expanded', String(!findBar.hidden));
    input.setAttribute('aria-label', s.find);
    prev.setAttribute('aria-label', s.previousMatch);
    next.setAttribute('aria-label', s.nextMatch);
    dismiss.setAttribute('aria-label', s.closeFind);
    status.textContent = problem ? s[problem] : detail;
    status.hidden = !status.textContent;
    list.replaceChildren();
    let focus: HTMLButtonElement | undefined;
    let previousGroup = '';
    for (const version of versions) {
      const group = version.key.startsWith('git:') ? s.historyCommits
        : version.key === 'manual' ? s.historySnapshots : s.historyDocument;
      if (group !== previousGroup) {
        previousGroup = group;
        const section = document.createElement('div');
        section.className = 'changes-review-section-label';
        section.textContent = group;
        list.append(section);
      }
      const row = button(list, 'preview-dropdown-option', () => {
        toggleMenu(false);
        initialGit = false;
        select(version);
        selector.focus({ preventScroll: true });
      });
      row.dataset.version = version.key;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(selected === version));
      const label = document.createElement('span');
      label.textContent = version.label();
      row.append(label);
      const timestamp = versionTime(version.date, s.yesterday);
      if (timestamp.short) {
        const time = document.createElement('small');
        time.textContent = timestamp.short;
        row.append(time);
      }
      row.dataset.tooltip = [label.textContent, version.detail?.(), timestamp.full].filter(Boolean).join('\n');
      if (key === version.key) focus = row;
    }
    more.hidden = !hasMore && !retry && gitRequest?.action !== 'list';
    more.disabled = !!gitRequest;
    more.textContent = gitRequest?.action === 'list' ? s.loading : retry ? s.retryGitHistory : s.moreGitCommits;
    position();
    if (focused) (focus ?? (more.hidden || more.disabled ? list.querySelector('button') : more))?.focus({ preventScroll: true });
  }

  function toggleFind(open: boolean) {
    findBar.hidden = !open;
    find.setAttribute('aria-expanded', String(open));
    if (open) { input.focus(); input.select(); }
    else { view?.find('', false); view?.focus(); }
  }

  function runFind(reverse: boolean) {
    if (!view) return;
    const found = view.find(input.value, reverse);
    matches.textContent = input.value && !found ? strings().noMatches : '';
    input.focus();
  }

  function show(text: string) {
    // Never dispatch historical text into the editable document or its undo stack.
    view?.destroy();
    view = options.createReader(surface, text);
    matches.textContent = '';
    problem = undefined;
    render();
  }

  function select(version: Version) {
    selected = version;
    if (!findBar.hidden) toggleFind(false);
    if (version.text !== undefined) return show(version.text);
    view?.destroy();
    view = undefined;
    problem = 'loading';
    requestGit({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'read', oid: version.key.slice(4) });
  }

  function requestGit(request: GitHistoryRequest) {
    window.clearTimeout(gitTimer);
    gitRequest = request;
    gitTimer = window.setTimeout(() => accept({ type: 'gitHistoryResult', kind: 'error', reason: 'error', requestId: request.requestId }), 15000);
    render();
    options.send(request);
  }

  function loadPage(start: number) {
    retry = false;
    requestGit({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'list', offset: start });
  }

  function addCommit(entry: GitHistoryEntry, text?: string) {
    const key = 'git:' + entry.oid;
    const pinned = versions.find(v => v.key === key);
    if (pinned) {
      // Move the pinned row to its actual position once its page arrives.
      versions.splice(versions.indexOf(pinned), 1);
      versions.push(pinned);
    } else {
      versions.push({ key, label: () => entry.subject || strings().untitledCommit, detail: () => entry.author, date: entry.date, text });
    }
  }

  function chooseInitial() {
    if (selected || localId) return render();
    const current = versions[0]!;
    const git = versions.find(v => v.key.startsWith('git:') && v.text !== undefined)
      ?? versions.find(v => v.key.startsWith('git:'));
    const choice = preferred === 'git-head' ? git : versions.find(v => v.key === preferred && (v.key !== 'current-edit' || v.text !== current.text));
    if (!choice && preferred === 'git-head' && gitRequest) return render();
    const alternative = choice ?? versions.find(v => v.text !== current.text);
    if (alternative) {
      initialGit = !choice && alternative.text === undefined;
      return select(alternative);
    }
    if (gitRequest) return render();
    select(current);
    if (versions.every(v => v.key === 'current' || v.key === 'current-edit')) problem = 'historyEmpty';
    render();
  }

  function accept(message: DocumentVersionsResult | GitHistoryResult) {
    if (!dialog.open) return;
    if (message.type === 'documentVersionsResult') {
      if (message.requestId !== localId) return;
      window.clearTimeout(localTimer);
      localId = undefined;
      const local: Version[] = [];
      if (message.saved !== null) local.push({ key: 'current-edit', label: () => strings().currentEdits,
        text: message.saved.text, date: message.saved.modifiedAt });
      if (message.beforeEdits !== null) local.push({ key: 'recent-save', label: () => strings().recentSave,
        text: message.beforeEdits.text, date: message.beforeEdits.modifiedAt, detail: () => strings().historyBefore });
      if (message.snapshot) local.push({ key: 'manual', label: () => strings().manualSnapshot,
        text: message.snapshot.text, date: message.snapshot.updatedAt, detail: () => strings().historySnapshotInfo });
      versions.splice(1, 0, ...local);
      return chooseInitial();
    }
    if (message.requestId !== gitRequest?.requestId) return;
    window.clearTimeout(gitTimer);
    const request = gitRequest;
    gitRequest = undefined;
    if (message.kind === 'page') {
      offset += message.entries.length;
      hasMore = message.more;
      message.entries.forEach(entry => addCommit(entry));
    } else if (message.kind === 'error' && request.action === 'list') {
      retry = message.reason === 'error';
    } else if (request.action === 'read' && selected?.key === 'git:' + request.oid) {
      if (message.kind === 'text') {
        // A clean working copy often equals the newest commit. Try the prior file version once.
        if (initialGit && message.text.replace(/\r\n?/g, '\n') === versions[0]?.text) {
          initialGit = false;
          const older = versions[versions.indexOf(selected) + 1];
          if (older) return select(older);
        }
        initialGit = false;
        return show(message.text);
      }
      problem = 'historyUnavailable';
    }
    chooseInitial();
  }

  function close(restore: boolean) {
    if (!dialog.open) return;
    window.clearTimeout(localTimer);
    window.clearTimeout(gitTimer);
    window.removeEventListener('resize', position);
    options.send({ type: 'closeGitHistory' });
    dialog.close();
    dialog.remove();
    view?.destroy();
    view = selected = localId = gitRequest = undefined;
    versions = [];
    list.replaceChildren();
    if (restore) options.returnToEditor();
  }

  dialog.addEventListener('cancel', event => event.preventDefault());
  dialog.addEventListener('pointerdown', event => {
    if (event.target instanceof Node && !menu.contains(event.target) && !selector.contains(event.target)) toggleMenu(false);
  });
  dialog.addEventListener('keydown', event => {
    const key = event.key;
    if (event.isComposing) return;
    if (key === 'Escape') {
      event.preventDefault();
      if (!menu.hidden) { toggleMenu(false); selector.focus(); }
      else if (!findBar.hidden) toggleFind(false);
    } else if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'f') {
      event.preventDefault();
      toggleMenu(false);
      toggleFind(true);
    } else if ((event.ctrlKey || event.metaKey) && (/^s$/i.test(key) || (/^[zy]$/i.test(key) && event.target !== input))) {
      event.preventDefault();
    } else if (event.target === input && key === 'Enter') {
      event.preventDefault();
      runFind(event.shiftKey);
    } else if ((key === 'ArrowUp' || key === 'ArrowDown') && (event.target === selector || !menu.hidden)) {
      event.preventDefault();
      if (menu.hidden) return toggleMenu(true);
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    } else if (key === 'Tab' && !menu.hidden) {
      toggleMenu(false);
      selector.focus();
    }
  });
  input.addEventListener('input', () => runFind(false));

  return {
    open(text: string, baseline: ChangesReviewBaseline | null, git: GitBaselinePayload | null) {
      if (dialog.open) return;
      preferred = baseline;
      initialGit = false;
      versions = [{ key: 'current', label: () => strings().historyCurrent, detail: () => strings().historyAtOpen, text }];
      if (baseline === 'git-head' && git?.commit && git.headOid && typeof git.baseText === 'string') {
        addCommit({ ...git.commit, oid: git.headOid }, git.baseText);
      }
      offset = 0;
      hasMore = retry = false;
      input.value = '';
      findBar.hidden = true;
      toggleMenu(false);
      problem = 'loading';
      document.body.append(dialog);
      dialog.showModal();
      window.addEventListener('resize', position);
      localId = createRequestPrefix();
      localTimer = window.setTimeout(() => {
        localId = undefined;
        chooseInitial();
      }, 10000);
      options.send({ type: 'documentVersionsRequest', requestId: localId });
      loadPage(0);
      selector.focus();
    },
    isOpen: () => dialog.open,
    refreshLanguage() { if (dialog.open) render(); },
    destroy() { close(false); },
    accept
  };
}
