import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ClockArrowLeft } from 'lucide';
import type { Browser, Page } from 'puppeteer-core';
import { closeTestBrowser, launchTestBrowser } from './browser-test-helpers';
import { compareDocuments } from '../src/shared/gitDiffCore';
import { compareToEmptyVersion, comparisonScrollPosition, versionComparison } from '../webview/src/application/versionComparison';
import { installGitDiffWorker } from './git-diff-worker-fixture';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-changes-review-consistency-'));

async function waitForFrames(page: Page, count = 4): Promise<void> {
  await page.evaluate(async (frameCount) => {
    for (let index = 0; index < frameCount; index += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function assertCountsMatchMarkers(page: Page, label: string): Promise<void> {
  const projection = await page.evaluate(() => ({
    counts: document.querySelector('.changes-review-trigger .changes-review-counts')?.textContent,
    markers: document.querySelectorAll('.meo-git-gutter-marker.is-modified').length
  }));
  if (projection.counts !== '+1−1' || projection.markers !== 1) {
    throw new Error(`${label} desynchronized counts and markers: ${JSON.stringify(projection)}`);
  }
}

async function assertPendingPresentation(page: Page): Promise<void> {
  await page.evaluate(() => {
    const control = (window as any).__viewportTestChangesReviewControl({ uiLanguage: 'zh-CN', onIntent() {},
      requestSnapshot: async () => ({ ok: true, value: { snapshots: [] } }) });
    control.element.id = 'pending-probe';
    control.element.style.cssText = 'position:fixed;top:20px;right:20px;z-index:9999';
    document.body.append(control.element);
    let state = { mode: 'source', baseline: 'current-edit', markersVisible: true, beforeContentVisible: false,
      comparison: { baseline: 'current-edit', generation: 1 }, gitBaseline: null,
      snapshotUpdatedAt: null, summary: { status: 'pending', added: 0, deleted: 0 } };
    (window as any).__pendingProbe = { control, state, present(patch: any) {
      state = { ...state, ...patch }; control.present(state);
    }};
    control.present(state);
  });
  const present = (patch: unknown) => page.evaluate(value => (window as any).__pendingProbe.present(value), patch);
  const read = () => page.evaluate(() => {
    const root = document.getElementById('pending-probe')!;
    const trigger = root.querySelector<HTMLElement>('.changes-review-trigger')!;
    return { counts: trigger.querySelector('.changes-review-counts')!.textContent,
      label: trigger.getAttribute('aria-label'),
      headerCounts: document.querySelector('.comparison-versions:not([hidden]) .changes-review-header .changes-review-counts')?.textContent ?? null,
      width: trigger.getBoundingClientRect().width,
      processHints: root.querySelectorAll('.changes-review-updating, .changes-review-header-status, [aria-busy]').length };
  });
  const ready = { status: 'ready', added: 5, deleted: 2 };
  const pending = { status: 'pending', added: 0, deleted: 0 };
  assert.equal((await read()).counts, '无更改', 'cold comparison uses the default label without process feedback');
  await present({ summary: ready });
  const accepted = await read();
  await present({ summary: pending });
  assert.equal((await read()).counts, '+5−2', 'input must retain the previous nonzero counts');
  assert.equal((await read()).label, accepted.label, 'pending must retain the accessible summary too');
  assert.equal((await read()).width, accepted.width, 'pending must retain trigger geometry');
  await page.click('#pending-probe .changes-review-trigger');
  const baselineOption = await page.$('.comparison-versions:not([hidden]) [data-action="view-history"]');
  const browseText = () => baselineOption!.evaluate(element => (element as HTMLElement).innerText);
  assert.equal(await browseText(), '查看历史版本…', 'previous counts must not invite comparison');
  const pendingHtml = await page.$eval('#pending-probe', element => element.innerHTML);
  await new Promise(resolve => setTimeout(resolve, 650));
  assert.equal(await page.$eval('#pending-probe', element => element.innerHTML), pendingHtml,
    'slow updates must stay silent without a delayed render');
  assert.equal(await baselineOption!.evaluate(element => element.isConnected), true,
    'waiting must preserve interactive menu nodes');
  assert.equal((await read()).counts, '+5−2');
  assert.equal((await read()).headerCounts, '+5−2');
  assert.equal((await read()).width, accepted.width, 'waiting must preserve trigger geometry');
  assert.equal((await read()).processHints, 0, 'there must be no process indicators or reserved indicator space');
  await present({ summary: { status: 'ready', added: 6, deleted: 2 } });
  assert.match(await browseText(), /与当前文档对比/);
  assert.equal((await read()).counts, '+6−2');
  assert.equal((await read()).headerCounts, '+6−2');
  await present({ summary: { status: 'ready', added: 0, deleted: 0 } });
  assert.equal(await browseText(), '查看历史版本…');
  assert.equal((await read()).counts, '无更改');
  const zero = await read();
  await present({ summary: pending });
  assert.deepEqual(await read(), zero, 'a pending comparison must also retain the previous zero result');
  await page.evaluate(() => (window as any).__pendingProbe.control.setUiLanguage('en'));
  assert.equal((await read()).counts, 'No Changes');
  await present({ summary: ready });
  await present({ baseline: 'git-head' });
  assert.equal((await read()).counts, 'No Changes', 'selection must retire counts from the old comparison');
  await present({ comparison: { baseline: 'git-head', generation: 2 }, summary: ready });
  assert.equal((await read()).counts, '+5−2', 'equal counts must still publish for a new comparison');
  await present({ comparison: { baseline: 'git-head', generation: 3 }, summary: pending });
  assert.equal((await read()).counts, 'No Changes', 'refreshing the selected baseline must also retire old counts');
  await present({ summary: ready });
  await present({ summary: { status: 'unavailable', added: 0, deleted: 0, reason: 'timeout' } });
  assert.equal((await read()).counts, 'Unable to Compare');
  await present({ summary: pending });
  assert.equal((await read()).counts, 'No Changes', 'failure must discard the display cache');
  await present({ markersVisible: false });
  assert.equal((await read()).counts, 'No comparison');
  await present({ markersVisible: true, summary: ready, baseline: 'manual',
    comparison: { baseline: 'manual', generation: 4 }, snapshotUpdatedAt: 1000 });
  assert.equal((await read()).counts, '+5−2');
  await present({ snapshotUpdatedAt: 2000 });
  assert.equal((await read()).counts, 'No Changes', 'updated snapshots must not reuse an older comparison');
  await present({ comparison: { baseline: 'manual', generation: 5 }, summary: ready });
  assert.equal((await read()).counts, '+5−2');
  await present({ summary: pending });
  const disposed = await page.evaluate(() => {
    (window as any).__pendingProbe.control.destroy();
    return document.getElementById('pending-probe')!.innerHTML;
  });
  await new Promise(resolve => setTimeout(resolve, 550));
  assert.equal(await page.$eval('#pending-probe', element => element.innerHTML), disposed, 'destroyed menus must remain untouched');
  await page.evaluate(() => document.getElementById('pending-probe')!.remove());
}

async function assertDocumentPresentation(browser: Browser, mode: 'source' | 'live' | 'preview', large: boolean): Promise<void> {
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 1000, height: 600 });
    await page.setContent('<body class="vscode-dark"><div id="app" class="editor-root"></div></body>');
    await page.addStyleTag({ content: 'html,body,#app{height:100%;margin:0}' });
    await page.addStyleTag({ path: path.join(repoRoot, 'webview/src/styles.css') });
    await page.addScriptTag({ content: `window.__sent = [];
      window.acquireVsCodeApi = () => ({
        postMessage(m) {
          window.__sent.push(m);
          if (m.type === 'requestWebviewVisibility') window.postMessage({
            type: 'webviewVisibilityResult', requestId: m.requestId, visible: true
          }, '*');
        }, getState() {}, setState() {}
      });` });
    await installGitDiffWorker(page, 1100);
    await page.evaluate(() => {
      const scope = window as any, NativeWorker = window.Worker;
      scope.__diffRequests = 0;
      window.Worker = class extends NativeWorker {
        postMessage(message: any, ...args: any[]) {
          if (typeof message?.baseline === 'string' && typeof message?.current === 'string') scope.__diffRequests++;
          super.postMessage(message, ...args);
        }
      };
    });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });
    const text = 'changed\nplain\n\n' + (large ? 'A formatted **paragraph**.\n\n'.repeat(4100) : 'Short paragraph.\n')
      + Array.from({ length: 12 }, (_, n) => 'anchor ' + n + '\nrevision ' + n + '\n').join('');
    await page.evaluate(({ text, mode, english }) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'init', documentId: 'file:///typing-changes.md', text, version: 1,
        savedRevision: { version: 1, text }, diagnostics: [], mode,
        uiLanguage: english ? 'en' : 'zh-CN', sourceLineNumbers: 'on', previewAppearance: 'dark',
        previewFontFamily: '', previewSourceColoring: true, editorAppearance: english ? 'light' : 'dark',
        editorFontSizeMode: 'auto', editorFontSize: 14, gitChangesGutter: true,
        gitDiffLineHighlights: false, gitDiffDetailsVisible: false, diffBaselineMode: 'current-edit',
        fixedBaselinePinned: false, fixedBaselineActive: false, contentMaxWidthEnabled: false,
        findOptions: { wholeWord: false, caseSensitive: false }, outlinePosition: 'right',
        outlineVisible: false, outlineWidth: 260, vscodeTheme: null
      }}));
      // A baseline can arrive before the first editor frame. A stale reply
      // must not displace it, even when no editor is available to notify.
      for (const generation of [1, 0]) window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: { available: true, tracked: true, mode: 'current-edit', generation,
          baseText: generation ? text.replace('changed', 'before') : text }
      }}));
    }, { text, mode, english: mode === 'source' || (mode === 'preview' && large) });
    if (mode === 'preview') {
      await assertPreviewHistory(page, large);
      return;
    }
    await page.waitForSelector('.editor-host > .cm-editor');
    await page.waitForFunction(() => document.querySelector('.changes-review-trigger .changes-review-counts')?.textContent === '+1−1');
    await assertCountsMatchMarkers(page, 'Baseline received before mount');
    await page.evaluate(baseText => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitBaselineChanged', version: 1,
      payload: { available: true, tracked: true, mode: 'current-edit', generation: 2, baseText }
    }})), text);
    await page.waitForFunction(() => !document.querySelector('.meo-git-gutter-marker.is-modified'));
    await page.evaluate(baseText => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitBaselineChanged', version: 1,
      payload: { available: true, tracked: true, mode: 'current-edit', generation: 3, baseText }
    }})), text.replace('changed', 'before'));
    await page.waitForFunction(() => document.querySelector('.changes-review-trigger .changes-review-counts')?.textContent === '+1−1');
    assert.equal(await page.evaluate(() => (window as any).__viewportTestLargeBudget()), large,
      `${mode}: the fixture must exercise the intended production budget`);
    await page.waitForFunction(mode => document.querySelector<HTMLElement>('#app')?.dataset.mode === mode
      && document.querySelector<HTMLElement>('.editor-loading')?.hidden
      && !document.querySelector<HTMLElement>('.editor-host')?.inert
      && !document.querySelector('.meo-preload-editor-shell'), {}, mode);
    await page.bringToFront();
    await page.click('.editor-host .cm-line');
    await page.keyboard.down('Control'); await page.keyboard.press('Home'); await page.keyboard.up('Control');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('End');
    await page.evaluate(() => {
      const scope = window as any;
      scope.__summaryFrames = []; scope.__sampleSummary = true;
      const sample = () => {
        const trigger = document.querySelector<HTMLElement>('.changes-review-trigger')!;
        const rect = trigger.getBoundingClientRect();
        scope.__summaryFrames.push({ counts: trigger.querySelector('.changes-review-counts')!.textContent,
          status: scope.__viewportTestGitDiffSummary().status,
          processHints: document.querySelectorAll('.changes-review-updating, .changes-review-header-status, .changes-review-trigger[aria-busy]').length,
          left: rect.left, top: rect.top, width: rect.width });
        if (scope.__sampleSummary) requestAnimationFrame(sample);
      };
      sample();
    });
    await page.keyboard.type('xyz', { delay: 50 });
    assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), text.replace('plain', 'plainxyz'),
      `${mode}/${large}: the native typing gesture must reach the second line`);
    if (large) {
      await page.waitForFunction(() => (window as any).__viewportTestGitDiffSummary().status === 'pending');
      assert.equal(await page.$eval('.changes-review-counts', element => element.textContent), '+1−1');
      await page.click('.changes-review-trigger');
      await new Promise(resolve => setTimeout(resolve, 650));
      assert.equal(await page.evaluate(() => (window as any).__viewportTestGitDiffSummary().status), 'pending',
        'the screenshot must observe a real slow comparison');
      assert.equal(await page.$eval('.changes-review-history-hint', el => el.textContent), '');
      assert.equal(await page.$eval('.changes-review-counts', element => element.textContent), '+1−1');
      if (process.env.MEO_TEST_SCREENSHOTS) {
        fs.mkdirSync(process.env.MEO_TEST_SCREENSHOTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.MEO_TEST_SCREENSHOTS, `${mode}-pending.png`) });
      }
    }
    await page.waitForFunction(() => document.querySelector('.changes-review-trigger .changes-review-counts')?.textContent === '+2−2');
    const observed = await page.evaluate(() => {
      const scope = window as any; scope.__sampleSummary = false;
      return { frames: scope.__summaryFrames, requests: scope.__diffRequests, text: scope.__viewportTestText() };
    });
    assert.equal(observed.text, text.replace('plain', 'plainxyz'), `${mode}/${large}: typing must preserve document contents`);
    assert.equal(observed.requests > 0, large, `${mode}/${large}: only the optimized path uses the real diff Worker`);
    assert.ok(observed.frames.every((frame: any) => ['+1−1', '+2−2'].includes(frame.counts)),
      `${mode}/${large}: every input frame must retain valid counts: ${JSON.stringify(observed.frames)}`);
    assert.ok(observed.frames.every((frame: any) => frame.processHints === 0), `${mode}/${large}: all input frames stay silent`);
    assert.equal(observed.frames.some((frame: any) => frame.status === 'pending') || !large, true,
      `${mode}/${large}: the optimized case must observe unfinished background work`);
    const first = observed.frames[0];
    assert.ok(observed.frames.every((frame: any) => ['left', 'top', 'width'].every(key => Math.abs(frame[key] - first[key]) < 0.5)),
      `${mode}/${large}: pending feedback must preserve toolbar geometry`);
    await assertHistoryComparison(page, text.replace('changed', 'before'), mode, large);
    await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'diffBaselineModeChanged', mode: 'git-head'
    }})));
    if (await page.$('.comparison-versions:not([hidden])')) await page.keyboard.press('Escape');
    assert.equal(await page.$$eval('.changes-controls > button', nodes => nodes.length), 1);
    await page.click('.changes-review-trigger .changes-review-counts');
    assert.equal(await page.$eval('.changes-review-trigger', el => el.getAttribute('aria-expanded')), 'true');
    assert.ok(await page.$('.comparison-versions:not([hidden]) .git-history-panel'), 'Git history opens beside the counts');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), observed.text,
      'opening Git history must preserve ordinary and optimized editor contents');
    await assertVersionHistory(page, observed.text, large, mode);
    await assertPinnedHistory(page);
    console.log(`Changes summary typing passed: ${mode}, ${large ? 'optimized/Worker' : 'ordinary/synchronous'}.`);
  } finally { await page.close(); }
}

