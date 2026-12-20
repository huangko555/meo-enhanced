import {
  FileClock,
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
import { positionVersionDropdown, snapshotLabel, snapshotTime } from './versionOption';
import { versionTime } from '../application/versionTime';
import { overlayScrollbar } from './overlayScrollbar';
import { createGitCommitSection, type GitHistoryIntent } from './gitCommitDropdown';
import { createSplitButton } from './splitButton';
import { createSnapshotSection } from './snapshotDropdown';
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
  readonly snapshotUpdatedAt: number | null;
};

export type ChangesReviewIntent =
  | { readonly type: 'selectBaseline'; readonly baseline: Exclude<ChangesReviewBaseline, 'manual'> | 'none' }
  | { readonly type: 'viewHistory' }
  | GitHistoryIntent
  | { readonly type: 'createManualSnapshot' }
  | { readonly type: 'setBeforeContentVisible'; readonly visible: boolean };

export type ChangesReviewControl = {
  readonly element: HTMLElement;
  present(state: ChangesReviewState): void;
  positionMenus(): void;
  closeMenus(): void;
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
  let language = options.uiLanguage;
  let state: ChangesReviewState = {
    mode: 'source',
    baseline: 'current-edit',
    summary: { status: 'pending', added: 0, deleted: 0 },
    comparison: { baseline: 'current-edit', generation: -1 },
    markersVisible: false,
    beforeContentVisible: false,
    gitBaseline: null,
    snapshotUpdatedAt: null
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

  const version = document.createElement('button');
  version.type = 'button';
  version.className = 'changes-review-version';
  version.setAttribute('aria-haspopup', 'menu');
  version.setAttribute('aria-expanded', 'false');
  const prefix = document.createElement('span');
  prefix.className = 'comparison-prefix';
  const name = document.createElement('span');
  name.className = 'comparison-name';
  version.append(prefix, name);
  appendIcon(version, ChevronDown, 12);
  const element = createSplitButton(trigger, version, 'toolbar');
  element.classList.add('changes-review-control');
  element.append(panel);
  const picker = document.createElement('div');
  picker.className = 'preview-dropdown-panel comparison-versions';
  picker.hidden = true;
  picker.setAttribute('role', 'menu');
  overlayScrollbar(picker);
  document.body.append(picker);
  const heading = () => {
    const label = document.createElement('div');
    label.className = 'changes-review-section-label';
    return label;
  };
  const documents = document.createElement('div');
  const documentHeading = heading(), snapshotHeading = heading(), gitHeading = heading();
  const latest = document.createElement('div');
  function positionPicker() {
    if (picker.hidden) return;
    const bounds = version.getBoundingClientRect();
    if (!bounds.width) closePicker();
    else positionVersionDropdown(picker, bounds);
  }
  const history = createGitCommitSection(strings,
    () => state.markersVisible && state.baseline === 'git-head' && state.gitBaseline?.commit && state.gitBaseline.headOid
      ? { ...state.gitBaseline.commit, oid: state.gitBaseline.headOid } : null,
    options.onIntent, () => closePicker(true), positionPicker);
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

  const snapshots = createSnapshotSection({
    strings,
    selected: () => state.markersVisible && state.baseline === 'manual' ? state.snapshotUpdatedAt : null,
    request: options.requestSnapshot,
    create: () => options.onIntent({ type: 'createManualSnapshot' }),
    close: () => closePicker(true),
    changed: () => render()
  });
  picker.append(documents, snapshotHeading, snapshots.panel, gitHeading, latest, history.panel);

  function closePicker(focus = false) {
    if (picker.hidden) return;
    picker.hidden = true;
    version.setAttribute('aria-expanded', 'false');
    snapshots.close();
    history.close();
    if (focus) version.focus({ preventScroll: true });
  }

  function openPicker() {
    if (!picker.hidden) return;
    setOpen(false);
    picker.hidden = false;
    version.setAttribute('aria-expanded', 'true');
    renderPicker();
    snapshots.open();
    history.open();
    positionPicker();
    picker.scrollTop = 0;
  }

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Tab') return closePicker(true);
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    openPicker();
    const buttons = [...picker.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const checked = picker.querySelector<HTMLButtonElement>('[aria-checked=true], [aria-selected=true]');
    const next = index < 0 ? checked ?? buttons[0] : buttons[(index + delta + buttons.length) % buttons.length];
    next?.focus();
  }
  version.addEventListener('keydown', navigate);
  picker.addEventListener('keydown', navigate);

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
    const selected = state.markersVisible ? state.baseline === baseline && !(baseline === 'git-head' && state.gitBaseline?.commit)
      : baseline === 'none';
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

  function renderPicker() {
    const s = strings();
    picker.setAttribute('aria-label', s.compareWithVersion);
    documentHeading.textContent = s.historyDocument;
    snapshotHeading.textContent = s.historySnapshots;
    gitHeading.textContent = s.historyCommits;
    const focus = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.baseline : undefined;
    documents.replaceChildren(
      createRadioOption('none', s.disableComparison, EyeOff),
      documentHeading,
      createRadioOption('current-edit', s.currentEdits, Save),
      createRadioOption('recent-save', s.recentSave, FileClock)
    );
    const status = state.baseline === 'git-head' ? gitHeadDisplayStatus() : null;
    const head = createRadioOption('git-head', status ? s.gitHead + ' · ' + s.gitHeadStatus(status) : s.gitHead,
      GitCommitHorizontal, state.markersVisible && !!status && gitHeadUnavailable());
    head.dataset.tooltip = s.followGitHead;
    latest.replaceChildren(head);
    if (focus) picker.querySelector<HTMLButtonElement>('[data-baseline="' + focus + '"]')?.focus({ preventScroll: true });
  }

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
      panel.style.right = Math.min(0, element.getBoundingClientRect().right - panel.offsetWidth - 12) + 'px';
    }
    positionPicker();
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
    const commit = state.baseline === 'git-head' ? state.gitBaseline?.commit : undefined;
    let title = state.markersVisible ? shortBaselineLabel(state.baseline) : value.noComparison;
    let hint = title;
    if (state.markersVisible && state.baseline === 'manual' && state.snapshotUpdatedAt) {
      const item = snapshots.selected() ?? { kind: 'manual' as const, updatedAt: state.snapshotUpdatedAt };
      const time = snapshotTime(item, value);
      title = versionTime(item.updatedAt, value.yesterday).short.includes(':') ? time.slice(-8) : time;
      hint = snapshotLabel(item, value) + ' · ' + time;
    } else if (commit && state.markersVisible) {
      hint = [title, commit.author + ' · ' + versionTime(commit.date, value.yesterday).full].join('\n');
    }
    if (prefix.textContent !== value.comparisonPrefix) prefix.textContent = value.comparisonPrefix;
    if (name.textContent !== title) name.textContent = title;
    version.dataset.tooltip = hint;
    prefix.hidden = !state.markersVisible;
    version.setAttribute('aria-label', state.markersVisible ? value.comparisonPrefix + ' · ' + hint : hint);
    trigger.toggleAttribute('data-comparison-off', !state.markersVisible);
    beforeContent.disabled = !state.markersVisible;
    if (state.mode === 'preview') closePicker();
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

    if (commit && state.markersVisible) {
      comparison.classList.add('is-git-commit');
      comparison.dataset.tooltip = hint;
    }
    panel.classList.toggle('has-git-status', unavailableGitBaseline);
    browseLabel.textContent = value.viewHistory;

    displayHeading.textContent = value.displaySettings;
    beforeContent.querySelector('.changes-review-option-label')!.textContent = value.showBeforeChangeContent;
    beforeContent.setAttribute('aria-checked', state.beforeContentVisible ? 'true' : 'false');
    if (panel.firstElementChild) panel.children[0].replaceWith(header);
    else panel.append(header, historySection, displaySection);
    positionMenus();
  };

  const setOpen = (nextOpen: boolean): void => {
    if (nextOpen) closePicker();
    open = nextOpen;
    render();
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target || target.closest('button')?.disabled) return;
    if (target.closest('.changes-review-trigger')) {
      setOpen(!open);
      return;
    }
    if (target.closest('.changes-review-version')) {
      if (picker.hidden) openPicker();
      else closePicker(true);
      return;
    }
    const baseline = target.closest<HTMLElement>('[data-baseline]')?.dataset.baseline;
    if (baseline === 'git-head') return history.select(null);
    if (baseline === 'none' || baseline === 'current-edit' || baseline === 'recent-save') {
      closePicker(true);
      options.onIntent({ type: 'selectBaseline', baseline });
      return;
    }
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (action === 'view-history') {
      setOpen(false);
      options.onIntent({ type: 'viewHistory' });
      return;
    }
    const toggle = target.closest<HTMLElement>('[data-toggle]')?.dataset.toggle;
    if (toggle === 'before-content') {
      options.onIntent({ type: 'setBeforeContentVisible', visible: !state.beforeContentVisible });
    }
  };

  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (!(event.target instanceof Node) || picker.contains(event.target)) return;
    if (!version.contains(event.target)) closePicker();
    if (open && !element.contains(event.target)) setOpen(false);
  };
  const onDocumentKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (!picker.hidden) return closePicker(true);
    if (open) {
      setOpen(false);
      trigger.focus();
    }
  };
  picker.addEventListener('click', onClick);
  element.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDocumentPointerDown, true);
  document.addEventListener('keydown', onDocumentKeyDown);
  render();

  return {
    element,
    positionMenus,
    closeMenus() {
      closePicker();
      if (open) setOpen(false);
    },
    acceptGitHistory: history.accept,
    present(nextState) {
      const comparisonChanged = state.comparison.baseline !== nextState.comparison.baseline
        || state.comparison.generation !== nextState.comparison.generation;
      const selectionChanged = state.baseline !== nextState.baseline
        || (nextState.baseline === 'manual' && state.snapshotUpdatedAt !== nextState.snapshotUpdatedAt)
        || (!state.markersVisible && nextState.markersVisible);
      if (selectionChanged) awaitingComparison = !comparisonChanged;
      else if (comparisonChanged) awaitingComparison = false;
      if (selectionChanged || comparisonChanged || !nextState.markersVisible) lastReady = null;
      const updateOptions = selectionChanged || state.markersVisible !== nextState.markersVisible
        || state.gitBaseline !== nextState.gitBaseline;
      state = nextState;
      if (!picker.hidden && updateOptions) renderPicker();
      const unavailable = state.summary.status === 'unavailable'
        || (state.baseline === 'git-head' && gitHeadUnavailable());
      if (unavailable) lastReady = null;
      else if (state.markersVisible && !comparisonPending() && state.summary.status === 'ready') lastReady = state.summary;
      render();
    },
    setUiLanguage(nextLanguage) {
      if (language !== nextLanguage) closePicker();
      language = nextLanguage;
      render();
    },
    destroy() {
      closePicker();
      picker.remove();
      version.remove();
      element.removeEventListener('click', onClick);
      document.removeEventListener('pointerdown', onDocumentPointerDown, true);
      document.removeEventListener('keydown', onDocumentKeyDown);
    }
  };
}
