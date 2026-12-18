import { createElement, ChevronRight, Ellipsis, Info } from 'lucide';
import { createToolbarDropdown, type ToolbarDropdown } from './toolbarDropdown';
import { createTooltip } from './tooltip';
import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { documentCheckGroups } from '../../../src/foundation/documentIssues';
import { isLintMode, type CheckPreference } from '../../../src/protocol/markdownlint';
import { settingsText } from '../application/settingsCatalog';
import type { createMarkdownlint } from './markdownlint';
import type { createCheckGroups } from './documentCheckGroups';
import type { GeneralSetting } from './settingsWindow';
import { createMenuSwitch } from './menuSwitch';

type CheckKey = 'run' | 'writing';
function togglePreference(key: CheckKey, on: boolean): CheckPreference {
  return key === 'run' ? { key, value: on ? 'auto' : 'off' } : { key, value: on };
}

// Group actions and full settings share the same labels, values and host writes.
type CheckSetting = Omit<GeneralSetting, 'control'> & {
  control: Extract<GeneralSetting['control'], { kind: 'choice' | 'switch' | 'action' }>;
};
export function checkSettings(language: UiLanguage, markdownlint: ReturnType<typeof createMarkdownlint>,
  save: (change: CheckPreference) => Promise<void>, openRules: () => void): CheckSetting[] {
  const t = (zh: string, en: string) => settingsText(language, zh, en);
  const lintEnabled = () => markdownlint.mode !== 'off';
  return [
    { id: 'markdownlint', section: 'checks', title: 'markdownlint',
      description: t('检查标题、列表和空行等格式，支持项目规则。', 'Checks headings, lists and spacing. Supports project rules.'),
      control: { kind: 'switch', get: lintEnabled, set: on => void save(togglePreference('run', on)) } },
    { id: 'lintTrigger', parent: 'markdownlint', section: 'checks', title: t('检查时机', 'When to check'), enabled: lintEnabled,
      description: t('自动模式在停笔后检查，大文档改为保存后检查。', 'Auto checks after typing pauses, or on save for large documents.'),
      control: { kind: 'choice', get: () => lintEnabled() ? markdownlint.mode : 'auto',
        set: value => { if (isLintMode(value)) void save({ key: 'run', value }); },
        options: [{ value: 'auto', label: t('自动', 'Auto') }, { value: 'onType', label: t('输入后', 'After typing') },
          { value: 'onSave', label: t('保存后', 'On save') }, { value: 'manual', label: t('手动', 'Manual') }] } },
    { id: 'lintOnSave', parent: 'markdownlint', section: 'checks', title: t('保存时自动修复', 'Fix on save'), enabled: lintEnabled,
      description: t('只整理连续空行、标题井号后的多余空格和文末换行。保留行尾空格和制表符。', 'Only fix repeated blank lines, extra spaces after heading markers and the final newline. Preserve trailing spaces and tabs.'),
      control: { kind: 'switch', get: () => markdownlint.preferences.fixOnSave, set: value => void save({ key: 'fixOnSave', value }) } },
    { id: 'lintRules', parent: 'markdownlint', section: 'checks', title: t('全局规则', 'Global rules'),
      description: t('没有项目配置时使用。', 'Used when there is no project configuration.'),
      control: { kind: 'action', label: t('配置规则…', 'Configure rules…'), run: openRules } },
    { id: 'writingSuggestions', section: 'checks', title: t('写作建议', 'Writing suggestions'),
      description: t('提示中英文间距、标点和待办内容。', 'Check spacing, punctuation and unfinished text.'),
      control: { kind: 'switch', get: () => markdownlint.preferences.writing, set: value => void save(togglePreference('writing', value)) } },
  ];
}