async function assertHistoryComparison(page: Page, saved: string, mode: string, large: boolean) {
  if (!await page.$('.comparison-versions:not([hidden])')) await page.click('.changes-review-trigger');
  const hint = '.comparison-versions:not([hidden]) .changes-review-history-hint';
  assert.equal(await page.$eval(hint, el => el.textContent),
    mode === 'live' ? '与当前文档对比' : 'vs. current document');
  const capture = async (name: string) => {
    const dir = process.env.MEO_TEST_SCREENSHOTS;
    if (dir && !large) {
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, mode + '-history-' + name + '.png') });
    }
  };
  await capture('entry');
  assert.ok(await page.$eval(hint, el => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textAlign === 'right'
    && el.parentElement!.getBoundingClientRect().right - el.getBoundingClientRect().right === 16),
    'History hint must fit the menu and align with the right gutter');
  if (mode === 'live') await page.click(hint);
  else {
    await page.keyboard.press('Escape');
    await openHistoryAction(page, 'history');
  }
  await page.evaluate(text => {
    const request = (window as any).__sent.findLast((m: any) => m.type === 'documentVersionsRequest');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'documentVersionsResult', requestId: request.requestId, saved: { text }, beforeEdits: null, snapshot: null
    } }));
  }, saved);
  const panes = '.version-history[data-mode="compare"] .cm-content[contenteditable=false]';
  const bodies = await page.$$eval(panes, elements => elements.map(el => el.textContent!));
  assert.equal(bodies.length, 2, 'History opens both sources without waiting for Git or diff results');
  assert.ok(bodies[0].includes('before') && bodies[1].includes('plainxyz'), 'Keep unsaved edits on the right');
  assert.equal(await page.$('.version-history .preview-frame'), null);
  await capture('automatic');
  await page.click('.version-history-exit');
  assert.ok(await page.$eval('.version-history[data-mode="source"] .cm-content', el => el.textContent!.includes('before')));
  await page.click('.version-history-back');
}

async function renderOriginalPreview(page: Page, layout: 'full' | 'side') {
  await page.waitForFunction(layout => (window as any).__sent.some((m: any) =>
    m.type === 'requestPreviewRender' && m.layout === layout), {}, layout);
  await page.evaluate(layout => {
    const request = (window as any).__sent.findLast((m: any) => m.type === 'requestPreviewRender' && m.layout === layout);
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'previewRenderResult', requestId: request.requestId, result: { ok: true, value: {
        html: '<h1 id="original">Original</h1><p style="height:2400px">Document</p>',
        hasMermaid: false, styles: { dark: '', light: '' }
      } }
    }}));
  }, layout);
  await page.waitForFunction(() => !!document.querySelector<HTMLIFrameElement>('#app .preview-frame')
    ?.contentDocument?.getElementById('original') && !document.querySelector<HTMLElement>('#app .preview-host')!.inert);
}

async function openHistoryAction(page: Page, query: string) {
  await page.keyboard.down('Alt');
  await page.keyboard.press('/');
  await page.keyboard.up('Alt');
  const panel = '.meo-quick-actions[open]';
  await page.waitForSelector(panel + ' input:focus', { timeout: 3000 });
  await page.locator(panel + ' input').fill(query);
  assert.equal(await page.$eval(panel + ' [aria-selected=true]', el => el.getAttribute('data-command')), 'viewHistory', query);
  if (process.env.MEO_TEST_SCREENSHOTS) {
    fs.mkdirSync(process.env.MEO_TEST_SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: path.join(process.env.MEO_TEST_SCREENSHOTS, 'action-' + query + '.png') });
  }
  await page.keyboard.press('Enter');
  await page.waitForSelector('.version-history[open]', { timeout: 3000 });
  assert.equal(await page.$(panel), null);
}

async function assertPreviewHistory(page: Page, large: boolean) {
  await renderOriginalPreview(page, 'full');
  const scroll = () => page.$eval('#app .preview-frame', frame => (frame as HTMLIFrameElement).contentWindow!.scrollY);
  await page.$eval('#app .preview-frame', frame => (frame as HTMLIFrameElement).contentWindow!.scrollTo(0, 260));
  await waitForFrames(page);
  const before = await scroll();
  assert.ok(before > 0);
  assert.equal(await page.$('.more-tools-panel [data-action="view-history"]'), null);
  const original = await page.waitForSelector('#app .editor-host > .cm-editor');
  await openHistoryAction(page, large ? 'version history' : '历史版本');
  assert.equal(await page.$eval('.version-history', el => el.getAttribute('data-mode')), 'source');
  await page.evaluate(() => {
    const out = (window as any).__sent;
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'gitHistoryResult', requestId: out.findLast((m: any) => m.type === 'gitHistoryRequest').requestId,
      kind: 'error', reason: 'not-repo' });
    send({ type: 'documentVersionsResult', requestId: out.findLast((m: any) => m.type === 'documentVersionsRequest').requestId,
      saved: { text: 'Earlier version' }, beforeEdits: null, snapshot: null });
  });
  await page.waitForSelector('.version-history[data-mode="source"] .cm-content');
  assert.equal(await page.$('.version-history .preview-frame'), null);
  await page.click('.version-history .mode-button[data-mode="preview"]');
  await page.waitForSelector('.version-history .preview-frame');
  await page.click('.version-history-compare');
  await page.click('[data-version="current"]');
  await page.waitForSelector('.version-history[data-mode="compare"] .has-comparison .cm-content');
  assert.equal(await page.$$eval('.version-history .cm-content[contenteditable=false]', els => els.length), 2);
  await page.click('.history-pane-toolbar[data-side="base"] .history-close');
  await page.waitForSelector('.version-history[data-mode="preview"] .preview-frame');
  await page.click('.version-history .mode-button[data-mode="source"]');
  await page.waitForSelector('.version-history[data-mode="source"] .cm-content');
  assert.ok(await page.$eval('.version-history .cm-content', el => el.textContent!.includes('plain')));
  await page.click('.version-history-back');
  await waitForFrames(page);
  assert.equal(await page.$eval('#app', el => el.dataset.mode), 'preview');
  assert.ok(await original!.evaluate(el => el === document.querySelector('#app .editor-host > .cm-editor')),
    'History must retain the original editor mounted behind Preview');
  assert.equal(await scroll(), before);
  console.log('Full Preview history roundtrip passed: ' + (large ? 'large' : 'ordinary'));
}

async function assertConcurrentHistory(page: Page) {
  await installGitDiffWorker(page);
  const choose = async (side: string, version: string) => {
    await page.click('.version-history-select[data-side="' + side + '"]');
    await page.click('[data-version^="' + version + '"]');
  };
  const lastGit = () => page.evaluate(() => (window as any).__hostMessages.findLast((m: any) => m.type === 'gitHistoryRequest'));
  const reply = (requestId: string, data: object) => page.evaluate(({ requestId, data }) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'gitHistoryResult', requestId, ...data } })), { requestId, data });
  const entry = (id: string) => ({ subject: 'Commit ' + id, author: 'fixture', date: '2026-12-12', oid: id.repeat(40) });
  await page.click('.changes-review-trigger');
  await page.click('[data-action="view-history"]');
  await page.evaluate(() => {
    const req = (window as any).__hostMessages.findLast((m: any) => m.type === 'documentVersionsRequest');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentVersionsResult', requestId: req.requestId,
      saved: { text: 'Line one\nLine two\n' }, beforeEdits: { text: '' }, snapshot: null } }));
  });
  await reply((await lastGit()).requestId, { kind: 'page', more: true, entries: ['a', 'b', 'c'].map(entry) });
  await page.click('.version-history-compare');
  await page.click('[data-version="current"]');
  await page.click('.version-history-select[data-side="base"]');
  await page.click('.version-history-more');
  const next = await lastGit();
  assert.equal(next.offset, 3);
  await page.click('[data-version^="git:a"]');
  await reply(next.requestId, { kind: 'page', more: false, entries: [entry('d')] });
  const first = await lastGit();
  assert.equal(first.oid, entry('a').oid);
  await reply(first.requestId, { kind: 'text', text: 'First body' });
  await page.click('.version-history-select[data-side="base"]');
  await page.click('.version-history-more');
  assert.ok(await page.$('[data-version^="git:d"]'), 'Opening a version during pagination must not drop the page');
  await page.keyboard.press('Escape');
  await choose('target', 'git:b');
  const right = await lastGit();
  assert.equal(right.oid, entry('b').oid);
  await choose('base', 'git:c');
  const left = await lastGit();
  assert.equal(left.oid, entry('c').oid);
  await reply(right.requestId, { kind: 'text', text: 'Right body' });
  await reply(left.requestId, { kind: 'error', reason: 'binary' });
  const resumed = await lastGit();
  if (resumed.requestId !== left.requestId) {
    assert.equal(resumed.oid, right.oid);
    await reply(resumed.requestId, { kind: 'text', text: 'Right body' });
  }
  assert.ok(await page.$('.history-pane-toolbar[data-side="target"] .history-save-as:enabled'),
    'A failed base read cannot prevent the other pane from finishing');
  assert.ok(await page.$('.history-pane-toolbar[data-side="base"] .history-restore:disabled'));
  assert.ok(await page.$('.version-history-status:not([hidden])'));
  await choose('base', 'git:c');
  const retry = await lastGit();
  assert.notEqual(retry.requestId, left.requestId);
  await reply(retry.requestId, { kind: 'text', text: 'Left body' });
  assert.deepEqual(await page.$$eval('.version-history .cm-content', nodes => nodes.map(el => el.textContent)), ['Left body', 'Right body']);
  await choose('base', 'current-edit');
  await choose('target', 'recent-save');
  const readCounts = async () => {
    await page.waitForSelector('.history-counts', { visible: true });
    return page.$$eval('.history-counts span', rows => rows.map(row => row.textContent));
  };
  assert.deepEqual(await readCounts(), ['+0', '−2'], 'An empty file adds no phantom editor line');
  await page.click('.version-history-set-base');
  assert.deepEqual(await readCounts(), ['+2', '−0'], 'Swapping an empty file reverses the counts');
  await choose('base', 'git:a');
  await reply((await lastGit()).requestId, { kind: 'text', text: 'start\n' + 'a'.repeat(20000) + '\nend' });
  await choose('target', 'git:b');
  await reply((await lastGit()).requestId, { kind: 'text', text: 'start\n' + 'b'.repeat(20000) + '\nend' });
  assert.deepEqual(await readCounts(), ['+1', '−1'], 'Two historical revisions with a rewritten long line compare in the worker');
  await page.click('.version-history-back');

  await page.click('.changes-review-trigger');
  await page.click('[data-action="view-history"]');
  const closed = await lastGit();
  await page.click('.version-history-back');
  await page.click('.changes-review-trigger');
  // Capture just the next Git deadline. Keep all rendering and local version timers real.
  await page.evaluate(() => {
    const schedule = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, delay?: number, ...args: unknown[]) => {
      if (delay === 15000 && typeof handler === 'function') {
        window.setTimeout = schedule;
        (window as any).__expireGit = handler;
        return 0;
      }
      return schedule(handler, delay, ...args);
    }) as typeof window.setTimeout;
  });
  await page.click('[data-action="view-history"]');
  const timedOut = await lastGit();
  assert.notEqual(timedOut.requestId, closed.requestId);
  await reply(closed.requestId, { kind: 'page', more: false, entries: [entry('e')] });
  await reply(timedOut.requestId, { kind: 'selected' });
  await page.evaluate(() => {
    const req = (window as any).__hostMessages.findLast((m: any) => m.type === 'documentVersionsRequest');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentVersionsResult', requestId: req.requestId,
      saved: null, beforeEdits: null, snapshot: null } }));
    (window as any).__expireGit();
    delete (window as any).__expireGit;
  });
  await page.click('.version-history-select');
  await page.click('.version-history-more');
  const retryPage = await lastGit();
  assert.notEqual(retryPage.requestId, timedOut.requestId);
  assert.equal(retryPage.offset, 0);
  await reply(timedOut.requestId, { kind: 'page', more: false, entries: [entry('d')] });
  await reply(retryPage.requestId, { kind: 'error', reason: 'error' });
  await page.click('.version-history-more');
  await reply((await lastGit()).requestId, { kind: 'page', more: false, entries: [entry('a')] });
  assert.equal(await page.$('[data-version^="git:e"], [data-version^="git:d"]'), null, 'Ignore closed and expired pages');
  assert.ok(await page.$('[data-version="latest"]'));
  assert.ok(await page.$('.version-history-status[hidden]'), 'Successful retry clears the empty-history notice');
  await page.keyboard.press('Escape');
  await page.click('.version-history-back');
}

async function assertPinnedHistory(page: Page) {
  await page.setViewport({ width: 1180, height: 820 });
  const trigger = '.changes-review-trigger';
  const footer = '.git-history-panel .preview-dropdown-footer';
  const commits = '.git-history-panel [role=option]';
  const menuLeft = () => page.$eval('.comparison-versions:not([hidden])', el => el.getBoundingClientRect().left);
  const subjects = () => page.$$eval(commits + ' .version-history-lines > span', nodes => nodes.map(n => n.textContent));
  const reply = (ids: string[], offset = 0, longRows = false) => page.evaluate(({ ids, offset, longRows }) => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'gitHistoryRequest');
    if (req.action !== 'list' || req.offset !== offset) throw Error('Selected commit must not change the page offset');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: req.requestId, kind: 'page', more: !offset,
      entries: ids.map(id => ({ oid: id.repeat(40), subject: longRows && id === 'a' ? 'Long commit title '.repeat(6).trim() : id === 'e' ? 'Pinned' : id,
        author: longRows && id === 'b' ? 'Long author '.repeat(6).trim() : 'fixture',
        date: id === 'e' ? '2026-11-01' : id === 'f' ? '2026-10-01' : '2026-12-01' }))
    } }));
  }, { ids, offset, longRows });
  await page.evaluate(() => {
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'fixedBaselineChanged', pinned: false, active: false });
    send({ type: 'gitChangesGutterChanged', enabled: false });
  });
  await page.click(trigger);
  const left = await menuLeft();
  const initialWidth = await page.$eval(trigger, el => el.getBoundingClientRect().width);
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'gitHistoryRequest');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: req.requestId, kind: 'selected'
    } }));
  });
  assert.ok(await page.$(footer + ':disabled'), 'An unrelated selection result cannot finish a list request');
  await reply(['a', 'b', 'c', 'd', 'e'], 0, true);
  const first = commits + ':first-child';
  const hint = '.meo-tooltip.is-visible .meo-tooltip-text';
  await page.hover(first + ' time');
  await page.waitForSelector(hint, { visible: true, timeout: 2000 });
  const original = (await page.$(hint))!;
  assert.equal(await original.evaluate(el => el.textContent), 'Long commit title '.repeat(6).trim());
  for (const part of [' > span', ' small span', ' time']) {
    await page.hover(first + ' .version-history-lines' + part);
    assert.ok(await original.evaluate(el => el.isConnected && !!el.closest('.is-visible')), 'The whole commit row shares one hint');
  }
  await page.hover(commits + ':nth-child(2) .version-history-lines > span');
  await page.waitForFunction(selector => document.querySelector(selector)?.textContent === 'Long author '.repeat(6).trim(), { timeout: 2000 }, hint);
  await page.hover(commits + ':nth-child(3)');
  assert.equal(await page.$(hint), null, 'Fully visible commits need no hint');
  await page.click(footer);
  await page.click(commits + ':nth-child(5)');
  await page.evaluate(() => {
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'diffBaselineModeChanged', mode: 'git-head' });
    send({ type: 'gitChangesGutterChanged', enabled: true });
  });
  await waitForFrames(page, 2);
  assert.equal(await menuLeft(), left);
  await page.evaluate(() => {
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'gitBaselineChanged', version: 1, payload: {
      available: true, tracked: true, mode: 'git-head', generation: 9, headOid: 'e'.repeat(40),
      baseText: 'Pinned body', commit: { subject: 'Pinned', author: 'fixture', date: '2026-11-01' }
    } });
  });
  await waitForFrames(page, 2);
  assert.notEqual(await page.$eval(trigger, el => el.getBoundingClientRect().width), initialWidth);
  assert.equal(await menuLeft(), left, 'The menu stays put while the button changes width');
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'gitHistoryRequest');
    if (req.action !== 'select' || req.oid !== 'e'.repeat(40)) throw Error('Wrong commit');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: req.requestId, kind: 'selected'
    } }));
  });
  await page.hover(trigger);
  await page.waitForSelector('.meo-tooltip.is-visible', { timeout: 3000 });
  assert.deepEqual(await page.$eval('.meo-tooltip.is-visible', el => [
    el.querySelector('.meo-tooltip-text')?.textContent, el.classList.contains('meo-tooltip--wrap')
  ]), ['Pinned\nfixture · 2026-11-01', true]);
  await page.click(trigger);
  assert.notEqual(await menuLeft(), left, 'Reopening aligns to the new trigger');
  await reply(['a', 'b', 'c', 'd']);
  assert.deepEqual(await subjects(), ['a', 'b', 'c', 'Pinned']);
  await page.click(footer);
  assert.deepEqual(await subjects(), ['a', 'b', 'c', 'd', 'Pinned']);
  await page.click(footer);
  await reply(['e', 'f'], 4);
  assert.deepEqual(await subjects(), ['a', 'b', 'c', 'd', 'Pinned', 'f']);
  assert.equal(await page.$$eval(commits + '[aria-selected=true]', rows => rows.length), 1);
  await page.waitForFunction(() => !!document.querySelector('.changes-review-history-hint')?.textContent, { timeout: 5000 });
  await page.click('[data-action="view-history"]');
  await page.evaluate(() => {
    const out = (window as any).__sent;
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'documentVersionsResult', requestId: out.findLast((m: any) => m.type === 'documentVersionsRequest').requestId,
      saved: null, beforeEdits: null, snapshot: null });
    send({ type: 'gitHistoryResult', requestId: out.findLast((m: any) => m.type === 'gitHistoryRequest').requestId,
      kind: 'page', more: true, entries: ['a', 'b', 'c'].map(id =>
        ({ oid: id.repeat(40), subject: id, author: 'fixture', date: '2026-12-01' })) });
  });
  assert.ok(await page.$('.version-history[data-mode="compare"]'));
  await page.click('.version-history-exit');
  await page.click('.version-history-select');
  assert.ok(await page.$('[data-version^="git:e"][aria-selected=true]'));
  assert.deepEqual(await page.$$eval('[data-version^="git:"]', rows =>
    rows.map(row => row.getAttribute('data-version')![4])), ['a', 'b', 'c', 'e']);
  await page.click('[data-version="latest"]');
  const lastRead = () => page.evaluate(() => (window as any).__sent.findLast((m: any) => m.action === 'read'));
  const read = await lastRead();
  assert.equal(read.oid, 'a'.repeat(40), 'The pinned row does not determine the latest file commit');
  await page.evaluate(requestId => window.dispatchEvent(new MessageEvent('message', { data: {
    type: 'gitHistoryResult', requestId, kind: 'text', text: 'Newest body'
  } })), read.requestId);
  await page.click('.version-history-select');
  await page.click('.version-history-more');
  await page.click('[data-version^="git:e"]');
  assert.equal((await lastRead()).requestId, read.requestId, 'Git cannot re-read the pin before its history page arrives');
  assert.ok(await page.$('.version-history[data-mode="source"]'));
  await page.waitForFunction(() => document.querySelector('.version-history-body .cm-content')?.textContent === 'Pinned body');
  await page.click('.version-history-back');
}

