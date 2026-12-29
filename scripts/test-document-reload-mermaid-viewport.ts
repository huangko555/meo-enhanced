import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser } from 'puppeteer-core';
import { createPreviewDocument } from '../src/export/previewDocument';
import exportRuntime from '../src/export/runtime';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { closeTestBrowser, launchTestBrowser, serveBrowserFixture } from './browser-test-helpers';
import { checkHtmlDocumentReload } from './html-document-reload';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-reload-mermaid-viewport-'));

async function waitForFrames(page: import('puppeteer-core').Page, count = 10): Promise<void> {
  await page.evaluate(async (frameCount) => {
    for (let frame = 0; frame < frameCount; frame += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function openReloadPage(browser: Browser, diskText: string, imageRoot?: string, withPreview = false) {
  const page = await browser.newPage();
  if (withPreview) {
    const documents = new Map<string, ReturnType<typeof createPreviewDocument>>();
    await page.setRequestInterception(true);
    page.on('request', request => { void (request.url().startsWith('https://example.invalid/') ? request.abort() : request.continue()); });
    await page.exposeFunction('__previewHost', async (message: any) => {
      if (message.type === 'requestPreviewDocument') return { type: 'previewDocumentResult', requestId: message.requestId,
        documentId: message.documentId, result: { ok: true, value: await documents.get(message.documentId)!.run(message.operation) } };
      const options = { markdownText: message.text, sourceDocumentPath: 'C:/fixture/reload.md', uiLanguage: message.uiLanguage,
        layout: message.layout, styleEnvironment: message.environment };
      const parsed = message.window ? createPreviewDocument(message.requestId, options) : undefined;
      if (parsed) documents.set(message.requestId, parsed);
      return { type: 'previewRenderResult', requestId: message.requestId, result: { ok: true,
        value: parsed ? parsed.open(message.window.anchorLine) : exportRuntime.renderPreviewDocument(options) } };
    });
  }
  await page.setViewport({ width: 920, height: 520, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><body><div id="app"></div></body>');
  await page.addStyleTag({ content: 'html,body,#app{height:100%;margin:0}#app{display:flex;flex-direction:column}' });
  await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
  await page.addScriptTag({ content: `
    window.__diskText = ${JSON.stringify(diskText)};
    window.__reloadRequests = [];
    window.__reloadCompletions = [];
    window.__imageRoot = ${JSON.stringify(imageRoot)};
    window.__imageResolutions = [];
    window.__nextReloadId = 1;
    window.acquireVsCodeApi = () => ({
      postMessage(message) {
        if (message.type === 'requestPreviewRender' || message.type === 'requestPreviewDocument') {
          window.__previewHost?.(message).then(data => window.dispatchEvent(new MessageEvent('message', { data })));
        }
        if (message.type === 'resolveHtmlStyles') {
          const color = window.__backgroundColor || 'red';
          const url = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="' + color + '"/></svg>');
          const css = message.css.replaceAll('back.svg', url).replaceAll('https://example.invalid/signed.svg', url);
          if (message.css.startsWith('x{') && message.css.includes('signed.svg')) window.__remoteReads = (window.__remoteReads || 0) + 1;
          const rejected = !!window.__rejectStyles;
          if (rejected && message.css.includes('sheet-bg')) window.__rejectedSheets++;
          const send = () => window.dispatchEvent(new MessageEvent('message', { data: {
            type: 'resolvedHtmlStyles', requestId: message.requestId, result: rejected
              ? { ok: false, error: { code: 'operation-failed', message: 'Stylesheet unavailable' } }
              : { ok: true, value: { css } }
          }}));
          if (window.__heldStyles) window.__heldStyles.push(send);
          else queueMicrotask(send);
        }
        if (message.type === 'resolveImageSrc' && (window.__imageRoot || message.url === 'front.svg')) {
          window.__imageResolutions.push(message.url);
          const path = message.url.startsWith('meo-wiki-image:') ? 'wiki.svg' : message.url;
          const resolvedUrl = path === 'front.svg'
            ? 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32"/>')
            : new URL(path, window.__imageRoot).href;
          queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', { data: {
            type: 'resolvedImageSrc', requestId: message.requestId,
            result: { ok: true, value: { resolvedUrl } }
          }})));
        }
        if (message.type === 'reloadDocumentFromDisk') {
          window.__reloadRequests.push(message);
          const reloadId = window.__nextReloadId++;
          setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: {
            type: 'documentReloadedFromDisk', reloadId, version: reloadId + 1,
            text: window.__diskText, topLine: message.topLine, topLineOffset: message.topLineOffset
          }})), reloadId * 20);
        }
        if (message.type === 'documentReloadPresentationCompleted') {
          window.__reloadCompletions.push(message);
          const generation = window.__reloadCompletions.length;
          setTimeout(() => window.dispatchEvent(new MessageEvent('message', { data: {
            type: 'gitBaselineChanged',
            payload: {
              available: true, tracked: true, mode: 'current-edit', generation,
              baseText: window.__diskText.replace('suffix line 1', 'baseline suffix line 1')
            }
          }})), 0);
        }
      },
      getState() { return undefined; },
      setState() {}
    });
  ` });
  await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });
  await page.evaluate((text) => window.dispatchEvent(new MessageEvent('message', { data: {
    type: 'init', documentId: 'file:///reload-mermaid.md', text, version: 1,
    savedRevision: { version: 1, text }, diagnostics: [], mode: 'live',
    uiLanguage: 'en', sourceLineNumbers: 'on', previewAppearance: 'dark', previewFontFamily: '',
    previewSourceColoring: true, editorAppearance: 'dark', gitChangesGutter: true,
    gitDiffLineHighlights: false, gitDiffDetailsVisible: false, diffBaselineMode: 'current-edit', fixedBaselinePinned: false,
    fixedBaselineActive: false, contentMaxWidthEnabled: false,
    findOptions: { wholeWord: false, caseSensitive: false }, outlinePosition: 'right',
    outlineVisible: false, outlineWidth: 260, vscodeTheme: null
  }})), diskText);
  return page;
}

async function checkImageReload(browser: Browser) {
  let height = 40;
  const server = serveBrowserFixture(() => new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="${height}"/>`,
    { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' } }
  ));
  const remote = new URL('/remote.svg?signature=keep#icon', server.url).href;
  // Chromium may prefer a cached 2x candidate even on a 1x display.
  const retina = new URL('/retina.svg?signature=keep#icon', server.url).href;
  const text = ['Start', '![local](local.svg)', '![[wiki.svg]]', `![remote](${remote})`,
    '| Image |\n| --- |\n| ![repeat](local.svg) |',
    `<picture><source srcset="native.svg 1x, ${retina} 2x"><img alt="native" src="fallback.svg"></picture>`].join('\n\n');
  const page = await openReloadPage(browser, text, server.url.href);
  try {
    const images = () => page.$$eval('.meo-md-image-img', nodes => nodes.map(node => (node as HTMLImageElement).src));
    await page.waitForFunction(() => document.querySelectorAll('.meo-md-image-img').length === 4);
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('picture img')?.naturalHeight === 40);
    assert.equal(await page.$eval('picture img', image => image.currentSrc), new URL('/native.svg', server.url).href);
    const initial = await images();
    assert.ok(initial.includes(remote));
    const count = await page.evaluate(() => (window as any).__imageResolutions.length);
    height = 64;
    await page.click('[data-action="discard"]');
    await waitForFrames(page, 3);
    assert.deepEqual(await images(), initial, 'arming the reload does not refresh any resource');
    await page.click('[data-action="discard"]');
    await page.waitForFunction(() => (window as any).__reloadCompletions[0]?.presented);
    await page.waitForFunction(() => Array.from(document.querySelectorAll<HTMLImageElement>('.meo-md-image-img'))
      .filter(image => image.naturalHeight === 64).length === 3, { timeout: 5000 });
    const updated = await images();
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('picture img')?.naturalHeight === 64, { timeout: 5000 });
    assert.match(await page.$eval('picture img', image => image.currentSrc), /native\.svg\?meoReload=\d+$/);
    assert.ok(await page.$eval('picture source', (source, url) => source.srcset.includes(url + ' 2x'), retina));
    assert.ok(updated.includes(remote), 'remote URL and signature stay unchanged');
    assert.equal(updated.filter(url => url.includes('meoReload=')).length, 3);
    assert.deepEqual(await page.evaluate(count => (window as any).__imageResolutions.slice(count).sort(), count),
      ['fallback.svg', 'local.svg', 'meo-wiki-image:wiki.svg', 'native.svg'], 'one resolution per local image including repeated table references');
    await page.evaluate(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { type: 'documentReloadFromDiskFailed', message: 'Test failure' } }));
      window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'documentReloadedFromDisk', reloadId: 2, version: 1, text: 'stale', topLine: 1, topLineOffset: 0
      } }));
    });
    await page.waitForFunction(() => (window as any).__reloadCompletions[1]?.presented === false);
    await waitForFrames(page);
    assert.deepEqual(await images(), updated, 'failed and stale reloads leave the displayed images alone');
    assert.equal(await page.evaluate(() => (window as any).__imageResolutions.length), count + 4);
  } finally { await page.close(); server.stop(true); }
}

async function checkBackgroundReload(browser: Browser, large: boolean) {
  const text = ['Start', '<style>#sheet-bg { background-image:url(back.svg) }</style>',
    '<div id="inline-bg" style="height:42px;background-image:url(back.svg)">Local</div>',
    '<div id="sheet-bg">Stylesheet</div>',
    '<img id="image-bg" src="front.svg" alt="Foreground" style="background-image:url(back.svg)">',
    '<div id="signed-bg" style="height:42px;background-image:url(https://example.invalid/signed.svg)">Remote</div>',
    'Reading content.\n'.repeat(large ? 8200 : 20)].join('\n\n');
  const page = await openReloadPage(browser, text, undefined, true);
  try {
    const waitBackground = (preview: boolean, color: string) => page.waitForFunction((preview, color) => {
      const doc = preview ? document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument : document;
      return ['inline-bg', 'sheet-bg', 'signed-bg', 'image-bg'].every(id => {
        const node = doc?.getElementById(id);
        const url = node && doc!.defaultView!.getComputedStyle(node).backgroundImage;
        const data = url?.match(/base64,([a-zA-Z0-9+/=]+)/)?.[1];
        return data && atob(data).includes('fill="' + (id === 'signed-bg' ? 'red' : color) + '"');
      });
    }, { timeout: 7000 }, preview, color);
    await waitBackground(false, 'red');
    assert.equal(await page.evaluate(() => (window as any).__viewportTestLargeBudget()), large);
    await page.click('button[data-mode="preview"]');
    await waitBackground(true, 'red');
    assert.equal(await page.evaluate(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!
      .documentElement.dataset.meoPreviewLargeDocument), String(large));
    await page.click('button[data-mode="live"]');
    await waitBackground(false, 'red');
    const remote = await page.evaluate(() => {
      const scope = window as any;
      scope.__heldStyles = []; scope.__backgroundColor = 'green';
      return scope.__remoteReads;
    });
    const reload = async (index: number) => {
      await page.click('[data-action="discard"]'); await page.click('[data-action="discard"]');
      await page.waitForFunction(index => (window as any).__reloadCompletions[index]?.presented, {}, index);
    };
    await reload(0);
    await waitBackground(false, 'red');
    assert.ok(await page.evaluate(() => (window as any).__heldStyles.length >= 3), 'reload rereads inline and stylesheet backgrounds');
    await page.evaluate(() => {
      const scope = window as any;
      scope.__staleStyles = scope.__heldStyles; scope.__heldStyles = null; scope.__backgroundColor = 'blue';
    });
    await reload(1);
    await waitBackground(false, 'blue');
    await page.evaluate(() => (window as any).__staleStyles.forEach((send: () => void) => send()));
    await waitForFrames(page, 2);
    await waitBackground(false, 'blue');
    await page.click('button[data-mode="preview"]');
    await waitBackground(true, 'blue');
    assert.equal(await page.evaluate(() => (window as any).__remoteReads), remote, 'disk reload leaves remote-only styles intact');
    await page.click('button[data-mode="live"]');
    await page.evaluate(() => {
      const scope = window as any;
      scope.__rejectStyles = true; scope.__rejectedSheets = 0;
    });
    await reload(2);
    await page.waitForFunction(() => (window as any).__rejectedSheets > 0);
    await waitForFrames(page, 2);
    await waitBackground(false, 'blue');
    const rejectedLive = await page.evaluate(() => (window as any).__rejectedSheets as number);
    await page.click('button[data-mode="preview"]');
    await page.waitForFunction(count => (window as any).__rejectedSheets > count, {}, rejectedLive);
    await waitForFrames(page, 2);
    await waitBackground(true, 'blue');
    await page.click('button[data-mode="live"]');
    await page.evaluate(() => {
      const scope = window as any;
      scope.__rejectStyles = false; scope.__backgroundColor = 'purple';
    });
    await reload(3);
    await waitBackground(false, 'purple');
    // A pending read must not bring back a sheet the author has removed.
    await page.evaluate(() => {
      const scope = window as any;
      scope.__heldStyles = []; scope.__backgroundColor = 'orange';
    });
    await reload(4);
    await page.waitForFunction(() => (window as any).__heldStyles.length >= 3);
    await waitBackground(false, 'purple');
    await page.evaluate(() => {
      const scope = window as any;
      scope.__staleStyles = scope.__heldStyles; scope.__heldStyles = null;
      scope.__diskText = scope.__diskText.replace(/<style>.*?<\/style>/, 'Removed stylesheet');
    });
    await reload(5);
    await page.waitForFunction(() => {
      const target = document.getElementById('sheet-bg');
      return target && getComputedStyle(target).backgroundImage === 'none'
        && (window as any).__viewportTestText().includes('Removed stylesheet');
    });
    await page.evaluate(() => (window as any).__staleStyles.forEach((send: () => void) => send()));
    await waitForFrames(page, 2);
    assert.equal(await page.$eval('#sheet-bg', target => getComputedStyle(target).backgroundImage), 'none');
    await page.click('button[data-mode="preview"]');
    await page.waitForFunction(() => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument;
      const target = doc?.getElementById('sheet-bg');
      return target && doc!.body.textContent?.includes('Removed stylesheet')
        && doc!.defaultView!.getComputedStyle(target).backgroundImage === 'none';
    });
  } finally { await page.close(); }
}

async function checkTableReload(browser: Browser, large: boolean) {
  const disk = 'Before\n\n| A | B |\n| --- | --- |\n| - **One**<br>- **Two** | **Next** |\n\nAfter'
    + (large ? '\n\n' + 'padding text\n'.repeat(8100) : '');
  assert.equal(assessLargeDocument(disk).boundedEditorWork, large);
  const page = await openReloadPage(browser, disk);
  try {
    const first = '.cm-content tbody td:first-child';
    const second = '.cm-content tbody td:nth-child(2)';
    const preview = ' .meo-md-html-table-cell-preview';
    // The cell is mounted under the startup cover before Live accepts input.
    // A click on that cover cannot exercise table focus or reload.
    await page.waitForFunction(selector => {
      const target = document.querySelector(selector);
      if (!target || target.closest('[inert]')) return false;
      const rect = target.getBoundingClientRect();
      return target.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
    }, {}, first + preview);
    await page.waitForFunction(expected => (window as any).__viewportTestLargeBudget() === expected, {}, large);
    await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'hostWindowFocusChanged', focused: true }
    })));
    for (const [index, cell] of [first, second, first].entries()) {
      await page.click(cell + preview);
      await page.waitForSelector(cell + ' .is-editing textarea:focus');
      if (index > 0) {
        if (index === 2) {
          // Move on before a deferred table render acknowledges the first edit.
          await page.keyboard.type('q');
          await page.click(second + preview);
        }
        await page.keyboard.type('z');
        assert.ok(await page.$eval(second + ' textarea', el => (el as HTMLTextAreaElement).value.includes('z')));
        assert.equal(await page.$(first + ' .is-editing'), null);
      }
      await page.click('[data-action="discard"]');
      assert.ok(await page.$('.cm-content tbody .is-editing'), 'Arming reload keeps the active cell');
      await page.click('[data-action="discard"]');
      await page.waitForFunction(i => (window as any).__reloadCompletions[i]?.presented, {}, index);
      await waitForFrames(page);
      assert.equal(await page.evaluate(() => (window as any).__viewportTestText()), disk);
      assert.deepEqual(await page.$$eval('.cm-content tbody td', cells => cells.map(td => ({
        reading: (td.querySelector('.meo-md-html-table-cell-preview') as HTMLElement).innerText,
        editing: !!td.querySelector('.is-editing, textarea:focus'),
        outline: getComputedStyle(td, '::after').content
      }))), ['One\nTwo', 'Next'].map(reading => ({ reading, editing: false, outline: 'none' })));
    }
  } finally { await page.close(); }
}

async function main(): Promise<void> {
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-webview-viewport-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  const browser = await launchTestBrowser();
  try {
    await checkImageReload(browser);
    for (const large of [false, true]) await checkBackgroundReload(browser, large);
    for (const large of [false, true]) await checkTableReload(browser, large);
    await checkHtmlDocumentReload(browser, path.join(tempDir, 'bundle.js'));
    const prefix = Array.from({ length: 24 }, (_, index) => `prefix line ${index + 1}`);
    const suffix = Array.from({ length: 100 }, (_, index) => `suffix line ${index + 1}`);
    const mermaidChain = Array.from({ length: 32 }, (_, index) => (
      index === 31 ? '' : `N${index}[Node ${index}] --> N${index + 1}[Node ${index + 1}]`
    )).filter(Boolean);
    const diskText = [
      ...prefix,
      '```mermaid',
      'flowchart TD',
      ...mermaidChain,
      '```',
      ...suffix
    ].join('\n');
    const page = await openReloadPage(browser, diskText);
    await page.waitForSelector('.meo-mermaid-block');
    await waitForFrames(page, 2);
    await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.cm-scroller')!;
      const block = document.querySelector<HTMLElement>('.meo-mermaid-block')!;
      const viewport = scroller.getBoundingClientRect();
      scroller.scrollTop += block.getBoundingClientRect().top - viewport.top + 60;
      scroller.dispatchEvent(new Event('scroll'));
    });
    await waitForFrames(page);

    for (let cycle = 0; cycle < 6; cycle += 1) {
      await page.click('[data-action="discard"]');
      await page.click('[data-action="discard"]');
    }
    await page.waitForFunction(() => (window as any).__reloadCompletions.length >= 6);
    await waitForFrames(page, 20);
    const result = await page.evaluate(() => ({
      requests: (window as any).__reloadRequests,
      completions: (window as any).__reloadCompletions,
      scrollTop: document.querySelector<HTMLElement>('.cm-scroller')!.scrollTop
    }));
    assert.equal(result.requests.length, 6);
    assert.equal(result.completions.length, 6);
    assert.ok(result.completions.every((item: any) => item.presented), 'every disk reload must be presented');
    const lines = result.requests.map((item: any) => item.topLine);
    const offsets = result.requests.map((item: any) => item.topLineOffset);
    assert.ok(
      Math.max(...lines) - Math.min(...lines) <= 1 && Math.max(...offsets) - Math.min(...offsets) <= 2,
      `Repeated disk reloads with Mermaid drifted upward: ${JSON.stringify(result)}`
    );

    await page.click('.meo-mermaid-mode-btn');
    await page.waitForSelector('.meo-mermaid-editing-preview');
    await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('.cm-scroller')!;
      const block = document.querySelector<HTMLElement>('.meo-mermaid-editing-preview')!;
      const viewport = scroller.getBoundingClientRect();
      scroller.scrollTop += block.getBoundingClientRect().top - viewport.top + 60;
      scroller.dispatchEvent(new Event('scroll'));
    });
    await waitForFrames(page, 4);
    for (let cycle = 0; cycle < 6; cycle += 1) {
      await page.click('[data-action="discard"]');
      await page.click('[data-action="discard"]');
    }
    await page.waitForFunction(() => (window as any).__reloadCompletions.length >= 12);
    await waitForFrames(page, 20);
    const splitResult = await page.evaluate(() => ({
      requests: (window as any).__reloadRequests.slice(6),
      completions: (window as any).__reloadCompletions.slice(6)
    }));
    const splitLines = splitResult.requests.map((item: any) => item.topLine);
    const splitOffsets = splitResult.requests.map((item: any) => item.topLineOffset);
    assert.equal(splitResult.requests.length, 6);
    assert.ok(splitResult.completions.every((item: any) => item.presented));
    assert.ok(
      Math.max(...splitLines) - Math.min(...splitLines) <= 1
        && Math.max(...splitOffsets) - Math.min(...splitOffsets) <= 2,
      `Repeated disk reloads with split Mermaid drifted upward: ${JSON.stringify(splitResult)}`
    );
    console.log('repeated Mermaid disk reload viewport checks passed');
  } finally {
    await closeTestBrowser(browser);
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
