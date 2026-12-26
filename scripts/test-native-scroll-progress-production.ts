import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Page } from 'puppeteer-core';
import { closeTestBrowser, launchTestBrowser } from './browser-test-helpers';
import { assessLargeDocument } from '../src/foundation/largeDocument';

const root = path.resolve(import.meta.dir, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-native-scroll-progress-'));
const plain = Array.from({ length: 300 }, (_, index) => `Reading line ${index + 1}`).join('\n');
const rich = [
  ...Array.from({ length: 36 }, (_, index) => `Before line ${index + 1}`), '',
  '| Row | Wrapped content |', '| --- | --- |',
  ...Array.from({ length: 32 }, (_, index) => `| ${index + 1} | ${'wrapped content '.repeat(12)}<br>second line |`), '',
  '```typescript', ...Array.from({ length: 32 }, (_, index) => `const value${index} = ${index};`), '```', '',
  '<div><p>HTML reading block</p></div>', '',
  ...Array.from({ length: 150 }, (_, index) => `After line ${index + 1}`)
].join('\n');
const middleTable = rich.split('\n').slice(27).join('\n').replace('| 1 |', '| ![sample](reading.svg) |');
const nearbyTables = [
  ...Array.from({ length: 84 }, (_, i) => `Reading line ${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `\n| Table ${i + 1} | Value |\n| --- | --- |\n| One | a<br>b |\n| Two | c |\n`),
  'Plain text\n'.repeat(8100)
].join('\n');

async function frames(page: Page, count: number): Promise<void> {
  await page.evaluate(async count => {
    for (let index = 0; index < count; index += 1) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function checkNearbyTables(page: Page, crossBuffer: boolean) {
  const snapshot = () => page.evaluate(() => {
    const { view, band, bounded } = (window as any).__nativeReading();
    const rect = view.scrollDOM.getBoundingClientRect();
    const line = (pos: number) => view.state.doc.lineAt(pos).number;
    return { end: line(band.to), viewportEnd: line(view.viewport.to), top: view.scrollDOM.scrollTop,
      visibleEnd: line(view.lineBlockAtHeight(rect.bottom - view.documentTop).to),
      mounted: view.contentDOM.querySelectorAll('.meo-md-html-table-shell').length,
      x: rect.right - 35, y: rect.top + rect.height / 2, bounded };
  });
  const start = await snapshot();
  assert.ok(start.bounded && start.end < 86, 'The table run starts beyond the initial reading band');
  await page.mouse.move(start.x, start.y);
  let first: Awaited<ReturnType<typeof snapshot>> | undefined;
  let last = start;
  if (crossBuffer) {
    // Land the visible bottom just inside the old band in a single update.
    // The editor's offscreen buffer has already moved past it.
    await page.mouse.wheel({ deltaY: 1 });
    await page.waitForFunction(() => (window as any).__nativeReading().viewport.isUserScrolling());
    await page.evaluate(end => {
      const { view } = (window as any).__nativeReading();
      const bottom = view.lineBlockAt(view.state.doc.line(end - 9).from).top + view.documentTop;
      view.scrollDOM.scrollTop += bottom - view.scrollDOM.getBoundingClientRect().bottom;
    }, start.end);
    await frames(page, 5);
    first = await snapshot();
    assert.ok(first.visibleEnd <= start.end && first.viewportEnd > start.end && first.end < start.end + 80
      && first.end >= first.viewportEnd + 20,
      `Crossing the buffer must not prepare the entire table run: ${JSON.stringify({ start, first })}`);
  }
  for (let packet = 0; packet < 48; packet++) {
    await page.mouse.wheel({ deltaY: 220 });
    await frames(page, 5);
    last = await snapshot();
    if (last.end > start.end) first ??= last;
    if (last.mounted && last.end > 155) break;
  }
  if (!crossBuffer) {
    assert.ok(first && first.top > 0 && first.end >= first.viewportEnd + 20 && first.end < 141,
      `Prepare nearby tables without measuring the whole group at once: ${JSON.stringify({ start, first })}`);
  }
  assert.ok(last.mounted && last.end > 155, 'Continued reading must mount tables and prepare the rest');
  assert.equal(await page.evaluate(() => (window as any).__nativeReading().view.state.doc.toString()), nearbyTables);
}

// Windows starts native autoscroll on a middle click. Releasing the button
// and pausing at the origin emits no wheel events, even once motion starts.
async function checkMiddleClick(page: Page, text: string, large: boolean, source: boolean) {
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const start = await page.evaluate(() => {
    const scope = window as any;
    const { view, viewport, bounded } = scope.__nativeReading();
    const rect = view.scrollDOM.getBoundingClientRect();
    scope.__reading = { wheel: 0, idle: 0, unchanged: viewport.captureUserScrollCurrentness(),
      selection: view.state.selection.toJSON(), top: view.scrollDOM.scrollTop };
    view.scrollDOM.addEventListener('wheel', () => scope.__reading.wheel++, { passive: true });
    return { x: rect.left + rect.width / 2, y: rect.top + 68, bounded };
  });
  assert.equal(start.bounded, large);
  await page.mouse.click(start.x, start.y, { button: 'middle' });
  // A click alone must not suspend the resource queue indefinitely.
  await new Promise(resolve => setTimeout(resolve, 320));
  assert.equal(await page.evaluate(() => (window as any).__nativeReading().viewport.isUserScrolling()), false);
  await page.mouse.move(start.x, start.y + 72);
  await page.waitForFunction(() => {
    const scope = window as any;
    return scope.__nativeReading().view.scrollDOM.scrollTop > scope.__reading.top + 40;
  });
  const moving = await page.evaluate(async source => {
    const scope = window as any, reading = scope.__reading;
    const { view, viewport } = scope.__nativeReading();
    const witness = source
      ? Array.from<HTMLElement>(view.contentDOM.querySelectorAll('.cm-line'))
        .find(line => line.getBoundingClientRect().top >= view.scrollDOM.getBoundingClientRect().top + 250)
      : view.contentDOM.querySelector('.meo-md-html-table-shell');
    if (!witness) throw new Error('The autoscroll fixture must cross a rendered table or source line');
    const start = witness.getBoundingClientRect().top;
    const top = view.scrollDOM.scrollTop;
    viewport.afterUserScroll(() => reading.idle++);
    // Settle an actual table image after movement begins. Its known dimensions
    // reserve the same geometry before and after the decoded image arrives.
    if (!source) {
      if (!witness.querySelector('.meo-md-image-size-placeholder')) throw new Error('Missing reserved table image');
      scope.__releaseReadingImage();
    }
    const position = view.posAtDOM(witness);
    let commits = 0;
    viewport.preserveLayoutChange({ element: witness, from: position, to: position }, () => commits++);
    const until = performance.now() + 380;
    while (performance.now() < until) await new Promise(requestAnimationFrame);
    return { active: viewport.isUserScrolling(), idle: reading.idle, wheel: reading.wheel, commits,
      decoded: source || witness.querySelector('img.meo-md-image-img')?.naturalWidth === 120,
      unchanged: reading.unchanged(), distance: view.scrollDOM.scrollTop - top,
      visual: start - witness.getBoundingClientRect().top, connected: witness.isConnected, top: view.scrollDOM.scrollTop };
  }, source);
  assert.ok(moving.active && !moving.unchanged && moving.idle === 0, `Lost native autoscroll: ${JSON.stringify(moving)}`);
  assert.equal(moving.wheel, 0);
  assert.equal(moving.commits, 1);
  assert.equal(moving.decoded, true, 'The image should finish loading during native motion');
  assert.ok(moving.connected && moving.distance > 30 && Math.abs(moving.distance - moving.visual) <= 2,
    `Autoscroll must advance the visible content through layout: ${JSON.stringify(moving)}`);
  await page.mouse.move(start.x, start.y - 55);
  await page.waitForFunction(top => (window as any).__nativeReading().view.scrollDOM.scrollTop < top - 16, {}, moving.top);
  assert.equal(await page.evaluate(() => (window as any).__nativeReading().viewport.isUserScrolling()), true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => (window as any).__reading.idle === 1);
  await page.evaluate(() => { (window as any).__nativeReading().view.scrollDOM.scrollTop = 0; });
  await frames(page, 3);
  const stopped = await page.evaluate((text) => {
    const scope = window as any, { view, viewport } = scope.__nativeReading();
    return { active: viewport.isUserScrolling(), idle: scope.__reading.idle, unchanged: view.state.doc.toString() === text,
      selection: JSON.stringify(scope.__reading.selection) === JSON.stringify(view.state.selection.toJSON()) };
  }, text);
  assert.deepEqual(stopped, { active: false, idle: 1, unchanged: true, selection: true });
}

const build = await Bun.build({
  entrypoints: [path.join(root, 'scripts/test-production-live-scroll-integrity-entry.ts')],
  outdir: temp, target: 'browser', format: 'iife', naming: 'bundle.js'
});
if (!build.success) throw new Error(build.logs.map(String).join('\n'));
process.env.MEO_TEST_NATIVE_SMOOTH_SCROLLING = '1';
const browser = await launchTestBrowser();
let primaryError: unknown;
try {
  for (const testCase of [
    { name: 'nearby-tables', mode: 'live', text: nearbyTables, fontSize: 28 },
    { name: 'nearby-tables-buffer', mode: 'live', text: nearbyTables, fontSize: 28 },
    ...(process.platform === 'win32' ? [false, true].map(large => ({
      name: large ? 'middle-large' : 'middle-ordinary', mode: 'live', fontSize: 14,
      text: middleTable + (large ? ('\n' + plain).repeat(30) : '')
    })) : []),
    ...(process.platform === 'win32' ? [{ name: 'middle-source', mode: 'source', text: plain, fontSize: 14 }] : []),
    { name: 'live-prose', mode: 'live', text: plain, fontSize: 14 },
    { name: 'source-control', mode: 'source', text: plain, fontSize: 14 },
    { name: 'live-rich-large-font', mode: 'live', text: rich, fontSize: 32 },
    { name: 'live-table', mode: 'live', text: rich.split('\n').slice(30).join('\n'), fontSize: 14 }
  ] as const) {
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
    try {
      await page.setViewport({ width: 1000, height: 700, deviceScaleFactor: 1 });
      await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}#app{display:flex;flex-direction:column}</style><div id="app"><div class="mode-toolbar meo-preload-toolbar"></div><div class="editor-wrapper meo-preload-editor-shell"><div class="editor-host"></div></div></div>');
      await page.addStyleTag({ path: path.join(root, 'webview/src/styles.css') });
      await page.evaluate(() => {
        const scope = window as any;
        const imageReady = new Promise<void>(resolve => { scope.__releaseReadingImage = resolve; });
        scope.acquireVsCodeApi = () => ({
          getState() {}, setState() {},
          async postMessage(message: { type: string; requestId: string; url: string }) {
            if (message.type !== 'resolveImageSrc' || message.url !== 'reading.svg') return;
            await imageReady;
            const resolvedUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="66"/>');
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'resolvedImageSrc',
              requestId: message.requestId, result: { ok: true, value: { resolvedUrl } } } }));
          }
        });
      });
      await page.addScriptTag({ path: path.join(temp, 'bundle.js') });
      await page.evaluate(({ mode, text, fontSize }) => window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'init', documentId: 'file:///native-scroll-progress.md', text, version: 1,
        savedRevision: { version: 1, text }, diagnostics: [], mode, uiLanguage: 'en',
        imageIntrinsicSizes: text.includes('reading.svg') ? [{ src: 'reading.svg', width: 120, height: 66 }] : [],
        sourceLineNumbers: 'on', previewAppearance: 'light', previewFontFamily: '',
        previewSourceColoring: true, editorAppearance: 'light', editorFontSizeMode: 'custom',
        editorFontSize: fontSize, gitChangesGutter: false, gitDiffLineHighlights: false,
        gitDiffDetailsVisible: false, diffBaselineMode: 'current-edit', fixedBaselinePinned: false,
        fixedBaselineActive: false, contentMaxWidthEnabled: false,
        findOptions: { wholeWord: false, caseSensitive: false }, outlinePosition: 'right',
        outlineVisible: false, outlineWidth: 260, vscodeTheme: null
      } })), testCase);
      await page.waitForSelector('.editor-wrapper:not(.meo-preload-editor-shell) .cm-content');
      // A visible pending image can keep the opening cover above the already
      // mounted editor. The native click must land on the reading surface.
      await page.waitForFunction(() => !document.querySelector('.meo-startup-loading')
        && !document.querySelector('.editor-host')?.hasAttribute('inert'));
      await page.click('.editor-host > .cm-editor .cm-content .cm-line');
      await frames(page, 4);
      if (testCase.name.startsWith('nearby-tables')) {
        await checkNearbyTables(page, testCase.name === 'nearby-tables-buffer');
        console.log('Native scrolling prepares dense table runs in stages');
        continue;
      }
      if (testCase.name.startsWith('middle-')) {
        await checkMiddleClick(page, testCase.text, testCase.name === 'middle-large', testCase.mode === 'source');
        console.log(`${testCase.name}: native middle click retained continuous reading until Escape`);
        continue;
      }
      const bounds = await page.$eval('.editor-host > .cm-editor .cm-scroller', element => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      });
      await page.mouse.move(bounds.x, bounds.y);
      // CDP's wheel default is an instantaneous scroll in our headless runtime.
      // Keep the trusted wheel, but exercise the browser's native animation at
      // the platform seam so several scroll frames can follow one wheel event.
      await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>('.editor-host > .cm-editor .cm-scroller')!;
        (window as any).__scrollWheels = [];
        scroller.addEventListener('wheel', event => {
          (window as any).__scrollWheels.push({ trusted: event.isTrusted, delta: event.deltaY });
          if (!(window as any).__animateScroll) return;
          event.preventDefault();
          scroller.scrollBy({ top: event.deltaY, behavior: 'smooth' });
        }, { capture: true, passive: false });
      });
      for (const animated of [false, true]) {
        await page.evaluate(animated => { (window as any).__animateScroll = animated; }, animated);
        for (const delta of [120, 120, 120, 120, -120, -120, -120, -120]) {
          const before = await page.$eval('.editor-host > .cm-editor .cm-scroller', element => element.scrollTop);
          // Hold one concrete document element as an independent visual witness.
          await page.evaluate(() => {
            const s = document.querySelector<HTMLElement>('.editor-host > .cm-editor .cm-scroller')!;
            const rect = s.getBoundingClientRect();
            const witness = [...s.querySelectorAll<HTMLElement>('.cm-content > .cm-line, table tbody tr')].find(line => {
              const r = line.getBoundingClientRect();
              return r.top >= rect.top + 160 && r.bottom <= rect.bottom - 160;
            });
            (window as any).__scrollWitness = witness;
            (window as any).__scrollWitnessTop = witness?.getBoundingClientRect().top;
          });
          await page.mouse.wheel({ deltaY: delta });
          await frames(page, 48);
          const after = await page.evaluate(() => {
            const s = document.querySelector<HTMLElement>('.editor-host > .cm-editor .cm-scroller')!;
            const witness = (window as any).__scrollWitness as HTMLElement | undefined;
            return {
              top: s.scrollTop,
              visualDelta: witness?.isConnected
                ? witness.getBoundingClientRect().top - (window as any).__scrollWitnessTop
                : null
            };
          });
          assert.ok(Math.abs(after.top - before - delta) <= 2,
            `${testCase.name} ${animated ? 'animated' : 'instant'} wheel was blocked: ${JSON.stringify({ before, delta, after })}`);
          assert.notEqual(after.visualDelta, null, 'Scroll test lost its visual witness');
          assert.ok(Math.abs(after.visualDelta! + delta) <= 2,
            `Visible content failed to follow the wheel: ${JSON.stringify({ testCase: testCase.name, delta, after })}`);
        }
      }
      const wheels = await page.evaluate(() => (window as any).__scrollWheels as Array<{ trusted: boolean }>);
      assert.equal(wheels.length, 16);
      assert.ok(wheels.every(wheel => wheel.trusted), 'Scroll regression must originate from trusted wheel input');
      if (testCase.name === 'live-table') {
        assert.ok(await page.$('table tbody tr'), 'Table wheel case must mount an actual rendered table');
      }
      console.log(`${testCase.name}: instant and multi-frame native scroll progress passed`);
    } finally { await page.close(); }
  }
} catch (error) { primaryError = error; }
finally {
  fs.rmSync(temp, { recursive: true, force: true });
  if (primaryError === undefined) await closeTestBrowser(browser);
  else await closeTestBrowser(browser, primaryError);
}
