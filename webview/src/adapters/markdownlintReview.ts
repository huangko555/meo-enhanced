import { ListChecks } from 'lucide';
import type { UiLanguage } from '../../../src/foundation/uiLanguage';
import type { LintTarget } from '../../../src/foundation/documentIssues';
import { groupFixes } from '../application/markdownlintRules';
import { settingsText } from '../application/settingsCatalog';
import { createSelectionReviewDialog } from './reviewDialog';

export function chooseFixes(items: readonly (LintTarget & { message: string })[], language: UiLanguage,
  finish: (selection?: LintTarget[]) => void) {
  const t = (zh: string, en: string) => settingsText(language, zh, en);
  const cancel = () => close();
  const modal = createSelectionReviewDialog('meo-lint-review', ListChecks, cancel);
  modal.setLabels({
    title: t('选择修复项', 'Select fixes'),
    note: t('按规则选择要修复的问题，仅处理当前页列出的结果。', 'Select rules to fix only the findings on this page.'),
    selectAll: t('全选', 'Select all'), cancel: t('取消', 'Cancel'), confirm: t('修复选中项', 'Fix selected')
  });
  const { all, confirm } = modal;
  const groups = groupFixes(items, language);
  const rules = [...groups].map(([code, group]) => {
    const row = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox'; check.value = code; check.checked = group.selected;
    check.addEventListener('change', update);
    const title = document.createElement('span'); title.textContent = group.title;
    const rule = document.createElement('small'); rule.textContent = code;
    const count = document.createElement('small');
    count.textContent = t(group.targets.length + ' 处', String(group.targets.length));
    row.append(check, title, rule, count);
    modal.body.append(row);
    return { check, targets: group.targets };
  });
  const selected = () => rules.flatMap(({ check, targets }) => check.checked ? targets : []);
  function update() {
    const n = selected().length;
    modal.updateSelection(n, items.length, t('已选 ' + n + ' 处', n + ' selected'));
  }
  all.addEventListener('change', () => {
    for (const { check } of rules) check.checked = all.checked;
    update();
  });
  function close(selection?: LintTarget[]) {
    if (!modal.dialog.open) return;
    modal.dispose();
    finish(selection);
  }
  confirm.addEventListener('click', () => { if (!confirm.disabled) close(selected()); });
  update();
  modal.show();
  return cancel;
}
