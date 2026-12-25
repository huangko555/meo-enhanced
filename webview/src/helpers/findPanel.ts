import { commandIcons, findIcons } from '../adapters/commandIcons';
import { createElement, type IconNode } from 'lucide';
import { startRegexSearch } from '../adapters/regexWorker';
import { prepareRegexReplacements, type PreparedRegex, type SearchSnapshot, type RegexResult } from '../application/regexSearch';
import type { SearchMatchAnchor } from '../application/searchMatchAnchor';
import type { ReplaceReview } from '../application/replaceReview';
import { getUiStrings, type UiLanguage, type UiStrings } from '../application/uiLanguage';
import { createReplaceReviewDialog } from './replaceReviewDialog';
import { createFindClearance } from './findClearance';

const createFindIcon = (icon: IconNode) => createElement(icon, { width: 16, height: 16, 'aria-hidden': 'true' });

export interface FindPanelElements {
  panel: HTMLDivElement;
  findInput: HTMLInputElement;
  findClearBtn: HTMLButtonElement;
  wholeWordBtn: HTMLButtonElement;
  regexBtn: HTMLButtonElement;
  caseSensitiveBtn: HTMLButtonElement;
  replaceInput: HTMLInputElement;
  replaceClearBtn: HTMLButtonElement;
  findStatus: HTMLSpanElement;
  findPrevBtn: HTMLButtonElement;
  findNextBtn: HTMLButtonElement;
  closeBtn: HTMLButtonElement;
  replaceBtn: HTMLButtonElement;
  replaceAllBtn: HTMLButtonElement;
  replaceReviewBtn: HTMLButtonElement;
  toggleBtn: HTMLButtonElement;
  applyUiStrings: (strings: UiStrings) => void;
}

export interface FindPanelContext {
  getEditor: () => any;
  isVisible: () => boolean;
}

