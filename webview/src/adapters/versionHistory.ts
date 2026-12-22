import { ArrowLeft, ArrowLeftRight, LockKeyhole, createElement } from 'lucide';
import { historyIcons } from './commandIcons';
import { normalizeDocumentText } from '../../../src/foundation/documentText';
import type { DocumentVersionsRequest, DocumentVersionsResult } from '../../../src/protocol/documentVersions';
import type { GitBaselinePayload, GitHistoryEntry, GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';
import type { ChangesReviewBaseline } from '../application/changesReview';
import type { UiStrings } from '../application/uiLanguage';
import type { SnapshotAction, SnapshotInfo, SnapshotValue } from '../../../src/protocol/documentVersions';
import type { RequestResult } from '../../../src/protocol/requestResult';
import type { DocumentCopyResult } from '../../../src/protocol/documentCopy';
import { createReviewDialog, reviewButton } from './reviewDialog';
import { versionTime } from '../application/versionTime';
import { appendVersionLabel, createVersionDropdownPositioner, newestCommitFirst, recentVersionLimit,
  snapshotLabel, snapshotOption, snapshotTime, versionLines } from './versionOption';
import { overlayScrollbar } from './overlayScrollbar';
import { createRequestPrefix } from './requestIdentity';
import { createGitHistoryRequests } from './gitHistoryRequests';
import { createToolbarDropdownTrigger } from './toolbarDropdown';

type RestoreChoice = 'direct' | 'copy';
type Version = {
  key: string;
  label: () => string;
  detail?: () => string;
  date?: number | string;
  text?: string;
  snapshot?: SnapshotInfo;
  unlistedCommit?: boolean;
  readFailed?: boolean;
};
type Request = DocumentVersionsRequest | GitHistoryRequest | { type: 'closeGitHistory' };

export function createVersionHistory(options: {
  send(request: Request): void;
  strings(): UiStrings;
  requestSnapshot(action: SnapshotAction): Promise<RequestResult<SnapshotValue>>;
  saveAsIcon(): SVGElement;
  saveAs(text: string): Promise<DocumentCopyResult>;
  restore(original: string, next: string, choice: RestoreChoice, stillSelected: () => boolean): Promise<true | string | null>;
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
  const exitComparison = button(toolbar, 'version-history-exit', () => closePane(activeSide === 'base' ? 'target' : 'base'));
  exitComparison.hidden = true;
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
    trigger.dataset.tooltipGroup = '';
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
  let busy = false;
  let cancelRestore: (() => void) | undefined;
  function confirmRestore(label: string): Promise<RestoreChoice | null> {
    return new Promise(resolve => {
      const s = strings();
      const cancel = () => finish(null);
      const modal = createReviewDialog('history-restore-dialog', historyIcons.restore, s.historyRestoreTitle, s.historyCancel, cancel);
      const name = document.createElement('div');
      name.textContent = label;
      name.dataset.tooltip = label;
      name.dataset.tooltipKind = 'fulltext';
      const note = document.createElement('p');
      note.textContent = s.historyRestoreNote;
      modal.body.append(name, note);
      modal.body.id = 'history-restore-description';
      modal.dialog.setAttribute('aria-describedby', modal.body.id);
      const back = reviewButton(s.historyCancel);
      back.autofocus = true;
      back.addEventListener('click', cancel);
      const direct = reviewButton(s.historyRestoreDirect);
      direct.dataset.emphasis = 'danger';
      direct.addEventListener('click', () => finish('direct'));
      const copy = reviewButton(s.historyRestoreCopy);
      copy.dataset.emphasis = 'primary';
      copy.addEventListener('click', () => finish('copy'));
      modal.footer.append(back, direct, copy);
      function finish(choice: RestoreChoice | null) {
        cancelRestore = undefined;
        modal.dispose();
        resolve(choice);
      }
      cancelRestore = cancel;
      modal.show();
    });
  }

  async function act(side: 'base' | 'target', restore: boolean) {
    const version = side === 'base' ? selected : target;
    if (busy || version?.text === undefined) return;
    const current = versions[0]!;
    const stillSelected = () => dialog.open && versions[0] === current && (side === 'base' ? selected : target) === version;
    busy = true;
    actionError = '';
    render();
    try {
      if (restore) {
        const choice = await confirmRestore(displayName(version));
        if (!choice || !stillSelected()) return;
        const outcome = await options.restore(current.text!, version.text, choice, stillSelected);
        if (!stillSelected()) return;
        if (outcome === true) return close(true);
        actionError = outcome ?? '';
      } else {
        const result = await options.saveAs(version.text);
        if (!result.ok && stillSelected()) actionError = result.error.message;
      }
    } catch {
      if (stillSelected()) actionError = strings().historyUnavailable;
    } finally {
      if (versions[0] === current) { busy = false; render(); }
    }
  }
  function actions(side: 'base' | 'target') {
    const parent = bars[side];
    const save = button(parent, 'format-button history-save-as', () => void act(side, false));
    const restore = button(parent, 'format-button history-restore', () => void act(side, true));
    return { save, restore };
  }
  const left = actions('base');
  const right = actions('target');
  toolbar.append(left.save, left.restore);
  setBase.before(right.save, right.restore);
  const locked = document.createElement('span');
  locked.className = 'version-history-locked';
  toolbar.append(locked);

  function updateLabels() {
    const s = strings();
    for (const [item, shape, label, compact] of [
      [back, ArrowLeft, s.returnToEditor, window.innerWidth <= (target ? 940 : 820)],
      [exitComparison, historyIcons.close, s.historyExitComparison, window.innerWidth <= 820],
      [compare, ArrowLeftRight, s.historyCompare, window.innerWidth <= 480],
      [left.save, null, s.historySaveAs, true],
      [right.save, null, s.historySaveAs, true],
      [left.restore, historyIcons.restore, s.historyRestore, true],
      [right.restore, historyIcons.restore, s.historyRestore, true],
      [closeBase, historyIcons.close, s.historyCloseBase, true],
      [closeTarget, historyIcons.close, s.historyCloseTarget, true],
      [locked, LockKeyhole, s.historyReadOnly, window.innerWidth <= 660]
    ] as const) {
      if (item.getAttribute('aria-label') === label && item.hasAttribute('data-tooltip') === compact) continue;
      item.setAttribute('aria-label', label);
      item.replaceChildren(shape ? icon(shape) : options.saveAsIcon());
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
  overlayScrollbar(menu);
  const list = document.createElement('div');
  list.setAttribute('role', 'listbox');
  list.id = 'version-history-options';
  menu.append(list);
  const footerClass = 'preview-dropdown-option preview-dropdown-footer';
  const more = button(menu, footerClass + ' version-history-more', () => {
    expandedCommits = true;
    if (hiddenCommit) reveal(hiddenCommit);
    else loadPage(offset);
  });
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
  let comparisonText: string | undefined;
  let initialGit = false;
  let actionError = '';
  let reading: Version | undefined;
  const displayName = (v: Version) => v.snapshot
    ? v.label() + ' · ' + snapshotTime(v.snapshot, strings()) : v.label();
  let localId: string | undefined;
  const historyRequests = createGitHistoryRequests(request => finishGit(request, {
    type: 'gitHistoryResult', kind: 'error', reason: 'error', requestId: request.requestId
  }));
  // Git identifies the file tip independently of displayed timestamps.
  let latestCommit: string | undefined;
  let expandedSnapshots = false;
  let expandedCommits = false;
  let hiddenCommit: Version | undefined;
  let offset = 0;
  let hasMore = false;
  let retry = false;
  let localTimer: number | undefined;
  let problem: 'historyUnavailable' | 'historyEmpty' | 'loading' | undefined;

  const placeMenu = createVersionDropdownPositioner(menu);
  const position = () => {
    if (!menu.hidden) placeMenu(selector.getBoundingClientRect());
  };

  function resize() {
    updateLabels();
    position();
  }

  function toggleMenu(open: boolean, trigger = selector) {
    const changed = selector !== trigger;
    if (!open || changed) placeMenu();
    if (changed) {
      selector.setAttribute('aria-expanded', 'false');
      selector = trigger;
    }
    if (open && (changed || expandedSnapshots || expandedCommits)) {
      expandedSnapshots = expandedCommits = false;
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

  function reveal(first: Version) {
    render();
    list.querySelector<HTMLButtonElement>('[data-version="' + first.key + '"]')?.focus();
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
      picker.value.textContent = version ? displayName(version) : s.loading;
      const controls = picker === base ? left : right;
      controls.save.disabled = busy || version?.text === undefined;
      controls.restore.disabled = controls.save.disabled || version?.text === versions[0]?.text;
      picker.trigger.setAttribute('aria-label', label + ' · ' + picker.value.textContent);
      picker.value.dataset.tooltip = picker.value.textContent;
    }
    other.control.hidden = !target;
    compare.hidden = !!target;
    exitComparison.hidden = !target;
    compare.disabled = !selected || selected.text === undefined || versions.length < 2;
    setBase.disabled = !selected || selected.text === undefined || target?.text === undefined;
    list.setAttribute('aria-label', choosingTarget ? s.historyTarget : target ? s.historyBase : s.versionHistory);
    const notice = problem === 'historyEmpty' && retry ? 'historyUnavailable' : problem;
    status.textContent = actionError || (notice ? s[notice] : '');
    status.hidden = !status.textContent;
    status.dataset.tooltip = status.textContent;
    status.dataset.tooltipKind = 'fulltext';
    list.replaceChildren();
    let focus: HTMLButtonElement | undefined;
    const section = (title: string) => {
      const heading = document.createElement('div');
      heading.className = 'changes-review-section-label';
      heading.textContent = title;
      list.append(heading);
    };
    const addOption = (version: Version, latest = false) => {
      const row = button(list, 'preview-dropdown-option', () => {
        toggleMenu(false);
        initialGit = false;
        comparisonText = undefined;
        if (version !== (choosingTarget ? target : selected) || version.text === undefined) {
          version.readFailed = false;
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
      row.dataset.version = latest ? 'latest' : version.key;
      row.setAttribute('role', 'option');
      row.disabled = (choosingTarget ? selected : target) === version;
      // The shortcut and concrete commit share one identity and one selection mark.
      row.setAttribute('aria-selected', String(!latest && (choosingTarget ? target : selected) === version));
      if (latest) {
        appendVersionLabel(row, s.gitHead, s.historyLatestCommit);
      } else if (version.snapshot) {
        row.dataset.tooltipGroup = '';
        row.append(snapshotOption(version.snapshot, s));
      } else if (version.key.startsWith('git:')) {
        row.dataset.tooltipGroup = '';
        row.append(versionLines(version.label(), version.detail?.(), version.date, s));
      } else {
        const time = versionTime(version.date, s.yesterday).full;
        appendVersionLabel(row, version.label(), [version.detail?.(), time].filter(Boolean).join(' · '));
      }
      if (key === row.dataset.version) focus = row;
    };

    const addRecent = (group: Version[], expanded: boolean, recent: (v: Version, index: number) => boolean) => {
      let firstHidden: Version | undefined;
      group.forEach((v, index) => {
        if (expanded || recent(v, index) || v === selected || v === target) addOption(v);
        else firstHidden ??= v;
      });
      return firstHidden;
    };
    const snapshots = versions.filter(v => v.snapshot);
    const commits = versions.filter(v => v.key.startsWith('git:')).sort((a, b) =>
      newestCommitFirst(a, b) || Number(!!a.unlistedCommit) - Number(!!b.unlistedCommit));
    const documents = versions.filter(v => !v.snapshot && !v.key.startsWith('git:'));
    if (documents.length) {
      section(s.historyDocument);
      for (const version of documents) addOption(version);
    }
    if (snapshots.length) {
      section(s.historySnapshots);
      const hidden = addRecent(snapshots, expandedSnapshots, (_, index) => index < recentVersionLimit);
      if (hidden) {
        const expand = button(list, footerClass + ' version-snapshots-more', () => {
          expandedSnapshots = true;
          reveal(hidden);
        });
        expand.textContent = s.moreVersions;
      }
    }
    hiddenCommit = undefined;
    if (commits.length) {
      section(s.historyCommits);
      const latest = commits.find(v => v.key === latestCommit);
      if (latest) addOption(latest, true);
      const recent = commits.filter(v => !v.unlistedCommit).slice(0, recentVersionLimit);
      hiddenCommit = addRecent(commits, expandedCommits, v => recent.includes(v));
    }
    const gitRequest = historyRequests.pending;
    more.hidden = !hiddenCommit && !hasMore && !retry && gitRequest?.action !== 'list';
    more.disabled = !!gitRequest;
    more.textContent = gitRequest?.action === 'list' ? s.loading : retry ? s.retryGitHistory : s.moreVersions;
    position();
    if (focused) (focus ?? (more.hidden || more.disabled ? list.querySelector<HTMLButtonElement>('button:not(:disabled)') : more))?.focus({ preventScroll: true });
  }

  function select(version: Version) {
    selected = version;
    present();
  }

  function present() {
    if (!selected) return;
    // A save or Git update can replace the requested baseline while history loads.
    if (comparisonText !== undefined && (selected.text !== undefined || selected.readFailed)) {
      if (selected.text !== undefined && comparisonText !== versions[0].text
        && normalizeDocumentText(selected.text) === comparisonText) target = versions[0];
      comparisonText = undefined;
    }
    dialog.classList.toggle('is-comparing', !!target);
    actionError = '';
    if (target && base.control.parentElement !== bars.base) bars.base.prepend(base.control, left.save, left.restore);
    if (!target && left.save.parentElement !== toolbar) compare.after(left.save, left.restore);
    if (!target && base.control.parentElement !== toolbar) compare.before(base.control);
    // Release offscreen bodies that can be fetched again from Git or local storage.
    for (const version of versions) {
      // The host can only re-read a pinned commit after returning its history page.
      if (version.unlistedCommit) continue;
      if ((version.key.startsWith('snapshot:') || version.key.startsWith('git:')) && version !== selected && version !== target) version.text = undefined;
    }
    // A failure belongs to one version. Keep loading the other pane, and retry
    // the failed one only when the user selects it again.
    const missing = [selected, target].find(version => version && !version.readFailed && version.text === undefined);
    if (missing) {
      view?.show(selected, target, activeSide === 'target');
      problem = 'loading';
      if (missing.snapshot) {
        if (reading !== missing) {
          reading = missing;
          void options.requestSnapshot({ action: 'read', updatedAt: missing.snapshot.updatedAt }).then(result => {
            if (reading !== missing) return;
            reading = undefined;
            if (missing !== selected && missing !== target) return;
            if (result.ok && result.value.text !== undefined) {
              missing.text = result.value.text;
              present();
            } else {
              missing.readFailed = true;
              present();
            }
          });
        }
        return render();
      }
      const oid = missing.key.slice(4);
      const gitRequest = historyRequests.pending;
      // The host advances its page cursor before the reply arrives. Consume that reply
      // before starting a read so rapid selection cannot lose a page.
      if (gitRequest?.action === 'list' || (gitRequest?.action === 'read' && gitRequest.oid === oid)) return render();
      return requestGit({ type: 'gitHistoryRequest', requestId: createRequestPrefix(), action: 'read', oid });
    }
    if (historyRequests.pending?.action === 'read') historyRequests.cancel();
    problem = selected.readFailed || target?.readFailed ? 'historyUnavailable' : undefined;
    view?.show(selected, target, activeSide === 'target');
    render();
  }

  function requestGit(request: GitHistoryRequest) {
    historyRequests.start(request);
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
      pinned.unlistedCommit = false;
      versions.splice(versions.indexOf(pinned), 1);
      versions.push(pinned);
    } else {
      versions.push({ key, label: () => entry.subject || strings().untitledCommit, detail: () => entry.author, date: entry.date,
        text, unlistedCommit: text !== undefined });
    }
  }

  function chooseInitial() {
    if (selected || localId) return render();
    const current = versions[0]!;
    const git = versions.find(v => v.key.startsWith('git:') && v.text !== undefined)
      ?? versions.find(v => v.key.startsWith('git:'));
    const choice = preferred === 'git-head' ? git : versions.find(v => v.key === preferred && (v.key !== 'current-edit' || v.text !== current.text));
    if (!choice && preferred === 'git-head' && historyRequests.pending) return render();
    if (!choice) comparisonText = undefined;
    const alternative = choice ?? versions.find(v => v.text !== current.text);
    if (alternative) {
      initialGit = !choice && alternative.key.startsWith('git:') && alternative.text === undefined;
      return select(alternative);
    }
    if (historyRequests.pending) return render();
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
      const items = [...(message.snapshots ?? [])];
      const pinned = message.snapshot;
      if (pinned && !items.some(item => item.updatedAt === pinned.updatedAt)) {
        items.push({ kind: 'manual', updatedAt: pinned.updatedAt });
        items.sort((a, b) => b.updatedAt - a.updatedAt);
      }
      for (const item of items) {
        const active = pinned?.updatedAt === item.updatedAt;
        local.push({ key: active ? 'manual' : 'snapshot:' + item.updatedAt, snapshot: item,
          label: () => snapshotLabel(item, strings()), text: active ? pinned.text : undefined });
      }
      versions.splice(1, 0, ...local);
      return chooseInitial();
    }
    const request = historyRequests.accept(message);
    if (request) finishGit(request, message);
  }

  function finishGit(request: GitHistoryRequest, message: GitHistoryResult) {
    if (message.kind === 'page') {
      if (!offset && message.entries.length) latestCommit = 'git:' + message.entries[0].oid;
      offset += message.entries.length;
      hasMore = message.more;
      message.entries.forEach(entry => addCommit(entry));
      if (problem === 'historyEmpty' && message.entries.length) problem = undefined;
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
      initialGit = false;
      version.readFailed = true;
      return present();
    }
    if (request.action === 'list' && [selected, target].some(v => v?.key.startsWith('git:') && !v.readFailed && v.text === undefined)) {
      return present();
    }
    chooseInitial();
  }

  function close(restore: boolean) {
    if (!dialog.open) return;
    cancelRestore?.();
    toggleMenu(false);
    window.clearTimeout(localTimer);
    historyRequests.cancel();
    window.removeEventListener('resize', resize);
    options.send({ type: 'closeGitHistory' });
    view?.close();
    dialog.close();
    dialog.remove();
    selected = target = reading = localId = undefined;
    comparisonText = undefined;
    busy = false;
    actionError = '';
    compare.after(left.save, left.restore);
    selector = base.trigger;
    compare.before(base.control);
    markSide('base');
    dialog.classList.remove('is-comparing');
    versions = [];
    hiddenCommit = undefined;
    latestCommit = undefined;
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
    open(text: string, baseline: ChangesReviewBaseline | null, git: GitBaselinePayload | null,
      comparedText?: string | null) {
      if (dialog.open) return;
      preferred = baseline;
      comparisonText = comparedText == null ? undefined : normalizeDocumentText(comparedText);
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