async function assertHistoryOutlineScrollbar(page: Page) {
  const content = '.version-history .outline-content';
  await page.hover(content);
  await page.waitForFunction(() => document.querySelector('.version-history .outline-content')!.getAnimations()
    .every(animation => animation.playState === 'finished'), { timeout: 1500 });
  const result = await page.$eval(content, el => {
    const source = document.querySelector('.version-history .editor-host .cm-scroller')!;
    const palette = (node: Element) => ['rest', 'hover', 'active'].map(state =>
      getComputedStyle(node).getPropertyValue('--meo-bar-' + state).trim());
    return {
      overflow: el.scrollHeight > el.clientHeight, outline: palette(el), source: palette(source),
      thumb: getComputedStyle(el, '::-webkit-scrollbar-thumb').backgroundColor
    };
  });
  assert.ok(result.overflow, 'History fixture needs a scrollable outline');
  assert.notEqual(result.thumb, 'rgba(0, 0, 0, 0)', 'Hovering the history outline reveals its thumb');
  assert.deepEqual(result.outline, result.source, 'History outline shares all three document scrollbar colors');
}

async function assertVersionHistory(page: Page, text: string, large: boolean, mode: string) {
  const assertCommandGap = async (options: string, command: string) => {
    const gap = await page.evaluate((options, command) => {
      const last = Array.from(document.querySelectorAll(options)).at(-1)!;
      const next = document.querySelector(command)!;
      const fill = last.querySelector('button') ?? last;
      return next.getBoundingClientRect().top - fill.getBoundingClientRect().bottom
        + parseFloat(getComputedStyle(fill).borderBottomWidth)
        + (next.matches('button') ? parseFloat(getComputedStyle(next).borderTopWidth) : 0);
    }, options, command);
    assert.equal(gap, 4, `Spacing between ${options} and ${command}`);
  };
  const pageErrors: string[] = [];
  page.on('pageerror', err => pageErrors.push(String(err)));
  const selection = await page.evaluate(() => (window as any).__viewportTestView().state.selection.toJSON());
  await page.click('.changes-review-trigger');
  await page.click('[data-action="view-history"]');
  await page.waitForSelector('.version-history[open]');
  const outlineFirst = '.version-history-toolbar > [data-action="outline"]:first-child + .format-separator';
  await page.waitForSelector(outlineFirst, { visible: true });
  const assertOneRow = async () => {
    assert.ok(await page.evaluate(() => {
      const toolbar = document.querySelector<HTMLElement>('.version-history-toolbar')!;
      const body = document.querySelector('.version-history-body')!.getBoundingClientRect();
      const normal = document.querySelector('#app .mode-toolbar')!.getBoundingClientRect();
      return toolbar.scrollWidth <= toolbar.clientWidth && body.top === normal.height &&
        toolbar.getBoundingClientRect().height === normal.height &&
        [...toolbar.querySelectorAll('button:not(.find-panel button), .version-history-locked')].every(node => {
          const rect = node.getBoundingClientRect();
          return !rect.width || (rect.top >= 0 && rect.bottom <= body.top && rect.right <= innerWidth);
        });
    }), 'History controls must fit the ordinary single toolbar row');
  };
  const request = await page.evaluate(text => {
    const out = (window as any).__sent;
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    const local = out.findLast((m: any) => m.type === 'documentVersionsRequest');
    const list = out.findLast((m: any) => m.type === 'gitHistoryRequest');
    send({ type: 'documentVersionsResult', requestId: local.requestId, saved: { text: 'Saved on disk', modifiedAt: Date.now() }, beforeEdits: { text: 'Before edits' },
      snapshot: { text: 'Captured snapshot', updatedAt: new Date().setDate(new Date().getDate() - 1) } });
    send({ type: 'gitHistoryResult', requestId: list.requestId, kind: 'page', more: true, entries: [
      { subject: '补充离线阅读说明和阅读进度同步规则', author: '示例作者', date: '2026-12-01T11:30:00+08:00', oid: 'a'.repeat(40) },
      { subject: 'Earlier draft of the offline reading guide with examples for large documents', author: 'fixture', date: '2026-11-29', oid: 'b'.repeat(40) },
      ...['d', 'e', 'f'].map(id => ({ subject: 'Earlier ' + id, author: 'fixture', date: '2026-11-28', oid: id.repeat(40) }))
    ] });
    const read = out.at(-1);
    if (read?.action !== 'read') throw new Error('History must inspect Git without selecting a new baseline');
    text += Array.from({ length: 32 }, (_, index) => '\n## Section ' + index + '\n').join('');
    send({ type: 'gitHistoryResult', requestId: read.requestId, kind: 'text', text: '# 离线阅读\n\n下载后的文章可在离线时阅读，也可以添加批注。\n\n## 进度同步\n\n联网后自动同步阅读进度和批注。\n\n## 存储空间\n\n在设置中查看已下载的文章，清理本地缓存。\n\n- [ ] 检查更新 #AA4411\n\n| A | B |\n| --- | --- |\n| a | b |\n\n<div>只读内容</div>\n\n' + text.replaceAll('revision ', 'earlier ') + '\nLast marker' });
    return local.requestId;
  }, text);
  assert.ok(request);
  const surface = '.version-history-body .cm-content';
  assert.equal(await page.$eval('.version-history', el => el.getAttribute('data-mode')), 'source');
  await page.waitForSelector(surface + '[contenteditable=false]');
  assert.equal(await page.$('.version-history .preview-frame'), null);
  await page.click('.version-history .mode-button[data-mode="preview"]');
  await page.waitForSelector('.version-history[data-mode="preview"] .version-history-locked', { visible: true });
  assert.equal(await page.$('.version-history .mode-button[data-mode="live"], .version-history .source-preview-toggle-button, .version-history [data-action="quickActions"]'), null);
  await page.waitForFunction(() => (window as any).__sent.some((m: any) =>
    m.type === 'requestPreviewRender' && m.layout === 'full' && m.text?.includes('离线阅读')));
  await page.evaluate(() => {
    const request = (window as any).__sent.findLast((m: any) => m.type === 'requestPreviewRender' && m.layout === 'full');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'previewRenderResult', requestId: request.requestId, result: { ok: true, value: {
        html: '<h1 id="full-history">离线阅读</h1><p><img alt="demo" width="320" height="170"'
          + ' data-meo-preview-image-ready="true" data-meo-preview-image-source="local.svg"'
          + ' src="data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="170"/>') + '"></p>',
        hasMermaid: false, styles: { dark: '', light: '' }
      } }
    }}));
  });
  await page.waitForFunction(() => !!document.querySelector<HTMLIFrameElement>('.version-history .preview-frame')?.contentDocument?.getElementById('full-history'));
  const zh = mode === 'live';
  const pickerLabels = () => page.$$eval('.version-history-control:not([hidden]) .version-history-select .preview-select-label', nodes => nodes.map(label => {
    const value = label.nextElementSibling!;
    const title = getComputedStyle(label);
    const name = getComputedStyle(value);
    return label.getBoundingClientRect().width && value.getBoundingClientRect().width
      && parseFloat(title.fontSize) < parseFloat(name.fontSize) && title.color !== name.color ? label.textContent : null;
  }));
  assert.deepEqual(await pickerLabels(), [zh ? '正在查看' : 'Viewing']);
  assert.equal(await page.$eval('.version-history-compare', e => e.textContent), zh ? '添加对比版本' : 'Add comparison version');
  assert.ok(await page.$eval('.version-history-compare', button => {
    const style = getComputedStyle(button);
    const picker = getComputedStyle(document.querySelector('.version-history-select')!);
    return style.color === picker.color && style.borderStyle === 'solid' && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
      && style.height === picker.height && style.borderRadius === picker.borderRadius;
  }), 'The comparison action must look like a button and align with the version field');
  assert.equal(await page.$('.version-history-locked[data-tooltip], .version-history-status:not([hidden])'), null);
  const frame = await (await page.waitForSelector('.version-history .preview-frame'))!.contentFrame();
  assert.ok(frame);
  const actions = '.meo-preview-image-actions';
  await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { async writeText(value: string) { (window as any).__historyCopy = value; } }
  }));
  await frame.hover('img');
  await frame.click(actions + ' .meo-block-more');
  await frame.click(actions + ' .meo-block-menu:popover-open .meo-copy-markdown-btn');
  assert.equal(await page.evaluate(() => (window as any).__historyCopy), '![demo](local.svg)');
  await frame.hover('img');
  await frame.click(actions + ' > [role=button]:not([hidden],[aria-haspopup])');
  await page.waitForSelector('.meo-md-image-fullscreen-img:not([hidden])');
  assert.ok(await page.$eval('.meo-fullscreen-scrim', overlay =>
    overlay.contains(document.activeElement) && overlay.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2))),
    'Fullscreen must receive focus and pointer input above the history dialog');
  await page.keyboard.down('Control');
  await page.keyboard.press('f');
  await page.keyboard.up('Control');
  assert.equal(await page.$('.version-history .find-panel.is-visible'), null);
  await page.click('.meo-fullscreen-controls [data-action="zoom-in"]');
  assert.match(await page.$eval('.meo-md-image-fullscreen-img', image => (image as HTMLElement).style.transform), /scale\(1.25\)/);
  await page.keyboard.press('Escape');
  assert.equal(await page.$('.meo-fullscreen-scrim'), null);
  assert.ok(await page.$('.version-history[open]'));
  await assertOneRow();
  await page.click('.version-history [data-action="find"]');
  assert.equal(await page.$eval('.version-history .find-input', node => getComputedStyle(node).userSelect), 'text');
  await page.keyboard.type('离线阅读');
  await page.waitForFunction(() => document.querySelector('.version-history .find-status')?.textContent?.includes('1'));
  const checkClear = async (bar: string) => {
    await page.click(bar + ' .find-clear-button');
    await page.click(bar + ' .find-close-button');
    await page.click(bar + ' [data-action="find"]');
    assert.equal(await page.$eval(bar + ' .find-input', el => (el as HTMLInputElement).value), '');
    assert.equal(await page.$eval(bar + ' .find-status', el => el.textContent), '');
    assert.ok(await page.$(bar + ' .find-input:focus'));
  };
  await checkClear('.version-history-toolbar');
  await page.keyboard.press('Escape');
  await page.click('.version-history-compare');
  await page.click('[data-version="current"]');
  await page.waitForSelector('.version-history[data-mode="compare"]');
  await page.click('.history-pane-toolbar[data-side="target"] .history-close');
  await page.waitForSelector('.version-history[data-mode="preview"] .preview-frame');
  assert.deepEqual(await pickerLabels(), [zh ? '正在查看' : 'Viewing']);
  await page.click('.version-history .mode-button[data-mode="source"]');
  await page.waitForSelector(surface + '[contenteditable=false]');
  await waitForFrames(page);
  assert.ok(await page.$eval(surface, e => e.textContent!.includes('离线阅读')));
  if (large) assert.ok(await page.$$eval(surface + ' .cm-line', lines => lines.length < 1000), 'Long history must use a virtual viewport');
  assert.equal(await page.$eval('.version-history', el => el.getAttribute('data-mode')), 'source');
  assert.ok(await page.$eval('.version-history-control .version-history-select', el =>
    getComputedStyle(el).borderTopStyle === 'solid' && el.clientWidth <= 220 && !!el.querySelector('.preview-toolbar-dropdown-chevron')));
  assert.equal(await page.$('.version-history-body [contenteditable=true], .version-history .preview-frame'), null);
  await assertOneRow();
  async function assertStableSourceClick(content: string) {
    const geometry = () => page.$eval(content, element => {
      const line = element.querySelector('.cm-line')!;
      const { x, y, width, height } = line.getBoundingClientRect();
      const style = getComputedStyle(line);
      return { x, y, width, height, font: style.font, color: style.color };
    });
    const before = await geometry();
    // Locator clicks scroll partially clipped lines into view before dispatching the pointer event.
    await page.mouse.click(before.x + 12, before.y + before.height / 2);
    await page.waitForSelector(content + ':focus');
    await waitForFrames(page, 2);
    assert.deepEqual(await geometry(), before, 'Focusing read-only Source must preserve line position, wrapping width and typography');
  }
  await assertStableSourceClick(surface);
  assert.equal(await page.$eval(surface + ' .cm-line', node => getComputedStyle(node).caretColor), 'rgba(0, 0, 0, 0)');
  await page.mouse.move(480, 450);
  const fields = await page.evaluate(() => {
    const style = (selector: string) => {
      const node = document.querySelector('.version-history ' + selector)!;
      const css = getComputedStyle(node);
      return [css.height, css.borderRadius, css.borderWidth, css.borderStyle, css.borderColor, css.backgroundColor, css.color];
    };
    return ['.version-history-select', '.line-jump-input', '.find-input'].map(style);
  });
  assert.deepEqual(fields[0]!.slice(0, 4), ['26px', '8px', '1px', 'solid']);
  assert.deepEqual(fields[1], fields[0], 'Line jump and version selector must use the same field style');
  assert.deepEqual(fields[2], fields[0], 'Find and version selector must use the same field style');
  await page.keyboard.type('discard');
  await page.keyboard.down('Control');
  for (const key of ['z', 's', 'f']) await page.keyboard.press(key);
  await page.keyboard.up('Control');
  await page.waitForSelector('.version-history .find-panel.is-visible .find-regex');
  assert.equal(await page.$('.version-history .find-replace-row'), null);
  await page.keyboard.type('Last marker');
  await page.waitForFunction(() => document.querySelector('.version-history .find-status')?.textContent?.includes('1'));
  assert.equal(await page.$eval('.version-history .find-input', input => (input as HTMLInputElement).value), 'Last marker');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.version-history-body .cm-content')?.textContent?.includes('Last marker'));
  await page.waitForSelector('.version-history-body .meo-search-match-active', { visible: true });
  await checkClear('.version-history-toolbar');
  await page.keyboard.press('Escape');
  await page.keyboard.down('Control');
  await page.keyboard.press('g');
  await page.keyboard.up('Control');
  await page.waitForSelector('.version-history .line-jump-input:focus', { visible: true });
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.version-history-body .cm-content')?.textContent?.includes('离线阅读'));
  await page.click('.version-history [data-action="outline"]');
  await page.waitForSelector('.version-history .outline-item', { visible: true });
  await assertHistoryOutlineScrollbar(page);
  await page.click('.version-history [data-action="outline"]');
  const gutterStyle = (pane: Element) => ({
    background: getComputedStyle(pane.querySelector('.cm-gutters')!).backgroundColor,
    number: getComputedStyle(pane.querySelector('.cm-lineNumbers')!).color
  });
  const normalGutter = await page.$eval('.version-history .editor-host', gutterStyle);
  assert.ok(await page.$('.version-history-toolbar .version-history-control + .version-history-compare'));
  const add = '.version-history-compare';
  const capture = async (name: string) => {
    const dir = process.env.MEO_TEST_SCREENSHOTS;
    if (!dir || large) return;
    fs.mkdirSync(dir, { recursive: true });
    await page.screenshot({ path: path.join(dir, mode + '-history-' + name + '.png') });
  };
  const border = await page.$eval(add, el => getComputedStyle(el).borderColor);
  await page.hover(add);
  assert.equal(await page.$eval(add, el => getComputedStyle(el).borderColor), border, 'Hover keeps the neutral border');
  const hover = await page.$eval(add, el => getComputedStyle(el).backgroundColor);
  await capture('hover');
  await page.hover('.version-history-toolbar [data-action="find"]');
  assert.equal(await page.$eval('.version-history-toolbar [data-action="find"]', el => getComputedStyle(el).backgroundColor), hover);
  await page.click(add);
  assert.ok(await page.$('[data-version^="git:a"]:disabled'));
  assert.ok(await page.$('[data-version="latest"]:disabled'), 'The latest shortcut cannot compare a commit with itself');
  await page.keyboard.press('Escape');
  assert.equal(await page.$('.version-history.is-comparing'), null);
  await page.click(add);
  await page.click('[data-version="current"]');
  await page.waitForSelector('.version-history.is-comparing .history-diff-bar .history-deleted');
  await page.waitForSelector(outlineFirst, { visible: true });
  assert.equal(await page.$$eval(surface + '[contenteditable=false]', nodes => nodes.length), 2);
  assert.equal(await page.$('.version-history .mode-group:not([hidden])'), null);
  assert.equal(await page.$eval('.version-history-exit', button => button.getAttribute('aria-label')), zh ? '退出比较' : 'Exit comparison');
  const closeIcons = await page.$$eval('.version-history-exit svg, .history-close svg', icons =>
    icons.map(svg => Array.from(svg.children, child => child.getAttribute('d'))));
  assert.deepEqual(closeIcons, Array(3).fill(['M18 6 6 18', 'm6 6 12 12']),
    'Exit comparison and both pane controls share the same plain close icon');
  const restorePaths = ClockArrowLeft.map(([, attrs]) => attrs.d);
  assert.deepEqual(await page.$$eval('.history-pane-toolbar .history-restore svg', icons =>
    icons.map(svg => Array.from(svg.children, child => child.getAttribute('d')))),
    [restorePaths, restorePaths], 'Both panes use the clock with a left arrow for restore');
  assert.deepEqual(await pickerLabels(),
    zh ? ['基准', '对比'] : ['Base', 'Target']);
  const panes = '.version-history .has-comparison .editor-host';
  const assertActiveSide = async (side: 'base' | 'target') => {
    const active = await page.$$eval('.version-history-select', controls => controls.map(trigger => ({
      side: trigger.getAttribute('data-side'), current: trigger.getAttribute('aria-current') === 'true',
      checked: !!trigger.querySelector('.version-history-check'),
      weight: getComputedStyle(trigger.querySelector('.preview-toolbar-dropdown-value')!).fontWeight,
      background: getComputedStyle(trigger).backgroundColor
    })));
    assert.deepEqual(active.filter(row => row.current).map(row => row.side), [side]);
    assert.ok(active.every(row => !row.checked));
    assert.ok(active.every(row => row.weight === '400'), 'Version names retain their ordinary weight');
    assert.equal(active[0]!.background, active[1]!.background, 'Both dropdowns should retain their ordinary field background');
    const left = await page.$eval(panes + ':first-child', gutterStyle);
    const right = await page.$eval(panes + ':last-child', gutterStyle);
    assert.deepEqual(left, normalGutter);
    assert.deepEqual(right, normalGutter);
    const markers = await page.$$eval(panes, hosts => hosts.map(host => {
      const badge = host.querySelector('.history-active-pane')!;
      const style = getComputedStyle(badge);
      const rect = badge.getBoundingClientRect();
      const viewport = host.getBoundingClientRect();
      const numbers = [...host.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter(el => el.textContent);
      const range = document.createRange();
      const clear = numbers.every(el => {
        range.selectNodeContents(el);
        return range.getBoundingClientRect().left >= rect.right;
      });
      return rect.width > 0 && rect.top >= viewport.top && rect.top < viewport.top + 8 && rect.left >= viewport.left
        && rect.left < viewport.left + 8 && clear && style.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? badge.textContent : null;
    }));
    const label = zh ? '已激活' : 'Active';
    assert.deepEqual(markers, side === 'base' ? [label, null] : [null, label], 'Only the current pane shows its badge');
    assert.ok(await page.$(panes + (side === 'base' ? ':first-child' : ':last-child') + '.is-active'));
  };
  const leftBar = '.history-pane-toolbar[data-side="base"]';
  const rightBar = '.history-pane-toolbar[data-side="target"]';
  const setBase = rightBar + ' .version-history-set-base';
  assert.equal(await page.$eval(setBase, e => e.textContent), zh ? '设为基准' : 'Set as base');
  const assertSplit = async (waitForChanges = true) => {
    if (waitForChanges) await page.waitForSelector('.history-diff-position', { visible: true });
    await assertOneRow();
    assert.ok(await page.evaluate(() => {
      const bars = [...document.querySelectorAll<HTMLElement>('.history-pane-toolbar')];
      const panes = [...document.querySelectorAll('.has-comparison .editor-host')];
      const position = document.querySelector<HTMLElement>('.history-diff-position')!;
      const split = panes[1]!.getBoundingClientRect().left;
      const status = document.querySelector('.history-diff-bar [role=status]')!;
      const bounds = status.getBoundingClientRect();
      const aligned = position.hidden
        ? !!status.textContent && Math.abs(bounds.left + bounds.width / 2 - split) < 1
          && !document.querySelector('.history-diff-bar > button:not([hidden])')
        : getComputedStyle(position).borderLeftWidth === '1px'
          && Math.abs(position.getBoundingClientRect().left - split) < 1
          && document.querySelector('.history-counts')!.getBoundingClientRect().right <= split;
      const toolbar = document.querySelector('.version-history-toolbar')!;
      const divider = getComputedStyle(toolbar);
      return divider.borderBottomWidth === '1px' && divider.borderBottomStyle === 'solid'
        && divider.borderBottomColor === getComputedStyle(bars[1]!).borderLeftColor
        && aligned && bars.length === 2 && bars.every((bar, i) => {
        const box = bar.getBoundingClientRect(), pane = panes[i]!.getBoundingClientRect();
        const controls = ['.version-history-select', '.history-save-as', '.history-restore', '[data-action="find"]']
          .map(selector => bar.querySelector(selector)!.getBoundingClientRect());
        const end = bar.querySelector(i ? '.version-history-set-base' : '.history-close')!.getBoundingClientRect();
        return controls.slice(1).every((item, index) => item.left >= controls[index]!.right && item.left - controls[index]!.right <= 4)
          && end.left >= controls[3]!.right && box.right - bar.querySelector('.history-close')!.getBoundingClientRect().right <= 9
          && box.top === toolbar.getBoundingClientRect().bottom
          && Math.abs(box.left - pane.left) < 1 && Math.abs(box.right - pane.right) < 1
          && box.bottom === pane.top && box.height === 34 && bar.scrollWidth <= bar.clientWidth
          && bar.querySelector('.history-close') && bar.querySelector('[data-action="find"]');
      });
    }), 'The divider between counts and navigation must align with both the pane toolbars and documents');
  };
  await assertSplit();
  await assertActiveSide('base');
  await page.hover(panes + '.is-active .history-active-pane');
  const badgeHint = '.version-history .meo-tooltip.is-visible[data-side=right]';
  await page.waitForSelector(badgeHint, { visible: true, timeout: 3000 });
  assert.equal(await page.$eval(badgeHint + ' .meo-tooltip-text', el => el.textContent),
    zh ? '目录、查找和跳行跟随此栏' : 'Outline, Find and Go to Line follow this pane');
  await capture('badge');
  assert.ok(await page.$eval(panes + ':last-child', pane => pane.textContent!.includes('plainxyz')));
  assert.ok(await page.$(panes + ':first-child .history-deleted'));
  await assertOneRow();
  await page.click('.history-diff-bar [role=status]', { count: 2 });
  assert.equal(await page.evaluate(() => window.getSelection()?.toString()), '', 'Double-clicking toolbar text must not select it');
  assert.equal(await page.$eval(panes + ':first-child .cm-content', node => getComputedStyle(node).userSelect), 'text');
  const arrows = () => page.$$eval('.history-diff-bar > button', buttons => buttons.map(button => {
    const rect = button.getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }));
  await page.click('.version-history [data-action="outline"]');
  await page.waitForSelector('.version-history .outline-item', { visible: true });
  const sidebar = '.version-history .outline-sidebar';
  await page.mouse.move(500, 20);
  await page.waitForSelector('.history-diff-bar .history-added');
  await assertSplit();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.version-history .outline-sidebar')!, '::after').opacity === '1');
  await capture('right');
  await page.click(sidebar + ' [data-action="toggle-position"]');
  await assertSplit();
  await assertHistoryOutlineScrollbar(page);
  const drag = await page.$eval(sidebar + ' .outline-resizer', el => {
    const r = el.getBoundingClientRect();
    // The left sidebar clips the outer half of the handle at the document boundary.
    return { x: r.left + r.width / 4, y: r.top + r.height / 2 };
  });
  const width = await page.$eval(sidebar, el => el.clientWidth);
  await page.mouse.move(drag.x, drag.y);
  await page.mouse.down();
  await page.mouse.move(drag.x + 50, drag.y);
  await page.mouse.up();
  await page.mouse.move(500, 20);
  assert.equal(await page.$eval(sidebar, el => el.clientWidth), width + 50);
  await assertSplit();
  const pickerBounds = () => page.$$eval('.history-pane-toolbar .version-history-select', items =>
    items.map(el => el.getBoundingClientRect().toJSON()));
  const beforeActivation = await pickerBounds();
  await page.click(rightBar + ' .version-history-select');
  await page.keyboard.press('Escape');
  await assertActiveSide('target');
  assert.deepEqual(await pickerBounds(), beforeActivation, 'Switching the active pane must not move either picker');
  await capture('left');
  await page.click(sidebar + ' [data-action="toggle-mode"]');
  await assertSplit();
  assert.ok(await page.$eval('.version-history-body[data-outline-mode="floating"] .outline-sidebar', el =>
    el.getBoundingClientRect().top >= document.querySelector('.history-pane-toolbar')!.getBoundingClientRect().bottom),
    'The floating outline controls must remain reachable below both toolbar rows');
  await page.click(sidebar + ' [data-action="toggle-mode"]');
  await page.click(sidebar + ' [data-action="toggle-position"]');
  await page.click('.version-history [data-action="outline"]');
  await assertSplit();
  const [prev, next] = await arrows();
  const fraction = () => page.$eval('.history-diff-position', e => e.textContent!);
  const total = Number((await fraction()).split('/')[1]);
  assert.ok(total >= 10, 'Exercise the change from single to double digits');
  for (let n = 1; n <= 10; n++) {
    await page.mouse.click(next!.x, next!.y);
    assert.equal(await fraction(), n + '/' + total);
    assert.deepEqual(await arrows(), [prev, next], 'Both navigation buttons stay under the pointer');
  }
  await page.mouse.click(prev!.x, prev!.y);
  assert.equal(await fraction(), '9/' + total);
  assert.deepEqual(await arrows(), [prev, next]);
  if (large) {
    for (const pane of [':first-child', ':last-child']) {
      // A wheel gesture makes this pane the scroll owner before the other pane can realign it.
      await page.hover(panes + pane + ' .cm-scroller');
      await page.mouse.wheel({ deltaY: 470 });
      await page.waitForSelector(panes + pane + '.is-active');
      const top = panes + pane + ' .document-scroll-top';
      await page.waitForSelector(top, { visible: true });
      await page.click(top);
      await page.waitForSelector(top, { hidden: true });
      assert.equal(await page.$eval(panes + pane + ' .cm-scroller', el => el.scrollTop), 0);
    }
  }
  await page.click('.history-counts');
  await page.waitForSelector('.history-change-list button[aria-current]', { visible: true });
  assert.ok(await page.$('.history-change-list.meo-overlay-scroll'));
  await page.click('.history-change-list button:first-child');
  await page.waitForSelector('.history-change-list', { hidden: true });
  await waitForFrames(page);
  await assertStableSourceClick(panes + ':last-child .cm-content');
  await assertActiveSide('target');
  await page.hover(panes + ':first-child .cm-scroller');
  await page.mouse.wheel({ deltaY: -60 });
  await page.waitForSelector(panes + ':first-child.is-active');
  await assertActiveSide('base');
  await page.click(panes + ':last-child .cm-line');
  await assertActiveSide('target');
  await page.click('.version-history-select[data-side="base"]');
  const historyMenu = '.version-history-menu';
  assert.ok(await page.$(historyMenu + '.meo-overlay-scroll'));
  const versionMetrics = (panel: Element) => {
    const left = panel.getBoundingClientRect().left;
    const offset = (el: Element) => Math.round(el.getBoundingClientRect().left - left);
    return Array.from(panel.querySelectorAll('.version-history-label, .version-history-lines'), content => {
      const title = content.querySelector('span') ?? content;
      const detail = content.querySelector('small');
      const row = content.closest('button')!;
      return [offset(title), getComputedStyle(title).fontSize, row.getBoundingClientRect().height,
        ...(detail ? [offset(detail), getComputedStyle(detail).fontSize] : [])];
    });
  };
  const single = [16, '13px', 30];
  const double = [16, '13px', 44, 16, '12px'];
  assert.deepEqual(await page.$eval(historyMenu, versionMetrics), [single, single, single, single, single, double, double, double]);
  assert.ok(await page.$eval(historyMenu, menu => {
    const rows = Array.from(menu.querySelectorAll('[data-version]'));
    return rows.every(row => row.matches('[data-version^="git:"]') ? row.querySelector('small')?.textContent
      : !row.querySelector('small') && (row.querySelector('time')?.textContent || row.getAttribute('data-tooltip')))
      && getComputedStyle(menu.querySelector('.changes-review-section-label')!).color !== getComputedStyle(rows[0]!).color;
  }), 'Only individual commits use a second line, including before selection');
  const truncated = '[data-version^="git:b"] .version-history-lines > span';
  await page.hover(truncated);
  const hint = '.version-history .meo-tooltip.is-visible[data-side=right]';
  await page.waitForSelector(hint, { visible: true, timeout: 3000 });
  assert.equal(await page.$eval(hint + ' .meo-tooltip-text', el => el.textContent),
    await page.$eval(truncated, el => el.textContent), 'Show only the truncated text alongside its menu');
  await page.hover('[data-version^="git:b"] time');
  assert.equal(await page.$eval(hint + ' .meo-tooltip-text', el => el.textContent),
    await page.$eval(truncated, el => el.textContent), 'Moving to the date retains the clipped subject');
  await page.hover('[data-version="current-edit"] .version-history-label');
  await page.waitForFunction(selector => / · \d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(
    document.querySelector(selector + ' .meo-tooltip-text')?.textContent ?? ''), { timeout: 3000 }, hint);
  await page.keyboard.press('Escape');
  await assertActiveSide('base');
  await page.click('.version-history-select[data-side="target"]');
  await page.keyboard.press('Escape');
  await assertActiveSide('target');
  await page.click(rightBar + ' [data-action="find"]');
  assert.ok(await page.$eval(rightBar + ' .find-panel', panel => {
    const rect = panel.getBoundingClientRect();
    return rect.width > 0 && rect.left >= 0 && rect.right <= innerWidth;
  }), 'Comparison search must stay inside the window with the mode switch hidden');
  await page.keyboard.type('plainxyz');
  await page.keyboard.press('Enter');
  await page.waitForSelector(panes + ':last-child .meo-search-match-active');
  assert.equal(await page.$(panes + ':first-child .meo-search-match-active'), null);
  await page.click(leftBar + ' [data-action="find"]');
  await page.keyboard.type('Last marker');
  await page.keyboard.press('Enter');
  await page.waitForSelector(panes + ':first-child .meo-search-match-active');
  await checkClear(leftBar);
  assert.equal(await page.$eval(rightBar + ' .find-input', el => (el as HTMLInputElement).value), 'plainxyz');
  // Synchronized scrolling can unmount the right hit while viewing the left document's end.
  assert.equal(await page.$eval(rightBar + ' .find-status', el => el.textContent), '1/1');
  await page.click(rightBar + ' .find-next');
  await page.waitForSelector(panes + ':last-child .meo-search-match-active', { visible: true });
  await page.focus(leftBar + ' .find-input');
  await page.keyboard.type('Last marker');
  await page.keyboard.press('Enter');
  await page.waitForSelector(panes + ':first-child .meo-search-match-active');
  const counts = await page.$eval('.history-diff-bar [role=status]', el => el.textContent!.match(/\d+/g));
  await page.click(setBase);
  await page.waitForSelector('.history-diff-bar .history-added');
  assert.deepEqual(await page.$eval('.history-diff-bar [role=status]', el => el.textContent!.match(/\d+/g)), counts!.reverse());
  assert.deepEqual(await page.$$eval('.history-pane-toolbar .find-input', els => els.map(el => (el as HTMLInputElement).value)),
    ['plainxyz', 'Last marker']);
  await assertActiveSide('target');
  await page.click('.version-history-exit');
  assert.equal(await page.$('.version-history-exit:not([hidden])'), null);
  await page.waitForSelector('.version-history[data-mode="source"] .find-panel.is-visible');
  assert.equal(await page.$eval('.version-history-toolbar .find-input', el => (el as HTMLInputElement).value), 'Last marker');
  await page.waitForFunction(() => document.querySelector('.version-history-body .cm-content')?.textContent?.includes('Last marker'));
  assert.equal(await page.$('.version-history-body .history-added, .version-history-body .history-deleted'), null);
  await page.click('.version-history-toolbar .find-close-button');
  await page.keyboard.down('Control');
  await page.keyboard.press('g');
  await page.keyboard.up('Control');
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.version-history-body .cm-content')?.textContent?.includes('离线阅读'));
  await page.click(add);
  await page.click('[data-version="current"]');
  const target = '.version-history-select[data-side="target"]';
  await page.click(target);
  assert.ok(await page.$('[data-version^="git:a"]:disabled'));
  await page.click('[data-version^="git:b"]');
  await page.evaluate(() => {
    const request = (window as any).__sent.findLast((m: any) => m.action === 'read');
    if (request.oid !== 'b'.repeat(40)) throw Error('Wrong comparison version requested');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: request.requestId, kind: 'text', text: '# Earlier heading'
    }}));
  });
  await page.waitForSelector(panes + ':last-child.is-active');
  assert.ok(await page.$eval(panes + ':first-child', pane => pane.textContent!.includes('离线阅读')));
  await page.click('.version-history [data-action="outline"]');
  await waitForFrames(page);
  // The large deletion can exhaust the diff budget. The outline and pane geometry
  // must work while the worker is pending and when no navigation is available.
  await assertSplit(false);
  await page.waitForFunction(() => document.querySelector('.version-history .outline-item')?.textContent?.includes('Earlier heading'));
  await page.waitForFunction(unavailable => document.querySelector('.history-counts')
    || document.querySelector('.history-diff-bar [role=status]')?.textContent === unavailable,
    {}, zh ? '无法比较' : 'Unable to Compare');
  await assertSplit(!large);
  await page.click('.version-history [data-action="outline"]');
  await page.click(target);
  await page.click('[data-version="manual"]');
  await page.click('.version-history-select[data-side="base"]');
  await page.click('[data-version="recent-save"]');
  await page.waitForFunction(() => document.querySelector('.history-diff-bar [role=status]')?.textContent === '+1−1');
  assert.equal(await page.$eval(panes + ':last-child .history-added', e => e.textContent), 'Captured snapshot');
  assert.equal(await page.$eval(panes + ':first-child .history-deleted', e => e.textContent), 'Before edits');
  const prompt = '.history-restore-dialog[open]';
  const copyRestore = prompt + ' footer [data-emphasis="primary"]';
  const directRestore = prompt + ' footer [data-emphasis="danger"]';
  const copies = () => page.evaluate(() => (window as any).__sent.filter((m: any) => m.type === 'saveDocumentCopy').length);
  const answerCopy = async (status: 'cancelled' | 'failed' | 'saved') => {
    await page.waitForFunction(original => (window as any).__sent.findLast((m: any) => m.type === 'saveDocumentCopy')?.text === original, {}, text);
    await page.evaluate(value => {
      const copy = (window as any).__sent.findLast((m: any) => m.type === 'saveDocumentCopy');
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentCopyResult', requestId: copy.requestId,
        result: value === 'failed' ? { ok: false, error: { code: 'operation-failed', message: 'Copy failed' } }
          : { ok: true, value: { status: value } } } }));
    }, status);
  };
  for (const [bar, content] of [[leftBar, 'Before edits'], [rightBar, 'Captured snapshot']] as const) {
    await page.click(bar + ' .history-save-as');
    await page.waitForFunction(expected => (window as any).__sent.findLast((m: any) => m.type === 'saveDocumentCopy')?.text === expected, {}, content);
    await page.evaluate(() => {
      const copy = (window as any).__sent.findLast((m: any) => m.type === 'saveDocumentCopy');
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentCopyResult', requestId: copy.requestId,
        result: { ok: true, value: { status: 'saved' } } } }));
    });
    await page.click(bar + ' .history-restore');
    await page.waitForSelector(prompt);
    assert.deepEqual(await page.$eval(prompt + ' header > svg', svg =>
      Array.from(svg.children, child => child.getAttribute('d'))), restorePaths, 'The confirmation uses the same restore icon');
    const labels = await page.$$eval(prompt + ' footer button', buttons => buttons.map(b => b.textContent));
    assert.deepEqual(labels, zh ? ['取消', '直接还原', '另存后还原…'] : ['Cancel', 'Restore directly', 'Save copy & restore…']);
    assert.equal(await page.$eval(prompt + ' footer button', b => document.activeElement === b), true);
    assert.equal(await page.$eval(prompt + ' .meo-review-body div', b => b.textContent),
      await page.$eval(bar + ' .version-history-select .preview-toolbar-dropdown-value', b => b.textContent));
    const fills = await page.$$eval(prompt + ' footer button', buttons => buttons.map(b => getComputedStyle(b).backgroundColor));
    assert.equal(new Set(fills).size, 3);
    if (bar === leftBar) {
      await capture('restore');
      await page.click(prompt + ' footer button');
    } else await page.keyboard.press('Escape');
    await page.waitForSelector(prompt, { hidden: true });
    assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), text);
  }
  assert.equal(await copies(), 2);
  for (const status of ['cancelled', 'failed'] as const) {
    const count = await copies();
    await page.click(rightBar + ' .history-restore');
    await page.click(copyRestore);
    await page.waitForFunction(n => (window as any).__sent.filter((m: any) => m.type === 'saveDocumentCopy').length > n, {}, count);
    await answerCopy(status);
    await page.waitForSelector(rightBar + ' .history-restore:enabled');
    assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), text);
    assert.equal(await page.evaluate(() => (window as any).__sent.some((m: any) => m.action === 'validateRestore')), false);
  }
  assert.equal(await page.$eval('.version-history-status', e => e.textContent), 'Copy failed');
  if (!large) {
    const start = await page.$eval(panes + ':first-child .cm-line', node => {
      const rect = node.getBoundingClientRect();
      return { x: rect.left + 12, y: rect.top + rect.height / 2 };
    });
    await page.mouse.click(start.x, start.y, { count: 2 });
    assert.equal(await page.evaluate(() => window.getSelection()?.toString().trim()), 'Before', 'Read-only content must remain selectable');
  }
  await assertActiveSide('base');
  await page.click(setBase);
  await assertActiveSide('target');
  assert.equal(await page.$eval(panes + ':first-child .cm-content', e => e.textContent), 'Captured snapshot');
  await page.setViewport({ width: 420, height: 540 });
  await waitForFrames(page);
  await assertSplit();
  await page.waitForSelector(outlineFirst, { visible: true });
  await page.waitForSelector('.history-diff-bar .history-added');
  const narrowArrows = await arrows();
  await page.click('.history-diff-bar > button:first-of-type');
  assert.equal(await fraction(), '1/1');
  assert.deepEqual(await arrows(), narrowArrows);
  await capture('narrow');
  await page.setViewport({ width: 320, height: 540 });
  await page.waitForSelector('.history-diff-bar .history-added');
  await assertActiveSide('target');
  await waitForFrames(page);
  await assertSplit();
  await page.waitForSelector(outlineFirst, { visible: true });
  await page.click(leftBar + ' [data-action="find"]');
  await page.click(rightBar + ' [data-action="find"]');
  await assertSplit();
  assert.ok(await page.$$eval('.history-pane-toolbar .find-panel.is-visible', panels => {
    const [a, b] = panels.map(panel => panel.getBoundingClientRect());
    const content = document.querySelector('.has-comparison .editor-host')!.getBoundingClientRect();
    return !!a && !!b && a.left >= 0 && a.right <= b.left && b.right <= innerWidth
      && Math.min(a.top, b.top) >= content.top && panels.every(panel =>
        getComputedStyle(panel).position === 'absolute' && panel.scrollWidth <= panel.clientWidth);
  }), 'Find must float over each pane without pushing down the document or overlapping the other panel');
  await page.click(leftBar + ' [data-action="find"]');
  await page.click(rightBar + ' .history-close');
  assert.equal(await page.$eval(surface, e => e.textContent), 'Captured snapshot');
  await page.click('.version-history-select');
  assert.equal(await page.$eval('[data-version="latest"]', row => row.textContent), zh ? '最新提交' : 'Latest commit');
  await page.click('[data-version="latest"]');
  await page.evaluate(() => {
    const read = (window as any).__sent.findLast((m: any) => m.action === 'read');
    if (read.oid !== 'a'.repeat(40)) throw new Error('Expected a new read for the previously closed commit');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: read.requestId, kind: 'text', text: '# 离线阅读'
    }}));
  });
  await assertOneRow();
  await page.setViewport({ width: 420, height: 540 });
  await page.waitForSelector('.version-history[data-mode="source"]');
  assert.equal(await page.$('.version-history-select[aria-current=true]'), null);
  assert.ok(await page.$$eval('.history-active-pane', badges => badges.every(el => !el.getClientRects().length)));
  assert.deepEqual(await page.$eval('.version-history .editor-host', gutterStyle), normalGutter);
  assert.ok(await page.$eval(surface, e => e.textContent!.includes('离线阅读')));
  await page.click('.version-history-select');
  await waitForFrames(page);
  await assertOneRow();
  const historyMenuWidth = await page.$eval('.version-history-menu', menu => {
    const bounds = menu.getBoundingClientRect();
    return bounds.left >= 8 && bounds.right <= innerWidth - 8 && menu.scrollWidth <= menu.clientWidth ? bounds.width : 0;
  });
  assert.equal(historyMenuWidth, 320);
  await capture('picker');
  assert.match(await page.$eval('.version-history-menu [data-version="current"]', row => row.getAttribute('data-tooltip')!),
    zh ? /未保存的修改/ : /unsaved edits/);
  const menu = await page.$eval('.version-history-menu', list => ({
    groups: Array.from(list.querySelectorAll('.changes-review-section-label'), e => e.textContent),
    versions: Array.from(list.querySelectorAll<HTMLElement>('[data-version]'), e => e.dataset.version),
    snapshotTime: list.querySelector('[data-version="manual"] time')?.textContent,
    beforeHint: list.querySelector('[data-version="recent-save"]')?.getAttribute('data-tooltip')
  }));
  assert.deepEqual(menu.groups, mode === 'live' ? ['文档', '快照', 'Git 提交'] : ['Document', 'Snapshots', 'Git commits']);
  assert.deepEqual(menu.versions.slice(0, 4), ['current', 'current-edit', 'recent-save', 'manual']);
  assert.match(menu.snapshotTime!, zh ? /^昨天 \d{2}:\d{2}:\d{2}$/ : /^Yesterday \d{2}:\d{2}:\d{2}$/);
  assert.equal(menu.beforeHint, zh ? '本轮修改前保存的内容' : 'Saved before these edits');
  assert.equal(await page.$eval('.version-history-menu [aria-selected=true] small span', e => e.textContent), '示例作者');
  assert.match(await page.$eval('.version-history-menu [aria-selected=true] time', e => e.textContent!), /^2026-\d{2}-\d{2} \d{2}:\d{2}$/);
  assert.equal(await page.$eval('.version-history-locked', e => e.getAttribute('data-tooltip')), zh ? '只读' : 'Read-only');
  assert.equal(await page.$$eval('[data-version^="git:"]', rows => rows.length), 3);
  assert.equal(await page.$$eval('.version-history-menu [aria-selected=true]', rows => rows.length), 1);
  const gitRequests = () => page.evaluate(() => (window as any).__sent.filter((m: any) => m.type === 'gitHistoryRequest').length);
  const requestCount = await gitRequests();
  await assertCommandGap('.version-history-menu [data-version^="git:"]', '.version-history-more');
  await page.click('.version-history-more');
  assert.equal(await page.$$eval('[data-version^="git:"]', rows => rows.length), 5);
  assert.equal(await gitRequests(), requestCount);
  assert.ok(await page.$('[data-version^="git:e"]:focus'));
  await page.click('.version-history-more');
  await page.evaluate(() => {
    const request = (window as any).__sent.at(-1);
    if (request.action !== 'list' || request.offset !== 5) throw new Error('Missing next history page');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: request.requestId, kind: 'page', more: false,
      entries: [{ subject: 'First commit', author: 'fixture', date: '2025-02-02', oid: 'c'.repeat(40) }]
    }}));
  });
  assert.ok(await page.$('[data-version^="git:c"]'));
  await page.click('[data-version^="git:c"]');
  await page.click('.version-history-select');
  assert.ok(await page.$('[data-version^="git:c"][aria-selected=true]'), 'An older selection remains visible after reopening');
  assert.equal(await page.$$eval('[data-version^="git:"]', rows => rows.length), 4);
  await page.click('[data-version="manual"]');
  await page.evaluate(() => {
    const read = (window as any).__sent.findLast((m: any) => m.action === 'read');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', requestId: read.requestId, kind: 'text', text: 'Late response'
    }}));
  });
  assert.equal(await page.$eval(surface, e => e.textContent), 'Captured snapshot');
  for (const [key, expected] of [['recent-save', 'Before edits'], ['current-edit', 'Saved on disk'], ['current', 'plainxyz']]) {
    await page.click('.version-history-select');
    await page.click('[data-version="' + key + '"]');
    assert.ok(await page.$eval(surface, (e, expected) => e.textContent!.includes(expected), expected));
  }
  assert.equal(await page.$eval('.version-history-compare', e => e.getAttribute('aria-label')),
    zh ? '添加对比版本' : 'Add comparison version');
  if (mode === 'source') await page.click('.version-history .mode-button[data-mode="preview"]');
  await page.click('.version-history-back');
  assert.equal(await page.$('.version-history'), null);
  assert.equal(await page.$eval('#app', el => el.getAttribute('data-mode')), mode);
  assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), text);
  assert.deepEqual(await page.evaluate(() => (window as any).__viewportTestView().state.selection.toJSON()), selection);
  await page.setViewport({ width: 1000, height: 600 });
  if (mode === 'source') {
    await page.locator('.source-preview-button[aria-pressed=false]').click();
    await page.waitForSelector('#app .editor-surface[data-source-preview]', { visible: true, timeout: 3000 });
    await renderOriginalPreview(page, 'side');
  }
  const originalScroll = () => page.$eval('#app .editor-host .cm-scroller', el => el.scrollTop);
  if (large) {
    // A raw scrollTop write does not supersede pending split-view restoration.
    // Establish a real reading position before testing the history round trip.
    const point = await page.$eval('#app .editor-host .cm-scroller', el => {
      const bounds = el.getBoundingClientRect();
      return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
    });
    await page.mouse.move(point.x, point.y);
    await page.mouse.wheel({ deltaY: 800 });
    await page.waitForFunction(() => document.querySelector('#app .editor-host .cm-scroller')!.scrollTop > 0);
    await waitForFrames(page);
  }
  const beforeHistory = await originalScroll();
  if (large) assert.ok(beforeHistory > 0);
  await openHistoryAction(page, mode === 'source' ? 'history' : 'cklsbb');
  await page.evaluate(() => {
    const out = (window as any).__sent;
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    send({ type: 'gitHistoryResult', requestId: out.findLast((m: any) => m.type === 'gitHistoryRequest').requestId,
      kind: 'error', reason: 'not-repo' });
    send({ type: 'documentVersionsResult', requestId: out.findLast((m: any) => m.type === 'documentVersionsRequest').requestId,
      saved: null, beforeEdits: null, snapshot: null });
  });
  assert.equal(await page.$eval('.version-history-status', e => e.textContent),
    mode === 'live' ? '暂无更早的版本' : 'No earlier versions available');
  assert.equal(await page.$eval('.version-history', el => el.getAttribute('data-mode')), 'source');
  assert.ok(await page.$eval(surface, e => e.textContent!.includes('plainxyz')));
  await page.click('.version-history-back');
  assert.equal(await page.$eval('#app', el => el.getAttribute('data-mode')), mode);
  assert.equal(!!await page.$('#app .editor-surface[data-source-preview]'), mode === 'source');
  await waitForFrames(page);
  assert.equal(await originalScroll(), beforeHistory, 'Returning to the draft preserves its reading position');
  assert.deepEqual(await page.evaluate(() => (window as any).__viewportTestView().state.selection.toJSON()), selection);
  assert.deepEqual(pageErrors, []);
  assert.ok(await page.evaluate(() => !(window as any).__sent.some((m: any) =>
    m.type === 'setDiffBaselineMode' || m.type === 'saveDocumentRevision' || m.action === 'select')));
  await page.setViewport({ width: 1100, height: 600 });
  await openHistoryAction(page, mode === 'source' ? 'history' : 'cklsbb');
  await page.evaluate(() => {
    const out = (window as any).__sent;
    const req = out.findLast((m: any) => m.type === 'documentVersionsRequest');
    const git = out.findLast((m: any) => m.type === 'gitHistoryRequest');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'gitHistoryResult', requestId: git.requestId,
      kind: 'error', reason: 'not-repo' } }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentVersionsResult', requestId: req.requestId,
      saved: null, beforeEdits: null, snapshot: null,
      snapshots: [{ kind: 'recovery', updatedAt: 12345 }, ...[12344, 12343, 12342, 12341].map(updatedAt => ({ kind: 'manual', updatedAt }))] } }));
    const read = out.findLast((m: any) => m.type === 'snapshotRequest');
    if (read.action !== 'read' || read.updatedAt !== 12345) throw new Error('Expected lazy recovery snapshot read');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: read.requestId,
      result: { ok: true, value: { text: 'Recovered content', snapshots: [] } } } }));
  });
  await page.waitForSelector('.version-history-toolbar .history-restore:enabled');
  await page.click('.version-history-select');
  assert.equal(await page.$('[data-version="latest"]'), null, 'No latest shortcut without Git history');
  assert.equal(await page.$$eval('.version-history-menu .version-snapshot', rows => rows.length), 3);
  await assertCommandGap('.version-history-menu [data-version]', '.version-snapshots-more');
  await page.click('.version-snapshots-more');
  assert.equal(await page.$$eval('.version-history-menu .version-snapshot', rows => rows.length), 5);
  assert.ok(await page.$('[data-version="snapshot:12342"]:focus'));
  await page.keyboard.press('Escape');
  await page.click('.version-history-toolbar .history-restore');
  const beforeRestore = await copies();
  await page.click(mode === 'source' ? directRestore : copyRestore);
  if (mode !== 'source') {
    await page.waitForFunction(n => (window as any).__sent.filter((m: any) => m.type === 'saveDocumentCopy').length > n, {}, beforeRestore);
    assert.equal(await page.evaluate(() => (window as any).__sent.some((m: any) => m.action === 'validateRestore')), false);
    await answerCopy('saved');
  }
  await page.waitForFunction(() => (window as any).__sent.some((m: any) => m.action === 'validateRestore'));
  assert.equal(await copies(), beforeRestore + Number(mode !== 'source'));
  assert.equal(await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.action === 'validateRestore');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
      result: { ok: true, value: { snapshots: [] } } } }));
    return req.text;
  }), text);
  await page.waitForSelector('.version-history', { hidden: true });
  assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), 'Recovered content');
  await page.keyboard.down('Control');
  await page.keyboard.press('z');
  await page.keyboard.up('Control');
  await page.waitForFunction(original => (window as any).__viewportTestText() === original, {}, text);
  await page.click('.changes-review-trigger');
  assert.ok(await page.$('.changes-review-panel .snapshot-entries'));
  await page.waitForSelector('.comparison-versions:not([hidden])');
  const comparisonGroups = zh ? ['与文档版本比较', '与快照比较', '与 Git 提交比较']
    : ['Compare with a document version', 'Compare with a snapshot', 'Compare with a Git commit'];
  assert.deepEqual(await page.$$eval('.comparison-versions .changes-review-section-label', nodes =>
    nodes.map(n => n.textContent)), comparisonGroups);
  const replySnapshots = () => page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'snapshotRequest');
    if (req.action !== 'list') throw new Error('Opening comparison must only fetch snapshot metadata');
    const snapshots = Array.from({ length: 8 }, (_, i) => ({
      kind: i === 0 ? 'recovery' : 'manual', updatedAt: 1797785000000 - i * 5000
    }));
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
      result: { ok: true, value: { snapshots } } } }));
  });
  await replySnapshots();
  await page.waitForSelector('.snapshot-entries');
  assert.equal(await page.$eval('.snapshot-panel', el => el.getAttribute('aria-label')), comparisonGroups[1]);
  assert.equal(await page.$eval('.git-history-panel [role=listbox]', el => el.getAttribute('aria-label')), comparisonGroups[2]);
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'gitHistoryRequest');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'gitHistoryResult', kind: 'page', requestId: req.requestId, more: true,
      entries: ['更新文档目录', '补充示例和使用说明', '修复表格中的链接', '整理快捷键说明', '更新安装步骤'].map((subject, index) =>
        ({ subject, oid: String(index).repeat(40), date: '2026-12-12', author: 'fixture' }))
    } }));
  });
  await page.waitForSelector('.snapshot-entries time');
  await capture('versions');
  assert.equal(await page.$eval('.comparison-versions', panel => panel.getBoundingClientRect().width), historyMenuWidth);
  assert.deepEqual(await page.$$eval('.changes-review-trigger .comparison-prefix, .changes-review-header-separator',
    nodes => nodes.map(node => node.getBoundingClientRect().width ? node.textContent?.trim() : null)),
    zh ? ['对比', null] : ['vs.', null]);
  assert.ok(await page.$eval('.changes-review-trigger', trigger => {
    const prefix = getComputedStyle(trigger.querySelector('.comparison-prefix')!);
    const name = getComputedStyle(trigger.querySelector('.comparison-name')!);
    return parseFloat(prefix.fontSize) < parseFloat(name.fontSize) && prefix.color !== name.color;
  }), 'The comparison prefix is smaller and visually distinct from the version name');
  assert.ok(await page.$$eval('.snapshot-entries .version-snapshot', labels => labels.length === 3 && labels.every(label => {
    const name = label.querySelector('span')!;
    const time = label.querySelector('time')!;
    const titleBox = name.getBoundingClientRect();
    const timeBox = time.getBoundingClientRect();
    return !label.querySelector('small') && name.scrollWidth <= name.clientWidth
      && titleBox.right + 7 <= timeBox.left && timeBox.right <= label.getBoundingClientRect().right + 0.5
      && Math.abs(titleBox.top + titleBox.height / 2 - timeBox.top - timeBox.height / 2) < 1
      && /\d{2}:\d{2}:\d{2}$/.test(time.textContent!);
  })), 'Snapshot names and second-resolution times share a row beside the actions');
  const columns = await page.$eval('.comparison-versions', panel => {
    const left = panel.getBoundingClientRect().left;
    const positions = (selector: string) => Array.from(panel.querySelectorAll(selector),
      node => Math.round(node.getBoundingClientRect().left - left));
    const create = panel.querySelector('[data-action="create-snapshot"]')!;
    const browse = panel.querySelector('.changes-review-browse')!;
    const snapshot = panel.querySelector('.snapshot-entries .changes-review-snapshot-select')!;
    const heading = panel.querySelector('.changes-review-section-label')!;
    const label = document.createRange();
    label.selectNodeContents(create.lastChild!);
    return {
      historyGap: heading.getBoundingClientRect().top - browse.getBoundingClientRect().bottom
        + parseFloat(getComputedStyle(browse).borderBottomWidth),
      divider: getComputedStyle(heading).borderTopWidth,
      documentChoices: Array.from(heading.parentElement!.children, item => item.getAttribute('data-baseline')),
      snapshotGap: snapshot.getBoundingClientRect().top - create.getBoundingClientRect().bottom
        + parseFloat(getComputedStyle(create).borderBottomWidth) + parseFloat(getComputedStyle(snapshot).borderTopWidth),
      icons: positions('.changes-review-option > svg, [data-action="create-snapshot"] svg'),
      actions: [...positions('.changes-review-browse span'),
        Math.round(label.getBoundingClientRect().left - left)],
      headings: Array.from(panel.querySelectorAll('.changes-review-section-label'), heading => {
        const text = document.createRange();
        text.selectNodeContents(heading);
        return Math.round(text.getBoundingClientRect().left - left);
      }),
      heights: Array.from(panel.querySelectorAll('.changes-review-browse, [data-baseline="none"], [data-action="create-snapshot"]'),
        node => node.getBoundingClientRect().height)
    };
  });
  assert.deepEqual(columns.icons, [16, 16]);
  assert.equal(columns.historyGap, 4);
  assert.equal(columns.divider, '1px');
  assert.deepEqual(columns.documentChoices, [null, 'none', 'current-edit', 'recent-save']);
  assert.equal(columns.snapshotGap, columns.historyGap);
  await assertCommandGap('.snapshot-entries .split-button', '.snapshot-panel .preview-dropdown-footer');
  await assertCommandGap('.git-history-panel [role=option]', '.git-history-panel .preview-dropdown-footer');
  assert.deepEqual(columns.actions, [38, 38]);
  assert.deepEqual(columns.headings, [16, 16, 16]);
  assert.deepEqual(columns.heights, [30, 30, 30]);
  assert.deepEqual(await page.$eval('.comparison-versions', versionMetrics),
    [single, single, single, single, single, single, single, double, double, double]);
  assert.equal(await page.$$eval('.snapshot-entries time', rows => rows.length), 3);
  const details = await page.$$eval('.comparison-versions :is(.changes-review-history-hint, .version-snapshot time, .version-history-lines small)',
    rows => rows.map(row => {
      const style = getComputedStyle(row);
      const label = getComputedStyle(row.parentElement!);
      return { color: style.color, weight: style.fontWeight, step: parseFloat(label.fontSize) - parseFloat(style.fontSize) };
    }));
  assert.equal(details.length, 7);
  assert.ok(details.every(d => d.step === 1 && d.weight === '400' && d.color === details[0].color),
    'The history hint, snapshot times and commit details share the same secondary style');
  await page.click('.snapshot-panel .preview-dropdown-footer');
  await assertCommandGap('.snapshot-entries .split-button', '.snapshot-panel + .changes-review-section-label');
  const stamps = await page.$$eval('.snapshot-entries time', rows => rows.map(el => el.textContent));
  assert.equal(new Set(stamps).size, 8, 'Snapshots seconds apart remain distinguishable');
  assert.ok(await page.$eval('.comparison-versions', el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth
    && el.getBoundingClientRect().bottom <= innerHeight), 'Expanded versions share a single bounded scroll area');
  await capture('snapshots');
  await page.click('.snapshot-entries .changes-review-split-action');
  assert.ok(await page.$eval('.snapshot-entries .split-button', row =>
    getComputedStyle(row).backgroundColor !== 'rgba(0, 0, 0, 0)'
    && getComputedStyle(row.querySelector('[aria-checked=false]')!).backgroundColor === 'rgba(0, 0, 0, 0)'),
  'An unselected snapshot also highlights the full row during confirmation');
  await capture('unselected-delete');
  await page.keyboard.press('Escape');
  await page.click('.snapshot-entries .split-button-menu:nth-child(7) .changes-review-snapshot-select');
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'snapshotRequest');
    if (req.action !== 'select' || req.updatedAt !== 1797784970000) throw Error('Expected the seventh snapshot');
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'fixedBaselineChanged', active: true, pinned: true, updatedAt: req.updatedAt
    } }));
    window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'snapshotResult', requestId: req.requestId, result: { ok: true, value: { snapshots: [] } }
    } }));
  });
  await page.click('.changes-review-trigger');
  const snapshotOrder = () => page.$$eval('.snapshot-entries time', times =>
    times.map(t => 1 + (1797785000000 - Date.parse(t.getAttribute('datetime')!)) / 5000));
  assert.deepEqual(await snapshotOrder(), [1, 2, 3, 7]);
  const selectedSnapshot = await page.$('.snapshot-entries [aria-checked=true]');
  assert.ok(selectedSnapshot);
  const gitTop = () => page.$eval('[data-baseline=git-head]', row => row.getBoundingClientRect().top);
  const beforeRefresh = await gitTop();
  await replySnapshots();
  await waitForFrames(page, 2);
  assert.equal(await gitTop(), beforeRefresh, 'Refreshing unchanged snapshots must not move the Git section');
  assert.ok(await selectedSnapshot.evaluate(row => row.isConnected), 'Refreshing keeps the active snapshot row');
  await page.click('.snapshot-panel .preview-dropdown-footer');
  assert.deepEqual(await snapshotOrder(), [1, 2, 3, 4, 5, 6, 7, 8]);
  await page.click('.snapshot-entries .split-button-menu:nth-child(2) .changes-review-snapshot-select');
  assert.equal(await page.evaluate(() => (window as any).__sent.findLast((m: any) => m.action === 'select')?.updatedAt), 1797784995000);
  await page.evaluate(() => {
    const send = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data }));
    const req = (window as any).__sent.findLast((m: any) => m.type === 'snapshotRequest');
    send({ type: 'fixedBaselineChanged', active: true, pinned: true, updatedAt: req.updatedAt });
    send({ type: 'snapshotResult', requestId: req.requestId, result: { ok: true, value: { snapshots: [] } } });
  });
  await page.click('.changes-review-trigger');
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.type === 'snapshotRequest');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
      result: { ok: true, value: { snapshots: [{ kind: 'manual', updatedAt: 1797784995000 }] } } } }));
  });
  await page.waitForSelector('.snapshot-entries [aria-checked=true]', { visible: true });
  await page.mouse.move(10, 170);
  const snapshotColors = () => page.$$eval('.snapshot-entries .split-button > button', buttons =>
    buttons.map(button => getComputedStyle(button).backgroundColor));
  const resting = await snapshotColors();
  assert.notEqual(resting[0], 'rgba(0, 0, 0, 0)');
  assert.equal(resting[1], 'rgba(0, 0, 0, 0)', 'Selection alone leaves delete unpainted');
  const remove = '.snapshot-entries .changes-review-split-action';
  const assertDeleteHint = async () => {
    await page.waitForSelector('.meo-tooltip.is-visible', { visible: true, timeout: 2000 });
    assert.ok(await page.$eval(remove, button => {
      const hint = document.querySelector<HTMLElement>('.meo-tooltip.is-visible')!;
      const anchor = button.getBoundingClientRect();
      const box = hint.getBoundingClientRect();
      return hint.dataset.side === 'top' && Math.abs(anchor.top - box.bottom - 6) < 1
        && box.left < anchor.right && box.right > anchor.left && box.left >= 0 && box.right <= innerWidth
        && hint.querySelector('.meo-tooltip-text')?.textContent === button.getAttribute('data-tooltip');
    }), 'The snapshot hint follows the delete button just above it, inside the viewport');
  };
  await page.hover(remove);
  await assertDeleteHint();
  const hovering = await snapshotColors();
  assert.notEqual(hovering[0], resting[0]);
  assert.notEqual(hovering[1], resting[1]);
  assert.notEqual(hovering[0], hovering[1]);
  await capture('split-hover');
  await page.mouse.move(10, 170);
  assert.deepEqual(await snapshotColors(), resting);
  await capture('split-rest');
  const confirmationBackground = () => page.$eval('.snapshot-entries .split-button', row => [
    getComputedStyle(row).backgroundColor, getComputedStyle(row.querySelector('[aria-checked]')!).backgroundColor
  ]);
  const deletions = () => page.evaluate(() => (window as any).__sent.filter((m: any) => m.type === 'snapshotRequest'
    && m.action === 'delete').map((m: any) => m.updatedAt));
  const originalButton = await page.$eval(remove, el => el.getBoundingClientRect().toJSON());
  const snapshotLayout = () => page.$$eval('.snapshot-entries .changes-review-snapshot-select :is(span, time, svg)',
    nodes => nodes.map(node => node.getBoundingClientRect().toJSON()));
  const beforeConfirm = await snapshotLayout();
  await page.click(remove);
  assert.deepEqual(await deletions(), []);
  assert.equal(await page.$eval(remove, el => el.textContent), zh ? '确认删除' : 'Delete?');
  assert.deepEqual(await snapshotLayout(), beforeConfirm, 'Confirmation overlays the row without shifting any content');
  assert.ok(await page.$eval(remove, (el, original) => {
    const box = el.getBoundingClientRect();
    const time = el.parentElement!.querySelector('time')!;
    const check = el.parentElement!.querySelector('.changes-review-snapshot-select svg')!.getBoundingClientRect();
    const style = getComputedStyle(el);
    return el.getAttribute('data-emphasis') === 'danger' && style.position === 'absolute'
      && style.borderRadius === '6px' && getComputedStyle(el, '::before').content === 'none'
      && box.left < original.left && box.right < original.right && box.top > original.top && box.bottom < original.bottom
      && box.left <= check.left && document.elementFromPoint(check.left + 5, check.top + 5) === el
      && box.height >= 24 && time.getBoundingClientRect().right < box.left && el.scrollWidth <= el.clientWidth;
  }, originalButton), 'Rounded confirmation floats inside the row without covering the timestamp');
  assert.notEqual((await snapshotColors())[1], hovering[1]);
  assert.deepEqual(await confirmationBackground(), [resting[0], resting[1]],
    'The selected background covers the full row behind the floating button');
  const warningText = await page.$eval(remove, el => getComputedStyle(el).color);
  await assertDeleteHint();
  await capture('snapshot-delete');
  await page.mouse.move(10, 170);
  assert.equal(await page.$eval(remove, el => getComputedStyle(el).color), warningText,
    'Hover must preserve the confirmation foreground');
  const armedColor = (await snapshotColors())[1];
  assert.notEqual(armedColor, resting[1]);
  await page.hover('.snapshot-entries .changes-review-snapshot-select');
  assert.equal((await snapshotColors())[1], armedColor, 'The adjacent choice must not override the warning color');
  assert.deepEqual(await confirmationBackground(), [resting[0], resting[1]], 'Hover keeps the row background continuous');
  await page.keyboard.press('Escape');
  assert.ok(await page.$(remove + ':focus svg'), 'Escape cancels inline and leaves the menu open');
  await page.keyboard.press('Enter');
  assert.ok(await page.$(remove + '[data-emphasis="danger"]'));
  await page.keyboard.press('ArrowUp');
  assert.ok(await page.$(remove + ' svg'), 'Moving focus cancels the pending deletion');
  if (!large && zh) {
    await page.setViewport({ width: 420, height: 550 });
    await waitForFrames(page);
    await page.click(remove);
    await assertDeleteHint();
    await capture('snapshot-delete-narrow');
    await page.waitForSelector(remove + ' svg', { visible: true, timeout: 5000 });
  }
  assert.deepEqual(await deletions(), []);
  await page.click(remove);
  await page.click(remove);
  assert.deepEqual(await deletions(), [1797784995000]);
  await page.evaluate(() => {
    const req = (window as any).__sent.findLast((m: any) => m.action === 'delete');
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
      result: { ok: true, value: { snapshots: [] } } } }));
  });
  await page.waitForSelector('.snapshot-entries:empty');
  assert.equal(await page.$eval('.snapshot-entries', list => getComputedStyle(list).marginTop), '0px');
  await page.keyboard.press('Escape');
  await page.setViewport({ width: 640, height: 550 });
  await page.click('.changes-review-trigger');
  await page.waitForSelector('.snapshot-panel', { visible: true });
  const originalState = await page.evaluateHandle(() => (window as any).__viewportTestView().state.doc);
  const dirty = await page.$eval('#app [data-action="save"]', el => el.classList.contains('has-unsaved-changes'));
  await page.click('.snapshot-panel [data-action="create-snapshot"]');
  assert.ok(await page.evaluate((original, expected, wasDirty) => {
    const sent = (window as any).__sent;
    const request = sent.findLast((m: any) => m.type === 'snapshotRequest');
    return request.action === 'create' && request.text === expected && (window as any).__viewportTestView().state.doc === original
      && document.querySelector('#app [data-action="save"]')!.classList.contains('has-unsaved-changes') === wasDirty
      && !sent.some((m: any) => m.type === 'saveDocumentRevision');
  }, originalState, text, dirty), 'Capture the unsaved draft without editing it or saving the document');
  await originalState.dispose();
  await page.evaluate(() => {
    (window as any).__viewportTestView().focus();
  });
  await page.keyboard.down('Control');
  await page.keyboard.press('y');
  await page.keyboard.up('Control');
  assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), 'Recovered content', 'Capture must preserve redo');
  assert.deepEqual(pageErrors, []);
}