export const createFindPanel = (toggleBtn: HTMLButtonElement, uiLanguage: UiLanguage, readOnly = false): FindPanelElements => {
  const uiStrings = getUiStrings(uiLanguage);
  const panel = document.createElement('div');
  panel.className = 'find-panel';
  panel.setAttribute('role', 'search');
  panel.setAttribute('aria-label', uiStrings.findAndReplacePanel);

  const findRow = document.createElement('div');
  findRow.className = 'find-row';

  const findInputWrap = document.createElement('div');
  findInputWrap.className = 'find-input-wrap find-input-wrap-with-status';

  const findInput = document.createElement('input');
  findInput.type = 'text';
  findInput.className = 'find-input';
  findInput.placeholder = uiStrings.find;
  findInput.setAttribute('aria-label', uiStrings.find);

  const findStatus = document.createElement('span');
  findStatus.className = 'find-status';
  findStatus.setAttribute('role', 'status');

  const findClearBtn = document.createElement('button');
  findClearBtn.type = 'button';
  findClearBtn.className = 'format-button find-clear-button';
  findClearBtn.setAttribute('aria-label', uiStrings.clearFind);
  findClearBtn.appendChild(createFindIcon(findIcons.clear));

  const wholeWordBtn = document.createElement('button');
  wholeWordBtn.type = 'button';
  wholeWordBtn.className = 'format-button toggle-button find-option-button';
  wholeWordBtn.dataset.tooltip = uiStrings.wholeWord;
  wholeWordBtn.appendChild(createFindIcon(findIcons.wholeWord));
  wholeWordBtn.setAttribute('aria-label', uiStrings.wholeWord);
  wholeWordBtn.setAttribute('aria-pressed', 'false');

  const caseSensitiveBtn = document.createElement('button');
  caseSensitiveBtn.type = 'button';
  caseSensitiveBtn.className = 'format-button toggle-button find-option-button';
  caseSensitiveBtn.dataset.tooltip = uiStrings.caseSensitive;
  caseSensitiveBtn.appendChild(createFindIcon(findIcons.caseSensitive));
  caseSensitiveBtn.setAttribute('aria-label', uiStrings.caseSensitive);
  caseSensitiveBtn.setAttribute('aria-pressed', 'false');

  const regexBtn = document.createElement('button');
  regexBtn.type = 'button';
  regexBtn.className = 'format-button toggle-button find-option-button find-regex';
  regexBtn.dataset.tooltip = uiStrings.regex.label;
  regexBtn.setAttribute('aria-label', uiStrings.regex.label);
  regexBtn.setAttribute('aria-pressed', 'false');
  regexBtn.appendChild(createFindIcon(findIcons.regex));

  const findPrevBtn = document.createElement('button');
  findPrevBtn.type = 'button';
  findPrevBtn.className = 'format-button find-prev';
  findPrevBtn.dataset.tooltip = uiStrings.previousMatch;
  findPrevBtn.appendChild(createFindIcon(commandIcons.findPrevious));

  const findNextBtn = document.createElement('button');
  findNextBtn.type = 'button';
  findNextBtn.className = 'format-button find-next';
  findNextBtn.dataset.tooltip = uiStrings.nextMatch;
  findNextBtn.appendChild(createFindIcon(commandIcons.findNext));

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'format-button find-close-button';
  closeBtn.setAttribute('aria-label', uiStrings.closeFind);
  closeBtn.appendChild(createFindIcon(findIcons.close));

  findInputWrap.append(findInput, findStatus, findClearBtn);
  findRow.append(findInputWrap, wholeWordBtn, caseSensitiveBtn, regexBtn, findPrevBtn, findNextBtn);

  const replaceRow = document.createElement('div');
  replaceRow.className = 'find-row find-replace-row';

  const replaceInputWrap = document.createElement('div');
  replaceInputWrap.className = 'find-input-wrap';

  const replaceInput = document.createElement('input');
  replaceInput.type = 'text';
  replaceInput.className = 'find-input';
  replaceInput.placeholder = uiStrings.replace;
  replaceInput.setAttribute('aria-label', uiStrings.replace);

  const replaceClearBtn = document.createElement('button');
  replaceClearBtn.type = 'button';
  replaceClearBtn.className = 'format-button find-clear-button';
  replaceClearBtn.setAttribute('aria-label', uiStrings.clearReplace);
  replaceClearBtn.appendChild(createFindIcon(findIcons.clear));

  replaceInputWrap.append(replaceInput, replaceClearBtn);

  const replaceBtn = document.createElement('button');
  replaceBtn.type = 'button';
  replaceBtn.className = 'format-button';
  replaceBtn.dataset.tooltip = uiStrings.replaceCurrentMatch;
  replaceBtn.appendChild(createFindIcon(commandIcons.replace));

  const replaceAllBtn = document.createElement('button');
  replaceAllBtn.type = 'button';
  replaceAllBtn.className = 'format-button';
  replaceAllBtn.dataset.tooltip = uiStrings.replaceAllMatches;
  replaceAllBtn.appendChild(createFindIcon(findIcons.replaceAll));

  const replaceReviewBtn = document.createElement('button');
  replaceReviewBtn.type = 'button';
  replaceReviewBtn.className = 'format-button find-review-replacements';
  replaceReviewBtn.dataset.tooltip = uiStrings.reviewReplacements;
  replaceReviewBtn.setAttribute('aria-label', uiStrings.reviewReplacements);
  replaceReviewBtn.setAttribute('aria-haspopup', 'dialog');
  replaceReviewBtn.append(createFindIcon(findIcons.review));

  replaceRow.append(replaceInputWrap, replaceBtn, replaceAllBtn, replaceReviewBtn, closeBtn);
  panel.append(findRow);
  if (readOnly) findRow.append(closeBtn);
  else panel.append(replaceRow);

  const applyUiStrings = (strings: UiStrings): void => {
    panel.setAttribute('aria-label', readOnly ? strings.find : strings.findAndReplacePanel);
    findInput.placeholder = strings.find;
    findInput.setAttribute('aria-label', strings.find);
    findClearBtn.setAttribute('aria-label', strings.clearFind);
    wholeWordBtn.dataset.tooltip = strings.wholeWord;
    wholeWordBtn.setAttribute('aria-label', strings.wholeWord);
    caseSensitiveBtn.dataset.tooltip = strings.caseSensitive;
    caseSensitiveBtn.setAttribute('aria-label', strings.caseSensitive);
    regexBtn.setAttribute('aria-label', strings.regex.label);
    regexBtn.dataset.tooltip = strings.regex.label;
    findPrevBtn.dataset.tooltip = strings.previousMatch;
    findPrevBtn.setAttribute('aria-label', strings.previousMatch);
    findNextBtn.dataset.tooltip = strings.nextMatch;
    findNextBtn.setAttribute('aria-label', strings.nextMatch);
    closeBtn.setAttribute('aria-label', strings.closeFind);
    replaceInput.placeholder = strings.replace;
    replaceInput.setAttribute('aria-label', strings.replace);
    replaceClearBtn.setAttribute('aria-label', strings.clearReplace);
    replaceBtn.dataset.tooltip = strings.replaceCurrentMatch;
    replaceAllBtn.dataset.tooltip = strings.replaceAllMatches;
    replaceBtn.setAttribute('aria-label', strings.replaceCurrentMatch);
    replaceAllBtn.setAttribute('aria-label', strings.replaceAllMatches);
    replaceReviewBtn.dataset.tooltip = strings.reviewReplacements;
    replaceReviewBtn.setAttribute('aria-label', strings.reviewReplacements);
  };

  applyUiStrings(uiStrings);
  return {
    panel,
    findInput,
    findClearBtn,
    wholeWordBtn,
    regexBtn,
    caseSensitiveBtn,
    replaceInput,
    replaceClearBtn,
    findStatus,
    findPrevBtn,
    findNextBtn,
    closeBtn,
    replaceBtn,
    replaceAllBtn,
    replaceReviewBtn,
    toggleBtn,
    applyUiStrings
  };
};

