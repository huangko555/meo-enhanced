import {
  FileClock,
  Camera,
  Check,
  ChevronDown,
  CircleAlert,
  EyeOff,
  Diff,
  Minus,
  Plus,
  SquareSplitVertical,
  GitCommitHorizontal,
  Save,
  createElement
} from 'lucide';
import type { GitBaselinePayload, GitHistoryResult } from '../../../src/protocol/git';
import { commandIcons } from './commandIcons';
import type {
  ChangesReviewBaseline,
  ChangesReviewComparison,
  ChangesReviewDiffSummary,
  ChangesReviewUnavailableReason
} from '../application/changesReview';
import {
  getUiStrings,
  type GitHeadDisplayStatus,
  type UiLanguage
} from '../application/uiLanguage';
import type { SnapshotAction, SnapshotValue } from '../../../src/protocol/documentVersions';
import type { RequestResult } from '../../../src/protocol/requestResult';
import { snapshotLabel, snapshotTime } from './versionOption';
import { versionTime } from '../application/versionTime';
import { createGitCommitDropdown, type GitHistoryIntent } from './gitCommitDropdown';
import { createSnapshotDropdown } from './snapshotDropdown';
import { createMenuSwitch } from './menuSwitch';

const beforeContentIcon: typeof SquareSplitVertical = [
  // Balance the visible gaps: the plus extends above its center, unlike the minus.
  ...SquareSplitVertical.filter(([tag]) => tag === 'line').map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, y1: 11.125, y2: 11.125
  }]),
  ...Minus.map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, transform: 'translate(6 -1) scale(0.5)', 'stroke-width': 4
  }]),
  ...Plus.map(([tag, attrs]): (typeof SquareSplitVertical)[number] => [tag, {
    ...attrs, transform: 'translate(6 13) scale(0.5)', 'stroke-width': 4
  }])
];

export type ChangesReviewState = {
  readonly mode: 'live' | 'source' | 'preview';
  readonly baseline: ChangesReviewBaseline;
  readonly summary: ChangesReviewDiffSummary;
  readonly comparison: ChangesReviewComparison;
  readonly markersVisible: boolean;
  readonly beforeContentVisible: boolean;
  readonly gitBaseline: Pick<GitBaselinePayload, 'available' | 'tracked' | 'headOid' | 'commit' | 'reason'> | null;
  readonly manualSnapshot: { readonly exists: boolean; readonly updatedAt: number | null };
};

export type ChangesReviewIntent =
  | { readonly type: 'selectBaseline'; readonly baseline: Exclude<ChangesReviewBaseline, 'manual'> | 'none' }
  | { readonly type: 'viewHistory' }
  | GitHistoryIntent
  | { readonly type: 'selectManualSnapshot' }
  | { readonly type: 'createManualSnapshot' }
  | { readonly type: 'updateManualSnapshot' }
  | { readonly type: 'setBeforeContentVisible'; readonly visible: boolean };

export type ChangesReviewControl = {
  readonly element: HTMLElement;
  present(state: ChangesReviewState): void;
  positionMenus(): void;
  acceptGitHistory(message: GitHistoryResult): void;
  setUiLanguage(language: UiLanguage): void;
  destroy(): void;
};

function appendIcon(target: HTMLElement, icon: Parameters<typeof createElement>[0], size = 16): void {
  target.appendChild(createElement(icon, { width: size, height: size, 'aria-hidden': 'true' }));
}

