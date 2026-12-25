import assert from 'node:assert/strict';
import sharp from 'sharp';
import type { Page } from 'puppeteer-core';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { browser, frames, open } from './input-presentation-test-helpers';
import { readingFramesInPresentationOrder } from './reading-paint-test-helpers';

export async function expectHost(page: Page, read: () => string, expected: string, label: string) {
  // A cell commits after its quiet interval, independent of the display rate.
  const deadline = performance.now() + 3000;
  while (read() !== expected && performance.now() < deadline) await frames(page, 2);
  const actual = read();
  if (actual === expected) return;
  let at = 0;
  while (at < actual.length && actual[at] === expected[at]) at++;
  assert.fail(`${label}: Host differs at ${at} (${actual.length}/${expected.length}), `
    + JSON.stringify([actual.slice(at, at + 24), expected.slice(at, at + 24)]));
}

const table = (id: string, rows: number) => [
  `| ${id}Title | 容器与信息 | 关键内容 | 补充信息 |`, '| --- | --- | --- | --- |',
  ...Array.from({ length: rows }, (_, i) =>
    `| **${id}row${i}** | ${('蓝色的内容和代码示例 \`foo\`，文字' + i + '。<br>').repeat(9)} | `
    + `${id}item${i} ${'有序条目 **标题** 排版。<br>'.repeat(11)} | final |`)
].join('\n');

