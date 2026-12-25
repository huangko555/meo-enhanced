import assert from 'node:assert/strict';
import fs from 'node:fs';
import sharp from 'sharp';
import type { KeyInput, Page } from 'puppeteer-core';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { browser, server, open, frames } from './input-presentation-test-helpers';
import { closeTestBrowser } from './browser-test-helpers';
import { checkTableHistoryPaint, checkTallTableHistory } from './history-table-paint';

type Sample = { scroll: number; height: number; head: number; documentLength: number; nativeHead: number | null;
  top: number | null; bottom: number | null; viewportTop: number; viewportBottom: number; visibleContent: boolean };
let cases = 0, paintedFrames = 0, failure: unknown;
const shortcut = async (page: Page, key: KeyInput) => {
  await page.keyboard.down('Control');
  try { await page.keyboard.press(key); } finally { await page.keyboard.up('Control'); }
};

// Observe mounted DOM only. coordsAtPos/lineBlockAt can flush CodeMirror's
// pending measure and would change the ordering this contract needs to observe.
async function observeReveal(page: Page, label: string, action: () => Promise<void>, retain = false,
  historyTarget?: { head: number; documentLength: number; wrapped?: boolean }) {
  const client = await page.createCDPSession(), paints: number[] = [], pendingAcks = new Set<Promise<unknown>>();
  let decoding = Promise.resolve(), decodeError: unknown, armed = false, firstBad: Buffer | undefined;
  let ready!: () => void;
  const baseline = new Promise<void>(resolve => { ready = resolve; });
  await page.evaluate(() => {
    const marker = document.createElement('div'); marker.id = 'navigation-paint-witness';
    marker.style.cssText = 'position:fixed;left:4px;top:4px;width:8px;height:8px;background:rgb(211,47,193);z-index:2147483647;pointer-events:none';
    document.body.append(marker);
  });
  client.on('Page.screencastFrame', event => {
    const ack = client.send('Page.screencastFrameAck', { sessionId: event.sessionId });
    pendingAcks.add(ack); void ack.catch(error => { decodeError ??= error; }).finally(() => pendingAcks.delete(ack));
    decoding = decoding.then(async () => {
      const png = Buffer.from(event.data, 'base64');
      const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      const scale = info.width / page.viewport()!.width, witness = (Math.round(8 * scale) * info.width + Math.round(8 * scale)) * 3;
      if (!armed) {
        if (data[witness] !== 211 || data[witness + 1] !== 47 || data[witness + 2] !== 193) return;
        armed = true; ready();
      }
      // This fixture is uniformly plain text. A viewport with only its caret
      // line mounted loses its surrounding text, even though the caret exists.
      let ink = 0;
      for (let y = Math.round(info.height * .15); y < info.height * .8; y++) for (let x = Math.round(info.width * .08); x < info.width * .5; x++) {
        const at = (y * info.width + x) * 3;
        if (data[at] + data[at + 1] + data[at + 2] > 400) ink++;
      }
      paints.push(ink); if (ink < 1000) firstBad ??= png;
    }).catch(error => { decodeError ??= error; ready(); });
  });
  await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  let deadline: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([baseline, new Promise((_, reject) => {
    deadline = setTimeout(() => reject(new Error(label + ': missing compositor baseline')), 5000);
  })]).finally(() => clearTimeout(deadline));
  await page.evaluate(wrapped => {
    const scope = window as any, view = scope.__navigationView;
    scope.__navigationFrames = [];
    const sample = () => {
      const lines = [...view.contentDOM.querySelectorAll('.cm-line')] as HTMLElement[];
      const target = lines.find(line => line.textContent?.startsWith('Line 200'));
      const native = document.getSelection();
      const bounds = view.scrollDOM.getBoundingClientRect();
      const rect = wrapped ? native?.rangeCount ? native.getRangeAt(0).getBoundingClientRect() : null
        : target?.getBoundingClientRect();
      const nativeHead = native?.focusNode && view.contentDOM.contains(native.focusNode)
        ? view.posAtDOM(native.focusNode, native.focusOffset) : null;
      scope.__navigationFrames.push({ scroll: view.scrollDOM.scrollTop, height: view.scrollDOM.scrollHeight,
        head: view.state.selection.main.head, documentLength: view.state.doc.length, nativeHead,
        top: rect?.top ?? null, bottom: rect?.bottom ?? null,
        viewportTop: bounds.top, viewportBottom: bounds.bottom,
        visibleContent: lines.some(line => { const box = line.getBoundingClientRect(); return box.bottom > bounds.top && box.top < bounds.bottom; }) });
      scope.__navigationFrame = requestAnimationFrame(sample);
    }; sample();
  }, historyTarget?.wrapped);
  try {
    await action();
    if (process.argv.includes('--negative-paint') && cases === 0) {
      const style = await page.addStyleTag({ content: '.editor-host .cm-line{visibility:hidden!important}' });
      await frames(page, 4); await style.evaluate(node => node.remove());
    }
    await frames(page, 55);
    await client.send('Page.stopScreencast'); await decoding; await Promise.allSettled(pendingAcks);
    const samples = await page.evaluate(() => (window as any).__navigationFrames) as Sample[];
    const positions: number[] = [];
    for (const sample of samples) if (!positions.length || Math.abs(sample.scroll - positions.at(-1)!) > 1) positions.push(sample.scroll);
    try {
      assert.ok(samples.length > 40, label + ': continuous observation');
      assert.equal(decodeError, undefined, label + ': paint decoder');
      assert.ok(paints.length >= 2, label + ': missing compositor observation');
      assert.ok(paints.every(ink => ink >= 1000), label + ': a painted viewport lost its surrounding text: ' + JSON.stringify(paints));
      assert.ok(positions.length <= (retain ? 1 : 2), label + ': preliminary reveal followed by another placement: ' + JSON.stringify(positions));
      const last = samples.at(-1)!;
      if (historyTarget) {
        assert.equal(last.documentLength, historyTarget.documentLength, label + ': replayed document');
        for (const [frame, sample] of samples.entries()) if (sample.documentLength === historyTarget.documentLength) {
          assert.equal(sample.head, historyTarget.head, label + `: history caret at frame ${frame}`);
          assert.equal(sample.nativeHead, historyTarget.head, label + `: native history caret at frame ${frame}`);
        }
      }
      assert.ok(last.top !== null && last.bottom !== null && last.top >= last.viewportTop - 1 && last.bottom <= last.viewportBottom + 1,
        label + ': destination must be mounted and visible');
      const lineHeight = last.bottom! - last.top!, gapAbove = last.top! - last.viewportTop, gapBelow = last.viewportBottom - last.bottom!;
      if (label.endsWith('-undo-down') || label.endsWith('-redo-down'))
        assert.ok(gapBelow >= lineHeight * 2 - 2, label + ': retain history context below');
      if (label.endsWith('-redo-up')) assert.ok(gapAbove >= lineHeight * 2 - 2, label + ': retain history context above');
      if (label.includes('-search-')) assert.ok(Math.abs((last.top! + last.bottom! - last.viewportTop - last.viewportBottom) / 2) <= 5, label + ': retain search centering');
      if (label.includes('-line-jump-')) assert.ok(Math.abs(gapAbove - (last.viewportBottom - last.viewportTop) * .3) <= lineHeight, label + ': retain upper line-jump placement');
      if (label.endsWith('-native-scroll')) assert.ok(gapBelow <= lineHeight + 2, label + ': retain ordinary nearest-edge placement');
      if (retain) assert.ok(samples[0].bottom !== null && samples[0].viewportBottom - samples[0].bottom <= lineHeight,
        label + ': establish a visible target at the edge before replay');
    } catch (error) {
      fs.mkdirSync('.local/navigation-reveal-failures', { recursive: true });
      fs.writeFileSync(`.local/navigation-reveal-failures/${label.replace(/[^a-z0-9-]/gi, '-')}.json`, JSON.stringify(samples, null, 2));
      if (firstBad) fs.writeFileSync(`.local/navigation-reveal-failures/${label.replace(/[^a-z0-9-]/gi, '-')}.png`, firstBad);
      throw error;
    }
    paintedFrames += paints.length; cases++;
  } finally {
    await decoding; await Promise.allSettled(pendingAcks); await client.detach();
    await page.evaluate(() => { cancelAnimationFrame((window as any).__navigationFrame); delete (window as any).__navigationFrames; document.getElementById('navigation-paint-witness')?.remove(); });
  }
}