export function createCheckSettings(navigation: ReturnType<typeof createCheckGroups>, batch: HTMLButtonElement, options: {
  language(): UiLanguage;
  openRules(): void;
  markdownlint: ReturnType<typeof createMarkdownlint>;
  toast(message: string, kind: 'warning'): void;
}) {
  const lint = options.markdownlint;
  const t = (zh: string, en: string) => settingsText(options.language(), zh, en);
  const enabled = (key: CheckKey) => key === 'run' ? lint.mode !== 'off' : lint.preferences.writing;
  const pending = new Set<CheckPreference['key']>();
  let enablingLint = false;
  let owner: HTMLButtonElement | undefined;
  let events: AbortController | undefined;
  let timing: ToolbarDropdown | undefined;
  let menuBatch: HTMLButtonElement | undefined;
  let saveHint: ReturnType<typeof createTooltip> | undefined;
  const updates: (() => void)[] = [];
  const box = document.createElement('section');
  box.className = 'meo-check-options';
  box.id = 'meo-check-options';
  box.setAttribute('role', 'dialog');
  const status = document.createElement('div');
  status.setAttribute('role', 'alert');
  const actions = (['run', 'writing'] as const).map(key => {
    const index = documentCheckGroups.indexOf(key === 'run' ? 'markdownlint' : 'writing');
    const { header, title } = navigation.groups[index];
    const button = document.createElement('button');
    button.type = 'button';
    // Give the trigger focus before handing it to the timing combobox. Otherwise
    // the editor treats the combobox as transient and reclaims focus on click.
    button.dataset.editorFocusTransfer = '';
    const icon = createElement(Ellipsis, { width: 16, height: 16, 'aria-hidden': 'true' });
    button.addEventListener('click', () => {
      if (!enabled(key)) enable(index);
      else if (owner === button) close(true);
      else open(key, title(), button);
    });
    const controls = document.createElement('div');
    controls.className = 'meo-check-actions';
    if (key === 'run') controls.append(batch);
    controls.append(button);
    header.append(controls);
    return { index, key, button, title, icon };
  });

  function present() {
    for (const { key, button, title, icon } of actions) {
      const on = enabled(key);
      const label = on ? t(title() + '的更多操作', 'More actions for ' + title())
        : t(key === 'run' ? '开启 markdownlint' : '开启写作建议', 'Enable ' + title());
      if (button.getAttribute('aria-label') === label) continue;
      if (owner === button) close(box.contains(document.activeElement));
      button.setAttribute('aria-label', label);
      if (on) {
        button.className = 'format-button meo-check-more';
        button.dataset.tooltip = t('更多操作', 'More actions');
        button.setAttribute('aria-haspopup', 'dialog');
        button.setAttribute('aria-expanded', 'false');
        button.replaceChildren(icon);
      } else {
        button.className = 'meo-check-enable';
        delete button.dataset.tooltip;
        button.removeAttribute('aria-haspopup');
        button.removeAttribute('aria-expanded');
        button.textContent = t('开启', 'Enable');
      }
    }
    for (const update of updates) update();
  }
  async function save(change: CheckPreference) {
    if (pending.has(change.key)) { present(); return; }
    pending.add(change.key);
    const origin = owner;
    status.hidden = true;
    const saved = await lint.configure(change);
    pending.delete(change.key);
    if (!saved && change.key === 'run') enablingLint = false;
    present();
    if (!saved && navigation.container.isConnected) {
      const message = t('设置未保存，请重试。', 'Not saved. Try again.');
      if (owner && origin === owner) { status.textContent = message; status.hidden = false; }
      else options.toast(message, 'warning');
    }
  }
  function enable(index: number) {
    const action = actions.find(item => item.index === index);
    if (!action || enabled(action.key)) return;
    const change = togglePreference(action.key, true);
    if (pending.has(change.key)) return;
    if (!navigation.expanded || navigation.active !== index) navigation.choose(index);
    action.button.focus({ preventScroll: true });
    if (action.key === 'run') enablingLint = true;
    void save(change);
  }
  function close(restore = false) {
    if (!owner) return;
    const trigger = owner;
    owner = undefined;
    events?.abort();
    timing?.dispose();
    timing = undefined;
    menuBatch = undefined;
    updates.length = 0;
    saveHint?.dispose();
    saveHint = undefined;
    box.remove();
    trigger.removeAttribute('aria-controls');
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus({ preventScroll: true });
  }
  function syncBatch() {
    if (!menuBatch) return;
    menuBatch.hidden = batch.hidden;
    menuBatch.disabled = batch.disabled;
    if (menuBatch.textContent !== batch.textContent) menuBatch.textContent = batch.textContent;
  }
  function open(key: CheckKey, title: string, trigger: HTMLButtonElement) {
    close();
    owner = trigger;
    box.setAttribute('aria-label', title);
    box.replaceChildren();
    status.hidden = true;
    if (key === 'run') {
      const bulk = menuBatch = document.createElement('button');
      bulk.type = 'button';
      bulk.className = 'meo-check-menu-batch';
      bulk.setAttribute('aria-haspopup', 'dialog');
      bulk.onclick = () => { close(true); batch.click(); };
      box.append(bulk);
      syncBatch();
      appendLintOptions();
    }
    const disable = document.createElement('button');
    disable.type = 'button';
    disable.className = 'meo-check-disable';
    disable.textContent = t(key === 'run' ? '关闭 markdownlint' : '关闭写作建议', 'Disable ' + title);
    disable.onclick = () => void save(togglePreference(key, false));
    box.append(disable, status);
    trigger.after(box);
    trigger.setAttribute('aria-controls', box.id);
    trigger.setAttribute('aria-expanded', 'true');
    present();
    events = new AbortController();
    const outside = (event: Event) => {
      const target = event.target;
      // The shared listbox lives on the document body, outside this popover.
      if (!(target instanceof Node) || timing?.panel.contains(target)) return;
      if (!box.contains(target) && !trigger.contains(target)) close();
      else if (event.type === 'focusin' && target !== timing?.trigger) timing?.close();
    };
    for (const type of ['pointerdown', 'focusin']) document.addEventListener(type, outside, { signal: events.signal, capture: true });
    (timing?.trigger ?? disable).focus({ preventScroll: true });
  }
  function appendLintOptions() {
    for (const { id, control, title, description, parent } of checkSettings(options.language(), lint, save, options.openRules)) {
      if (parent !== 'markdownlint') continue;
      let row: HTMLElement;
      if (control.kind === 'action') {
        const link = document.createElement('button');
        link.type = 'button'; link.className = 'meo-check-rule-link';
        link.append(control.label, createElement(ChevronRight, { width: 14, height: 14 }));
        link.onclick = () => { close(true); control.run(); };
        row = link;
      } else if (control.kind === 'choice') {
        const dropdown = timing = createToolbarDropdown('meo-check-timing-control', title);
        row = dropdown.element;
        row.lang = options.language();
        dropdown.panel.id = 'meo-check-timing-options';
        dropdown.panel.setAttribute('aria-label', title);
        dropdown.trigger.setAttribute('aria-controls', dropdown.panel.id);
        for (const choice of control.options) dropdown.select.add(new Option(choice.label, choice.value));
        dropdown.refreshOptions();
        dropdown.select.addEventListener('change', () => control.set(dropdown.select.value));
        updates.push(() => {
          dropdown.select.value = control.get();
          dropdown.syncFromSelect();
        });
      } else {
        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'meo-check-toggle';
        toggle.setAttribute('role', 'switch');
        const label = document.createElement('span');
        label.textContent = title;
        if (description) {
          const info = document.createElement('span');
          info.className = 'more-tools-option-info';
          info.append(createElement(Info, { width: 13, height: 13, 'aria-hidden': 'true' }));
          info.addEventListener('click', event => event.stopPropagation());
          label.append(info);
          saveHint = createTooltip(info, { focusTarget: toggle, content: { kind: 'description', text: description } });
        }
        toggle.append(label, createMenuSwitch());
        toggle.addEventListener('click', () => control.set(!control.get()));
        toggle.setAttribute('aria-label', title);
        updates.push(() => toggle.setAttribute('aria-checked', String(control.get())));
        row = toggle;
      }
      row.dataset.checkSetting = id;
      box.append(row);
    }
  }
  box.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.stopPropagation();
    if (event.defaultPrevented) return;
    event.preventDefault();
    close(true);
  });
  return {
    enable, close, present, syncBatch,
    settingsChanged(visible: boolean) {
      present();
      // Wait for the authoritative preference, which can arrive before or after
      // the write acknowledgement. Explicit enable also checks bounded drafts.
      if (enablingLint && lint.mode !== 'off') {
        enablingLint = false;
        if (visible) void lint.check(false);
      }
    }
  };
}