async function edit(page: Page, targetText: string, digits: string) {
  await page.evaluate(targetText => {
    const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
    const pos = view.state.doc.toString().indexOf(targetText);
    const anchor = targetText === 'Quotation' ? pos + targetText.length : view.state.doc.lineAt(pos).from - 2;
    view.focus();
    view.dispatch({ selection: { anchor }, scrollIntoView: true });
  }, targetText);
  await frames(page, 8);
  if (targetText !== 'Quotation') {
    const point = () => page.evaluate(targetText => {
      const input = [...document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea')]
        .find(input => input.value.startsWith(targetText))!;
      const box = input.closest('th,td')!.getBoundingClientRect();
      return { x: box.left + 12, y: box.top + 13 };
    }, targetText);
    await page.mouse.move(330, 340);
    await page.mouse.wheel({ deltaY: Math.round((await point()).y - 213) });
    await frames(page, 15);
    const { x, y } = await point();
    await page.mouse.click(x, y);
    await page.evaluate(targetText => {
      const input = document.activeElement;
      if (!(input instanceof HTMLTextAreaElement) || !input.value.startsWith(targetText)) throw Error('Missed ' + targetText);
      input.setSelectionRange(targetText.length, targetText.length);
    }, targetText);
  }
  await page.keyboard.sendCharacter(digits);
  await page.waitForFunction(digits => {
    const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
    return view.state.doc.toString().includes(digits);
  }, {}, targetText + digits);
  await frames(page, 12);
}

export async function replay(page: Page, key: 'z' | 'y') {
  await page.keyboard.down('Control');
  try { await page.keyboard.press(key); } finally { await page.keyboard.up('Control'); }
}

// The document and its native caret must switch together even when the
// destination is still offscreen. Do not request CodeMirror measurements here:
// forcing layout could hide a one-frame gap in the concurrent paint check.
async function observeReplayCaret(page: Page, expected: string, targetText: string, end: number) {
  const head = expected.indexOf(targetText) + end;
  return page.evaluateHandle(({ expected, targetText, end, head }) => {
    const content = document.querySelector<HTMLElement>('.editor-host .cm-content')!;
    const view = (content as any).cmTile.root.view;
    const before = view.state.doc;
    let accepted: unknown, frames = 0, failure: string | undefined;
    const sample = () => {
      const { doc, selection } = view.state;
      if (doc !== before || accepted) {
        if (doc !== accepted) {
          if (doc.toString() !== expected) failure ??= 'unexpected document';
          accepted = doc;
        }
        const active = document.activeElement, native = document.getSelection();
        const correct = targetText === 'Quotation'
          ? active === content && native?.isCollapsed && native.focusNode && content.contains(native.focusNode)
            && view.posAtDOM(native.focusNode, native.focusOffset) === head
          : active instanceof HTMLTextAreaElement && active.value.startsWith(targetText)
            && active.selectionStart === end && active.selectionEnd === end;
        if (!correct || selection.ranges.length !== 1 || selection.main.head !== head || !selection.main.empty)
          failure ??= JSON.stringify({ frame: frames, expected: head, actual: selection.main.head,
            active: active?.tagName, caret: active instanceof HTMLTextAreaElement ? active.selectionStart : native?.focusOffset });
        frames++;
      }
      frame = requestAnimationFrame(sample);
    };
    let frame = requestAnimationFrame(sample);
    return () => { cancelAnimationFrame(frame); return { frames, failure }; };
  }, { expected, targetText, end, head });
}

// RAF observers can run before CodeMirror's measure/write phase, or miss a
// compositor-only scroll. Compare actual painted text in the unchanged column,
// sticky header and gutter. Ignore the editing column and the blinking caret.
async function observeCrossing(page: Page, key: 'z' | 'y', label: string) {
  const client = await page.createCDPSession(), shots: { time: number; png: Buffer }[] = [], acks: Promise<unknown>[] = [];
  let ackError: unknown;
  const readCaret = () => page.evaluate(() => {
    const view: import('@codemirror/view').EditorView = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
    if (document.activeElement !== view.contentDOM) return null;
    const rect = view.coordsAtPos(view.state.selection.main.head);
    return rect && { x: rect.left, top: rect.top, bottom: rect.bottom };
  });
  const beforeCaret = await readCaret();
  try {
    client.on('Page.screencastFrame', event => {
      acks.push(client.send('Page.screencastFrameAck', { sessionId: event.sessionId })
        .catch(error => { ackError ??= error; }));
      shots.push({ time: event.metadata.timestamp ?? NaN, png: Buffer.from(event.data, 'base64') });
    });
    await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    for (let i = 0; !shots.length && i < 120; i++) await frames(page, 1);
    assert.ok(shots.length, label + ': missing baseline');
    await replay(page, key);
    await new Promise(resolve => setTimeout(resolve, 350));
    await frames(page, 10);
    await client.send('Page.stopScreencast');
  } finally {
    // A final frame can arrive while awaiting an earlier acknowledgement.
    // Close this session's listener first, then drain every accepted frame.
    client.removeAllListeners('Page.screencastFrame');
    await Promise.all(acks);
    await client.detach();
  }
  if (ackError) throw ackError;
  // Only ignore the real one-pixel blinking caret at the two accepted
  // positions. A caret at an unrelated intermediate position still counts.
  const carets = [beforeCaret, await readCaret()];
  const cssWidth = page.viewport()!.width;
  const mask = await Promise.all(readingFramesInPresentationOrder(shots).map(async ({ png: shot }) => {
    const { width: screenWidth, height } = await sharp(shot).metadata();
    const scale = screenWidth! / cssWidth;
    const top = Math.ceil(40 * scale), width = Math.floor(353 * scale);
    const pixels = await sharp(shot).extract({ left: 0, top, width, height: height! - top }).greyscale().raw().toBuffer();
    for (let i = 0; i < pixels.length; i++) {
      const x = i % width, y = top + Math.floor(i / width);
      pixels[i] = (x < 50 * scale || x > 190 * scale) && pixels[i] > 90
        && !carets.some(c => c && x >= Math.round(c.x * scale) && x < Math.round(c.x * scale) + Math.ceil(scale)
          && y >= Math.floor(c.top * scale) && y <= Math.ceil(c.bottom * scale)) ? 1 : 0;
    }
    return pixels;
  }));
  const difference = (a: Buffer, b: Buffer) => {
    assert.equal(a.length, b.length, label + ': compositor surface resized during replay');
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) changed++;
    return changed;
  };
  const before = mask[0], after = mask.at(-1)!;
  assert.ok(difference(before, after) > 1000, label + ': missing painted transition');
  let switched = false;
  for (const [index, frame] of mask.entries()) {
    // A line number can change emphasis when focus leaves the old row.
    if (difference(frame, before) > 4) switched = true;
    if (switched) assert.ok(difference(frame, after) <= 4,
      `${label}: incomplete or intermediate paint ${index}/${mask.length} (${difference(frame, after)} pixels)`);
  }
  return shots.length;
}

