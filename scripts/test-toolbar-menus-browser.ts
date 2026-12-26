import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { Download } from 'lucide';
import { launchTestBrowser } from './browser-test-helpers';
import exportRuntime from '../src/export/runtime';
import { defaultInputAssistance } from '../src/foundation/editingPreferences';

const build = await Bun.build({
  entrypoints: ['scripts/test-preview-reading-surface-production-entry.ts'],
  target: 'browser', format: 'iife'
});
if (!build.success) throw new Error(build.logs.map(String).join('\n'));

const browser = await launchTestBrowser(undefined, undefined, true);
async function openEditor(mode: 'live' | 'source' | 'preview', text: string, width: number, height: number, compact = false, language = 'zh-CN') {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><div id="app"></div>');
  await page.addStyleTag({ path: 'webview/src/styles.css' });
  await page.addStyleTag({ content: ':root{--vscode-font-family:"Segoe WPC","Segoe UI",sans-serif}' });
  await page.exposeFunction('__renderPreview', (message: any) => exportRuntime.renderPreviewDocument({
    markdownText: message.text, sourceDocumentPath: 'C:/tmp/preview-toolbar.md', uiLanguage: message.uiLanguage,
    styleEnvironment: message.environment, preset: message.preset, contentWidth: message.contentWidth
  }));
  await page.addScriptTag({ content: `window.__hostMessages=[];window.acquireVsCodeApi=()=>({getState(){},setState(){},postMessage(message){window.__hostMessages.push(message);if(message.type==='requestPreviewRender')window.__renderPreview(message).then(value=>window.dispatchEvent(new MessageEvent('message',{data:{type:'previewRenderResult',requestId:message.requestId,result:{ok:true,value}}})));}});` });
  await page.addScriptTag({ content: await build.outputs[0]!.text() });
  await page.evaluate(({ text, mode, editingPreferences, language }) => window.dispatchEvent(new MessageEvent('message', { data: {
    type: 'init', documentId: 'file:///preview-export-menu.md', text, version: 1,
    savedRevision: { version: 1, text }, diagnostics: [], mode, editingPreferences, uiLanguage: language,
    sourceLineNumbers: 'on', previewAppearance: 'light', previewFontFamily: '', previewSourceColoring: true,
    previewShowComments: false,
    editorAppearance: 'dark', gitChangesGutter: false, gitDiffLineHighlights: false, gitDiffDetailsVisible: false,
    diffBaselineMode: 'current-edit', fixedBaselinePinned: false, fixedBaselineActive: false,
    contentMaxWidthEnabled: false, findOptions: { wholeWord: false, caseSensitive: false },
    outlinePosition: 'right', outlineVisible: false, outlineWidth: 260, vscodeTheme: null
  } })), { text, mode, language, editingPreferences: { input: defaultInputAssistance,
    shortcuts: mode === 'source' ? { goToLine: ['Ctrl + G'] } : {}, toolbarLayout: compact ? 'compact' : 'full' } });
  await page.waitForFunction(mode => document.querySelector<HTMLElement>('.editor-root')?.dataset.mode === mode, {}, mode);
  await page.waitForFunction(() => !document.querySelector('.meo-preload-toolbar'));
  return page;
}

async function checkShortExportMenu(width: number, height: number, language: string) {
  const page = await openEditor('preview', '# Export', width, height, false, language);
  const trigger = '.preview-export-trigger';
  const menu = '.preview-export-menu';
  const last = menu + ' [data-format=docx][data-include-table-of-contents=true]';
  if (width < 600) {
    await page.waitForSelector('.toolbar-overflow-panel .preview-export-control');
    await page.click('.toolbar-overflow-indicator');
    assert.ok(await page.$eval('.toolbar-overflow-panel', panel => {
      const bounds = panel.getBoundingClientRect();
      return panel.scrollHeight === panel.clientHeight && [...panel.querySelectorAll('.preview-select-control button')].every(item =>
        !item.getClientRects().length || item.getBoundingClientRect().right <= bounds.right);
    }), 'Preview controls fit beside or below their labels, without the hidden export list adding scroll range');
  }
  await page.hover(trigger);
  await page.waitForSelector(menu, { visible: true });
  const box = await page.$eval(menu, el => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  });
  assert.ok(box.top >= 0 && box.bottom <= height && box.left >= 0 && box.right <= width, JSON.stringify(box));
  assert.ok(await page.$$eval(menu + ' [role=menuitem]', items => items.every(item =>
    item.scrollWidth <= item.clientWidth && item.getBoundingClientRect().right <= innerWidth)), 'Labels must fit or wrap');
  const visible = (selector: string) => page.$eval(selector, item => {
    const r = item.getBoundingClientRect(), bounds = item.closest('[role=menu]')!.getBoundingClientRect();
    return r.top >= bounds.top && r.bottom <= bounds.bottom &&
      item.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  assert.ok(await visible('.preview-manage-widths'));
  assert.equal(await visible(last), false, 'This fixture must need vertical scrolling');
  await page.mouse.move((box.left + box.right) / 2, (box.top + box.bottom) / 2, { steps: 6 });
  await page.mouse.wheel({ deltaY: 500 });
  await page.waitForFunction(last => {
    const item = document.querySelector(last)!;
    return item.getBoundingClientRect().bottom <= item.closest('[role=menu]')!.getBoundingClientRect().bottom;
  }, { timeout: 3000 }, last);
  assert.ok(await visible(last), 'The last Word command must be reachable by wheel');
  await page.keyboard.press('Escape');
  await page.focus(trigger);
  await page.keyboard.press('ArrowDown');
  assert.ok(await visible('.preview-manage-widths:focus'), 'Reopening starts at the first command');
  await page.keyboard.press('End');
  assert.ok(await visible(last + ':focus'), 'End reveals the last command');
  if (width === 225) {
    await page.setViewport({ width, height: 196 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await visible(last + ':focus'), 'Resizing a split keeps the focused export command in view');
  }
  await page.keyboard.press('Home');
  assert.ok(await visible('.preview-manage-widths:focus'));
  await page.keyboard.press('Escape');
  assert.ok(await page.$(trigger + ':focus[aria-expanded=false]'), 'Escape returns focus without reopening');
  await page.keyboard.press('ArrowUp');
  assert.ok(await visible(last + ':focus'));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as any).__hostMessages.some((m: any) =>
    m.type === 'exportDocument' && m.format === 'docx' && m.includeTableOfContents));
  await page.close();
}

