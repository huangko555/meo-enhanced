import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import exportRuntime from '../src/export/runtime';
import { closeTestBrowser, launchTestBrowser } from './browser-test-helpers';

const build = await Bun.build({
  entrypoints: ['scripts/test-search-mode-continuity-entry.ts'],
  target: 'browser', format: 'iife'
});
if (!build.success) throw new Error(build.logs.map(String).join('\n'));
const browser = await launchTestBrowser(undefined, undefined, true);
let primaryError: unknown;
try {
  const page = await browser.newPage();
  const waitForMatchCount = (count: number) => page.waitForFunction(count => {
    const status = document.querySelector('.find-status')?.textContent ?? '';
    const current = /^(\d+)\/(\d+)$/.exec(status);
    return status === `${count} matches` || !!current && Number(current[2]) === count
      && Number(current[1]) >= 1 && Number(current[1]) <= count;
  }, {}, count);
  await page.setViewport({ width: 1100, height: 650 });
  const openDocument = async (page: import('puppeteer-core').Page, text: string, mode: 'source' | 'live') => {
    await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><div id="app"></div>');
    await page.addStyleTag({ path: 'webview/src/styles.css' });
    await page.exposeFunction('__renderSearchPreview', async (message: any) => {
      if (message.type !== 'requestPreviewRender') return null;
      return { type: 'previewRenderResult', requestId: message.requestId, result: { ok: true,
        value: exportRuntime.renderPreviewDocument({ markdownText: message.text,
          sourceDocumentPath: 'C:/search-continuity.md', uiLanguage: message.uiLanguage,
          styleEnvironment: message.environment }) } };
    });
    await page.addScriptTag({ content: `window.acquireVsCodeApi=()=>({getState(){},setState(){},postMessage(message){window.__renderSearchPreview(message).then(response=>{if(response)window.dispatchEvent(new MessageEvent('message',{data:response}));});}});` });
    await page.addScriptTag({ content: await build.outputs[0]!.text() });
    await page.evaluate((text, mode) => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'init', documentId: 'file:///search-continuity.md', text, version: 1,
      savedRevision: { version: 1, text }, diagnostics: [], mode, uiLanguage: 'en',
      sourceLineNumbers: 'on', previewAppearance: 'dark', previewFontFamily: '', previewSourceColoring: true,
      editorAppearance: 'dark', gitChangesGutter: false, gitDiffLineHighlights: false, gitDiffDetailsVisible: false,
      diffBaselineMode: 'current-edit', fixedBaselinePinned: false, fixedBaselineActive: false,
      contentMaxWidthEnabled: false, findOptions: { wholeWord: false, caseSensitive: false },
      outlinePosition: 'right', outlineVisible: false, outlineWidth: 260,
      restoreReadingPositionOnOpen: false, vscodeTheme: null
    } })), text, mode);
    await page.waitForSelector('.editor-host > .cm-editor');
    await page.waitForFunction(() => !document.querySelector('.editor-wrapper')?.classList.contains('meo-preload-editor-shell'));
  };
  const text = Array.from({ length: 90 }, (_, index) => [
    `## Section ${index}`, '',
    index % 15 === 0 ? `needle target ${index}` : 'Ordinary paragraph with several words.', '',
    index === 35 ? '| A | B |\n| --- | --- |\n| long table | ' + 'wrapped text '.repeat(140) + ' |\n' : ''
  ].join('\n')).join('\n') + '\n[Source-only match](needle://target)\n';
  await openDocument(page, text, 'live');
  await page.click('[data-action="find"]');
  await page.waitForSelector('.find-panel.is-visible');
  await page.evaluate(() => {
    const inputs = document.querySelectorAll<HTMLInputElement>('.find-input');
    inputs[0]!.value = 'needle';
    inputs[0]!.dispatchEvent(new Event('input', { bubbles: true }));
    inputs[1]!.value = 'replacement';
    for (const option of document.querySelectorAll<HTMLButtonElement>('.find-option-button:not(.find-regex)')) option.click();
  });
  // Navigate to a middle hit before switching. No mode switch may perform another find.
  await page.focus('.find-input');
  for (let index = 0; index < 3; index += 1) await page.keyboard.press('Enter');
  const durations: number[] = [];
  const fieldWidth = await page.$eval('.find-input', input => input.getBoundingClientRect().width);
  for (const mode of ['source', 'preview', 'live', 'preview', 'source', 'live']) {
    const firstFrame = await page.evaluate(async mode => {
      const start = performance.now();
      document.querySelector<HTMLButtonElement>(`button[data-mode="${mode}"]`)!.click();
      return new Promise<{ visible: boolean; query: string; elapsed: number }>(resolve => requestAnimationFrame(() => {
        resolve({ visible: document.querySelector('.find-panel')!.classList.contains('is-visible'),
          query: document.querySelector<HTMLInputElement>('.find-input')!.value, elapsed: performance.now() - start });
      }));
    }, mode);
    assert.equal(firstFrame.visible, true, `${mode}: switching must keep Find open on its first frame`);
    assert.equal(firstFrame.query, 'needle', `${mode}: switching must retain the query`);
    await page.waitForFunction(mode => {
      const editor = document.querySelector<HTMLElement>('.editor-host');
      const preview = document.querySelector<HTMLElement>('.preview-host');
      return document.querySelector<HTMLElement>('#app')?.dataset.mode === mode
        && (mode === 'preview' ? !preview?.hidden && Boolean(document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('.meo-preview-search-match'))
          : !editor?.hidden && !editor?.inert && Boolean(editor?.querySelector(`.meo-mode-${mode}`)));
    }, {}, mode);
    await waitForMatchCount(mode === 'preview' ? 6 : 7);
    const state = await page.evaluate(mode => {
      const inputs = document.querySelectorAll<HTMLInputElement>('.find-input');
      const fields = Array.from(inputs, input => input.getBoundingClientRect());
      return { widths: fields.map(field => field.width), aligned: fields[0]!.left === fields[1]!.left,
        replacement: inputs[1]!.value, replaceDisabled: inputs[1]!.disabled,
        enabledOptions: document.querySelectorAll('.find-option-button.is-active').length,
        status: document.querySelector('.find-status')!.textContent };
    }, mode);
    assert.equal(state.replacement, 'replacement');
    assert.deepEqual(state.widths, [fieldWidth, fieldWidth], `${mode}: both fields keep their width`);
    assert.ok(state.aligned, `${mode}: both fields keep their left edge`);
    assert.equal(state.replaceDisabled, mode === 'preview');
    assert.equal(state.enabledOptions, 2);
    durations.push(firstFrame.elapsed);
    if (mode === 'preview') {
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')
        ?.contentDocument?.querySelector('.meo-preview-search-match.is-active')
        ?.closest('[data-source-line]')?.textContent?.includes('target 30'));
      await page.waitForFunction(() => Boolean(document.querySelector<HTMLIFrameElement>('.preview-frame')
        ?.contentDocument?.querySelector('.meo-preview-search-overview-ruler-marker')));
      const geometry = await page.evaluate(() => {
        const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
        const scroll = doc.scrollingElement!;
        const ruler = doc.querySelector<HTMLElement>('.meo-preview-search-overview-ruler')!;
        const marks = Array.from(doc.querySelectorAll<HTMLElement>('.meo-preview-search-match'));
        const markers = Array.from(ruler.children) as HTMLElement[];
        return { count: marks.length, markers: markers.map(marker => Number.parseFloat(marker.style.top)),
          gutter: doc.defaultView!.innerWidth - scroll.clientWidth,
          markerGap: scroll.clientWidth - ruler.getBoundingClientRect().right,
          expected: [...new Set(marks.map(mark => Math.min(ruler.clientHeight - 3,
            Math.max(0, Math.round((mark.getBoundingClientRect().top + scroll.scrollTop) / scroll.scrollHeight * ruler.clientHeight)))))] };
      });
      assert.equal(geometry.count, 6);
      assert.equal(geometry.gutter, 18, 'Preview reserves the document scrollbar hit area');
      assert.ok(geometry.markerGap > 0, 'Preview search markers clear the native scrollbar');
      assert.deepEqual(geometry.markers, geometry.expected, 'Preview markers must follow rendered positions');
    }
  }
  // Preview navigation transfers its current hit without moving the editor selection.
  await page.click('button[data-mode="preview"]');
  await page.waitForFunction(() => Boolean(document.querySelector<HTMLIFrameElement>('.preview-frame')
    ?.contentDocument?.querySelector('.meo-preview-search-match.is-active')));
  await page.focus('.find-input');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')
    ?.contentDocument?.querySelector('.meo-preview-search-match.is-active')
    ?.closest('[data-source-line]')?.textContent?.includes('target 45'));
  const navigationStayedVisible = await page.evaluate(async () => {
    const frame = document.querySelector<HTMLIFrameElement>('.preview-frame')!;
    for (let index = 0; index < 4; index += 1) await new Promise(resolve => requestAnimationFrame(resolve));
    const rect = frame.contentDocument!.querySelector('.meo-preview-search-match.is-active')!.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= frame.contentWindow!.innerHeight;
  });
  assert.equal(navigationStayedVisible, true, 'Late mode restoration must not override explicit search navigation');
  await page.setViewport({ width: 700, height: 500 });
  await page.waitForFunction(() => {
    const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
    const scroll = doc.scrollingElement!;
    const ruler = doc.querySelector<HTMLElement>('.meo-preview-search-overview-ruler')!;
    const expected = [...new Set(Array.from(doc.querySelectorAll<HTMLElement>('.meo-preview-search-match'))
      .map(mark => Math.min(ruler.clientHeight - 3, Math.max(0,
        Math.round((mark.getBoundingClientRect().top + scroll.scrollTop) / scroll.scrollHeight * ruler.clientHeight)))))];
    const actual = Array.from(ruler.children).map(marker => Number.parseFloat((marker as HTMLElement).style.top));
    return expected.length > 0 && JSON.stringify(expected) === JSON.stringify(actual);
  });
  await mkdir('.local/search-view-continuity', { recursive: true });
  await page.screenshot({ path: '.local/search-view-continuity/preview-search.png' });
  await page.click('button[data-mode="source"]');
  await waitForMatchCount(7);
  await page.focus('.find-replace-row .find-input');
  await page.keyboard.press('Enter');
  await page.click('button[data-mode="preview"]');
  await page.waitForFunction(() => {
    const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument;
    return doc?.body.textContent?.includes('replacement target 45');
  });
  assert.equal(await page.evaluate(() => document.querySelector<HTMLIFrameElement>('.preview-frame')
    ?.contentDocument?.body.textContent?.includes('needle target 30')), true,
    'Replace must use the transferred current hit, preserving the former editor hit');

  // A delayed search handoff cannot reopen a dismissed panel after rapid switches.
  await page.evaluate(() => {
    for (const mode of ['preview', 'source', 'live', 'preview']) {
      document.querySelector<HTMLButtonElement>('button[data-mode="' + mode + '"]')!.click();
    }
    document.querySelector<HTMLButtonElement>('.find-close-button')!.click();
  });
  await page.click('button[data-mode="preview"]');
  await page.waitForFunction(() => !document.querySelector<HTMLElement>('.preview-host')?.hidden);
  await page.waitForFunction(() => !document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('.meo-preview-search-match'));
  const selectHeading = () => page.evaluate(() => {
    const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
    const node = doc.querySelector('h2')!.firstChild!;
    doc.getSelection()!.setBaseAndExtent(node, 0, node, 7);
  });
  await page.click('[data-action="find"]');
  await page.waitForFunction(() => !!document.querySelector<HTMLIFrameElement>('.preview-frame')
    ?.contentDocument?.querySelector('.meo-preview-search-match'));
  await selectHeading();
  await page.click('.find-row:first-child .find-clear-button');
  await page.click('.find-close-button');
  await page.click('[data-action="find"]');
  assert.equal(await page.$eval('.find-input', input => (input as HTMLInputElement).value), '',
    'A retained Preview selection must not undo Clear');
  assert.equal(await page.$eval('.find-status', node => node.textContent), '');
  await page.click('.find-close-button');
  await selectHeading();
  await page.click('[data-action="find"]');
  assert.equal(await page.$eval('.find-input', input => (input as HTMLInputElement).value), 'Section',
    'A fresh Preview selection with identical text must still seed Find');
  await page.click('.find-close-button');

  // The first heading cannot scroll any higher. A narrow panel covers the
  // match in all three modes, while a wide panel leaves it visible on the left.
  const query = async (text: string) => {
    await page.$eval('.find-input', (input, text) => {
      (input as HTMLInputElement).value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, text);
    if (text) await waitForMatchCount(1);
  };
  const inset = (mode: string) => page.evaluate(mode => {
    const root = mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.documentElement
      : document.querySelector<HTMLElement>('.editor-host .cm-scroller')!;
    return parseFloat(getComputedStyle(root).paddingTop);
  }, mode);
  const settle = () => page.evaluate(async () => { for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame); });
  const navigate = async (mode: string, text: string) => {
    await query(text);
    const frames = await page.evaluate(async mode => {
      document.querySelector<HTMLButtonElement>('.find-next')!.click();
      const samples: { top: number; covered: boolean }[] = [];
      for (let i = 0; i < 10; i++) {
        await new Promise(requestAnimationFrame);
        const frame = mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame') : null;
        const mark = frame ? frame.contentDocument?.querySelector('.meo-preview-search-match.is-active')
          : document.querySelector('.editor-host .meo-search-match-active');
        if (!mark) continue;
        const r = mark.getBoundingClientRect(), panel = document.querySelector('.find-panel')!.getBoundingClientRect();
        const y = frame?.getBoundingClientRect().top ?? 0, x = frame?.getBoundingClientRect().left ?? 0;
        if (r.height && r.bottom + y > panel.top && r.top + y < innerHeight) {
          samples.push({ top: r.top + y, covered: r.right + x > panel.left && r.left + x < panel.right && r.top + y < panel.bottom });
        }
      }
      return samples;
    }, mode);
    assert.ok(frames.length, mode + ': navigation must expose the match');
    assert.ok(frames.every(sample => !sample.covered), mode + ': hit was painted under the panel ' + JSON.stringify(frames));
  };
  for (const mode of ['preview', 'source', 'live']) {
    await page.setViewport({ width: 380, height: 550 });
    await page.click(`button[data-mode="${mode}"]`);
    await page.waitForFunction(mode => mode === 'preview'
      ? !document.querySelector<HTMLElement>('.preview-host')?.hidden
      : !document.querySelector<HTMLElement>('.editor-host')?.inert && document.querySelector('.cm-editor.meo-mode-' + mode), {}, mode);
    await page.click('[data-action="find"]');
    const initial = await page.$eval('.find-panel', panel => panel.getBoundingClientRect().toJSON());
    await page.$eval('.find-input', input => {
      (input as HTMLInputElement).value = 'Section 0';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await waitForMatchCount(1);
    await page.click('.find-next');
    await page.waitForFunction(mode => {
      const frame = mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame') : null;
      const hit = frame ? frame.contentDocument?.querySelector('.meo-preview-search-match.is-active')
        : document.querySelector('.editor-host .meo-search-match-active');
      if (!hit) return false;
      const rect = hit.getBoundingClientRect(), panel = document.querySelector('.find-panel')!.getBoundingClientRect();
      const top = rect.top + (frame?.getBoundingClientRect().top ?? 0);
      return rect.right > panel.left && top >= panel.bottom && top + rect.height <= innerHeight;
    }, {}, mode);
    assert.deepEqual(await page.$eval('.find-panel', panel => panel.getBoundingClientRect().toJSON()), initial,
      mode + ': navigation must not move the panel');
    const required = await inset(mode);
    assert.ok(required > 0);
    if (mode === 'source') {
      await page.waitForSelector('.meo-mode-source .cm-line .meo-source-token');
      assert.equal(await page.evaluate(() => {
        const mark = document.querySelector<HTMLElement>('.meo-mode-source .meo-search-match-active')!;
        const ink = getComputedStyle(mark).getPropertyValue('--meo-semantic-searchMatchActiveForeground');
        const probe = document.createElement('span');
        probe.style.color = ink;
        return [mark, ...mark.querySelectorAll('*')].every(node => getComputedStyle(node).webkitTextFillColor === probe.style.color);
      }), true, 'Source syntax colors must not override the search foreground');
    }
    await page.setViewport({ width: 1100, height: 550 });
    await settle();
    assert.equal(await inset(mode), 0, mode + ': widening must retire the first-line spacer');
    await page.setViewport({ width: 380, height: 550 });
    await settle();
    assert.equal(await inset(mode), required, mode + ': narrowing restores only the clearance needed');
    await navigate(mode, 'Section 65');
    assert.equal(await inset(mode), 0, mode + ': a distant hit leaves no space above the document');
    await navigate(mode, 'Section 0');
    assert.equal(await inset(mode), required);
    await page.$eval('.find-input', input => {
      (input as HTMLInputElement).value = 'unmatched text';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelector('.find-status')?.textContent === 'No matches');
    assert.equal(await inset(mode), 0, mode + ': an unmatched query must clear the previous inset');
    await navigate(mode, 'Section 0');
    if (mode !== 'preview') {
      for (const [replacement, action] of [['Changed heading', 'Replace current match'], ['Section 0', 'Replace all matches']]) {
        await page.$eval('.find-replace-row .find-input', (input, value) => { (input as HTMLInputElement).value = value; }, replacement);
        await page.click('.find-replace-row [aria-label="' + action + '"]');
        await settle();
        assert.equal(await inset(mode), 0, mode + ': ' + action + ' must retire obsolete clearance');
        await navigate(mode, replacement);
        assert.ok(await inset(mode) > 0);
      }
    }
    await page.click('.find-close-button');
    assert.equal(await page.evaluate(mode => {
      const root = mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.documentElement
        : document.querySelector<HTMLElement>('.editor-host .cm-scroller')!;
      return getComputedStyle(root).paddingTop;
    }, mode), '0px', mode + ': closing Find must remove the temporary inset');
  }
  await page.setViewport({ width: 1100, height: 650 });
  await page.click('[data-action="find"]');
  await page.click('.find-next');
  await page.evaluate(async () => { for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); });
  assert.ok(await page.evaluate(() => {
    const hit = document.querySelector('.editor-host .meo-search-match-active')!.getBoundingClientRect();
    const panel = document.querySelector('.find-panel')!.getBoundingClientRect();
    return hit.right < panel.left && hit.top < panel.bottom;
  }), 'A visible first-line match beside the panel must stay in place');
  await page.click('.find-close-button');
  const largeMatchCount = await page.evaluate(async () => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const doc = frame.contentDocument!;
    const { createPreviewSearchController, previewSearchStyles } = (window as any).PreviewSearchHarness;
    const style = doc.createElement('style');
    style.textContent = previewSearchStyles;
    doc.head.append(style);
    const root = doc.createElement('main');
    root.className = 'meo-export-doc';
    root.dataset.sourceLine = '1';
    root.textContent = 'needle '.repeat(6000);
    doc.body.append(root);
    const controller = createPreviewSearchController({
      getDocument: () => doc, isVisible: () => true, onResultsChanged() {}, focus() {}
    });
    const waitForMatches = async () => {
      const deadline = performance.now() + 10000;
      while (controller.adapter.isSearchPending()) {
        if (performance.now() > deadline) throw new Error('Large Preview search did not finish');
        await new Promise(resolve => setTimeout(resolve, 10));
      }
    };
    try {
      controller.adapter.setSearchQuery('needle');
      controller.surfaceReady();
      await waitForMatches();
      if (controller.adapter.countMatches() !== 6000) throw new Error('Initial large match count is wrong');
      const markerSelector = '.meo-preview-search-overview-ruler-marker';
      const waitForRuler = async (previous?: Element) => {
        const deadline = performance.now() + 5000;
        while (!doc.querySelector(markerSelector) || previous?.isConnected) {
          if (performance.now() > deadline) throw new Error('Preview ruler did not settle');
          await new Promise(requestAnimationFrame);
        }
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
      };
      await waitForRuler();
      const originalMarker = doc.querySelector(markerSelector)!;
      const last = controller.adapter.findPrevious('needle', {});
      await new Promise(resolve => setTimeout(resolve, 100));
      if (last.current !== 6000 || !originalMarker.isConnected || doc.querySelectorAll(markerSelector + '.is-active').length !== 1) {
        throw new Error('Navigation must activate one existing marker without rebuilding all positions');
      }
      if (controller.adapter.findNext('needle', {}).current !== 1 || !originalMarker.classList.contains('is-active')) {
        throw new Error('The preview ruler must wrap synchronously to the first bucket');
      }
      controller.refreshLayout();
      await waitForRuler(originalMarker);
      if (doc.querySelectorAll(markerSelector + '.is-active').length !== 1) throw new Error('Layout lost the current hit');
      controller.adapter.setSearchQuery('other');
      await new Promise(resolve => setTimeout(resolve, 0));
      // Interrupt cleanup between its batches, then resume with a new query.
      controller.surfaceHidden();
      controller.adapter.setSearchQuery('needle');
      controller.surfaceReady();
      await waitForMatches();
      const count = doc.querySelectorAll('.meo-preview-search-match').length;
      if (doc.querySelector('.meo-preview-search-match .meo-preview-search-match')) throw new Error('Nested stale highlights survived cancellation');
      if (count !== 6000 || controller.adapter.countMatches() !== 6000) throw new Error('Cancelled matching left stale or missing marks: ' + count);
      controller.adapter.setSearchQuery('');
      if (doc.querySelector('.meo-preview-search-match')) throw new Error('Clear left large-search marks');
      root.textContent = 'İ Cat and cat end';
      controller.adapter.setSearchQuery('cat');
      controller.surfaceReady();
      await waitForMatches();
      const folded = [...doc.querySelectorAll('.meo-preview-search-match')].map(match => match.textContent);
      if (folded.join('|') !== 'Cat|cat') throw new Error('Case folding moved Preview matches: ' + JSON.stringify(folded));
      return count;
    } finally {
      controller.dispose();
      frame.remove();
    }
  });
  assert.equal(largeMatchCount, 6000);
  // The ordinary reading anchor one third down the pane can map below a tall
  // rendered block, outside the first hit's viewport, before Find attaches.
  const leading = await browser.newPage();
  await leading.setViewport({ width: 740, height: 752 });
  await openDocument(leading, '这是一段用于测试搜索面板避让和连续切换模式的示例文字双端\n\n'
    + '<div style="height:300px">Tall block</div>\n\nSecond block\n\n' + text, 'source');
  await leading.click('[data-action="find"]');
  await leading.focus('.find-input');
  await leading.keyboard.sendCharacter('双端');
  await leading.keyboard.press('Enter');
  await leading.waitForFunction(() => !!document.querySelector<HTMLElement>('.editor-host .cm-scroller')
    ?.style.getPropertyValue('--meo-find-inset'));
  for (const mode of ['preview', 'live', 'source', 'preview']) {
    await leading.click(`button[data-mode="${mode}"]`);
    await leading.waitForFunction(mode => document.querySelector('#app')?.getAttribute('data-mode') === mode
      && (mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
        ?.querySelector('.meo-preview-search-match.is-active') : document.querySelector('.editor-host .meo-search-match-active')), {}, mode);
    const hit = await leading.evaluate(async mode => {
      for (let i = 0; i < 12; i++) await new Promise(requestAnimationFrame);
      const frame = mode === 'preview' ? document.querySelector<HTMLIFrameElement>('.preview-frame') : null;
      const match = frame ? frame.contentDocument!.querySelector('.meo-preview-search-match.is-active')
        : document.querySelector('.editor-host .meo-search-match-active');
      const rect = match!.getBoundingClientRect(), panel = document.querySelector('.find-panel')!.getBoundingClientRect();
      const top = rect.top + (frame?.getBoundingClientRect().top ?? 0);
      return { text: match!.textContent, gap: top - panel.bottom, visible: top + rect.height <= innerHeight,
        overlaps: rect.right + (frame?.getBoundingClientRect().left ?? 0) > panel.left };
    }, mode);
    assert.equal(hit.text, '双端');
    assert.ok(hit.visible && hit.overlaps && hit.gap >= 7, mode + ': lost first hit ' + JSON.stringify(hit));
  }
  await leading.mouse.move(200, 500);
  await leading.mouse.wheel({ deltaY: 900 });
  await leading.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.documentElement.scrollTop > 600);
  await leading.click('button[data-mode="source"]');
  await leading.waitForFunction(() => (document.querySelector('.editor-host .meo-mode-source .cm-scroller')?.scrollTop ?? 0) > 150);
  assert.equal(await leading.$eval('.find-status', status => status.textContent), '1/1');
  await leading.close();
  console.log(`Search survived all 6 mode transitions; first-frame times ${JSON.stringify(durations.map(Math.round))} ms; Preview geometry, current hit, replacement, resize, dismissal and 6000-match cancellation passed`);
} catch (error) {
  primaryError = error;
} finally {
  if (primaryError === undefined) await closeTestBrowser(browser);
  else await closeTestBrowser(browser, primaryError);
}