export async function checkTableHistoryPaint(large: boolean, distant = false, deviceScaleFactor = 1) {
  const gap = distant ? ['Between tables.\n'.repeat(160)] : [];
  const text = ['# Title', 'intro text.\n'.repeat(35), table('A', 10), ...gap, '## Middle', table('B', 8), ...gap,
    '## Heading before text', '> **Quotation** short `number` text ' + '这个段落会在进入编辑状态时揭示标记，说明内容增长时的变化。'.repeat(3),
    ...gap, table('C', 10), 'After table.\n' + 'Extra text.\n'.repeat(large ? 8200 : 40)].join('\n\n');
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const page = await browser.newPage();
  await page.evaluateOnNewDocument(() => {
    const w = window as any, send = Worker.prototype.postMessage;
    w.tableWorkerContexts = 0;
    Worker.prototype.postMessage = function(message: any, ...rest: any[]) {
      if (message?.blocks === true && typeof message.id === 'number') w.tableWorkerContexts++;
      return send.call(this, message, ...rest);
    };
  });
  const host = await open(page, text, false, 'live', { outlineVisible: true });
  let paints = 0;
  try {
    await page.setViewport({ width: 1000, height: 650, deviceScaleFactor });
    await frames(page, 10);
    const revisions = [text], targetTexts = ['Aitem4', 'BTitle', 'Quotation', 'Citem6'];
    const edits = ['6'.repeat(100), '666', '6'.repeat(15), '666'];
    for (const [index, targetText] of targetTexts.entries()) {
      revisions.push(revisions.at(-1)!.replace(targetText, targetText + edits[index]));
      await edit(page, targetText, edits[index]);
      await expectHost(page, host.readHost, revisions.at(-1)!, targetText + ': exact input');
    }
    await page.mouse.move(450, 12);
    for (const key of ['z', 'y'] as const) for (let step = 0; step < targetTexts.length; step++) {
      const index = key === 'z' ? targetTexts.length - step - 1 : step;
      const label = `table history large=${large} distant=${distant} scale=${deviceScaleFactor} ${key}/${targetTexts[index]}`;
      const expected = revisions[index + Number(key === 'y')], targetText = targetTexts[index];
      const end = targetText.length + (key === 'y' ? edits[index].length : 0);
      const caret = (targetText === 'Quotation' ? expected.indexOf(targetText) : 0) + end;
      const probe = await observeReplayCaret(page, expected, targetText, end);
      try {
        if (step) paints += await observeCrossing(page, key, label);
        else { await replay(page, key); await frames(page, 22); }
        await expectHost(page, host.readHost, expected, label + ': exact host text');
        const observation = await probe.evaluate(stop => stop());
        assert.ok(observation.frames >= 3, label + ': missing accepted caret frames');
        assert.equal(observation.failure, undefined, label + ': intermediate focus or selection');
      } finally { await probe.dispose(); }
      const target = await page.evaluate(() => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        const input = document.activeElement;
        if (input instanceof HTMLTextAreaElement) {
          const rect = input.getBoundingClientRect(), bounds = view.scrollDOM.getBoundingClientRect();
          return { value: input.value, start: input.selectionStart, end: input.selectionEnd,
            visible: rect.top >= bounds.top && rect.bottom <= bounds.bottom + 1 };
        }
        const rect = view.coordsAtPos(view.state.selection.main.head), bounds = view.scrollDOM.getBoundingClientRect();
        return { value: view.hasFocus ? 'Quotation' : '', start: view.state.selection.main.anchor,
          end: view.state.selection.main.head, visible: rect && rect.top >= bounds.top && rect.bottom <= bounds.bottom };
      });
      assert.ok(target.value.startsWith(targetText) && target.start === caret && target.end === caret && target.visible,
        label + ': native focus and caret ' + JSON.stringify(target));
    }
    // Release Ctrl and type before the Worker can publish the final replay.
    // An old textarea must never receive the character intended for prose.
    await page.keyboard.down('Control');
    try { await page.keyboard.press('z'); await page.keyboard.press('z'); }
    finally { await page.keyboard.up('Control'); }
    await page.keyboard.type('!');
    await frames(page, 25);
    await expectHost(page, host.readHost, revisions[2].replace('Quotation', 'Quotation!'), 'Immediate typing after a history burst');
    assert.equal(await page.evaluate(() => (window as any).tableWorkerContexts > 0), large, 'Actual Markdown Worker path');
    assert.deepEqual(host.errors, []);
    return paints;
  } finally { host.dispose(); await page.close(); }
}