async function checkShortPreviewOptions() {
  const page = await openEditor('preview', '# Fonts', 1350, 290, false, 'en');
  await page.waitForSelector('.preview-frame', { visible: true });
  const options = '.preview-options-trigger';
  const font = '.preview-font-family-dropdown';
  const list = '.preview-font-family-dropdown-panel .preview-font-results';
  await page.click(options);
  await page.click(font);
  assert.ok(await page.$eval(list, el => {
    el.scrollTop = el.scrollHeight;
    return !el.querySelector('[aria-selected=true]') && el.scrollTop > 0;
  }));
  await page.keyboard.press('Escape');
  await page.click(font);
  assert.equal(await page.$eval(list, el => el.scrollTop), 0, 'An unselected font list reopens at the top');
  await page.keyboard.press('Escape');
  await page.setViewport({ width: 1350, height: 158 });
  await page.waitForFunction(() => {
    const panel = document.querySelector('.preview-options-panel')!;
    return panel.scrollHeight > panel.clientHeight;
  });
  await page.$eval('.preview-options-panel', panel => { panel.scrollTop = panel.scrollHeight; });
  await page.focus(options);
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.$eval(font + ':focus', button => {
    const r = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), 'Re-entering options by keyboard reveals the focused control');
  await page.close();
}

async function checkNarrowInsertMenu(mode: 'live' | 'source', width: number) {
  const page = await openEditor(mode, '# Narrow', width, 254, mode === 'live', 'en');
  const trigger = '.toolbar-overflow-indicator';
  const panel = '.toolbar-overflow-panel';
  const refreshViews = async () => {
    await page.evaluate(() => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'documentViewsChanged', views: [1, 2].map(i => ({
          id: 'test/view' + i, label: 'View ' + i, entryUri: 'https://document-view.test/' + i + '.js'
        }))
      } }));
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  };
  if (mode === 'source') {
    await refreshViews();
    await page.waitForSelector(panel + ' .document-view-entry');
  }
  await page.waitForSelector(trigger, { visible: true });
  assert.ok(await page.$eval(trigger, button => {
    const r = button.getBoundingClientRect();
    return r.right <= document.querySelector('.toolbar-right')!.getBoundingClientRect().left &&
      button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }), mode + ' must leave room for More at ' + width + 'px');
  await page.click(trigger);
  const assertFits = async (selector: string) => {
    const result = await page.$eval(selector, menu => {
      const r = menu.getBoundingClientRect();
      menu.scrollLeft = 1000;
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, travel: menu.scrollLeft };
    });
    assert.ok(result.left >= 0 && result.right <= width && result.top >= 0 && result.bottom <= 254 &&
      result.travel === 0, selector + ' ' + JSON.stringify(result));
  };
  await assertFits(panel);
  if (mode === 'source') {
    assert.equal(await page.$$eval(panel + ' .document-view-entry', buttons => buttons.length), 2);
    const view = panel + ' [data-view-id="test/view2"]';
    await page.focus(view);
    await refreshViews();
    assert.ok(await page.$(view + ':focus'), 'Refreshing the same views keeps the focused entry in More');
    await page.keyboard.press('Escape');
    await page.focus('.cm-content');
    await page.keyboard.down('Control');
    await page.keyboard.press('g');
    await page.keyboard.up('Control');
    await page.waitForSelector(panel + ' .line-jump-input:focus', { visible: true });
    await page.keyboard.press('0');
    assert.equal(await page.$eval('.line-jump-input', el => (el as HTMLInputElement).value), '');
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
    await page.waitForSelector(panel + '[hidden]');
    await page.click(trigger);
  }
  for (const action of ['heading', 'table']) {
    const parent = panel + ' [data-action=' + action + ']';
    await page.hover(parent);
    assert.equal(await page.$eval(parent, el => el.getAttribute('aria-expanded')), 'false',
      'A narrow submenu must wait for explicit activation');
    await page.click(parent);
    const submenu = '.' + action + '-dropdown';
    await page.waitForSelector(submenu, { visible: true });
    await assertFits(submenu);
    await page.click(submenu + ' .insert-menu-back');
    assert.ok(await page.$(parent + ':focus'), 'Back restores the parent command');
    await page.keyboard.press('ArrowRight');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    if (mode === 'source') await refreshViews();
    assert.ok(await page.$(submenu + ' button:focus:not(.insert-menu-back)'));
    await page.keyboard.press('ArrowLeft');
    assert.ok(await page.$(parent + ':focus'));
  }
  await page.keyboard.press('Escape');
  await page.click('.more-tools-wrapper > button');
  await page.waitForSelector('.more-tools-panel', { visible: true });
  await assertFits('.more-tools-panel');
  assert.ok(await page.$$eval('.more-tools-panel .more-tools-control-label', labels =>
    labels.some(label => label.clientWidth > 0) && labels.every(label => !label.clientWidth || label.scrollWidth <= label.clientWidth)),
    'Narrow settings labels wrap without horizontal clipping');
  await page.keyboard.press('Escape');
  const session = await page.createCDPSession();
  await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  await page.click(trigger);
  await assertFits(panel);
  assert.ok(await page.$eval(panel, el => matchMedia('(forced-colors: active)').matches &&
    getComputedStyle(el).outlineStyle === 'solid'), 'The menu keeps a visible edge when the system removes shadows');
  assert.equal(await page.$eval('.line-jump-input', el => getComputedStyle(el, '::placeholder').opacity),
    mode === 'source' ? '1' : '0', 'Only the full line input in More has room for a placeholder beside the icon');
  await page.keyboard.press('Escape');
  await session.send('Emulation.setEmulatedMedia', { features: [] });
  await page.setViewport({ width: 1400, height: 520 });
  await page.waitForSelector('.mode-toolbar > [data-action=outline]', { visible: true });
  await page.waitForSelector('.right-group > [data-action=find]', { visible: true });
  if (mode === 'source') {
    await page.waitForSelector('.right-group > .source-preview-button', { visible: true });
    await page.waitForSelector('.right-group .document-view-entry', { visible: true });
  }
  await page.close();
}

