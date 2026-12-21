import { BookOpen, createElement, Download, FolderInput, Trash2 } from 'lucide';
import { isPreviewPresetEnabled, previewPresets, type PreviewPresetDefinition, type PreviewPresetDiagnostic } from '../../../src/foundation/previewPresets';
import type { PreviewPresetAction, PreviewPresetResponse } from '../../../src/protocol/previewPresets';
import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import { previewPresetSearchKeywords, settingsSearchMatches, settingsText } from '../application/settingsCatalog';
import { createPreviewPresetInfo } from './previewPresetInfo';
import { bindSettingsConfirmation } from './settingsConfirmation';

export type PresetSettingItem = { readonly section: 'presetList' | 'presetFiles'; readonly preset?: PreviewPresetDefinition; readonly action?: 'import' | 'guide' };

/** Management changes availability only. Selection remains in the Preview toolbar. */
export function createPreviewPresetSettings(options: {
  request(action: PreviewPresetAction): Promise<PreviewPresetResponse['result']>;
  toast(message: string, kind: 'success', dialog: HTMLDialogElement | null): void;
  getDiagnostics(): readonly PreviewPresetDiagnostic[];
  getActivePreset(): string;
  changed(): void;
}) {
  let pending = false;
  let error = '';
  let disposed = false;
  const pendingVisibility = new Map<string, boolean>();
  const valuePresenters = new Set<() => void>();
  const rows = new Map<PreviewPresetDefinition['id'], { element: HTMLDivElement; signature: string; dispose(): void }>();
  const infos = new Map<ReturnType<typeof createPreviewPresetInfo>, () => void>();
  const clear = () => { for (const row of rows.values()) row.dispose(); rows.clear(); valuePresenters.clear(); };
  const rowSignature = (preset: PreviewPresetDefinition, language: UiLanguage) => JSON.stringify([language, preset.name, preset.custom?.revision]);
  const t = (language: UiLanguage, zh: string, en: string) => settingsText(language, zh, en);
  const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
    const element = document.createElement(tag); element.className = className; if (text !== undefined) element.textContent = text; return element;
  };
  const button = (text: string, className = 'settings-button') => { const element = node('button', className, text); element.type = 'button'; element.disabled = pending; return element; };
  const actionButton = (label: string, icon: typeof Download) => {
    const element = button(label, 'settings-button settings-preset-button');
    valuePresenters.add(() => { element.disabled = pending; });
    element.setAttribute('aria-label', label);
    element.prepend(createElement(icon, { width: 15, height: 15, 'aria-hidden': 'true' })); return element;
  };
  const perform = async (action: PreviewPresetAction, dialog: HTMLDialogElement | null = null) => {
    if (pending || disposed || action.action === 'setEnabled' && pendingVisibility.has(action.preset)) return;
    if (action.action === 'setEnabled') pendingVisibility.set(action.preset, action.enabled);
    else pending = true;
    error = ''; options.changed();
    try {
      const result = await options.request(action);
      if (!result.ok) error = result.error.message;
      else if (!disposed && action.action === 'import' && result.value.importedName) {
        const name = result.value.importedName;
        options.toast(t(action.language, `已导入预设「${name}」`, `Imported preset “${name}”`), 'success', dialog);
      }
    } catch (failure) { error = String(failure); }
    if (action.action === 'setEnabled') pendingVisibility.delete(action.preset);
    else pending = false;
    if (!disposed) options.changed();
  };
  return {
    items(query: string): PresetSettingItem[] {
      const presets = previewPresets.filter(preset => settingsSearchMatches(query, ...previewPresetSearchKeywords.list, preset.id, ...Object.values(preset.name), ...Object.values(preset.description), ...preset.notes.flatMap(note => Object.values(note))));
      return [
        ...presets.map(preset => ({ section: 'presetList' as const, preset })),
        ...(['import', 'guide'] as const).filter(action => settingsSearchMatches(query, ...previewPresetSearchKeywords[action])).map(action => ({ section: 'presetFiles' as const, action }))
      ];
    },
    // Reconcile preset rows only; file controls and window navigation stay mounted.
    updateList(list: HTMLDivElement, presets: readonly PreviewPresetDefinition[], language: UiLanguage) {
      const wanted = new Set(presets.map(preset => preset.id));
      for (const [id, record] of rows) {
        if (wanted.has(id)) continue;
        const focused = record.element.contains(document.activeElement);
        const neighbor = record.element.nextElementSibling ?? record.element.previousElementSibling;
        record.dispose(); record.element.remove(); rows.delete(id);
        if (focused) neighbor?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({ preventScroll: true });
      }
      for (const [index, preset] of presets.entries()) {
        const item: PresetSettingItem = { section: 'presetList', preset }; const record = rows.get(preset.id);
        if (record && record.signature !== rowSignature(preset, language)) {
          const active = document.activeElement;
          const focused = record.element.contains(active) ? active instanceof HTMLInputElement ? 'input' : active?.getAttribute('data-preset-action') ? `[data-preset-action="${active.getAttribute('data-preset-action')}"]` : '.settings-preset-info' : null;
          record.dispose(); record.element.replaceWith(this.render(item, language));
          if (focused) rows.get(preset.id)!.element.querySelector<HTMLElement>(focused)?.focus({ preventScroll: true });
        } else if (!record) this.render(item, language);
        const row = rows.get(preset.id)!.element;
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] ?? null);
      }
    },
    present() {
      for (const presentValue of valuePresenters) presentValue();
      for (const presentInfo of infos.values()) presentInfo();
    },
    render(item: PresetSettingItem, language: UiLanguage) {
      const row = node('div', 'settings-item settings-preset-row');
      if (item.preset) {
        const preset = item.preset; const builtIn = !preset.id.startsWith('user:'); row.dataset.preset = preset.id;
        const presenters: (() => void)[] = [];
        const label = node('label', 'settings-preset-label'); const input = node('input', 'settings-preset-checkbox'); input.type = 'checkbox';
        const presentValue = () => {
          input.checked = pendingVisibility.get(preset.id) ?? isPreviewPresetEnabled(preset.id);
          input.disabled = pending || preset.id === 'default';
          const hint = preset.id !== 'default' && preset.id === options.getActivePreset()
            ? t(language, '隐藏后将切换到默认预设。', 'Hiding this preset switches Preview to Default.') : '';
          for (const anchor of [label, input]) {
            if (hint) {
              anchor.dataset.tooltip = hint;
              anchor.dataset.tooltipKind = 'description';
            } else {
              delete anchor.dataset.tooltip;
              delete anchor.dataset.tooltipKind;
            }
          }
          if (hint) input.setAttribute('aria-description', hint);
          else input.removeAttribute('aria-description');
          // Native disabling would drop keyboard focus during a visibility save.
          input.setAttribute('aria-busy', String(pendingVisibility.has(preset.id)));
          input.setAttribute('aria-disabled', String(input.disabled || pendingVisibility.has(preset.id)));
        };
        presenters.push(presentValue); presentValue();
        input.setAttribute('aria-label', `${t(language, '显示预设：', 'Show preset: ')}${preset.name[language]}`);
        input.addEventListener('change', () => {
          if (pending || pendingVisibility.has(preset.id)) { presentValue(); return; }
          void perform({ action: 'setEnabled', preset: preset.id, enabled: input.checked, language });
        });
        const text = node('span', 'settings-item-text'); text.append(node('span', 'settings-item-title', preset.name[language]), node('span', 'settings-context', builtIn ? t(language, '内置', 'Built-in') : preset.id.slice(5)));
        label.append(input, text); row.append(label);
        const info = createPreviewPresetInfo('settings-preset-info');
        let infoSignature = '';
        const presentInfo = () => {
          const errors = options.getDiagnostics().filter(diagnostic => diagnostic.preset === preset.id).map(diagnostic => diagnostic.message);
          const signature = JSON.stringify(errors);
          if (infoSignature === signature) return;
          infoSignature = signature; info.present(preset, language, errors);
        };
        presentInfo(); infos.set(info, presentInfo); row.append(info.element);
        const addAction = (action: 'export' | 'remove', caption: string, icon: typeof Download) => {
          const control = button('', 'settings-button settings-subtle settings-preset-button settings-preset-icon');
          presenters.push(() => { control.disabled = pending; });
          control.setAttribute('aria-label', `${preset.name[language]} · ${caption}`); control.dataset.tooltip = caption;
          control.append(createElement(icon, { width: 15, height: 15, 'aria-hidden': 'true' }));
          control.dataset.presetAction = action;
          row.append(control);
          return control;
        };
        const exportButton = addAction('export', t(language, '导出预设', 'Export preset'), Download);
        exportButton.addEventListener('click', () => void perform({ action: 'export', preset: preset.id, language }));
        let disposeRemoval: (() => void) | undefined;
        if (!builtIn) {
          const caption = t(language, '移除', 'Remove');
          disposeRemoval = bindSettingsConfirmation(addAction('remove', caption, Trash2), {
            id: 'settings-preset-remove-confirmation', language, confirmLabel: caption,
            message: () => t(language, `移除预设“${preset.name[language]}”？`, `Remove preset “${preset.name[language]}”?`)
              + (options.getActivePreset() === preset.id ? t(language, '移除后将切换到默认预设。', ' Preview will switch to Default.') : ''),
            run: () => void perform({ action: 'remove', preset: preset.id, language })
          });
        }
        for (const presenter of presenters) valuePresenters.add(presenter);
        rows.set(preset.id, { element: row, signature: rowSignature(preset, language), dispose() {
          disposeRemoval?.();
          for (const presenter of presenters) valuePresenters.delete(presenter);
          infos.delete(info); info.dispose();
        } });
        return row;
      }
      const action = item.action!; row.dataset.presetAction = action;
      const text = node('div', 'settings-item-text');
      text.append(node('div', 'settings-item-title', action === 'import'
        ? t(language, '从文件夹导入，相同 ID 可更新。', 'Import from a folder. A matching ID updates an existing preset.')
        : t(language, '在 GitHub 查看制作步骤和示例。', 'View instructions and examples on GitHub.')));
      const control = actionButton(action === 'import' ? t(language, '导入预设', 'Import preset') : t(language, '制作指南', 'Creation guide'), action === 'import' ? FolderInput : BookOpen);
      control.addEventListener('click', () => { void perform({ action, language }, control.closest('dialog')); }); row.append(text, control);
      return row;
    },
    description(language: UiLanguage) {
      const enabled = previewPresets.filter(preset => isPreviewPresetEnabled(preset.id)).length;
      return t(language, `已安装 ${previewPresets.length} 套，显示 ${enabled} 套`, `${previewPresets.length} installed, ${enabled} shown`);
    },
    clear,
    error: () => error,
    dispose() { disposed = true; clear(); }
  };
}