function assertComparisonProjection() {
  const project = (before: string, after: string) => versionComparison(
    after === '' ? compareToEmptyVersion(before, before.split('\n').length) : compareDocuments(before, after),
    before.split('\n').length, after.split('\n').length);
  const changed = project('start\na\nb\nc\nend', 'start\nx\ny\nend');
  assert.deepEqual([changed.added, changed.removed], [2, 3]);
  assert.deepEqual(changed.stops, [{ left: 2, right: 2 }]);
  assert.equal(changed.toLeft[4], 5);
  assert.equal(changed.toRight[5], 4);
  const gaps = project('a\nb\nc\nd', 'b\nc\ne');
  assert.deepEqual(gaps.stops, [{ left: 1, right: 1 }, { left: 4, right: 3 }]);
  assert.equal(gaps.toLeft[1], 2);
  assert.equal(gaps.toRight[3], 2);
  const deletion = project('start\na\nb\nc\nend', 'start\nend');
  const insertion = project('start\nend', 'start\na\nb\nc\nend');
  for (const map of [deletion.toRight, insertion.toLeft]) {
    for (const line of [2, 3, 4]) for (const fraction of [0, 0.25, 0.75, 1]) {
      assert.deepEqual(comparisonScrollPosition(map, line, fraction), { line: 2, fraction: 0 },
        'Scrolling across unmatched rows must not repeat the opposite row');
    }
  }
  assert.deepEqual(comparisonScrollPosition(changed.toRight, 3, 0.5), { line: 3, fraction: 0 });
  assert.deepEqual(comparisonScrollPosition(changed.toLeft, 3, 0), { line: 3, fraction: 0.5 });
  for (const comparison of [changed, gaps, insertion, deletion, project('a\nb\n', 'a\nb'), project('a\nb', 'a\nb\n')]) {
    for (const map of [comparison.toLeft, comparison.toRight]) {
      let previous = 1;
      for (let line = 1; line < map.length - 1; line++) {
        for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
          const hit = comparisonScrollPosition(map, line, fraction);
          const position = hit.line + hit.fraction;
          assert.ok(position >= previous, 'Comparison scrolling must never reverse');
          if (!fraction) assert.equal(position, previous, 'No jump at the next logical line');
          previous = position;
        }
      }
    }
  }
  assert.equal(project('first\nlast', 'first').removed, 1);
  assert.equal(project('', 'line').added, 1);
  assert.equal(project('line', '').removed, 1);
  for (const text of ['', 'x', 'x\n', '\n', 'x\ny\n', 'x\n\ny']) {
    const forward = project('', text);
    const reversed = project(text, '');
    assert.deepEqual([forward.added, forward.removed], [reversed.removed, reversed.added]);
    assert.deepEqual(forward.right, reversed.left);
    assert.equal(reversed.stops.length, text ? 1 : 0);
  }
  assert.equal(project('same', 'same').stops.length, 0);
}