export async function holdMarkdownWorker(page: Page) {
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage, waiting: Array<() => void> = [];
    Worker.prototype.postMessage = function (message: any, ...args: any[]) {
      if (message?.blocks === true && typeof message.id === 'number') {
        const received = (event: MessageEvent) => {
          if (event.data?.id !== message.id || event.data?.kind !== 'blocks') return;
          this.removeEventListener('message', received);
          (window as any).receivedHeldBlocks = true;
        };
        this.addEventListener('message', received);
        waiting.push(() => send.call(this, message, ...args));
      } else send.call(this, message, ...args);
    };
    (window as any).releaseWorker = () => {
      Worker.prototype.postMessage = send;
      for (const resume of waiting) resume();
      return waiting.length;
    };
  });
  return async () => {
    assert.ok(await page.evaluate(() => (window as any).releaseWorker()) > 0, 'Must race the real Markdown Worker');
    await page.waitForFunction(() => (window as any).receivedHeldBlocks, { timeout: 5000 });
  };
}

/** A long table may have been reduced to its height since the edit. Hold the
 * next real Worker request to make the first keystroke race deterministic. */
export async function checkWindowedTableHistory() {
  for (const roundTrip of [false, true]) await checkWindowedHistoryBurst(roundTrip);
}

async function checkWindowedHistoryBurst(roundTrip: boolean) {
  const body = Array.from({ length: 1200 }, (_, i) => `| item${i} | 信息 | long content | example |`).join('\n');
  const text = ['# Title', 'Before.\n'.repeat(120), '## Middle', table('B', 4) + '\n' + body, 'After table.\n'.repeat(160),
    '> **Quotation** normal text.', 'Another.\n'.repeat(160), table('C', 10), 'Extra text.\n'.repeat(8200)].join('\n\n');
  assert.ok(assessLargeDocument(text).boundedEditorWork);
  const page = await browser.newPage();
  const host = await open(page, text, false, 'live', { outlineVisible: true });
  try {
    await page.setViewport({ width: 1000, height: 650, deviceScaleFactor: 1 });
    await frames(page, 10);
    let expected = text;
    for (const targetText of ['BTitle', 'Quotation', 'Citem6']) {
      await edit(page, targetText, '666');
      expected = expected.replace(targetText, targetText + '666');
      await expectHost(page, host.readHost, expected, targetText + ': staging edit');
    }
    assert.equal(await page.$('table[data-meo-table-windowed]'), null, 'Expected a retired table');
    const releaseWorker = await holdMarkdownWorker(page);
    await page.keyboard.down('Control');
    try {
      const undoThree = async () => { for (let i = 0; i < 3; i++) await page.keyboard.press('z'); };
      if (roundTrip) {
        await undoThree();
        await expectHost(page, host.readHost, text, 'Undo through an unmounted table');
        await page.keyboard.press('y');
        await page.keyboard.down('Shift');
        try { await page.keyboard.press('z'); } finally { await page.keyboard.up('Shift'); }
        await page.keyboard.press('y');
        await expectHost(page, host.readHost, expected, 'Both redo shortcuts while parsing is pending');
      }
      await undoThree();
    } finally { await page.keyboard.up('Control'); }
    await page.keyboard.type('!');
    const focus = () => page.evaluate(() => {
      const input = document.activeElement;
      if (!(input instanceof HTMLTextAreaElement) || !input.closest('table[data-meo-table-windowed]')) return null;
      const bounds = input.closest('.cm-scroller')!.getBoundingClientRect(), rect = input.getBoundingClientRect();
      return { value: input.value, start: input.selectionStart, end: input.selectionEnd,
        visible: rect.top >= bounds.top && rect.bottom <= bounds.bottom };
    });
    const layout = () => page.evaluate(() => {
      const input = document.activeElement!;
      const title = [...document.querySelectorAll<HTMLElement>('.cm-line.meo-md-h2')].find(e => e.textContent?.includes('Middle'));
      if (!title) throw Error('Missing styled heading above the remounted header');
      const rect = title.getBoundingClientRect();
      return [input.closest('.cm-scroller')!.scrollTop, input.getBoundingClientRect().top, rect.top, rect.height];
    });
    const accepted = { value: 'BTitle!', start: 7, end: 7, visible: true };
    assert.deepEqual(await focus(), accepted, 'Immediate input must already belong to the remounted header');
    const before = await layout();
    await frames(page, 3);
    assert.deepEqual(await layout(), before, 'No transient heading or row resize while waiting for syntax');
    await releaseWorker();
    await expectHost(page, host.readHost, text.replace('BTitle', 'BTitle!'), 'Typing after three fast Undo steps');
    await frames(page, 18);
    assert.deepEqual(await focus(), accepted, 'Worker publication must keep the new selection');
    assert.deepEqual(await layout(), before, 'Worker publication must keep the heading and active header in place');
    await replay(page, 'z');
    await expectHost(page, host.readHost, text, 'Undo only the new input');
    await replay(page, 'y');
    await expectHost(page, host.readHost, text.replace('BTitle', 'BTitle!'), 'Redo the new input');
    await frames(page, 18);
    assert.deepEqual(await focus(), accepted, 'Redo restores the new caret');
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

export async function checkTallTableHistory(large: boolean) {
  const prefix = '# Title\n\n' + 'Before.\n'.repeat(34) + '\n| Short | Lines | Wrapped |\n| --- | --- | --- |\n| ';
  const lines = Array.from({ length: 72 }, (_, i) => 'row' + i + ' **title** 更多内容').join('<br>');
  const wrapped = '自动换行和行高。'.repeat(240);
  let text = prefix + 'First | ' + lines + ' | ' + wrapped + ' |\n| Next | Sub | Entries |\n\n'
    + 'After.\n'.repeat(large ? 8400 : 70);
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const page = await browser.newPage(), host = await open(page, text, false, 'live', { outlineVisible: true });
  try {
    await page.setViewport({ width: 900, height: 640, deviceScaleFactor: 1 });
    await page.evaluate(anchor => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      view.focus(); view.dispatch({ selection: { anchor }, scrollIntoView: true });
    }, prefix.indexOf('|') - 2);
    await frames(page, 12);
    const cellAt = (col: number) => page.evaluate(col => {
      const cell = document.querySelector<HTMLElement>(`.meo-md-html-table td[data-table-row="1"][data-table-col="${col}"]`)!;
      const r = cell.getBoundingClientRect(), input = cell.querySelector('textarea')!;
      return { x: r.left + 12, top: r.top, height: r.height, value: input.value, caret: input.selectionStart,
        active: input === document.activeElement, scroll: cell.closest('.cm-scroller')!.scrollTop };
    }, col);
    await page.mouse.move(200, 300);
    for (const col of [0, 2]) {
      const placeRow = async (y: number) => {
        await page.mouse.wheel({ deltaY: Math.round((await cellAt(col)).top - y) });
        await frames(page, 14);
      };
      await placeRow(150);
      const before = await cellAt(col);
      assert.ok(before.height > 1200, 'Adjacent text stretches this row beyond two viewports');
      await page.mouse.click(before.x, before.top + 13);
      await frames(page, 3);
      assert.ok((await cellAt(col)).active, 'Actual tall-cell pointer entry');
      const caret = col ? Math.round(before.value.length * .54) : before.value.length;
      await page.evaluate(caret => (document.activeElement as HTMLTextAreaElement).setSelectionRange(caret, caret), caret);
      await page.keyboard.type('Q'); await frames(page, 26);
      const at = text.indexOf(before.value) + caret;
      const edited = text.slice(0, at) + 'Q' + text.slice(at);
      const accepted = await cellAt(col);
      await expectHost(page, host.readHost, edited, `tall input large=${large} column=${col}`);
      for (const key of ['z', 'y'] as const) {
        await placeRow(col ? 145 : 800);
        const label = `tall cell large=${large} column=${col} ${key}`;
        const start = await cellAt(col);
        await page.evaluate(() => {
          const w = window as any, scroll = document.querySelector('.editor-host .cm-scroller')!;
          w.tallTrace = [scroll.scrollTop];
          const sample = () => { w.tallTrace.push(scroll.scrollTop); w.tallFrame = requestAnimationFrame(sample); };
          sample();
        });
        await replay(page, key); await frames(page, 40);
        const trace: number[] = await page.evaluate(() => {
          const w = window as any; cancelAnimationFrame(w.tallFrame); return w.tallTrace;
        });
        const end = await cellAt(col);
        await expectHost(page, host.readHost, key === 'z' ? text : edited, label);
        assert.ok(end.active && end.caret === caret + Number(key === 'y'), label + ': correct native caret');
        assert.ok(Math.abs(end.scroll - start.scroll) > 50 && trace.every(top =>
          Math.abs(top - start.scroll) <= 1 || Math.abs(top - end.scroll) <= 1)
          && trace.slice(trace.findIndex(top => Math.abs(top - end.scroll) <= 1)).every(top => Math.abs(top - end.scroll) <= 1),
        label + ': expected one reveal, saw ' + JSON.stringify(trace));
        if (col) assert.ok(Math.abs(end.scroll - accepted.scroll) < 80, label + ': return to the edited visual row');
        else assert.ok(end.top >= 65 && end.top < 590, label + ': short cell must be visible below sticky chrome');
      }
      text = edited;
    }
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}
