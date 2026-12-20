import { ArrowLeft, ArrowLeftRight, LockKeyhole, X, createElement } from 'lucide';
import type { DocumentVersionsRequest, DocumentVersionsResult } from '../../../src/protocol/documentVersions';
import type { GitBaselinePayload, GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { ChangesReviewBaseline } from '../application/changesReview';
import type { UiStrings } from '../application/uiLanguage';
import { versionTime } from '../application/versionTime';
import { createRequestPrefix } from './requestIdentity';
import { alignDropdown, createToolbarDropdownTrigger } from './toolbarDropdown';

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
  createReader(dialog: HTMLDialogElement, toolbar: HTMLElement, surface: HTMLElement,
    diffBar: HTMLElement, bars: { base: HTMLElement; target: HTMLElement }, onSideChange: (side: 'base' | 'target') => void): {
    selectSide(side: 'base' | 'target'): void;
    open(): void;
    show(base: Version, other?: Version, focusTarget?: boolean): void;
    close(): void;
    refreshLanguage(): void;
    shortcut(event: KeyboardEvent): boolean;
  };
  returnToEditor(): void;
}) {
  const strings = options.strings;
  const dialog = document.createElement('dialog');
  dialog.className = 'version-history editor-root';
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
  const bars = { base: document.createElement('div'), target: document.createElement('div') };
  for (const side of ['base', 'target'] as const) {
    bars[side].className = 'mode-toolbar history-pane-toolbar';
    bars[side].dataset.side = side;
  }
  function picker(side: 'base' | 'target') {
    const control = document.createElement('div');
    control.className = 'preview-select-control version-history-control';
    const caption = document.createElement('span');
    caption.className = 'preview-select-label';
    const { trigger, value } = createToolbarDropdownTrigger('version-history-select');
    trigger.dataset.side = side;
    trigger.setAttribute('aria-controls', 'version-history-options');
    trigger.addEventListener('click', () => toggleMenu(menu.hidden || selector !== trigger, trigger));
    value.dataset.tooltipKind = 'fulltext';
    trigger.prepend(caption);
    control.append(trigger);
    toolbar.append(control);
    return { control, caption, trigger, value };
  }
  const base = picker('base');
  const other = picker('target');
  bars.target.append(other.control);
  const setBase = button(bars.target, 'version-history-set-base', () => {
    if (!target || !selected) return;
    [selected, target] = [target, selected];
    markSide(activeSide === 'base' ? 'target' : 'base');
    present();
  });
  function closePane(side: 'base' | 'target') {
    if (!target) return;
    if (side === 'base') selected = target;
    target = undefined;
    selector = base.trigger;
    markSide('base');
    present();
    base.trigger.focus({ preventScroll: true });
  }
  const closeBase = button(bars.base, 'format-button history-close', () => closePane('base'));
  const closeTarget = button(bars.target, 'format-button history-close', () => closePane('target'));
  let selector = base.trigger;
  let activeSide: 'base' | 'target' = 'base';
  function markSide(side: 'base' | 'target') {
    activeSide = side;
    for (const trigger of [base.trigger, other.trigger]) {
      if (target && trigger.dataset.side === side) trigger.setAttribute('aria-current', 'true');
      else trigger.removeAttribute('aria-current');
    }
  }
  const compare = button(toolbar, 'preview-toolbar-action version-history-compare', () => toggleMenu(menu.hidden || selector !== compare, compare));
  compare.setAttribute('aria-haspopup', 'listbox');
  compare.setAttribute('aria-controls', 'version-history-options');
  compare.setAttribute('aria-expanded', 'false');
  const locked = document.createElement('span');
  locked.className = 'version-history-locked';
  toolbar.append(locked);

  function updateLabels() {
    const s = strings();
    for (const [item, shape, label, compact] of [
      [back, ArrowLeft, s.returnToEditor, window.innerWidth <= 820],
      [compare, ArrowLeftRight, s.historyCompare, window.innerWidth <= 480],
      [closeBase, X, s.historyCloseBase, true],
      [closeTarget, X, s.historyCloseTarget, true],
      [locked, LockKeyhole, s.historyReadOnly, window.innerWidth <= 660]
    ] as const) {
      if (item.getAttribute('aria-label') === label && item.hasAttribute('data-tooltip') === compact) continue;
      item.setAttribute('aria-label', label);
      item.replaceChildren(icon(shape));
      if (compact) item.dataset.tooltip = label;
      else {
        delete item.dataset.tooltip;
        item.append(label);
      }
    }
    if (setBase.getAttribute('aria-label') !== s.historySetBase) {
      setBase.setAttribute('aria-label', s.historySetBase);
      setBase.dataset.tooltip = s.historySetBaseHint;
      setBase.replaceChildren(icon(ArrowLeftRight), s.historySetBase);
    }
  }

  const menu = document.createElement('div');
  menu.className = 'preview-dropdown-panel version-history-menu';
  menu.hidden = true;
  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  list.id = 'version-history-options';
  menu.append(list);
  const more = button(menu, 'preview-dropdown-option version-history-more', () => loadPage(offset));
  const status = document.createElement('div');
  status.className = 'version-history-status';
  status.setAttribute('role', 'status');
  const surface = document.createElement('div');
  surface.className = 'version-history-body editor-wrapper';
  const diffBar = document.createElement('div');
  diffBar.className = 'history-diff-bar';
  locked.before(status, diffBar);
  dialog.append(toolbar, menu, surface);

  let view: ReturnType<typeof options.createReader> | undefined;
  let versions: Version[] = [];
  let selected: Version | undefined;
  let target: Version | undefined;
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

  function resize() {
    updateLabels();
    position();
  }

  function toggleMenu(open: boolean, trigger = selector) {
    if (selector !== trigger) {
      selector.setAttribute('aria-expanded', 'false');
      selector = trigger;
      render();
    }
    menu.hidden = !open;
    selector.setAttribute('aria-expanded', String(open));
    if (!open) return;
    if (target) {
      const side = selector === other.trigger ? 'target' : 'base';
      markSide(side);
      view?.selectSide(side);
    }
    position();
    menu.scrollTop = 0;
    (list.querySelector<HTMLButtonElement>('[aria-selected=true]') ?? list.querySelector('button:not(:disabled)'))?.focus();
  }

  function menuText(text: string) {
    const line = document.createElement('span');
    line.textContent = line.dataset.tooltip = text;
    line.dataset.tooltipKind = 'fulltext';
    return line;
  }

  function render() {
    const s = strings();
    const focused = menu.contains(document.activeElement);
    const key = focused && document.activeElement instanceof HTMLElement ? document.activeElement.dataset.version : null;
    dialog.setAttribute('aria-label', s.versionHistory);
    updateLabels();
    const choosingTarget = selector === other.trigger || selector === compare;
    for (const [picker, version, label] of [
      [base, selected, target ? s.historyBase : s.historyViewing], [other, target, s.historyTarget]
    ] as const) {
      picker.caption.textContent = label;
      picker.value.textContent = version?.label() ?? s.loading;
      picker.trigger.setAttribute('aria-label', label + ' · ' + picker.value.textContent);
      picker.value.dataset.tooltip = picker.value.textContent;
    }
    other.control.hidden = !target;
    compare.hidden = !!target;
    compare.disabled = !selected || selected.text === undefined || versions.length < 2;
    setBase.disabled = !selected || selected.text === undefined || target?.text === undefined;
    list.setAttribute('aria-label', choosingTarget ? s.historyTarget : target ? s.historyBase : s.versionHistory);
    status.textContent = problem ? s[problem] : '';
    status.hidden = !status.textContent;
    status.dataset.tooltip = status.textContent;
    status.dataset.tooltipKind = 'fulltext';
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
        if (version !== (choosingTarget ? target : selected) || version.text === undefined) {
          if (choosingTarget) {
            target = version;
            if (selector === compare) {
              selector = other.trigger;
              markSide('base');
            }
          } else selected = version;
          present();
        }
        selector.focus({ preventScroll: true });
      });
      row.dataset.version = version.key;
      row.setAttribute('role', 'option');
      row.disabled = (choosingTarget ? selected : target) === version;
      row.setAttribute('aria-selected', String((choosingTarget ? target : selected) === version));
      const lines = document.createElement('span');
      lines.className = 'version-history-lines';
      const info = document.createElement('small');
      const description = version.detail?.();
      if (description) info.append(menuText(description));
      const timestamp = versionTime(version.date, s.yesterday);
      if (timestamp.full) {
        const time = document.createElement('time');
        time.textContent = timestamp.short === s.yesterday ? s.yesterday + ' ' + timestamp.full.slice(-5) : timestamp.full;
        info.append(time);
      }
      lines.append(menuText(version.label()), info);
      row.append(lines);
      if (key === version.key) focus = row;
    }
    more.hidden = !hasMore && !retry && gitRequest?.action !== 'list';
    more.disabled = !!gitRequest;
    more.textContent = gitRequest?.action === 'list' ? s.loading : retry ? s.retryGitHistory : s.moreGitCommits;
    position();
    if (focused) (focus ?? (more.hidden || more.disabled ? list.querySelector<HTMLButtonElement>('button:not(:disabled)') : more))?.focus({ preventScroll: true });
  }

  function select(version: Version) {
    selected = version;
    present();
  }

  function present() {
    if (!selected) return;
    dialog.classList.toggle('is-comparing', !!target);
    if (target && base.control.parentElement !== bars.base) bars.base.prepend(base.control);
    if (!target && base.control.parentElement !== toolbar) compare.before(base.control);
    // Keep only the visible versions after paging through Git.
    for (const version of versions) {
      if (version.key.startsWith('git:') && version !== selected && version !== target) version.text = undefined;
    }
    const missing = [selected, target].find(version => version && version.text === undefined);
    if (missing) {
      view?.show(selected, target, activeSide === 'target');
      problem = 'loading';
      const oid = missing.key.slice(4);
      if (gitRequest?.action === 'read' && gitRequest.oid === oid) return render();
      return requestGit({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'read', oid });
    }
    if (gitRequest?.action === 'read') {
      window.clearTimeout(gitTimer);
      gitRequest = undefined;
    }
    problem = undefined;
    view?.show(selected, target, activeSide === 'target');
    render();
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
        text: message.saved.text, date: message.saved.modifiedAt, detail: () => strings().historySaved });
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
    } else if (request.action === 'read') {
      const version = [selected, target].find(v => v?.key === 'git:' + request.oid);
      if (!version) return render();
      if (message.kind === 'text') {
        // A clean working copy often equals the newest commit. Try the prior file version once.
        if (initialGit && message.text.replace(/\r\n?/g, '\n') === versions[0]?.text) {
          initialGit = false;
          const older = versions[versions.indexOf(version) + 1];
          if (older) return select(older);
        }
        initialGit = false;
        version.text = message.text;
        return present();
      }
      problem = 'historyUnavailable';
    }
    chooseInitial();
  }

  function close(restore: boolean) {
    if (!dialog.open) return;
    toggleMenu(false);
    window.clearTimeout(localTimer);
    window.clearTimeout(gitTimer);
    window.removeEventListener('resize', resize);
    options.send({ type: 'closeGitHistory' });
    view?.close();
    dialog.close();
    dialog.remove();
    selected = target = localId = gitRequest = undefined;
    selector = base.trigger;
    compare.before(base.control);
    markSide('base');
    dialog.classList.remove('is-comparing');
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
    if (event.isComposing || (event.target instanceof Element && event.target.closest('.meo-fullscreen-scrim'))) return;
    if (key === 'Escape') {
      if (!menu.hidden) { toggleMenu(false); selector.focus(); }
      else view?.shortcut(event);
      event.preventDefault();
    } else if (view?.shortcut(event)) {
      toggleMenu(false);
    } else if ((key === 'ArrowUp' || key === 'ArrowDown') && (event.target === base.trigger || event.target === other.trigger || event.target === compare || !menu.hidden)) {
      event.preventDefault();
      if (menu.hidden) return toggleMenu(true, event.target as HTMLButtonElement);
      const buttons = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')];
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(index + (key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length]?.focus();
    } else if (key === 'Tab' && !menu.hidden) {
      toggleMenu(false);
      selector.focus();
    }
  });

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
      toggleMenu(false);
      problem = 'loading';
      document.body.append(dialog);
      view ??= options.createReader(dialog, toolbar, surface, diffBar, bars, markSide);
      dialog.showModal();
      view.open();
      window.addEventListener('resize', resize);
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
    refreshLanguage() { if (dialog.open) { view?.refreshLanguage(); render(); } },
    destroy() { close(false); },
    accept
  };
}