async function withBrowser(run: (browser: Browser) => Promise<void>) {
  const browser = await launchTestBrowser();
  try {
    await run(browser);
  } catch (error) {
    return closeTestBrowser(browser, error);
  }
  await closeTestBrowser(browser);
}

async function main(): Promise<void> {
  assertComparisonProjection();
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-webview-viewport-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  await withBrowser(async browser => {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 520, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><body class="vscode-dark"><div id="app" class="editor-root">
      <div class="mode-toolbar meo-preload-toolbar" role="presentation" aria-hidden="true"></div>
      <div class="editor-wrapper meo-preload-editor-shell" role="presentation" aria-hidden="true">
        <div class="editor-host"></div>
      </div>
    </div></body>`);
    await page.addStyleTag({
      content: ':root{--vscode-editor-background:#24292e;--vscode-editor-foreground:#e6edf3;--vscode-sideBar-background:#1f2428;--vscode-panel-border:#474b50;--vscode-toolbar-hoverBackground:#343b43}html,body,#app{height:100%;margin:0}#app{display:flex;flex-direction:column}'
    });
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addScriptTag({ content: `
      window.__hostMessages = [];
      window.acquireVsCodeApi = () => ({
        postMessage(message) { window.__hostMessages.push(message); },
        getState() { return window.__webviewState; },
        setState(state) { window.__webviewState = state; }
      });
    ` });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });

    await assertPendingPresentation(page);

    const precedingText = `<a href="./markdown-render-test.md#html-jump-target" title="打开当前文件并跳转">相对文件锚点</a>`;
    const currentText = `first\n${precedingText}\nnew value ${'long-source-path/'.repeat(20)}\nlast`;
    const baselineText = `first\n${precedingText}\nold value ${'old-source-path/'.repeat(20)}\nlast`;
    await page.evaluate((text) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'init', documentId: 'file:///changes.md', text, version: 1,
        savedRevision: { version: 1, text }, diagnostics: [], mode: 'source',
        uiLanguage: 'zh-CN', sourceLineNumbers: 'on', previewAppearance: 'dark',
        previewFontFamily: '', previewSourceColoring: true, editorAppearance: 'dark',
        editorFontSizeMode: 'auto', editorFontSize: 14,
        gitChangesGutter: true, gitDiffLineHighlights: false, gitDiffDetailsVisible: false,
        diffBaselineMode: 'current-edit', fixedBaselinePinned: false, fixedBaselineActive: false,
        contentMaxWidthEnabled: false, findOptions: { wholeWord: false, caseSensitive: false },
        outlinePosition: 'right', outlineVisible: false, outlineWidth: 260, vscodeTheme: null
      }}));
    }, currentText);
    await page.waitForSelector('.editor-host > .cm-editor');

    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: {
          available: true, tracked: true, mode: 'current-edit', generation: 1, baseText
        }
      }}));
    }, baselineText);
    await waitForFrames(page);
    await assertCountsMatchMarkers(page, 'Current disk baseline');
    await assertConcurrentHistory(page);

    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'diffBaselineModeChanged', mode: 'recent-save'
      }}));
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: {
          available: true, tracked: true, mode: 'recent-save', generation: 2, baseText
        }
      }}));
    }, baselineText);
    await waitForFrames(page);
    await assertCountsMatchMarkers(page, 'Before Agent edits baseline');

    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'diffBaselineModeChanged', mode: 'git-head'
      }}));
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: {
          available: true, tracked: true, mode: 'git-head', generation: 3,
          headOid: 'abc123', baseText
        }
      }}));
    }, baselineText);
    await waitForFrames(page);
    await assertCountsMatchMarkers(page, 'Git HEAD baseline');

    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'fixedBaselineChanged', pinned: true, active: true, updatedAt: 1_000
      }}));
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: {
          available: true, tracked: true, mode: 'fixed', generation: 4, baseText
        }
      }}));
    }, baselineText);
    await waitForFrames(page);
    await assertCountsMatchMarkers(page, 'Manual snapshot baseline');

    await page.waitForFunction(() => !document.querySelector('.mode-toolbar')?.classList.contains('meo-preload-toolbar'));
    await page.click('.changes-review-trigger');
    const hoverHintCount = await page.evaluate(() => document.querySelectorAll(
      '.changes-review-option-info, .changes-review-option-tooltip, .changes-review-control [title]'
    ).length);
    if (hoverHintCount !== 0) throw new Error(`Changes menu still has hover hints: ${hoverHintCount}`);
    assert.ok(await page.$eval('.changes-review-panel', panel => {
      const entry = panel.querySelector('[data-action="view-history"]')!;
      const style = getComputedStyle(entry);
      return !panel.querySelector('.changes-review-header')!.getClientRects().length
        && style.backgroundClip === 'padding-box'
        && entry.getBoundingClientRect().top + parseFloat(style.borderTopWidth) === panel.getBoundingClientRect().top + 4;
    }), 'Wide menus start with View Version History and no empty summary space');
    await page.setViewport({ width: 680, height: 520, deviceScaleFactor: 1 });
    await waitForFrames(page);
    const changesMenuGeometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.changes-review-panel')!;
      const header = panel.querySelector<HTMLElement>('.changes-review-header')!;
      const browse = panel.querySelector<HTMLElement>('[data-action="view-history"]')!;
      const row = browse.getBoundingClientRect();
      const bounds = panel.getBoundingClientRect();
      const heading = header.getBoundingClientRect();
      const separator = getComputedStyle(header, '::after');
      const off = panel.querySelector<HTMLElement>('[data-baseline="none"]')!.getBoundingClientRect();
      return {
        firstCommand: panel.querySelector('button') === browse,
        noToggle: !panel.querySelector('[role=menuitemcheckbox]'),
        inset: row.top - heading.bottom + parseFloat(getComputedStyle(browse).borderTopWidth),
        height: separator.height,
        ordered: row.bottom <= off.top && off.bottom <= bounds.bottom,
        fullWidth: row.width === panel.clientWidth && heading.width === panel.clientWidth,
        centered: Math.abs((heading.top + heading.bottom - 1) / 2
          - [...header.children].reduce((total, child) => {
            const rect = child.getBoundingClientRect();
            return total + (rect.top + rect.bottom) / 2;
          }, 0) / header.children.length) < 1,
        selectable: getComputedStyle(browse).userSelect,
        font: getComputedStyle(header).fontSize === getComputedStyle(browse).fontSize,
        bounded: bounds.left >= 8 && bounds.right <= innerWidth - 8 && panel.scrollWidth <= panel.clientWidth
      };
    });
    assert.deepEqual(changesMenuGeometry, { firstCommand: true, noToggle: true, inset: 4, height: '1px',
      ordered: true, fullWidth: true, centered: true, selectable: 'none', font: true, bounded: true });
    await page.setViewport({ width: 900, height: 520, deviceScaleFactor: 1 });
    await waitForFrames(page);
    await page.click('.changes-review-trigger');
    await page.click('.more-tools-wrapper > button');
    const settingsMenuGeometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('.more-tools-panel')!;
      const separator = panel.querySelector<HTMLElement>('.more-tools-separator')!;
      const panelRect = panel.getBoundingClientRect();
      const separatorRect = separator.getBoundingClientRect();
      const separatorStyle = getComputedStyle(separator);
      if (separatorStyle.backgroundColor === 'rgba(0, 0, 0, 0)' || separatorRect.height !== 1) {
        throw new Error('Settings section divider must be visible');
      }
      return {
        leftInset: separatorRect.left - panelRect.left,
        rightInset: panelRect.right - separatorRect.right
      };
    });
    // Both dividers reach the content edges. Only the settings panel has a frame.
    assert.deepEqual(settingsMenuGeometry, { leftInset: 1, rightInset: 1 });
    await page.waitForSelector('.more-tools-panel:not([hidden]) [data-toggle="before-content"]');
    await page.click('[data-toggle="before-content"]');
    await waitForFrames(page, 4);
    await page.click('.changes-review-trigger');
    await page.click('[data-baseline="none"]');
    await page.click('.changes-review-trigger');
    await waitForFrames(page, 4);
    const assertComparisonOff = async () => {
      const projection = await page.evaluate(() => ({
        counts: document.querySelector('.changes-review-trigger .changes-review-counts')?.textContent,
        rows: document.querySelectorAll('.meo-git-diff-original-line, .meo-diff-changed-line, .meo-diff-added-line').length,
        toggleChecked: document.querySelector('[data-toggle="before-content"]')?.getAttribute('aria-checked'),
        toggleDisabled: document.querySelector<HTMLButtonElement>('[data-toggle="before-content"]')?.disabled,
        selected: document.querySelector('[data-baseline="none"]')?.getAttribute('aria-checked')
      }));
      if (projection.counts !== '不比较' || projection.rows || projection.toggleChecked !== 'true'
        || !projection.toggleDisabled || projection.selected !== 'true') {
        throw new Error(`Comparison off did not clear the projection while retaining preferences: ${JSON.stringify(projection)}`);
      }
    };
    await assertComparisonOff();
    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: { available: true, tracked: true, mode: 'fixed', generation: 5, baseText }
      }}));
    }, baselineText);
    await waitForFrames(page, 4);
    await assertComparisonOff();
    const showSnapshot = () => page.evaluate(() => {
      const req = (window as any).__hostMessages.findLast((m: any) => m.type === 'snapshotRequest' && m.action === 'list');
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
        result: { ok: true, value: { snapshots: [{ kind: 'manual', updatedAt: 1000 }] } } } }));
    });
    await showSnapshot();
    await page.click('.snapshot-entries .changes-review-snapshot-select');
    await page.evaluate(() => {
      const req = (window as any).__hostMessages.findLast((m: any) => m.type === 'snapshotRequest');
      if (req.action !== 'select' || req.updatedAt !== 1000) throw Error('Expected the selected snapshot');
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'snapshotResult', requestId: req.requestId,
        result: { ok: true, value: { snapshots: [] } } } }));
    });
    await page.evaluate((baseText) => {
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'gitBaselineChanged', version: 1,
        payload: { available: true, tracked: true, mode: 'fixed', generation: 6, baseText }
      }}));
    }, baselineText);
    await waitForFrames(page, 4);
    await assertCountsMatchMarkers(page, 'Reenabled snapshot baseline');
    if (await page.$eval('[data-toggle="before-content"]', (button) => (button as HTMLButtonElement).disabled)) {
      throw new Error('Original-content preference did not reactivate with comparison');
    }
    await page.click('.changes-review-trigger');
    await page.setViewport({ width: 1400, height: 520, deviceScaleFactor: 1 });
    await waitForFrames(page, 12);
    await page.click('.more-tools-wrapper > button');
    // Assert each transition, including number-only changes that rewrap the
    // preceding line without resizing the full-width scroll container.
    for (const action of ['contentMaxWidth', 'sourceLineNumbers', 'sourceLineNumbers', 'contentMaxWidth',
      'sourceLineNumbers', 'contentMaxWidth', 'sourceLineNumbers', 'contentMaxWidth', 'contentMaxWidth']) {
      await page.click(`[data-action="${action}"]`);
      await waitForFrames(page, 8);
      const layout = await page.evaluate(() => (['original', 'current'] as const).map((kind) => {
        const row = document.querySelector<HTMLElement>(`.meo-git-diff-${kind}-line`)!.getBoundingClientRect();
        const gutter = document.querySelector<HTMLElement>(`.meo-git-diff-sign-gutter-cell.is-${kind}`)!.getBoundingClientRect();
        return { kind, top: row.top - gutter.top, height: row.height - gutter.height };
      }));
      if (layout.some((row) => Math.abs(row.top) > 1 || Math.abs(row.height) > 1)) {
        throw new Error(`Settings ${action} toggle left stale diff gutter heights: ${JSON.stringify(layout)}`);
      }
    }

    await page.click('.editor-appearance-button[data-editor-appearance="auto"]');
    await page.click('.more-tools-wrapper > button');
    for (const appearance of ['dark', 'light'] as const) {
      await page.evaluate(appearance => {
        document.body.className = `vscode-${appearance}`;
        document.documentElement.style.setProperty('--vscode-editor-background', appearance === 'dark' ? '#24292e' : '#ffffff');
        document.documentElement.style.setProperty('--vscode-editor-foreground', appearance === 'dark' ? '#e6edf3' : '#202020');
        window.dispatchEvent(new MessageEvent('message', { data: {
          type: 'vscodeCodeThemeChanged', appearance, vscodeTheme: { name: 'fixture', type: appearance, colors: {}, tokenColors: [] }
        }}));
      }, appearance);
      await waitForFrames(page);
      assert.equal(await page.$eval('html', element => (element as HTMLElement).dataset.editorAppearance), appearance);
      await page.click('.changes-review-trigger');
      if (process.env.MEO_TEST_SCREENSHOTS) {
        fs.mkdirSync(process.env.MEO_TEST_SCREENSHOTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.MEO_TEST_SCREENSHOTS, `comparison-${appearance}.png`) });
      }
      const readCounts = () => page.evaluate(() => {
        const role = (name: string) => {
          const probe = document.createElement('span'); probe.style.color = `var(--meo-ui-${name})`; document.body.append(probe);
          const color = getComputedStyle(probe).color; probe.remove(); return color;
        };
        return {
          backgrounds: ['surface', 'surface-raised', 'surface-hover'].map(role),
          rows: [...document.querySelectorAll('.changes-review-count')].map(element => {
            const name = element.classList.contains('is-added') ? 'success' : 'danger';
            return { color: getComputedStyle(element).color, expected: role(`${name}-emphasis`), original: role(name) };
          })
        };
      });
      const idle = await readCounts();
      assert.equal(idle.rows.length, 4, `${appearance}: trigger and menu both show additions/deletions`);
      const channels = (color: string) => color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(channel => color.startsWith('color(srgb') ? channel * 255 : channel);
      const saturation = (color: string) => {
        const rgb = channels(color); return (Math.max(...rgb) - Math.min(...rgb)) / Math.max(...rgb);
      };
      const luminance = (color: string) => channels(color).map(channel => {
        const c = channel / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index]!, 0);
      const contrast = (color: string, background: string) => {
        const a = luminance(color), b = luminance(background);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      };
      for (const row of idle.rows) {
        assert.equal(row.color, row.expected, `${appearance}: counts use the stronger semantic color`);
        assert.ok(saturation(row.color) >= saturation(row.original), `${appearance}: counts retain the vivid semantic saturation (${JSON.stringify(row)})`);
        for (const background of idle.backgrounds) {
          const a = luminance(row.color), b = luminance(background);
          assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, `${appearance}: counts remain readable on ${background}`);
        }
      }
      await page.hover('.changes-review-trigger');
      assert.deepEqual(await readCounts(), idle, `${appearance}: trigger hover preserves count colors`);
      await page.setViewport({ width: 680, height: 520, deviceScaleFactor: 1 });
      await page.hover('.changes-review-header');
      assert.deepEqual(await readCounts(), idle, `${appearance}: menu hover preserves count colors`);
      await page.setViewport({ width: 1400, height: 520, deviceScaleFactor: 1 });
      await waitForFrames(page);
      const readMenuState = (selector: string) => page.$eval(selector, element => {
        const style = getComputedStyle(element);
        return {
          color: style.color, background: style.backgroundColor, radius: style.borderRadius,
          outline: style.outline, outlineOffset: style.outlineOffset, height: style.height
        };
      });
      await page.click('.more-tools-wrapper > button');
      assert.equal((await readMenuState('[data-toggle="before-content"]')).background, 'rgba(0, 0, 0, 0)', appearance + ': switch has no persistent background');
      await page.hover('[data-toggle="before-content"]');
      const toggleHover = await readMenuState('[data-toggle="before-content"]');
      const hoverStates = [];
      await page.setViewport({ width: 680, height: 520, deviceScaleFactor: 1 });
      await page.click('.changes-review-trigger');
      await showSnapshot();
      await page.waitForSelector('.snapshot-entries [aria-checked=true]');
      await page.mouse.move(10, 170);
      const selectedState = await readMenuState('.snapshot-entries [aria-checked=true]');
      for (const selector of ['[data-baseline="recent-save"]', '[data-baseline="git-head"]',
        '.changes-review-snapshot-select', '.changes-review-split-action']) {
        await page.hover(selector);
        const radio = await page.$eval(selector, element =>
          element.getAttribute('role') === 'menuitemradio' ? element.getAttribute('aria-checked') : null);
        hoverStates.push({ selector, state: await readMenuState(selector), radio });
      }
      await page.setViewport({ width: 1400, height: 520, deviceScaleFactor: 1 });
      await waitForFrames(page);
      await page.click('.changes-review-trigger');
      await page.click('.more-tools-wrapper > button');
      await page.hover('.more-tools-panel .more-tools-separator');
      const switches = await page.$$eval('.more-tools-option[role="menuitemcheckbox"]', elements => elements.map(element => getComputedStyle(element).backgroundColor));
      assert.ok(switches.length > 0 && switches.every(color => color === 'rgba(0, 0, 0, 0)'), `${appearance}: Settings switches have no persistent row backgrounds`);
      await page.hover('.more-tools-option[data-action="sourceLineNumbers"]');
      const enabledSwitchHover = await readMenuState('.more-tools-option[data-action="sourceLineNumbers"]');
      await page.hover('.more-tools-option[data-action="latexDelimiters"]');
      const settingsHover = await readMenuState('.more-tools-option[data-action="latexDelimiters"]');
      assert.deepEqual(enabledSwitchHover, settingsHover, `${appearance}: on/off switches share the same hover style`);
      assert.notEqual(selectedState.background, settingsHover.background, `${appearance}: radio selection and hover states are distinct`);
      assert.ok(contrast(selectedState.background, idle.backgrounds[1]!) > contrast(settingsHover.background, idle.backgrounds[1]!), `${appearance}: selected radio background is stronger than hover`);
      assert.deepEqual(toggleHover, settingsHover, appearance + ': both menus share switch hover');
      for (const { selector, state } of hoverStates) {
        if (selector.startsWith('.changes-review-')) {
          assert.ok(contrast(state.background, idle.backgrounds[1]!) > contrast(settingsHover.background, idle.backgrounds[1]!),
            appearance + ': hovered split half needs stronger contrast than standard hover for ' + selector);
          assert.equal(state.background, hoverStates[2]!.state.background);
          assert.equal(state.height, '30px');
        } else {
          assert.equal(state.background, settingsHover.background);
          assert.equal(state.color, settingsHover.color);
          assert.equal(state.radius, '6px / 7px', 'The 1px vertical hit border leaves a 6px fill radius');
        }
      }
      const headings = await page.$$eval('.comparison-versions .changes-review-section-label, .changes-review-panel .changes-review-section-label',
        elements => elements.map(element => getComputedStyle(element).color));
      assert.equal(headings.length, 3, 'Only the three version groups need headings');
      assert.equal(await page.$$eval('.more-tools-panel [role=separator]', items => items.length), 2,
        'Settings groups use two separators without repeated headings');
      assert.equal(new Set(headings).size, 1, 'All comparison headings use the same weaker color');
      for (const color of headings) {
        assert.ok(contrast(color, idle.backgrounds[1]!) < contrast(settingsHover.color, idle.backgrounds[1]!), `${appearance}: group headings are weaker than ordinary options`);
        const background = channels(idle.backgrounds[1]!);
        const distance = (value: string) => channels(value).reduce((sum, channel, index) => sum + Math.abs(channel - background[index]!), 0);
        assert.ok(distance(color) / distance(settingsHover.color) <= 0.65, `${appearance}: group headings are another step weaker`);
        assert.ok(contrast(color, idle.backgrounds[1]!) >= 4.5, `${appearance}: group headings remain readable`);
      }
      await page.click('.more-tools-wrapper > button');
    }
  });
  // Isolate the preview frames and delayed workers of each mode in a fresh browser.
  for (const mode of ['preview', 'source', 'live'] as const) {
    await withBrowser(async browser => {
      for (const large of [false, true]) await assertDocumentPresentation(browser, mode, large);
    });
  }
  console.log('changes review consistency checks passed');
}

await main().finally(() => fs.rmSync(tempDir, { recursive: true, force: true }));