async function checkReopenedInsertMenus() {
  for (const compact of [false, true]) {
    const page = await openEditor('live', '# Insert', compact ? 610 : 1400, 185, compact);
    const trigger = compact ? '.toolbar-overflow-indicator' : '[data-action=heading]';
    const menu = compact ? '.toolbar-overflow-panel.is-insert-menu' : '.heading-dropdown';
    const open = () => compact ? page.click(trigger) : page.hover(trigger);
    await open();
    await page.waitForSelector(menu, { visible: true });
    assert.ok(await page.$eval(menu, el => { el.scrollTop = el.scrollHeight; return el.scrollTop > 0; }));
    if (!compact) {
      await page.focus(trigger);
      await page.keyboard.press('ArrowDown');
      assert.ok(await page.$(menu + ' [data-level="1"]:focus'));
      assert.equal(await page.$eval(menu, el => el.scrollTop), 0, 'Entering an already hovered list reveals its first row');
      await page.keyboard.press('ArrowDown');
      assert.ok(await page.$(menu + ' [data-level="2"]:focus'));
      await page.keyboard.press('End');
      assert.ok(await page.$(menu + ' [data-level="6"]:focus'));
      assert.ok(await page.$eval(menu, el => el.scrollTop > 0));
    }
    await page.mouse.move(5, 180);
    await page.keyboard.press('Escape');
    await open();
    assert.equal(await page.$eval(menu, el => el.scrollTop), 0, 'A reopened command list starts at the top');
    if (compact) {
      await page.setViewport({ width: 610, height: 630 });
      await page.focus(menu + ' [data-action=table]');
      await page.keyboard.press('ArrowRight');
      await page.waitForSelector('.table-grid-cell:focus');
      await page.setViewport({ width: 610, height: 174 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await page.$eval('.table-grid-cell:focus', cell => {
        const r = cell.getBoundingClientRect(), menu = cell.closest('.table-dropdown')!.getBoundingClientRect();
        return menu.top >= 0 && menu.bottom <= innerHeight &&
          cell.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), 'Shortening a split must keep the open table picker and active cell in the viewport');
    }
    await page.close();
  }
}

async function checkTableOverlap(kind: 'table' | 'heading' | 'export' | 'insert' | 'sticky', outside = false) {
  const preview = kind === 'export', compact = kind === 'insert', sticky = kind === 'sticky' || outside;
  const row = kind === 'heading';
  const text = (preview || compact ? '' : 'Target\n\n')
    + '|' + Array.from({ length: 9 }, (_, i) => 'Column ' + i + ' |').join('') + '\n|' + '---|'.repeat(9)
    + '\n' + ('|' + 'sample text|'.repeat(9) + '\n').repeat(kind === 'sticky' ? 1204 : 28);
  const width = preview ? 1000 : compact ? 850 : 1450;
  const page = await openEditor(preview ? 'preview' : 'live', text, width, kind === 'sticky' ? 285 : 530, compact);
  const surface = preview ? (await (await page.waitForSelector('.preview-frame'))!.contentFrame())! : page;
  await surface.waitForSelector('thead th', { visible: true });
  if (sticky) {
    // A raw scrollTop assignment can race the initial reading-position restore.
    // Use the same user scroll that takes ownership of the viewport in the editor.
    await page.waitForSelector('.editor-wrapper:not([aria-hidden])');
    await page.mouse.move(width / 2, 180);
    await page.mouse.wheel({ deltaY: 110 });
    await page.waitForSelector('.meo-md-html-table-sticky-table thead th', { visible: true });
  }
  const header = sticky ? '.meo-md-html-table-sticky-table thead' : 'thead';
  const hoverTarget = row ? 'tbody td' : header + ' th:nth-child(' + (preview || outside ? 6 : 4) + ')';
  await surface.hover(hoverTarget);
  const handle = preview ? '.meo-column-marker' : row ? '.meo-edge-row' : '.meo-edge-column';
  await page.waitForSelector(handle, { visible: true });
  if (sticky) assert.ok(await page.$eval(handle, button => {
    const b = button.getBoundingClientRect();
    return button.classList.contains('is-flush') && [b.top + 2, b.bottom - 2].every(y =>
      button.contains(document.elementFromPoint(b.left + b.width / 2, y)));
  }), 'Both halves of a sticky handle must be clickable under an idle toolbar');
  await page.click(handle);
  let menu = (await page.waitForSelector('.meo-column-menu', { visible: true }))!;
  assert.ok(await menu.evaluate(el => el.getBoundingClientRect().top >= document.querySelector('.mode-toolbar')!.getBoundingClientRect().bottom),
    'The toolbar must remain usable even in a short window');
  const scope = preview ? '[data-meo-menu-scope]' : '.meo-md-html-table-cell-selected';
  await surface.waitForSelector(scope);
  const selection = () => surface.$$eval(scope, cells => cells.map(cell => [cell.getAttribute('data-table-row'), (cell as HTMLTableCellElement).cellIndex]));
  const [trigger, panel] = preview ? ['.preview-export-trigger', '.preview-export-menu']
    : compact ? ['.toolbar-overflow-indicator', '.toolbar-overflow-panel']
    : row ? ['button[data-action=heading]', '.heading-dropdown'] : ['button[data-action=table]', '.table-dropdown'];
  if (!compact && !preview) {
    const selected = await selection();
    await page.waitForSelector(trigger + ':disabled');
    await page.hover(trigger);
    assert.equal(await page.$eval(trigger, button => button.ariaExpanded), 'false');
    assert.deepEqual(await selection(), selected, kind + ' hover preserves the table selection');
    await page.click(trigger);
    await page.waitForSelector(panel, { hidden: true });
    await page.waitForSelector('.meo-column-menu', { hidden: true });
    assert.deepEqual(await selection(), selected, kind + ' disabled click preserves the table selection');

    // Restore an eligible body selection while the pointer keeps the table
    // controls open. Both real menus can now participate in the overlap check.
    await surface.hover(hoverTarget);
    await page.click(handle);
    menu = (await page.waitForSelector('.meo-column-menu', { visible: true }))!;
    await page.$eval('.editor-host .cm-content', el => {
      const view = (el as any).cmTile.root.view;
      view.dispatch({ selection: { anchor: 1, head: 4 } });
      view.focus();
    });
    await page.waitForSelector(trigger + ':enabled');
    assert.ok(await menu.evaluate(el => el.isConnected));
  }
  const selected = await selection();
  if (compact) await page.click(trigger);
  else await page.hover(trigger);
  await page.waitForSelector(panel, { visible: true });
  await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)!).opacity === '1', {}, panel);
  await page.screenshot({ path: `tmp/preview-toolbar/overlap-${kind}${outside ? '-outside' : ''}.png` });
  if (!compact && !preview) assert.ok(await page.$eval(panel, flyout => {
    const r = flyout.getBoundingClientRect();
    return [r.left - 5, r.right + 5].every(x => !flyout.parentElement!.contains(document.elementFromPoint(x, r.top + 5)));
  }), kind + ' must not intercept clicks beside the visible menu');
  if (outside) {
    const point = await page.$eval(handle, (button, panel) => {
      const b = button.getBoundingClientRect();
      if (b.left <= document.querySelector(panel)!.getBoundingClientRect().right) throw Error('Expected handle beside the flyout');
      const x = b.left + b.width / 2;
      for (const y of [b.top + 2, b.bottom - 2]) {
        if (!button.contains(document.elementFromPoint(x, y))) throw Error('Toolbar background intercepts a sticky handle beside the flyout');
      }
      return { x, y: b.top + 2 };
    }, panel);
    assert.equal(await menu.evaluate(el => el.isConnected), !compact, 'Only clicking the toolbar dismisses the original menu');
    await page.mouse.click(point.x, point.y);
    await page.waitForSelector('.meo-edge-menu', { hidden: !compact, visible: compact, timeout: 2000 });
    await page.close();
    return;
  }
  // Hit-test real intersections. Comparing z-index values misses isolated stacking contexts.
  const hit = await page.$eval(panel, (flyout, handle, compact, row) => {
    const marker = document.querySelector(handle)!.getBoundingClientRect();
    const bounds = flyout.getBoundingClientRect();
    if (!row) {
      const x = marker.left + marker.width / 2, y = (Math.max(marker.top, bounds.top) + Math.min(marker.bottom, bounds.bottom)) / 2;
      if (y < marker.top || y > marker.bottom || !flyout.contains(document.elementFromPoint(x, y))) throw Error('Toolbar must cover the table handle');
    }
    if (compact) return null;
    for (const command of flyout.querySelectorAll('button:not(:disabled)')) {
      const a = command.getBoundingClientRect();
      for (const other of document.querySelectorAll('.meo-column-menu button:not(:disabled)')) {
        const b = other.getBoundingClientRect();
        const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
        const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
        if (right - left < 6 || bottom - top < 6) continue;
        const x = (left + right) / 2, y = (top + bottom) / 2;
        if (!command.contains(document.elementFromPoint(x, y))) throw Error('A table command intercepts the toolbar command');
        return { x, y };
      }
    }
    throw Error('Fixture must overlap two actionable commands');
  }, handle, compact, row);
  if (hit) {
    await page.mouse.move(width - 5, 220);
    await page.waitForSelector(panel, { hidden: true });
    assert.ok(await menu.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), hit), kind);
    assert.deepEqual(await selection(), selected, kind + ' hover preserves selection');
    if (!preview) assert.deepEqual(await page.$eval('.editor-host .cm-content', el => {
      const { anchor, head } = (el as any).cmTile.root.view.state.selection.main;
      return [anchor, head];
    }), [1, 4], kind + ' hover preserves the body selection');
    await page.hover(trigger);
    await page.waitForSelector(panel, { visible: true });
    await page.$eval(panel, el => el.addEventListener('click', () => el.setAttribute('data-clicked', ''), { capture: true, once: true }));
    await page.mouse.click(hit.x, hit.y);
    assert.ok(await page.$eval(panel, el => el.hasAttribute('data-clicked')), kind + ' receives the click');
    if (preview) await page.waitForFunction(() => (window as any).__hostMessages.some((m: any) => m.type === 'exportDocument'));
  }
  await page.waitForSelector('.meo-column-menu', { hidden: true });
  await page.close();
}