export const createFindPanelController = (
  elements: FindPanelElements,
  getEditor: () => any,
  toolbar: HTMLElement | null,
  modeGroup: HTMLElement,
  getFindSelection: () => { key: object; start?: number; end?: number; read(): string } | undefined,
  initialUiLanguage: UiLanguage,
  clearSurfaceSearch: () => void = () => getEditor()?.setSearchQuery('')
) => {
  let uiStrings = getUiStrings(initialUiLanguage);
  let visible = false;
  const clearance = createFindClearance(elements.panel, getEditor);
  let surfaceRefreshFrame: number | null = null;
  let surfaceRefreshTimer: number | null = null;
  let activeSearchAnchor: SearchMatchAnchor | null = null;
  let pendingFind: object | undefined;
  let searchSignature = '';
  let regexActive = false;
  let regexTask: { key: unknown; signature: string; cancel(): void; result?: RegexResult; onReady?: () => void } | undefined;
  const cancelRegex = () => { regexTask?.cancel(); regexTask = undefined; };
  const replacementReview = createReplaceReviewDialog(() => uiStrings, replaced => {
    if (replaced) clearance.clear();
    setFindStatus(replaced === null ? uiStrings.replacementReviewStale : uiStrings.replacedMatches(replaced), replaced === null);
  });

  const cancelSurfaceRefresh = (): void => {
    if (surfaceRefreshFrame !== null) window.cancelAnimationFrame(surfaceRefreshFrame);
    if (surfaceRefreshTimer !== null) window.clearTimeout(surfaceRefreshTimer);
    surfaceRefreshFrame = surfaceRefreshTimer = null;
  };

  const isWholeWordEnabled = (): boolean => {
    return elements.wholeWordBtn.classList.contains('is-active');
  };

  const setWholeWordEnabled = (enabled: boolean): void => {
    elements.wholeWordBtn.classList.toggle('is-active', enabled);
    elements.wholeWordBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  };

  const isCaseSensitiveEnabled = (): boolean => {
    return elements.caseSensitiveBtn.classList.contains('is-active');
  };

  const setCaseSensitiveEnabled = (enabled: boolean): void => {
    elements.caseSensitiveBtn.classList.toggle('is-active', enabled);
    elements.caseSensitiveBtn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  };

  const getSearchOptions = (): { wholeWord: boolean; caseSensitive: boolean } => {
    return {
      wholeWord: isWholeWordEnabled(),
      caseSensitive: isCaseSensitiveEnabled()
    };
  };

  const setSearchOptions = (
    options: { wholeWord?: boolean; caseSensitive?: boolean } = {}
  ): void => {
    setWholeWordEnabled(options.wholeWord === true);
    setCaseSensitiveEnabled(options.caseSensitive === true);
  };

  const setFindStatus = (text: string, isError = false): void => {
    if (isError) clearance.clear();
    elements.findStatus.textContent = text;
    elements.panel.classList.toggle('has-find-message', text.length > 10 || (regexActive && isError));
    elements.findStatus.classList.toggle('is-error', isError);
  };

  const updateFindPanelAnchor = (): void => {
    // Pane-local panels follow their containing toolbar through CSS.
    if (!toolbar) return;
    const toolbarRect = toolbar.getBoundingClientRect();
    const modeGroupRect = (modeGroup.hidden ? elements.toggleBtn : modeGroup).getBoundingClientRect();
    const rightOffset = Math.max(0, toolbarRect.right - modeGroupRect.right);
    elements.panel.style.right = `${rightOffset}px`;
  };

  const optionsForOperation = (editor: ReturnType<typeof getEditor>, replacing = false):
    { caseSensitive: boolean; wholeWord: boolean; regex?: PreparedRegex } | null => {
    const query = elements.findInput.value;
    const options = getSearchOptions();
    const available = !!editor?.getSearchSnapshot;
    elements.regexBtn.disabled = !available && !regexActive;
    elements.regexBtn.dataset.tooltip = available ? uiStrings.regex.label : uiStrings.regex.preview;
    if (regexActive) elements.replaceInput.dataset.tooltip = uiStrings.regex.replacement;
    else delete elements.replaceInput.dataset.tooltip;
    if (!query || !regexActive) {
      cancelRegex();
      return options;
    }
    const snapshot: SearchSnapshot | undefined = editor?.getSearchSnapshot?.();
    if (!snapshot) {
      cancelRegex();
      clearSurfaceSearch();
      setFindStatus(uiStrings.regex.preview, true);
      return null;
    }
    const signature = JSON.stringify([query, options.caseSensitive]);
    if (!regexTask || regexTask.key !== snapshot.key || regexTask.signature !== signature) {
      cancelRegex();
      clearSurfaceSearch();
      const task: NonNullable<typeof regexTask> = {
        key: snapshot.key, signature,
        cancel: startRegexSearch(snapshot, query, options.caseSensitive, result => {
          if (regexTask !== task || !visible) return;
          task.result = result;
          const current = getEditor();
          if (current !== editor || current?.getSearchSnapshot?.().key !== task.key) {
            updateFindStatusSummary();
            return;
          }
          updateFindStatusSummary();
          if ('matches' in result) {
            editor.setSearchAnchor?.(activeSearchAnchor);
            task.onReady?.();
          }
          task.onReady = undefined;
        })
      };
      regexTask = task;
    }
    const result = regexTask.result;
    if (!result) { setFindStatus(uiStrings.regex.pending); return null; }
    if ('error' in result) { setFindStatus(uiStrings.regex[result.error], true); return null; }
    const index = { key: snapshot.key, matches: result.matches };
    const regex = replacing ? prepareRegexReplacements(index, elements.replaceInput.value) : index;
    if (!regex) { setFindStatus(uiStrings.regex.limit, true); return null; }
    return { caseSensitive: options.caseSensitive, wholeWord: false, regex };
  };

  const updateFindStatusSummary = (restoreAnchor = false): void => {
    const editor = getEditor();
    if (!editor || !visible) {
      return;
    }

    const query = elements.findInput.value;
    const signature = JSON.stringify([query, getSearchOptions(), regexActive]);
    if (signature !== searchSignature) {
      clearance.clear();
      searchSignature = signature;
      activeSearchAnchor = null;
      pendingFind = undefined;
    }
    if (pendingFind !== editor) pendingFind = undefined;
    const searchOptions = optionsForOperation(editor);
    if (!searchOptions) return;
    editor.setSearchQuery(query, searchOptions);
    if (!query) {
      clearance.clear();
      clearSurfaceSearch();
      setFindStatus('');
      return;
    }

    if (restoreAnchor && !pendingFind) editor.setSearchAnchor?.(activeSearchAnchor);
    if (editor.isSearchPending?.()) {
      if (!pendingFind) setFindStatus('');
      return;
    }
    if (pendingFind) {
      activeSearchAnchor = editor.getSearchAnchor?.() ?? null;
      pendingFind = undefined;
    }
    const total = editor.countMatches(query, searchOptions);
    if (!total) {
      setFindStatus(uiStrings.noMatches, true);
      return;
    }
    const index = editor.getActiveSearchIndex?.() ?? -1;
    setFindStatus(index >= 0 && index < total ? `${index + 1}/${total}` : uiStrings.findMatches(total));
    if (editor.getActivePreviewMatch?.() || activeSearchAnchor) clearance.schedule();
  };

  const refreshForModeChange = (): void => {
    cancelSurfaceRefresh();
    if (!visible) return;
    // The mode owner reveals and paints the target surface before search work.
    const refresh = () => {
      surfaceRefreshTimer = null;
      if (!visible) return;
      const editor = getEditor();
      if (!editor || editor.isSearchReady?.() === false) return;
      updateFindStatusSummary(true);
      clearance.schedule();
    };
    surfaceRefreshFrame = window.requestAnimationFrame(() => {
      surfaceRefreshFrame = window.requestAnimationFrame(() => {
        surfaceRefreshFrame = null;
        surfaceRefreshTimer = window.setTimeout(refresh, 0);
      });
    });
  };

  const close = (): void => {
    clearance.clear();
    replacementReview.close();
    cancelSurfaceRefresh();
    activeSearchAnchor = null;
    pendingFind = undefined;
    cancelRegex();
    visible = false;
    elements.panel.classList.remove('is-visible');
    elements.toggleBtn.classList.remove('is-active');
    setFindStatus('');
    clearSurfaceSearch();
    const editor = getEditor();
    if (editor) {
      editor.setSearchQuery('', getSearchOptions());
      editor.focus();
    }
  };

  // Clearing the query leaves the document selection intact for focus return.
  // Ignore that range until a fresh selection, even if the text is identical.
  // Keep detached frames and cells collectible and never copy text on Clear.
  let clearedSelection: { key: WeakRef<object>; start?: number; end?: number } | undefined;
  const onFindInput = (): void => {
    if (!elements.findInput.value) {
      const selection = getFindSelection();
      clearedSelection = selection && { key: new WeakRef(selection.key), start: selection.start, end: selection.end };
    }
    updateFindStatusSummary();
  };
  const getSelectedEditorText = (): string => {
    const selection = getFindSelection();
    if (selection && clearedSelection?.key.deref() === selection.key
      && clearedSelection.start === selection.start && clearedSelection.end === selection.end) return '';
    clearedSelection = undefined;
    return selection?.read() ?? '';
  };

  const open = (target: 'find' | 'replace' = 'find'): void => {
    const fromPanel = elements.panel.contains(document.activeElement);
    updateFindPanelAnchor();
    visible = true;
    elements.panel.classList.add('is-visible');
    elements.toggleBtn.classList.add('is-active');
    const selectedText = fromPanel ? '' : getSelectedEditorText();
    // The current control is single-line. Preserve whitespace exactly, but
    // never let the browser silently remove newlines from a selected block.
    if (selectedText && !/[\r\n]/.test(selectedText)) {
      elements.findInput.value = selectedText;
    }
    updateFindStatusSummary();
    const input = target === 'replace' ? elements.replaceInput : elements.findInput;
    input.focus();
    input.select();
    if (selectedText) clearance.schedule();
  };

  const applyFindResult = (result: { found?: boolean; current?: number; total?: number } | null): boolean => {
    if (!result?.found) {
      setFindStatus(uiStrings.noMatches, true);
      return false;
    }
    setFindStatus(`${result.current}/${result.total}`);
    clearance.schedule();
    return true;
  };

  const deferJump = (editor: ReturnType<typeof getEditor>, jump: () => void) => {
    if (!regexTask || regexTask.result) return;
    const focus = document.activeElement;
    const selection = editor.getSearchSnapshot().selection;
    regexTask.onReady = () => {
      // A later click or caret move takes precedence over a pending search.
      if (document.activeElement === focus && editor.getSearchSnapshot().selection === selection) jump();
    };
  };

  const runFind = (backward = false, options: Record<string, unknown> = {}): boolean => {
    const editor = getEditor();
    if (!editor) {
      return false;
    }

    const query = elements.findInput.value;
    if (!query) {
      setFindStatus(uiStrings.enterText, true);
      return false;
    }

    const resolved = optionsForOperation(editor);
    if (!resolved) {
      deferJump(editor, () => runFind(backward, options));
      return false;
    }
    const searchOptions = { ...options, ...resolved };
    const result = backward ? editor.findPrevious(query, searchOptions) : editor.findNext(query, searchOptions);
    // A windowed Preview resolves the destination in its document worker.
    // Its provisional result is not a failed search.
    if (editor.isSearchPending?.()) {
      pendingFind = editor;
      return true;
    }
    pendingFind = undefined;
    activeSearchAnchor = editor.getSearchAnchor?.() ?? null;
    return applyFindResult(result);
  };

  const runReplace = (): boolean => {
    const editor = getEditor();
    if (!editor) {
      return false;
    }

    const query = elements.findInput.value;
    if (!query) {
      setFindStatus(uiStrings.enterText, true);
      return false;
    }

    const options = optionsForOperation(editor, true);
    if (!options) return false;
    const result = editor.replaceCurrent(query, elements.replaceInput.value, options);
    activeSearchAnchor = editor.getSearchAnchor?.() ?? null;
    if (!result.replaced) {
      return applyFindResult(result);
    }

    if (options.regex) {
      updateFindStatusSummary();
      deferJump(editor, () => runFind(false, { focusEditor: false }));
      return true;
    }
    if (result.found) {
      setFindStatus(uiStrings.replacedCurrent(result.current ?? 0, result.total ?? 0));
      clearance.schedule();
      return true;
    }

    clearance.clear();
    setFindStatus(result.total ? uiStrings.replacedRemaining(result.total) : uiStrings.replaced);
    return true;
  };

  const runReplaceAll = (): boolean => {
    const editor = getEditor();
    if (!editor) {
      return false;
    }

    const query = elements.findInput.value;
    if (!query) {
      setFindStatus(uiStrings.enterText, true);
      return false;
    }

    const options = optionsForOperation(editor, true);
    if (!options) return false;
    const result = editor.replaceAll(query, elements.replaceInput.value, options);
    activeSearchAnchor = null;
    clearance.clear();
    if (!result.replaced) {
      setFindStatus(uiStrings.noMatches, true);
      return false;
    }

    setFindStatus(uiStrings.replacedMatches(result.replaced));
    return true;
  };

  elements.replaceReviewBtn.addEventListener('click', () => {
    const query = elements.findInput.value;
    if (!query) { setFindStatus(uiStrings.enterText, true); return; }
    const editor = getEditor();
    if (editor?.isSearchReady?.() === false) return;
    const options = optionsForOperation(editor, true);
    if (!options) return;
    const review: ReplaceReview | undefined = editor?.reviewReplacements?.(query, elements.replaceInput.value, options);
    if (!review?.count) { setFindStatus(uiStrings.noMatches, true); return; }
    replacementReview.open(review, elements.replaceInput.value, !!options.regex);
  });

  const clearFind = (): void => {
    elements.findInput.value = '';
    onFindInput();
    elements.findInput.focus();
  };

  const clearReplace = (): void => {
    elements.replaceInput.value = '';
    elements.replaceInput.focus();
  };

  const isVisible = () => visible;

  const updateAnchor = () => {
    if (visible) {
      updateFindPanelAnchor();
      clearance.schedule();
    }
  };

  elements.regexBtn.addEventListener('click', () => {
    regexActive = !regexActive;
    elements.regexBtn.classList.toggle('is-active', regexActive);
    elements.regexBtn.setAttribute('aria-pressed', String(regexActive));
    elements.wholeWordBtn.disabled = regexActive;
    updateFindStatusSummary();
  });

  const toggleWholeWord = (): void => {
    setWholeWordEnabled(!isWholeWordEnabled());
    if (visible) {
      updateFindStatusSummary();
    }
  };

  const toggleCaseSensitive = (): void => {
    setCaseSensitiveEnabled(!isCaseSensitiveEnabled());
    if (visible) {
      updateFindStatusSummary();
    }
  };

  return {
    open,
    close,
    isVisible,
    hasActiveMatch: () => visible && activeSearchAnchor !== null,
    getSearchOptions,
    setSearchOptions,
    updateAnchor,
    updateFindStatusSummary,
    refreshForModeChange,
    closeReplacementReview: replacementReview.close,
    setUiLanguage(language: UiLanguage) {
      uiStrings = getUiStrings(language);
      elements.applyUiStrings(uiStrings);
      updateFindStatusSummary();
    },
    toggleWholeWord,
    toggleCaseSensitive,
    runFind,
    runReplace,
    runReplaceAll,
    onFindInput,
    clearFind,
    clearReplace,
    elements
  };
};