async function checkWrappedHistory(mode: 'live' | 'source', large: boolean) {
  const prefix = 'Before.\n'.repeat(40) + '\n';
  const body = '长段中的自动换行内容和标点，阅读行范围测试。'.repeat(200);
  const text = prefix + body + '\n\n' + 'After.\n'.repeat(large ? 8400 : 40);
  const position = prefix.length + body.length - 16;
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const page = await browser.newPage(), host = await open(page, text, false, mode);
  try {
    await page.setViewport({ width: 800, height: 640, deviceScaleFactor: 1 });
    await page.evaluate(anchor => {
      const view = (window as any).__navigationView = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      view.focus(); view.dispatch({ selection: { anchor }, scrollIntoView: true });
    }, position);
    await frames(page, 8); await page.keyboard.type('XY'); await frames(page, 16);
    const id = `wrapped-${mode}-large-${large}`;
    for (const key of ['z', 'y'] as const) {
      const delta = await page.evaluate(start => {
        const view = (window as any).__navigationView;
        return view.coordsAtPos(start).top - view.scrollDOM.getBoundingClientRect().top - 100;
      }, prefix.length + 90);
      await page.mouse.move(200, 320); await page.mouse.wheel({ deltaY: Math.round(delta) }); await frames(page, 12);
      assert.ok(await page.evaluate(() => {
        const v = (window as any).__navigationView, head = v.state.selection.main.head;
        const box = v.scrollDOM.getBoundingClientRect(), block = v.lineBlockAt(head);
        return v.documentTop + block.top < box.bottom && v.coordsAtPos(head).top > box.bottom + box.height;
      }), id + ': paragraph is visible but its edited visual row is over a screen away');
      const redo = key === 'y';
      const expected = redo ? text.slice(0, position) + 'XY' + text.slice(position) : text;
      await observeReveal(page, id + (redo ? '-redo-down' : '-undo-down'), () => shortcut(page, key), false,
        { head: position + (redo ? 2 : 0), documentLength: expected.length, wrapped: true });
      assert.equal(host.readHost(), expected, id);
    }
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

// Cross visible and offscreen table boundaries. Every paint must show one
// complete layout, including the active highlight and the line numbers.
async function checkHiddenSearchPaint(large: boolean) {
  const text = ['Start', '![pic](folder/hit-1.png)', 'Between',
    '|Item|Photo|\n|---|---|\n|row|![pic](folder/hit-2.png)|', 'Footer', '[label](folder/hit-3.md)',
    'More text.\n\n'.repeat(19), '|Item|Photo|\n|---|---|\n|row|![pic](folder/hit-4.png)|',
    'Last paragraph.\n\n'.repeat(15)].join('\n\n')
    + (large ? '\n\n' + 'Other paragraph.\n\n'.repeat(36_000) : '');
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const page = await browser.newPage(), host = await open(page, text, false, 'live', {
    resolveImageSrc: () => 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90"><rect width="200" height="90" fill="#20cd63"/></svg>')
  });
  try {
    await frames(page, 8);
    await page.click('[data-action="find"]'); await page.mouse.move(6, 120);
    await page.keyboard.type('hit'); await page.keyboard.press('Enter'); await frames(page, 12);
    const highlight = await page.evaluate(() => {
      const mark = document.querySelector('.cm-content .meo-search-match-active')!;
      return getComputedStyle(mark).backgroundColor.match(/\d+/g)!.map(Number);
    });
    for (const [target, reverse] of [[2, false], [1, true], [4, true], [3, true], [4, false], [1, false]] as const) {
      const label = `hidden search large=${large} target=${target}`;
      const client = await page.createCDPSession(), shots: Buffer[] = [];
      try {
        client.on('Page.screencastFrame', event => {
          void client.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
          shots.push(Buffer.from(event.data, 'base64'));
        });
        await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
        for (let i = 0; !shots.length && i < 120; i++) await frames(page, 1);
        assert.ok(shots.length, label + ': missing baseline');
        if (reverse) await page.keyboard.down('Shift');
        await page.keyboard.press('Enter');
        if (reverse) await page.keyboard.up('Shift');
        await frames(page, 16);
        await client.send('Page.stopScreencast');
      } finally { await client.detach(); }
      const visible = await page.evaluate(() => ({
        sources: (document.querySelector<HTMLElement>('.cm-content')!.innerText.match(/folder\/hit-\d/g) ?? []),
        focused: document.activeElement?.matches('.find-input'),
        active: [...document.querySelectorAll('.meo-search-match-active')].filter(el => el.getBoundingClientRect().width).length
      }));
      assert.deepEqual(visible, { sources: ['folder/hit-' + target], focused: true, active: 1 }, label);
      // Compare the gutter and the exact image/highlight footprints. Exclude
      // unrelated repaints such as the find caret and link status underlines.
      const pixels = await Promise.all(shots.map(async png => {
        const data = await sharp(png).extract({ left: 0, top: 60, width: 430, height: 840 }).removeAlpha().raw().toBuffer();
        let marked = false;
        for (let i = 0; i < data.length; i += 3) {
          if (i / 3 % 430 < 60) continue;
          if (data[i] === highlight[0] && data[i + 1] === highlight[1] && data[i + 2] === highlight[2]) marked = true;
          else if (data[i] !== 32 || data[i + 1] !== 205 || data[i + 2] !== 99) data.fill(0, i, i + 3);
        }
        assert.ok(marked, label + ': missing painted highlight');
        return data;
      }));
      const before = pixels[0], after = pixels.at(-1)!;
      assert.ok(!before.equals(after), label + ': missing painted transition');
      let switched = false;
      for (const [index, frame] of pixels.entries()) {
        if (!frame.equals(before)) switched = true;
        assert.ok(!switched || frame.equals(after), label + ': intermediate layout at frame ' + index);
      }
      paintedFrames += pixels.length;
    }
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

async function checkDistantHtmlPreview() {
  const text = await Bun.file('scripts/fixtures/github-readme/complex/README.md').text();
  assert.equal(assessLargeDocument(text).boundedEditorWork, true);
  const page = await browser.newPage(), host = await open(page, text, false, 'live', {
    resolveImageSrc: () => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="90"/>')
  });
  try {
    await page.click('[data-action="find"]'); await page.keyboard.type('assets/');
    await page.keyboard.press('Enter'); await frames(page, 28);
    assert.ok(await page.$('.meo-md-html-table .meo-md-table-search-image-source:has(.meo-search-match-active) + .meo-md-image .meo-md-image-img'),
      'The table search mark must survive replacement of the loading fallback');
    for (const attribute of ['href', 'src']) {
      await page.keyboard.press('Enter'); await frames(page, 16);
      const hit = await page.evaluate(() => {
        const line = document.querySelector('.cm-content .meo-search-match-active')?.closest('.cm-line');
        const previews = document.querySelectorAll('.meo-md-html-live-result');
        return { line: line?.textContent, count: previews.length, image: previews[0]?.querySelector('img')?.getBoundingClientRect().height };
      });
      assert.ok(hit.line?.includes(attribute + '="assets/'), 'Expected HTML ' + attribute);
      assert.equal(hit.count, 1, 'Keep the HTML preview on the first jump to ' + attribute);
      assert.ok(hit.image && hit.image > 0, 'Image remains visible below HTML source');
    }
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

try {
  for (const large of [false, true]) paintedFrames += await checkTableHistoryPaint(large);
  for (const scale of [1, 1.25, 1.5]) paintedFrames += await checkTableHistoryPaint(true, true, scale);
  for (const large of [false, true]) await checkTallTableHistory(large);
  await checkDistantHtmlPreview();
  for (const large of [true, false]) await checkHiddenSearchPaint(large);
  for (const mode of ['live', 'source'] as const) for (const large of [true, false]) {
    await checkWrappedHistory(mode, large);
    const text = Array.from({ length: large ? 8100 : 300 }, (_, i) => `Line ${String(i + 1).padStart(3, '0')} unchanged plain text.`).join('\n');
    assert.equal(assessLargeDocument(text).boundedEditorWork, large);
    const page = await browser.newPage(), host = await open(page, text, false, mode);
    try {
      const position = await page.evaluate(() => {
        const scope = window as any, view = scope.__navigationView = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        const at = view.state.doc.line(200).to;
        view.dispatch({ selection: { anchor: at }, scrollIntoView: true }); view.focus(); return at;
      });
      await frames(page, 8); await page.keyboard.type('Z'); await frames(page, 10);
      await shortcut(page, 'Home'); await frames(page, 8);
      const id = `${mode}-large-${large}`;
      await observeReveal(page, id + '-undo-down', () => shortcut(page, 'z'), false, { head: position, documentLength: text.length });
      assert.equal(host.readHost(), text);
      await shortcut(page, 'End'); await frames(page, 8);
      await observeReveal(page, id + '-redo-up', () => shortcut(page, 'y'), false, { head: position + 1, documentLength: text.length + 1 });
      assert.equal(host.readHost(), text.slice(0, position) + 'Z' + text.slice(position));
      // A visible target near an edge retains its viewport; it must not gain a
      // comfort margin merely because this is a history command.
      const wheel = await page.evaluate(() => {
        const view = (window as any).__navigationView, caret = view.coordsAtPos(view.state.selection.main.head), bounds = view.scrollDOM.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, delta: caret.bottom - (bounds.bottom - 8) };
      });
      await page.mouse.move(wheel.x, wheel.y); await page.mouse.wheel({ deltaY: wheel.delta }); await frames(page, 12);
      await observeReveal(page, id + '-undo-visible-edge', () => shortcut(page, 'z'), true, { head: position, documentLength: text.length });
      assert.equal(host.readHost(), text);
      // A newer ordinary request must still retain native caret scrolling.
      await shortcut(page, 'Home'); await frames(page, 8);
      await observeReveal(page, id + '-native-scroll', async () => {
        await page.evaluate(() => {
          const view = (window as any).__navigationView;
          view.dispatch({ selection: { anchor: view.state.doc.line(200).from }, scrollIntoView: true });
        });
      });
      await shortcut(page, 'f'); await page.waitForSelector('.find-input', { visible: true });
      await page.type('.find-input', 'Line 200'); await frames(page, 12);
      for (const fromEnd of [false, true]) {
        await page.evaluate(fromEnd => {
          const view = (window as any).__navigationView;
          view.focus(); view.dispatch({ selection: { anchor: fromEnd ? view.state.doc.length : 0 }, scrollIntoView: true });
        }, fromEnd);
        await frames(page, 8); await page.focus('.find-input');
        await observeReveal(page, id + '-search-' + fromEnd, () => page.keyboard.press('Enter'));
      }
      await page.keyboard.press('Escape');
      for (const fromEnd of [false, true]) {
        await page.evaluate(fromEnd => {
          const view = (window as any).__navigationView;
          view.focus(); view.dispatch({ selection: { anchor: fromEnd ? view.state.doc.length : 0 }, scrollIntoView: true });
        }, fromEnd);
        await frames(page, 8); await page.focus('.line-jump-input'); await page.type('.line-jump-input', '200');
        await observeReveal(page, id + '-line-jump-' + fromEnd, () => page.keyboard.press('Enter'));
      }
      const inputEdge = await page.evaluate(() => {
        const view = (window as any).__navigationView;
        view.focus(); view.dispatch({ selection: { anchor: view.state.doc.line(200).to } });
        const caret = view.coordsAtPos(view.state.selection.main.head), bounds = view.scrollDOM.getBoundingClientRect();
        return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2, delta: caret.bottom - (bounds.bottom - 8) };
      });
      await page.mouse.move(inputEdge.x, inputEdge.y); await page.mouse.wheel({ deltaY: inputEdge.delta }); await frames(page, 12);
      await observeReveal(page, id + '-enter-edge', () => page.keyboard.press('Enter'));
      assert.equal(host.readHost(), text.slice(0, position) + '\n' + text.slice(position));
      assert.deepEqual(host.errors, [], id + ': runtime errors');
    } finally { host.dispose(); await page.close(); }
  }
  assert.equal(cases, 4 * 11, 'Every mode/scale pair must execute nine navigation/input and two wrapped history cases');
  console.log(`Navigation reveal passed: ${cases} cases, distant HTML preview and 12 Live hidden search transitions, ${paintedFrames} compositor frames; history/search/line-jump/input/visible-edge/native-owner across Live/Source and ordinary/optimized Worker paths`);
} catch (error) { failure = error; throw error; }
finally { server.stop(true); if (failure === undefined) await closeTestBrowser(browser); else await closeTestBrowser(browser, failure); }