try {
  mkdirSync('tmp/preview-toolbar', { recursive: true });
  await checkNarrowInsertMenu('live', 255);
  await checkNarrowInsertMenu('source', 180);
  await checkShortExportMenu(1070, 202, 'zh-CN');
  await checkShortExportMenu(420, 264, 'zh-CN');
  await checkShortExportMenu(225, 270, 'en');
  await checkShortPreviewOptions();
  await checkReopenedInsertMenus();
  await checkTableOverlap('insert', true);
  await checkTableOverlap('table', true);
  for (const kind of ['table', 'heading', 'export', 'insert', 'sticky'] as const) await checkTableOverlap(kind);
  const text = '# Export menu';
  const page = await openEditor('preview', text, 1400, 700);
  const assertSegmentedLabelAlignment = async () => {
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const labels = await page.$$eval('.segmented-control-button', buttons => buttons
      .filter(button => button.getBoundingClientRect().width > 0)
      .map(button => {
        const label = button.querySelector('.segmented-control-button-label')!.getBoundingClientRect();
        const indicator = button.querySelector('.segmented-control-button-indicator')!.getBoundingClientRect();
        return { text: button.textContent, offset: (label.top + label.bottom - indicator.top - indicator.bottom) / 2 };
      }));
    assert.ok(labels.length > 0 && labels.every(label => Math.abs(label.offset) <= 0.05),
      `Segmented labels should share the pill's vertical center: ${JSON.stringify(labels)}`);
  };

  const options = [
    ['zip', false], ['html', false], ['html', true], ['pdf', false], ['pdf', true], ['docx', false], ['docx', true]
  ] as const;
  assert.deepEqual(await page.$$eval('.preview-format-group > div', elements => elements.map(element => element.className)), [
    'preview-select-control preview-preset-control',
    'preview-select-control preview-setting-control preview-appearance-control',
    'preview-options-control', 'preview-export-control'
  ]);
  await page.hover('.preview-preset-dropdown');
  assert.equal(await page.$eval('.preview-preset-dropdown-panel', element => (element as HTMLElement).hidden), true, 'Preset selection still requires a click');
  assert.equal(await page.$eval('.preview-preset-dropdown', element => element.hasAttribute('data-tooltip') || element.hasAttribute('title')), false);
  await page.click('.preview-preset-dropdown');
  await page.hover('.preview-preset-dropdown-panel [data-value="github-readme"]');
  await page.waitForFunction(() => {
    const hint = document.querySelector<HTMLElement>('.meo-tooltip.is-visible');
    return hint?.dataset.side === 'right' && hint.textContent?.trimStart().startsWith('尽量还原 GitHub 上的 README 显示效果。')
      && hint.textContent.includes('预览、HTML 和 PDF 不支持手动调整列宽');
  });
  assert.equal(await page.$eval('.preview-preset-dropdown-panel', element => (element as HTMLElement).hidden), false, 'Preset explanations keep the selection menu open');
  await page.screenshot({ path: 'tmp/preview-toolbar/preset-hover-dark-zh.png' });
  await page.click('.preview-preset-dropdown-panel [data-value="default"]');
  await page.hover('.preview-options-trigger');
  assert.equal(await page.$eval('.preview-options-panel', el => (el as HTMLElement).hidden), true, 'Hover does not open Preview Options');
  await page.click('.preview-options-trigger');
  await page.waitForFunction(() => document.querySelector('.preview-options-trigger')?.getAttribute('aria-expanded') === 'true');
  assert.equal(await page.$eval('.preview-options-trigger svg', element => element.getAttribute('data-icon')), 'settings-2');
  const hoverGap = await page.$eval('.preview-options-trigger', element => {
    const bounds = element.getBoundingClientRect();
    return { x: bounds.left + bounds.width / 2, y: bounds.bottom + 2 };
  });
  await page.mouse.move(hoverGap.x, hoverGap.y);
  await page.hover('.preview-font-family-dropdown');
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 160)));
  assert.equal(await page.$eval('.preview-options-panel', element => (element as HTMLElement).hidden), false, 'Moving across the gap into Preview Options keeps it open');
  await page.mouse.move(0, 0);
  assert.equal(await page.$eval('.preview-options-panel', el => (el as HTMLElement).hidden), false, 'Pointer exit keeps options open');
  await page.click('.preview-options-trigger');
  await page.click('.preview-options-trigger');
  assert.equal(await page.$eval('.preview-options-panel', element => (element as HTMLElement).hidden), false, 'Clicking the already hovered Preview Options keeps it open');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-options-panel', element => (element as HTMLElement).hidden), true, 'Escape stays closed after restoring Preview Options trigger focus');
  await page.mouse.move(0, 0);
  await page.hover('.preview-options-trigger');
  await page.click('.preview-options-trigger');
  assert.deepEqual(await page.$$eval('.preview-options-panel > .preview-select-control', elements => elements.map(element => ({
    visible: (element as HTMLElement).getBoundingClientRect().height > 0, label: element.querySelector('.preview-select-label')?.textContent
  }))), ['正文字体', '代码字体', '正文宽度', '代码着色', 'HTML 注释'].map(label => ({ visible: true, label })));
  assert.equal(await page.$eval('.preview-width-dropdown', button => (button as HTMLButtonElement).disabled), false);
  await page.click('.preview-width-dropdown');
  const wrappedWidths = await page.$eval('.preview-width-dropdown-panel', element => {
    const panel = element as HTMLElement;
    // Fractional scaling can round the two row margins differently from their sum.
    const failures: string[] = [];
    const range = document.createRange();
    for (const zoom of ['1', '1.1', '1.44']) {
      panel.style.zoom = zoom;
      for (const option of panel.querySelectorAll('[role="option"]')) {
        range.selectNodeContents(option);
        if (range.getClientRects().length !== 1 || option.scrollWidth > option.clientWidth) {
          failures.push(`${option.textContent} at ${zoom}`);
        }
      }
    }
    panel.style.removeProperty('zoom');
    return failures;
  });
  assert.deepEqual(wrappedWidths, [], 'Width choices fit on one line alongside the checkmark');
  await page.click('.preview-width-dropdown-panel [data-value="a4"]');
  await page.waitForFunction(() => {
    const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument;
    const main = doc?.querySelector<HTMLElement>('.meo-export-doc');
    if (!main) return false;
    const style = doc!.defaultView!.getComputedStyle(main);
    return Math.abs(main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 170 * 96 / 25.4) < 1;
  });
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), false);
  await page.click('.preview-width-dropdown');
  await page.click('.preview-width-dropdown-panel [data-value="responsive"]');
  mkdirSync('tmp/preview-toolbar', { recursive: true });
  await page.screenshot({ path: 'tmp/preview-toolbar/options-dark-zh.png' });
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), true);
  await page.focus('.preview-options-trigger');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('preview-font-family-dropdown')), true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-font-family-dropdown-panel', panel => (panel as HTMLElement).hidden), true);
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), false, 'Escape closes a nested dropdown before the options panel');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), true);
  assert.equal(await page.$eval('.preview-export-trigger', element => element.textContent?.trim()), '导出为…');
  assert.deepEqual(await page.$eval('.preview-export-trigger svg', svg => ({
    paths: Array.from(svg.children, child => child.getAttribute('d')),
    stroke: svg.getAttribute('stroke'), fill: svg.getAttribute('fill')
  })), { paths: Download.map(([, attrs]) => attrs.d), stroke: 'currentColor', fill: 'none' });
  assert.equal(await page.$$eval('.preview-export-menu-action', elements => elements.length), options.length);
  const formatIconColors = await page.$$eval('.preview-export-menu-action', elements => elements.map(element => {
    const icon = element.querySelector('img');
    const svg = icon ? decodeURIComponent(icon.src.split(',')[1] ?? '') : '';
    const pageFill = svg.match(/<path fill="(#[0-9a-f]{6})" d="M6 2h8l6 6/)?.[1];
    return [element.getAttribute('data-format'), icon?.getAttribute('src')?.startsWith('data:image/svg+xml,'),
      pageFill, (svg.match(/<path /g) ?? []).length, svg.match(/transform="(translate\(0 -\d\))"/)?.[1] ?? null,
      svg.includes('fill="#fff"') || svg.includes('stroke="#fff"')];
  }));
  assert.deepEqual(formatIconColors, options.map(([format]) => [format, true,
    { html: '#e65100', pdf: '#ef5350', docx: '#01579b', zip: '#ad7400' }[format], 2,
    { html: 'translate(0 -1)', pdf: 'translate(0 -1)', docx: 'translate(0 -3)', zip: null }[format], true
  ]));
  await page.click('.preview-options-trigger');
  await page.click('.preview-font-family-dropdown');
  await page.hover('.preview-export-trigger');
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), true, 'Export dismisses the options menu');
  assert.equal(await page.$eval('.preview-font-family-dropdown-panel', panel => (panel as HTMLElement).hidden), true, 'Dismissing options also closes its nested dropdown');
  await page.hover('.preview-options-trigger');
  assert.equal(await page.$eval('.preview-options-panel', el => (el as HTMLElement).hidden), true, 'Hover does not open Preview Options');
  await page.click('.preview-options-trigger');
  await page.waitForFunction(() => document.querySelector('.preview-options-trigger')?.getAttribute('aria-expanded') === 'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), true, 'Escape dismisses Preview Options while its trigger remains hovered');
  await page.mouse.move(0, 0);
  const explanations = [
    '将 Markdown 原文和引用的本地附件打包。\n网络链接保持不变。',
    '按当前预览样式导出 HTML。',
    '按当前预览样式导出 HTML。\n根据文档标题生成目录侧栏。',
    '按当前预览样式导出 PDF。',
    '按当前预览样式导出 PDF。\n根据文档标题生成目录页和书签。',
    '使用固定样式导出可编辑的 Word 文档。',
    '使用固定样式导出可编辑的 Word 文档。\n根据文档标题生成可更新的目录。'
  ];
  await page.hover('.preview-export-trigger');
  await page.hover('.preview-manage-widths');
  await page.waitForFunction(() => document.querySelector('.meo-tooltip.is-visible')?.textContent?.includes('导出文件中的表格列宽'));
  assert.equal(await page.$eval('.meo-tooltip.is-visible', el => el.textContent), '可调整导出文件中的表格列宽，\n不会修改 Markdown 原文。');
  for (const [index, [format, includeTableOfContents]] of options.entries()) {
    await page.hover('.preview-export-trigger');
    await page.waitForFunction(() => getComputedStyle(document.querySelector<HTMLElement>('.preview-export-menu')!).visibility === 'visible');
    const geometry = await page.evaluate(() => {
      const button = document.querySelector<HTMLElement>('.preview-export-trigger')!.getBoundingClientRect();
      const menu = document.querySelector<HTMLElement>('.preview-export-menu')!.getBoundingClientRect();
      const menuStyle = getComputedStyle(document.querySelector<HTMLElement>('.preview-export-menu')!);
      const tableStyle = getComputedStyle(document.querySelector<HTMLElement>('.table-dropdown')!);
      const headingStyle = getComputedStyle(document.querySelector<HTMLElement>('.heading-dropdown')!);
      const optionsStyle = getComputedStyle(document.querySelector<HTMLElement>('.preview-options-panel')!);
      const settingsStyle = getComputedStyle(document.querySelector<HTMLElement>('.more-tools-panel')!);
      return {
        below: menu.top >= button.bottom,
        leftAligned: Math.abs(menu.left - button.left) <= 0.5,
        inViewport: menu.left >= 0 && menu.right <= innerWidth,
        sameSurface: menuStyle.backgroundColor === tableStyle.backgroundColor
          && menuStyle.borderRadius === '9px' && menuStyle.borderRadius === headingStyle.borderRadius
          && tableStyle.borderRadius === '12px' && menuStyle.boxShadow === tableStyle.boxShadow,
        menuBorder: menuStyle.borderWidth,
        tableBorder: tableStyle.borderWidth,
        panelBorder: optionsStyle.borderWidth === '1px' && optionsStyle.borderColor === settingsStyle.borderColor
      };
    });
    assert.deepEqual(geometry, {
      below: true, leftAligned: true, inViewport: true, sameSurface: true, menuBorder: '0px', tableBorder: '0px', panelBorder: true
    });
    const option = `.preview-export-menu-action[data-format="${format}"][data-include-table-of-contents="${includeTableOfContents}"]`;
    const hint = await page.$eval(option, el => (el as HTMLElement).dataset.tooltip!);
    assert.equal(hint, explanations[index]);
    await page.hover(option);
    await page.waitForFunction(text => document.querySelector('.meo-tooltip.is-visible')?.textContent === text, {}, hint);
    await page.click(option);
    assert.equal(await page.$eval('.preview-export-trigger', element => element.getAttribute('aria-expanded')), 'false');
    await page.mouse.move(0, 0);
  }
  const requests = await page.evaluate(() => (
    (window as typeof window & { __hostMessages: Array<{ type: string; format?: string; includeTableOfContents?: boolean }> }).__hostMessages
      .filter(message => message.type === 'exportDocument')
      .map(({ format, includeTableOfContents }) => [format, includeTableOfContents])
  ));
  assert.deepEqual(requests, options.map(option => [...option]));
  const exportBackground = () => page.$eval('.preview-export-trigger', el => getComputedStyle(el).backgroundColor);
  const idleExport = await exportBackground();
  const exportState = () => page.$eval('.preview-export-menu', menu => ({
    expanded: document.querySelector('.preview-export-trigger')!.getAttribute('aria-expanded'),
    opacity: getComputedStyle(menu).opacity, visibility: getComputedStyle(menu).visibility
  }));
  await page.hover('.preview-export-trigger');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.preview-export-menu')!).opacity === '1');
  assert.notEqual(await exportBackground(), idleExport);
  await page.mouse.move(4, 400);
  assert.equal(await exportBackground(), idleExport, 'The trigger clears immediately during the close delay');
  assert.deepEqual(await exportState(), { expanded: 'true', opacity: '1', visibility: 'visible' }, 'Pointer exit preserves the interactive menu during the close delay');
  await page.hover('.preview-export-menu-action');
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 450)));
  assert.equal((await exportState()).expanded, 'true', 'Entering the menu cancels the pending close');
  await page.mouse.move(4, 400);
  await page.waitForFunction(() => document.querySelector('.preview-export-trigger')!.getAttribute('aria-expanded') === 'false');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.preview-export-menu')!).visibility === 'hidden');
  await page.hover('.preview-export-trigger');
  await page.keyboard.press('Escape');
  assert.deepEqual(await exportState(), { expanded: 'false', opacity: '0', visibility: 'hidden' }, 'Escape closes immediately even while hovered');
  await page.mouse.move(4, 400); await page.hover('.preview-export-trigger');
  await page.mouse.click(4, 10);
  assert.deepEqual(await exportState(), { expanded: 'false', opacity: '0', visibility: 'hidden' }, 'An outside click closes immediately');
  await page.hover('.preview-export-trigger');
  const frameBounds = (await page.$('.preview-frame'))!;
  const frameRect = (await frameBounds.boundingBox())!;
  await page.mouse.click(frameRect.x + 20, frameRect.y + 20);
  assert.deepEqual(await exportState(), { expanded: 'false', opacity: '0', visibility: 'hidden' }, 'Clicking the Preview iframe also closes immediately');
  await page.$eval('.preview-export-trigger', element => (element as HTMLElement).focus());
  await page.keyboard.press('ArrowDown');
  assert.ok(await page.$('.preview-manage-widths:focus'), 'The separate width button remains the first menu action');
  await page.mouse.move(4, 400);
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 450)));
  assert.equal((await exportState()).expanded, 'true', 'Keyboard focus inside the menu survives pointer exit');
  await page.keyboard.press('Escape');
  await page.hover('.preview-export-trigger');
  await page.click('.preview-export-trigger');
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => getComputedStyle(document.querySelector<HTMLElement>('.preview-export-menu')!).visibility === 'hidden');
  assert.equal(await page.$eval('.preview-export-trigger', element => element.getAttribute('aria-expanded')), 'false');
  await page.setViewport({ width: 420, height: 700 });
  await page.waitForFunction(() => document.querySelector('.toolbar-overflow-panel .preview-export-control'));
  await page.click('.toolbar-overflow-indicator');
  await page.hover('.preview-export-trigger');
  const narrowMenu = await page.$eval('.preview-export-menu', element => {
    const bounds = element.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, visibility: getComputedStyle(element).visibility };
  });
  assert.equal(narrowMenu.visibility, 'visible');
  assert.ok(narrowMenu.left >= 0 && narrowMenu.right <= 420, JSON.stringify(narrowMenu));
  await page.hover('.preview-export-menu-action[data-format="zip"]');
  await page.waitForFunction(() => document.querySelector('.meo-tooltip.is-visible')?.textContent?.includes('本地附件'));
  assert.ok(await page.$eval('.meo-tooltip.is-visible', tooltip => {
    const menu = document.querySelector('.preview-export-menu')!.getBoundingClientRect();
    const hint = tooltip.getBoundingClientRect();
    return hint.bottom <= menu.top || hint.top >= menu.bottom || hint.right <= menu.left || hint.left >= menu.right;
  }), 'The ZIP explanation stays outside the other export actions on narrow screens');
  await page.setViewport({ width: 1400, height: 700 });
  await page.click('.more-tools-wrapper > .format-button');
  const settingsChoices = [
    '.ui-language-button[data-ui-language="zh-CN"]',
    '.ui-language-button[data-ui-language="en"]',
    '.ui-language-button[data-ui-language="auto"]',
    '.editor-appearance-button[data-editor-appearance="light"]',
    '.editor-appearance-button[data-editor-appearance="dark"]',
    '.editor-appearance-button[data-editor-appearance="auto"]',
    '.editor-font-size-mode-button[data-editor-font-size-mode="custom"]',
    '.editor-font-size-mode-button[data-editor-font-size-mode="auto"]'
  ];
  const modeWidthsByLanguage: number[] = [];
  for (const [language, label, choices] of [['zh-CN', 'HTML 注释', ['显示', '隐藏']], ['en', 'HTML comments', ['Show', 'Hide']]] as const) {
    await page.click(`.ui-language-button[data-ui-language="${language}"]`);
    assert.equal(await page.$eval('.preview-show-comments .preview-select-label', element => element.textContent), label);
    assert.deepEqual(await page.$$eval('.preview-show-comments .segmented-control-button-label', elements => elements.map(element => element.textContent)), [...choices]);
  }
  for (const selector of settingsChoices) {
    await page.click(selector);
    const menuState = await page.evaluate(() => ({
      hidden: document.querySelector<HTMLElement>('.more-tools-panel')!.hidden,
      expanded: document.querySelector<HTMLElement>('.more-tools-wrapper > .format-button')!.getAttribute('aria-expanded')
    }));
    assert.deepEqual(menuState, { hidden: false, expanded: 'true' }, selector);
    if (selector === '.ui-language-button[data-ui-language="en"]') {
      const clippedLabels = await page.$$eval('.more-tools-control-label', labels => labels
        .filter(label => label.scrollWidth > label.clientWidth)
        .map(label => label.textContent));
      assert.deepEqual(clippedLabels, []);
    }
    if (selector.includes('data-ui-language')) {
      const modeLayout = await page.$eval('.mode-group', control => ({
        width: control.getBoundingClientRect().width,
        optionWidths: Array.from(control.querySelectorAll<HTMLElement>('.mode-button'))
          .map(button => button.getBoundingClientRect().width),
        contentFits: Array.from(control.querySelectorAll<HTMLElement>('.mode-button'))
          .every(button => {
            const content = button.querySelector<HTMLElement>('.segmented-control-button-content')!.getBoundingClientRect();
            const bounds = button.getBoundingClientRect();
            return content.left >= bounds.left && content.right <= bounds.right;
          })
      }));
      modeWidthsByLanguage.push(modeLayout.width);
      assert.ok(modeLayout.optionWidths.every(width => Math.abs(width - (170 - 4) / 3) <= 0.05) && modeLayout.contentFits, JSON.stringify(modeLayout));
    }
  }
  assert.deepEqual(modeWidthsByLanguage, [170, 170, 170]);
  for (const action of [
    'sourceLineNumbers', 'longCodeBlockFolding', 'contentMaxWidth', 'latexDelimiters'
  ]) {
    const selector = `.more-tools-panel [data-action="${action}"]`;
    if (await page.$eval(selector, button => (button as HTMLButtonElement).disabled)) continue;
    await page.click(selector);
    assert.equal(await page.$eval('.more-tools-panel', panel => (panel as HTMLElement).hidden), false, action);
  }
  const settingsLayout = await page.evaluate(() => {
    const controls = [
      '.editor-appearance-control', '.ui-language-control', '.editor-font-size-mode-control'
    ].map(selector => document.querySelector<HTMLElement>(selector)!);
    return {
      controls: controls.map(control => ({
        left: control.getBoundingClientRect().left,
        right: control.getBoundingClientRect().right,
        configuredWidth: control.style.width,
        optionWidths: Array.from(control.querySelectorAll<HTMLElement>('.segmented-control-button'))
          .map(button => button.getBoundingClientRect().width),
        contentFits: Array.from(control.querySelectorAll<HTMLElement>('.segmented-control-button'))
          .every(button => {
            const content = button.querySelector<HTMLElement>('.segmented-control-button-content')!.getBoundingClientRect();
            const bounds = button.getBoundingClientRect();
            return content.left >= bounds.left && content.right <= bounds.right;
          })
      })),
      stepperRight: document.querySelector<HTMLElement>('.editor-font-size-stepper')!.getBoundingClientRect().right,
      stepperLeft: document.querySelector<HTMLElement>('.editor-font-size-stepper')!.getBoundingClientRect().left,
      modeWidth: document.querySelector<HTMLElement>('.mode-group')!.style.width
    };
  });
  assert.equal(settingsLayout.modeWidth, '170px');
  assert.ok(settingsLayout.controls.every(control => control.configuredWidth === '100%' && control.contentFits), JSON.stringify(settingsLayout));
  assert.ok(Math.max(...settingsLayout.controls.map(control => control.left))
    - Math.min(...settingsLayout.controls.map(control => control.left)) <= 0.5, JSON.stringify(settingsLayout));
  assert.ok(Math.abs(settingsLayout.controls[0].right - settingsLayout.controls[1].right) <= 0.5, JSON.stringify(settingsLayout));
  assert.ok(Math.abs(settingsLayout.controls[1].right - settingsLayout.stepperRight) <= 0.5, JSON.stringify(settingsLayout));
  assert.ok(Math.abs(settingsLayout.stepperLeft - settingsLayout.controls[2].right - 4) <= 0.5, JSON.stringify(settingsLayout));
  assert.ok(settingsLayout.controls.every(control => Math.max(...control.optionWidths) - Math.min(...control.optionWidths) <= 0.5), JSON.stringify(settingsLayout));
  await page.click('.editor-appearance-button[data-editor-appearance="light"]');
  await page.click('.preview-options-trigger');
  const segmentSpacing = await page.$eval('.preview-show-comments [data-preview-comments="false"]', button => {
    const outer = button.getBoundingClientRect();
    const content = button.querySelector<HTMLElement>('.segmented-control-button-content')!.getBoundingClientRect();
    return { horizontal: (outer.width - content.width) / 2, vertical: (outer.height - content.height) / 2 };
  });
  assert.ok(Math.abs(segmentSpacing.horizontal - segmentSpacing.vertical) <= 3, JSON.stringify(segmentSpacing));
  await page.screenshot({ path: 'tmp/preview-toolbar/options-light-zh.png' });
  const segmentGaps = await page.$eval('.preview-show-comments', control => {
    const outer = control.querySelector<HTMLElement>('.segmented-control')!.getBoundingClientRect();
    const indicators = Array.from(control.querySelectorAll<HTMLElement>('.segmented-control-button-indicator'))
      .map(element => element.getBoundingClientRect());
    return {
      outerLeft: indicators[0].left - outer.left,
      between: indicators[1].left - indicators[0].right,
      outerRight: outer.right - indicators[1].right
    };
  });
  assert.deepEqual(segmentGaps, { outerLeft: 2, between: 0, outerRight: 2 }, 'shared outer insets preserve seamless internal segments');
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations()
      .filter(animation => (animation.effect as KeyframeEffect | null)?.target instanceof Element
        && ((animation.effect as KeyframeEffect).target as Element).classList.contains('segmented-control-button-indicator'))
      .map(animation => animation.finished));
  });
  const segmentCenters = await page.$$eval('.segmented-control', controls => controls
    .filter(control => control.getBoundingClientRect().width > 0)
    .flatMap(control => Array.from(control.querySelectorAll('.segmented-control-button')).map(button => {
      const indicator = button.querySelector('.segmented-control-button-indicator')!.getBoundingClientRect();
      const content = button.querySelector('.segmented-control-button-content')!.getBoundingClientRect();
      return { text: button.textContent, offset: (content.left + content.right - indicator.left - indicator.right) / 2 };
    })));
  assert.ok(segmentCenters.every(segment => Math.abs(segment.offset) <= 0.05), JSON.stringify(segmentCenters));
  for (const scale of [1, 1.2, 2]) {
    await page.setViewport({ width: 1400, height: 700, deviceScaleFactor: scale });
    await assertSegmentedLabelAlignment();
  }
  await page.setViewport({ width: 1400, height: 700, deviceScaleFactor: 1 });
  await page.mouse.click(4, 10);
  assert.equal(await page.$eval('.more-tools-panel', panel => (panel as HTMLElement).hidden), true);
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), true);
  await page.click('.more-tools-wrapper > .format-button');
  await page.click('.ui-language-button[data-ui-language="en"]');
  await page.click('.editor-appearance-button[data-editor-appearance="dark"]');
  await page.click('.preview-options-trigger');
  assert.deepEqual(await page.$$eval('.preview-options-panel .preview-select-label', labels => labels.map(label => label.textContent)), ['Body font', 'Code font', 'Width', 'Code color', 'HTML comments']);
  for (const scale of [1, 1.2, 2]) {
    await page.setViewport({ width: 1400, height: 700, deviceScaleFactor: scale });
    await assertSegmentedLabelAlignment();
  }
  await page.setViewport({ width: 1400, height: 700, deviceScaleFactor: 1 });
  await page.screenshot({ path: 'tmp/preview-toolbar/options-dark-en.png' });
  await page.keyboard.press('Escape');
  await page.setViewport({ width: 420, height: 700 });
  await page.waitForFunction(() => document.querySelector('.toolbar-overflow-panel .preview-options-control'));
  await page.click('.toolbar-overflow-indicator');
  await page.click('.preview-options-trigger');
  await page.click('.preview-font-family-dropdown');
  assert.equal(await page.$eval('.toolbar-overflow-panel', panel => (panel as HTMLElement).hidden), false, 'Nested option controls keep the overflow menu open');
  await page.click('.preview-font-family-dropdown-panel .preview-font-results [role="option"]:first-child');
  assert.equal(await page.$eval('.preview-font-family-dropdown-panel', panel => (panel as HTMLElement).hidden), false);
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), false);
  const optionsBounds = await page.$eval('.preview-options-panel', panel => {
    const bounds = panel.getBoundingClientRect();
    return { left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom };
  });
  assert.ok(optionsBounds.left >= 0 && optionsBounds.right <= 420 && optionsBounds.top >= 0 && optionsBounds.bottom <= 700, JSON.stringify(optionsBounds));
  await page.screenshot({ path: 'tmp/preview-toolbar/options-narrow-en.png' });
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.preview-font-family-dropdown-panel', panel => (panel as HTMLElement).hidden), true, 'First Escape dismisses the font comparison');
  assert.equal(await page.$eval('.preview-options-panel', panel => (panel as HTMLElement).hidden), false);
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.toolbar-overflow-panel', panel => (panel as HTMLElement).hidden), false, 'Second Escape dismisses options');
  await page.keyboard.press('Escape');
  assert.equal(await page.$eval('.toolbar-overflow-panel', panel => (panel as HTMLElement).hidden), true, 'Third Escape dismisses overflow');
  await page.setViewport({ width: 1400, height: 700 });
  await page.waitForFunction(() => document.querySelector('.preview-format-group .preview-export-control'));
  for (const language of ['zh-CN', 'en']) for (const appearance of ['light', 'dark']) {
    await page.click('.more-tools-wrapper > .format-button');
    await page.click(`.ui-language-button[data-ui-language="${language}"]`);
    await page.click(`.editor-appearance-button[data-editor-appearance="${appearance}"]`);
    await page.click('.more-tools-wrapper > .format-button');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.$eval('.preview-export-trigger', el => el.textContent?.trim()), language === 'zh-CN' ? '导出为…' : 'Export as…');
    await page.hover('.preview-export-trigger');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.preview-export-menu')!).opacity === '1');
    assert.equal(await page.$eval('.preview-export-trigger .preview-toolbar-action-label', el => el.scrollWidth <= el.clientWidth), true, 'Export wording fits the toolbar');
    const widthRow = await page.$eval('.preview-manage-widths', button => {
      const title = button.querySelector('span')!;
      const icon = button.querySelector('svg')!;
      const format = document.querySelector('.preview-export-menu-action span')!;
      return {
        title: button.textContent,
        iconMatchesTitle: getComputedStyle(icon).stroke === getComputedStyle(title).color,
        aligned: Math.abs(title.getBoundingClientRect().left - format.getBoundingClientRect().left) < 1,
        singleLine: button.clientHeight === format.parentElement!.clientHeight && button.scrollWidth <= button.clientWidth
      };
    });
    assert.deepEqual(widthRow, {
      title: language === 'zh-CN' ? '调整表格列宽…' : 'Adjust table column widths…',
      iconMatchesTitle: true, aligned: true, singleLine: true
    });
    const labels = language === 'zh-CN'
      ? ['ZIP（含附件）', 'HTML', 'HTML（含目录）', 'PDF', 'PDF（含目录）', 'Word', 'Word（含目录）'].map(name => '导出为 ' + name)
      : ['ZIP with attachments', 'HTML', 'HTML with Contents', 'PDF', 'PDF with Contents', 'Word', 'Word with Contents'].map(name => 'Export as ' + name);
    assert.deepEqual(await page.$$eval('.preview-export-menu-action', nodes => nodes.map(el =>
      [el.textContent, el.getAttribute('aria-label')])), labels.map(label => [label, label]));
    const descriptions = await page.$$eval('.preview-export-menu-action', nodes => nodes.map(el => (el as HTMLElement).dataset.tooltip ?? ''));
    assert.equal(new Set(descriptions).size, options.length);
    assert.ok(descriptions.every(text => text && /[\u4e00-\u9fff]/.test(text) === (language === 'zh-CN')));
    await page.screenshot({ path: `tmp/preview-toolbar/export-${appearance}-${language}.png` });
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => {
    (window as any).__toolbarObserverErrors = [];
    window.addEventListener('error', event => (window as any).__toolbarObserverErrors.push(event.message));
  });
  await page.setViewport({ width:720, height:950, deviceScaleFactor:1.5 });
  for (const mode of ['live','preview','source','preview','live']) {
    await page.click(`.mode-group button[data-mode="${mode}"]`);
    await page.waitForFunction(mode => document.getElementById('app')?.dataset.mode === mode
      && !document.querySelector('.mode-group [aria-busy="true"]'), {}, mode);
    await page.evaluate(async () => { for (let frame=0;frame<12;frame++) await new Promise(requestAnimationFrame); });
    const geometry = await page.$eval('.mode-toolbar', toolbar => {
      const box=toolbar.getBoundingClientRect(), modes=toolbar.querySelector('.mode-group')!.getBoundingClientRect();
      return {top:box.top,left:box.left,right:box.right,height:box.height,modeRight:modes.right,width:innerWidth};
    });
    assert.ok(geometry.top === 0 && geometry.left === 0 && geometry.right <= geometry.width+1
      && geometry.height === 40 && geometry.modeRight <= geometry.width+1, `${mode}: toolbar must fit the narrow viewport`);
    assert.equal(await page.evaluate(() => (document.querySelector('.cm-content') as any).cmTile.root.view.state.doc.toString()),text);
  }
  assert.deepEqual(await page.evaluate(() => (window as any).__toolbarObserverErrors),[],
    'Narrow mode transitions must not re-enter ResizeObserver delivery by moving observed controls');
  await page.screenshot({path:'tmp/preview-toolbar/narrow-mode-transitions.png'});
  await page.close();
  console.log('Toolbar menus browser test passed.');
} finally {
  await browser.close();
}