export type FindPanelController = ReturnType<typeof createFindPanelController>;

export function bindFindPanelControls(findPanelController: FindPanelController, postFindOptions: () => void) {
  const findPanelElements = findPanelController.elements;
  const findToggleBtn = findPanelElements.toggleBtn;
  findPanelElements.findInput.addEventListener('input', findPanelController.onFindInput);

  findPanelElements.findClearBtn.addEventListener('pointerdown', (event) => {
    event.preventDefault();
  });

  findPanelElements.findClearBtn.addEventListener('click', () => {
    findPanelController.clearFind();
  });

  findPanelElements.replaceClearBtn.addEventListener('pointerdown', (event) => {
    event.preventDefault();
  });

  findPanelElements.replaceClearBtn.addEventListener('click', () => {
    findPanelController.clearReplace();
  });

  findPanelElements.wholeWordBtn.addEventListener('click', () => {
    findPanelController.toggleWholeWord();
    postFindOptions();
  });

  findPanelElements.caseSensitiveBtn.addEventListener('click', () => {
    findPanelController.toggleCaseSensitive();
    postFindOptions();
  });

  findPanelElements.panel.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229 || event.key !== 'Escape' || !findPanelController.isVisible()) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    findPanelController.close();
  });

  findPanelElements.findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      findPanelController.runFind(event.shiftKey, { focusEditor: false });
      return;
    }
  });

  findPanelElements.replaceInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      findPanelController.runReplace();
      return;
    }
  });

  findPanelElements.findPrevBtn.addEventListener('click', () => {
    findPanelController.runFind(true);
  });

  findPanelElements.findNextBtn.addEventListener('click', () => {
    findPanelController.runFind(false);
  });

  findPanelElements.closeBtn.addEventListener('click', () => {
    findPanelController.close();
  });

  findPanelElements.replaceBtn.addEventListener('click', () => {
    findPanelController.runReplace();
  });

  findPanelElements.replaceAllBtn.addEventListener('click', () => {
    findPanelController.runReplaceAll();
  });

  findToggleBtn.addEventListener('click', () => {
    if (findPanelController.isVisible()) {
      findPanelController.close();
      return;
    }
    findPanelController.open('find');
  });
}