export function createChangesReviewControl(options: {
  readonly uiLanguage: UiLanguage;
  readonly requestSnapshot: (action: SnapshotAction) => Promise<RequestResult<SnapshotValue>>;
  readonly onIntent: (intent: ChangesReviewIntent) => void;
}): ChangesReviewControl {
  const element = document.createElement('div');
  element.className = 'changes-review-control';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'changes-review-trigger';
  trigger.setAttribute('aria-haspopup', 'menu');
  const triggerIcon = document.createElement('span');
  triggerIcon.className = 'changes-review-trigger-icon';
  appendIcon(triggerIcon, Diff, 16);
  const triggerSummary = document.createElement('span');
  triggerSummary.className = 'changes-review-counts';
  const triggerChevron = document.createElement('span');
  triggerChevron.className = 'changes-review-chevron';
  appendIcon(triggerChevron, ChevronDown, 12);
  trigger.append(triggerIcon, triggerSummary, triggerChevron);

  const panel = document.createElement('div');
  panel.className = 'changes-review-panel';
  panel.setAttribute('role', 'menu');
  panel.hidden = true;
  element.append(trigger, panel);

  let language = options.uiLanguage;
  let state: ChangesReviewState = {
    mode: 'source',
    baseline: 'current-edit',
    summary: { status: 'pending', added: 0, deleted: 0 },
    comparison: { baseline: 'current-edit', generation: -1 },
    markersVisible: false,
    beforeContentVisible: false,
    gitBaseline: null,
    manualSnapshot: { exists: false, updatedAt: null }
  };
  let open = false;
  // Presentation only: never feed these previous counts back to diff actions.
  let lastReady: Extract<ChangesReviewDiffSummary, { status: 'ready' }> | null = null;
  let awaitingComparison = false;

  const comparisonPending = (): boolean => state.summary.status === 'pending'
    || awaitingComparison || state.baseline !== state.comparison.baseline;

  const strings = () => getUiStrings(language);

  const gitHeadDisplayStatus = (): GitHeadDisplayStatus | null => {
    const git = state.gitBaseline;
    if (!git) return null;
    if (!git.available) {
      if (git.reason === 'git-unavailable' || git.reason === 'not-repo'
        || git.reason === 'ignored' || git.reason === 'not-file') return git.reason;
      return 'error';
    }
    if (git.reason === 'too-large' || git.reason === 'binary' || git.reason === 'error') {
      return git.reason;
    }
    if (!git.headOid) return 'no-commits';
    if (!git.tracked) return 'untracked';
    return null;
  };

  // Match the breakpoint where the toolbar collapses comparison counts.
  const compact = window.matchMedia('(max-width: 680px)');
  const gitAction = document.createElement('button');
  gitAction.type = 'button';
  gitAction.dataset.action = 'pick-git-commit';
  gitAction.setAttribute('aria-haspopup', 'listbox');
  gitAction.setAttribute('aria-expanded', 'false');
  const gitLabel = document.createElement('span');
  gitAction.append(gitLabel);
  appendIcon(gitAction, ChevronDown, 12);
  const history = createGitCommitDropdown(gitAction, strings,
    () => state.gitBaseline?.commit && state.gitBaseline.headOid
      ? { ...state.gitBaseline.commit, oid: state.gitBaseline.headOid } : null, options.onIntent);
  const gitTitle = () => state.gitBaseline?.commit
    ? state.gitBaseline.commit.subject || strings().untitledCommit : strings().gitHead;

  const gitHeadUnavailable = (): boolean => {
    const status = gitHeadDisplayStatus();
    return status !== null && status !== 'untracked' && status !== 'no-commits';
  };

  const shortBaselineLabel = (baseline: ChangesReviewBaseline): string => {
    const value = strings();
    if (baseline === 'current-edit') return value.currentEdits;
    if (baseline === 'recent-save') return value.recentSave;
    if (baseline === 'git-head') return gitTitle();
    const item = snapshots.selected();
    return item ? snapshotLabel(item, value) : value.manualSnapshot;
  };

  const snapshotAction = document.createElement('button');
  snapshotAction.type = 'button';
  snapshotAction.dataset.action = 'pick-snapshot';
  snapshotAction.setAttribute('aria-haspopup', 'menu');
  snapshotAction.setAttribute('aria-expanded', 'false');
  const snapshotTitle = document.createElement('span');
  snapshotAction.append(snapshotTitle);
  appendIcon(snapshotAction, ChevronDown, 12);
  const snapshots = createSnapshotDropdown(snapshotAction, {
    strings,
    selected: () => state.markersVisible && state.baseline === 'manual' ? state.manualSnapshot.updatedAt : null,
    request: options.requestSnapshot,
    create: () => options.onIntent({ type: state.manualSnapshot.exists ? 'updateManualSnapshot' : 'createManualSnapshot' }),
    changed: () => { if (!compact.matches) render(); }
  });

  const appendCounts = (target: HTMLElement, counts: Pick<ChangesReviewDiffSummary, 'added' | 'deleted'>): string => {
    const value = strings();
    target.replaceChildren();
    const accessible: string[] = [];
    if (counts.added > 0) {
      const added = document.createElement('span');
      added.className = 'changes-review-count is-added';
      const sign = document.createElement('span');
      sign.className = 'changes-review-count-sign';
      sign.textContent = '+';
      added.append(sign, document.createTextNode(`${counts.added}`));
      target.appendChild(added);
      accessible.push(value.addedCount(counts.added));
    }
    if (counts.deleted > 0) {
      const deleted = document.createElement('span');
      deleted.className = 'changes-review-count is-deleted';
      const sign = document.createElement('span');
      sign.className = 'changes-review-count-sign';
      sign.textContent = '−';
      deleted.append(sign, document.createTextNode(`${counts.deleted}`));
      target.appendChild(deleted);
      accessible.push(value.deletedCount(counts.deleted));
    }
    if (!accessible.length) {
      const empty = document.createElement('span');
      empty.className = 'changes-review-empty';
      empty.textContent = value.noChanges;
      target.appendChild(empty);
      return value.noChanges;
    }
    return accessible.join(', ');
  };

  const createRadioOption = (
    baseline: ChangesReviewBaseline | 'none',
    label: string,
    iconData: Parameters<typeof createElement>[0],
    warning = false
  ): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'changes-review-option changes-review-baseline-option';
    button.dataset.baseline = baseline;
    button.setAttribute('role', 'menuitemradio');
    const selected = state.markersVisible ? state.baseline === baseline : baseline === 'none';
    button.classList.toggle('is-selected', selected);
    button.setAttribute('aria-checked', selected ? 'true' : 'false');
    const icon = document.createElement('span');
    icon.className = 'changes-review-option-icon';
    appendIcon(icon, iconData);
    const text = document.createElement('span');
    text.className = 'changes-review-option-label';
    text.textContent = label;
    const check = document.createElement('span');
    check.className = 'changes-review-check';
    if (warning) {
      check.classList.add('is-warning');
      appendIcon(check, CircleAlert, 14);
    } else if (selected) {
      appendIcon(check, Check, 14);
    }
    button.append(icon, text, check);
    return button;
  };

  const createToggleOption = (
    kind: 'before-content',
    label: string,
    checked: boolean
  ): HTMLButtonElement => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'changes-review-option changes-review-toggle';
    button.dataset.toggle = kind;
    button.setAttribute('role', 'menuitemcheckbox');
    button.setAttribute('aria-checked', checked ? 'true' : 'false');
    const icon = document.createElement('span');
    icon.className = 'changes-review-option-icon';
    appendIcon(icon, beforeContentIcon);
    const text = document.createElement('span');
    text.className = 'changes-review-option-label';
    text.textContent = label;
    const toggle = createMenuSwitch();
    button.append(icon, text, toggle);
    return button;
  };

  const historySection = document.createElement('div');
  historySection.className = 'changes-review-section';
  const browse = document.createElement('button');
  browse.type = 'button';
  browse.className = 'changes-review-option changes-review-browse';
  browse.dataset.action = 'view-history';
  browse.setAttribute('role', 'menuitem');
  appendIcon(browse, commandIcons.viewHistory);
  const browseLabel = document.createElement('span');
  browse.append(browseLabel);
  historySection.append(browse);

  const displaySection = document.createElement('div');
  displaySection.className = 'changes-review-section';
  const displayHeading = document.createElement('div');
  displayHeading.className = 'changes-review-section-label';
  const beforeContent = createToggleOption('before-content', '', false);
  displaySection.append(displayHeading, beforeContent);

  const positionMenus = (): void => {
    if (open) {
      // Keep the comparison menu on screen before positioning its child dropdown.
      panel.style.right = Math.min(0, element.getBoundingClientRect().right - panel.offsetWidth - 12) + 'px';
    }
    history.position();
    snapshots.position();
  };

  const render = (): void => {
    const value = strings();
    const pending = comparisonPending();
    const unavailableGitBaseline = state.baseline === 'git-head' && gitHeadUnavailable();
    const unavailableReason: ChangesReviewUnavailableReason | null = !pending && state.summary.status === 'unavailable'
      ? state.summary.reason
      : unavailableGitBaseline
        ? (gitHeadDisplayStatus() as ChangesReviewUnavailableReason)
        : null;
    const comparisonUnavailable = unavailableReason !== null;
    const counts = pending ? lastReady ?? { added: 0, deleted: 0 } : state.summary;
    let accessibleSummary: string;
    if (!state.markersVisible) {
      triggerSummary.replaceChildren();
      const empty = document.createElement('span');
      empty.className = 'changes-review-empty';
      empty.textContent = value.noComparison;
      triggerSummary.appendChild(empty);
      accessibleSummary = value.noComparison;
    } else if (comparisonUnavailable) {
      triggerSummary.replaceChildren();
      const unavailable = document.createElement('span');
      unavailable.className = 'changes-review-empty';
      unavailable.textContent = value.comparisonUnavailable;
      triggerSummary.appendChild(unavailable);
      accessibleSummary = `${value.comparisonUnavailable}: ${value.comparisonUnavailableReason(unavailableReason)}`;
    } else {
      accessibleSummary = appendCounts(triggerSummary, counts);
    }
    trigger.setAttribute('aria-label', accessibleSummary);
    trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    trigger.classList.toggle('is-open', open);
    panel.hidden = !open;
    const status = gitHeadDisplayStatus();
    const commit = state.gitBaseline?.commit;
    const wide = !compact.matches && state.mode !== 'preview';
    const snapshotToolbar = wide && (!snapshots.panel.hidden || (state.markersVisible && state.baseline === 'manual'));
    const inToolbar = wide && !snapshotToolbar && state.markersVisible && state.baseline === 'git-head';
    if (snapshotToolbar || (compact.matches && open)) {
      if (snapshotToolbar && snapshotAction.parentElement !== element) panel.before(snapshotAction);
      snapshotAction.className = snapshotToolbar ? 'changes-review-version' : 'changes-review-split-action';
      const stamp = state.manualSnapshot.updatedAt;
      const item = snapshots.selected() ?? (stamp ? { kind: 'manual' as const, updatedAt: stamp } : null);
      const time = item ? snapshotTime(item, value) : '';
      const title = item ? (versionTime(item.updatedAt, value.yesterday).short.includes(':')
        ? time.slice(-8) : time) : value.chooseSnapshot;
      if (snapshotTitle.textContent !== title) snapshotTitle.textContent = title;
      if (item) snapshotAction.dataset.tooltip = snapshotLabel(item, value) + ' · ' + time;
      else delete snapshotAction.dataset.tooltip;
      snapshotAction.setAttribute('aria-label', snapshotAction.dataset.tooltip ?? value.chooseSnapshot);
    } else snapshotAction.remove();
    const restoreGitFocus = document.activeElement === gitAction;
    element.classList.toggle('has-comparison-version', inToolbar || snapshotToolbar);
    if (inToolbar || (compact.matches && open)) {
      if (inToolbar && gitAction.parentElement !== element) panel.before(gitAction);
      gitAction.className = inToolbar ? 'changes-review-version' : 'changes-review-split-action';
      const title = gitTitle();
      if (gitLabel.textContent !== title) gitLabel.textContent = title;
      gitAction.disabled = !!status && !['binary', 'too-large', 'error'].includes(status);
      if (commit) gitAction.dataset.tooltip = [title, commit.author + ' · ' + versionTime(commit.date, value.yesterday).full].join('\n');
      else delete gitAction.dataset.tooltip;
    } else if (gitAction.parentElement) {
      history.close();
      gitAction.remove();
    }
    if (!open) {
      positionMenus();
      return;
    }

    const header = document.createElement('div');
    header.className = 'changes-review-header';
    const headerCounts = document.createElement('span');
    headerCounts.className = 'changes-review-counts';
    let headerSummary: string;
    if (!state.markersVisible) {
      headerCounts.textContent = value.noComparison;
      headerSummary = value.noComparison;
    } else if (comparisonUnavailable) {
      headerCounts.textContent = value.comparisonUnavailable;
      headerSummary = value.comparisonUnavailable;
    } else {
      headerSummary = appendCounts(headerCounts, counts);
    }
    const separator = document.createElement('span');
    separator.className = 'changes-review-header-separator';
    separator.textContent = '·';
    const comparison = document.createElement('span');
    comparison.className = 'changes-review-header-baseline';
    comparison.textContent = comparisonUnavailable
      ? value.comparisonUnavailableReason(unavailableReason)
      : value.comparedWith(shortBaselineLabel(state.baseline));
    header.setAttribute(
      'aria-label',
      comparisonUnavailable
        ? `${headerSummary}: ${value.comparisonUnavailableReason(unavailableReason)}`
        : value.changesComparedWith(headerSummary, shortBaselineLabel(state.baseline))
    );
    header.append(headerCounts, separator, comparison);
    if (!state.markersVisible) {
      header.replaceChildren(headerCounts);
      header.setAttribute('aria-label', value.noComparison);
    }

    const baselineSection = document.createElement('div');
    baselineSection.className = 'changes-review-section';
    const baselineHeading = document.createElement('div');
    baselineHeading.className = 'changes-review-section-label';
    baselineHeading.textContent = value.compareWithVersion;
    const gitHeadOption = createRadioOption(
      'git-head',
      status ? value.gitHeadOptionWithStatus(value.gitHeadStatus(status)) : value.gitHeadOption,
      GitCommitHorizontal,
      state.markersVisible && state.baseline === 'git-head' && gitHeadUnavailable()
    );
    if (commit && state.baseline === 'git-head') {
      comparison.classList.add('is-git-commit');
      comparison.dataset.tooltip = gitAction.dataset.tooltip!;
    }
    panel.classList.toggle('has-git-status', !!status);
    let gitRow: HTMLElement = gitHeadOption;
    if (compact.matches) {
      gitRow = document.createElement('div');
      gitRow.className = 'changes-review-split-row changes-review-git-row';
      gitRow.append(gitHeadOption, gitAction);
    }
    baselineSection.append(
      baselineHeading,
      createRadioOption('none', value.disableComparison, EyeOff),
      createRadioOption('current-edit', value.currentDiskVersionOption, Save),
      createRadioOption('recent-save', value.beforeLastSaveVersionOption, FileClock)
    );

    const snapshotSelect = createRadioOption('manual', value.manualSnapshotOption, Camera);
    snapshotSelect.dataset.action = 'select-snapshot';
    if (compact.matches) {
      const row = document.createElement('div');
      row.className = 'changes-review-split-row changes-review-snapshot-row';
      row.append(snapshotSelect, snapshotAction);
      baselineSection.append(row);
    } else baselineSection.append(snapshotSelect);
    baselineSection.append(gitRow);
    browseLabel.textContent = value.viewHistory;

    displayHeading.textContent = value.displaySettings;
    beforeContent.querySelector('.changes-review-option-label')!.textContent = value.showBeforeChangeContent;
    beforeContent.setAttribute('aria-checked', state.beforeContentVisible ? 'true' : 'false');
    beforeContent.disabled = !state.markersVisible;
    if (panel.firstElementChild) {
      panel.children[0].replaceWith(header);
      panel.children[1].replaceWith(baselineSection);
    } else {
      panel.append(header, baselineSection, historySection, displaySection);
    }
    if (restoreGitFocus && gitAction.isConnected) gitAction.focus({ preventScroll: true });
    positionMenus();
  };

  const setOpen = (nextOpen: boolean): void => {
    if (!nextOpen) { history.close(); snapshots.close(); }
    open = nextOpen;
    render();
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('button')?.disabled) return;
    if (target.closest('.changes-review-trigger')) {
      history.close();
      setOpen(!open);
      return;
    }
    const baseline = target.closest<HTMLElement>('[data-baseline]')?.dataset.baseline;
    if (baseline === 'none' || baseline === 'current-edit' || baseline === 'recent-save' || baseline === 'git-head') {
      options.onIntent({ type: 'selectBaseline', baseline });
      return;
    }
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'view-history') {
      setOpen(false);
      options.onIntent({ type: 'viewHistory' });
      return;
    }
    if (action === 'pick-git-commit') {
      if (!compact.matches && open) setOpen(false);
      history.toggle();
    }
    if (action === 'select-snapshot' && state.manualSnapshot.exists) {
      options.onIntent({ type: 'selectManualSnapshot' });
    } else if (action === 'select-snapshot' || action === 'pick-snapshot') {
      if (!compact.matches && open) setOpen(false);
      if (snapshots.panel.hidden) snapshots.open();
      else snapshots.close(true);
    }
    const toggle = target.closest<HTMLElement>('[data-toggle]')?.dataset.toggle;
    if (toggle === 'before-content') {
      options.onIntent({ type: 'setBeforeContentVisible', visible: !state.beforeContentVisible });
    }
  };

  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (!(event.target instanceof Node) || history.panel.contains(event.target) || snapshots.panel.contains(event.target)) return;
    if (!snapshotAction.contains(event.target)) snapshots.close();
    if (!gitAction.contains(event.target)) history.close();
    if (open && !element.contains(event.target)) setOpen(false);
  };
  const onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (!history.panel.hidden) return history.close(true);
    if (!snapshots.panel.hidden) return snapshots.close(true);
    if (open) {
      setOpen(false);
      trigger.focus();
    }
  };
  gitAction.addEventListener('keydown', event => {
    if (!compact.matches && open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) setOpen(false);
    history.navigate(event);
  });
  snapshotAction.addEventListener('keydown', snapshots.navigate);
  const onLayoutChange = () => {
    snapshots.close();
    const restore = document.activeElement === gitAction || history.panel.contains(document.activeElement);
    history.close();
    render();
    if (restore) (gitAction.isConnected ? gitAction : trigger).focus({ preventScroll: true });
  };
  compact.addEventListener('change', onLayoutChange);
  element.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeyDown);
  render();

  return {
    element,
    positionMenus,
    acceptGitHistory: history.accept,
    present(nextState) {
      const comparisonChanged = state.comparison.baseline !== nextState.comparison.baseline
        || state.comparison.generation !== nextState.comparison.generation;
      const selectionChanged = state.baseline !== nextState.baseline
        || (nextState.baseline === 'manual' && state.manualSnapshot.updatedAt !== nextState.manualSnapshot.updatedAt)
        || (!state.markersVisible && nextState.markersVisible);
      if (selectionChanged) awaitingComparison = !comparisonChanged;
      else if (comparisonChanged) awaitingComparison = false;
      if (selectionChanged || comparisonChanged || !nextState.markersVisible) lastReady = null;
      state = nextState;
      const unavailable = state.summary.status === 'unavailable'
        || (state.baseline === 'git-head' && gitHeadUnavailable());
      if (unavailable) lastReady = null;
      else if (state.markersVisible && !comparisonPending() && state.summary.status === 'ready') lastReady = state.summary;
      render();
    },
    setUiLanguage(nextLanguage) {
      if (language !== nextLanguage) { history.close(); snapshots.close(); }
      language = nextLanguage;
      render();
    },
    destroy() {
      // Retire the anchors with their popovers so delegated tooltips cannot bind after disposal.
      snapshotAction.remove();
      gitAction.remove();
      snapshots.destroy();
      compact.removeEventListener('change', onLayoutChange);
      history.destroy();
      element.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      document.removeEventListener('keydown', onDocumentKeyDown);
    }
  };
}
