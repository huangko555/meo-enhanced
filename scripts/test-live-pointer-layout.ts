import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { launchTestBrowser, closeTestBrowser } from './browser-test-helpers';

const build = await Bun.build({ entrypoints: ['scripts/test-mermaid-editing-entry.ts'], target: 'browser', format: 'iife' });
assert.ok(build.success, build.logs.map(String).join('\n'));
const browser = await launchTestBrowser();
let failure: unknown;
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error instanceof Error ? error.message : String(error)));
  await page.setViewport({ width: 950, height: 800 });
  await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><div id="app" class="editor-host"></div>');
  await page.addStyleTag({ path: 'webview/src/styles.css' });
  await page.addStyleTag({ content: fs.readFileSync('node_modules/katex/dist/katex.min.css', 'utf8')
    .replace(/url\((fonts\/[^)]+)\)/g, (_match, file) => `url(data:font/${path.extname(file).slice(1)};base64,${fs.readFileSync(path.join('node_modules/katex/dist', file)).toString('base64')})`) });
  await page.addStyleTag({ content: ':root{--meo-font-live:Arial;--meo-font-source:Consolas,monospace;--meo-font-live-size:16px;--meo-font-source-size:14px}' });
  await page.addStyleTag({ content: '[data-pointer-layout-target]{background:#ff00ff!important}' });
  await page.addScriptTag({ content: await build.outputs[0]!.text() });
  const frames = (count = 10) => page.evaluate(async count => {
    for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
  }, count);
  const failures: string[] = [];
  const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
  let cases = 0, paintedFrames = 0, marginFrames = 0;
  const primaryKey = process.platform === 'darwin' ? 'Meta' : 'Control';
  const wordKey = process.platform === 'darwin' ? 'Alt' : 'Control';
  if (!only || only === 'table') for (const large of [false, true]) for (const html of [false, true]) {
    const table = html ? '<table><tr><td>A</td></tr><tr><td>B</td></tr></table>'
      : '| Field | Value |\n| --- | --- |\n' + '| Key | Data |\n'.repeat(8).trimEnd();
    const before = 'Before\n\n';
    const padding = large ? '\nMore text'.repeat(12000) : '';
    const text = before + table + '\n\nAfter' + padding;
    const label = `${large ? 'large' : 'ordinary'}/${html ? 'html' : 'markdown'} table`;
    assert.equal(assessLargeDocument(text).boundedEditorWork, large, label);
    const geometry = () => page.evaluate(() => {
      const w = window as any, view = w.ed.view;
      const block = view.contentDOM.querySelector('.meo-md-html-table-shell, .meo-md-html-block');
      const r = block.getBoundingClientRect();
      // Aim between row handles, which intentionally own the rest of the left gutter.
      return { left: r.left - 4, right: r.right + 4, top: r.top + 2, bottom: r.bottom - 2,
        large: w.MermaidEditingHarness.usesLargeDocumentDerivedWorkBudget(view.state) };
    });
    const openDocument = async (source: string) => {
      await page.evaluate(text => {
        const w = window as any;
        w.ed?.destroy(); document.getElementById('app')!.replaceChildren();
        w.ed = w.MermaidEditingHarness.createEditor({ parent: document.getElementById('app'), text,
          initialMode: 'live', sourceLineNumbers: 'on', onApplyChanges() {} });
      }, source);
      await frames();
    };
    const mount = async (source: string) => {
      await openDocument(source);
      return geometry();
    };
    const bounds = await mount(text);
    assert.equal(bounds.large, large, label);
    const selection = () => page.evaluate(() => (window as any).ed.view.state.selection.ranges
      .map(({ anchor, head }: { anchor: number; head: number }) => [anchor, head]));
    const cellCaret = () => page.evaluate(() => {
      const input = document.activeElement;
      return input instanceof HTMLTextAreaElement ? [input.value, input.selectionStart, input.selectionEnd] : null;
    });
    const jump = async (key: 'Home' | 'End') => {
      await page.keyboard.down(primaryKey);
      try { await page.keyboard.press(key); } finally { await page.keyboard.up(primaryKey); }
    };
    const observeCaret = async (action: string, count = 4) => {
      const samples = await page.evaluate(async count => {
        const v = (window as any).ed.view, samples = [];
        for (let i = 0; i < count; i++) {
          await new Promise(requestAnimationFrame);
          const r = v.dom.querySelector('.cm-cursor-primary')?.getBoundingClientRect();
          samples.push({ head: v.state.selection.main.head, height: r?.height ?? 0, line: v.defaultLineHeight,
            body: document.activeElement === v.contentDOM, scroll: v.scrollDOM.scrollTop });
        }
        return samples;
      }, count);
      for (const sample of samples) assert.ok(sample.height <= sample.line * 1.5,
        label + ' ' + action + ' oversized caret ' + JSON.stringify(sample));
      marginFrames += samples.length;
      return samples;
    };
    const expectBody = async (expected: string, position: number, action: string) => {
      const samples = await observeCaret(action, 10);
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), expected, label + ' ' + action);
      assert.deepEqual(await selection(), [[position, position]], label + ' ' + action);
      assert.ok(samples.every(s => s.body && s.head === position && s.scroll === 0)
        && samples.at(-1)!.height > 0, label + ' ' + action + ' keeps body focus and viewport ' + JSON.stringify(samples));
    };
    const drag = async (x: number, from: number, to: number) => {
      await page.mouse.move(x, from);
      await page.mouse.down();
      await page.mouse.move(x, to, { steps: 5 });
      await page.mouse.up();
      await frames(3);
    };
    for (const x of [bounds.right, bounds.left]) for (const above of [true, false]) {
      const inset = x === bounds.left ? 0 : (bounds.bottom - bounds.top) / 4;
      const y = above ? bounds.top + inset : bounds.bottom - inset;
      const pos = above ? before.length - 1 : before.length + table.length + 1;
      await page.mouse.move(x, y);
      assert.ok(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y) === (window as any).ed.view.contentDOM,
        { x, y }), `${label} margin hit at ${x},${y}`);
      await page.mouse.down();
      for (const held of [true, false]) {
        if (!held) await page.mouse.up();
        const caret = (await observeCaret('held=' + held, 3)).at(-1)!;
        assert.ok(caret.height > 0 && caret.height <= caret.line * 1.5, `${label} held=${held} ${JSON.stringify(caret)}`);
        assert.equal(caret.head, pos, label);
      }
    }
    if (!large && !html) {
      fs.mkdirSync('.local/live-pointer-layout', { recursive: true });
      await page.screenshot({ path: '.local/live-pointer-layout/table-margin.png' });
    }
    const end = before.length + table.length;
    for (const count of [2, 3]) for (const above of [true, false]) {
      const pos = above ? before.length - 1 : end + 1;
      await page.mouse.click(count === 2 ? bounds.left : bounds.right, above ? bounds.top : bounds.bottom, { clickCount: count });
      await frames(2);
      assert.deepEqual(await selection(), [[pos, pos]], label + ' repeated margin click must not select hidden syntax');
    }
    const middle = (bounds.top + bounds.bottom) / 2;
    await drag(bounds.right, middle - 1, middle + 1);
    assert.deepEqual(await selection(), [[before.length - 1, before.length - 1]], label + ' two pixels of jitter cannot select a table');
    await page.keyboard.down(primaryKey);
    try {
      await page.mouse.click(bounds.right, bounds.bottom);
      await frames(2);
      assert.deepEqual(await selection(), [[before.length - 1, before.length - 1], [end + 1, end + 1]], label + ' add adjacent caret');
      await page.mouse.click(bounds.right, bounds.bottom);
      await frames(2);
      assert.deepEqual(await selection(), [[before.length - 1, before.length - 1]], label + ' toggle adjacent caret');
    } finally { await page.keyboard.up(primaryKey); }
    await page.keyboard.down('Shift');
    try {
      await page.mouse.click(bounds.right, bounds.bottom);
      assert.deepEqual(await selection(), [[before.length - 1, end]], label + ' Shift extends through the block');
      await page.mouse.click(bounds.right, bounds.top, { clickCount: 2 });
      assert.deepEqual(await selection(), [[before.length - 1, before.length]], label + ' Shift never selects a partial delimiter');
    } finally { await page.keyboard.up('Shift'); }
    await frames(3);
    assert.deepEqual(await geometry(), bounds, label + ' extending to the block edge keeps its preview in place');
    for (const forward of [true, false]) {
      const start = forward ? before.length - 1 : end + 1, edge = forward ? before.length : end;
      await page.mouse.click(bounds.right, forward ? bounds.top : bounds.bottom);
      const key = forward ? 'ArrowRight' : 'ArrowLeft';
      await page.keyboard.down('Shift');
      try {
        await page.keyboard.press(key);
        assert.deepEqual(await selection(), [[start, edge]], label + ' select the adjacent line break');
        await page.keyboard.press(key);
        assert.deepEqual(await selection(), [[start, forward ? end : before.length]], label + ' select all visible block content');
        await page.keyboard.press(forward ? 'ArrowLeft' : 'ArrowRight');
        assert.deepEqual(await selection(), [[start, edge]], label + ' shrink past the entire hidden source');
      } finally { await page.keyboard.up('Shift'); }
    }
    await drag(bounds.left, bounds.bottom, bounds.top);
    assert.deepEqual(await selection(), [[end, before.length]], label + ' reverse drag preserves block boundaries');
    for (const key of ['Backspace', 'Delete'] as const) {
      const back = key === 'Backspace';
      await page.mouse.click(bounds.right, back ? bounds.bottom : bounds.top);
      await page.keyboard.press(key);
      const removed = back ? end : before.length - 1;
      const edited = text.slice(0, removed) + text.slice(removed + 1);
      const next = back ? end + 1 : before.length - 2;
      await expectBody(edited, next, key);
      await page.keyboard.press(key);
      await expectBody(edited, next, key + ' stops at the last separator');
      assert.equal(await page.evaluate(() => (window as any).ed.undo()), true);
      await expectBody(text, back ? end + 1 : before.length - 1, key + ' undo');
      assert.equal(await page.evaluate(() => (window as any).ed.redo()), true);
      await expectBody(edited, next, key + ' redo');
      assert.equal(await page.evaluate(() => (window as any).ed.undo()), true);
      await expectBody(text, back ? end + 1 : before.length - 1, key + ' restore');
    }
    if (!html) for (const forward of [true, false]) for (const byWord of [false, true]) {
      await page.mouse.click(bounds.right, forward ? bounds.top : bounds.bottom);
      if (byWord) await page.keyboard.down(wordKey);
      try { await page.keyboard.press(forward ? 'ArrowRight' : 'ArrowLeft'); }
      finally { if (byWord) await page.keyboard.up(wordKey); }
      await frames();
      assert.deepEqual(await cellCaret(), forward ? ['Field', 0, 0] : ['Data', 4, 4], label + ' horizontal navigation enters a real cell');
    }
    await drag(bounds.right, bounds.top, bounds.bottom);
    assert.equal(await page.evaluate(() => {
      const v = (window as any).ed.view, { from, to } = v.state.selection.main;
      return v.state.sliceDoc(from, to);
    }), table, label + ' drag preserves the block boundaries');
    if (large) {
      await page.evaluate(() => (window as any).ed.scrollToLine(11000, 'center'));
      await page.waitForFunction(() => {
        const v = (window as any).ed.view;
        return v.scrollDOM.scrollTop > 10000 && !v.contentDOM.querySelector('.meo-md-html-table-shell, .meo-md-html-block');
      });
      await page.evaluate(() => (window as any).ed.scrollToLine(1, 'center'));
      await page.waitForFunction(() => {
        const v = (window as any).ed.view;
        return v.scrollDOM.scrollTop === 0 && !!v.contentDOM.querySelector('.meo-md-html-table-shell, .meo-md-html-block');
      });
      await frames();
      const again = await geometry();
      await page.mouse.click(again.right, again.bottom);
      await expectBody(text, end + 1, 'return from line 11000');
    }
    if (!html) {
      await page.click('.meo-md-html-table-wrap tbody td');
      await frames();
      assert.ok(await page.evaluate(() => document.activeElement instanceof HTMLTextAreaElement), label + ' cell focus');
      await page.keyboard.press('Home');
      await page.keyboard.type('x');
      await page.mouse.click(bounds.right, bounds.bottom);
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), text.replace('Key', 'xKey'), label + ' cell commit');
      assert.equal(await page.evaluate(() => (window as any).ed.view.state.selection.main.head), end + 2, label);
    }
    if (!large) {
      const single = await mount(table);
      for (const y of [single.top, single.bottom]) await page.mouse.click(single.right, y);
      await frames();
      assert.ok(await page.evaluate(() => !(window as any).ed.view.hasFocus), label + ' no editable line');
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), table, label);
      await drag(single.right, single.top, single.bottom);
      assert.deepEqual(await selection(), [[0, table.length]], label + ' drag still works with no adjacent line');
      await page.keyboard.press('Delete');
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), '', label + ' explicit selection can delete the table');
      assert.equal(await page.evaluate(() => (window as any).ed.undo()), true);
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), table, label + ' restore explicitly deleted table');
      assert.equal(await page.evaluate(() => (window as any).ed.redo()), true);
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), '', label + ' redo explicit deletion');
      const last = await mount(before + table);
      await page.evaluate(() => {
        const v = (window as any).ed.view;
        v.dispatch({ selection: { anchor: 4, head: 1 } });
        v.focus();
      });
      await page.mouse.click(last.right, last.bottom);
      assert.deepEqual(await selection(), [[4, 1]], label + ' no next line keeps the existing backward selection');
      await page.mouse.move(last.right, last.bottom);
      await page.mouse.down();
      await page.mouse.move(last.right, last.top, { steps: 5 });
      assert.deepEqual(await selection(), [[end, before.length]], label + ' intentional drag from document end');
      await page.mouse.move(last.right, last.bottom, { steps: 5 });
      await page.mouse.up();
      await frames(3);
      assert.deepEqual(await selection(), [[4, 1]], label + ' returning to the start cancels the table selection');
      await page.evaluate(() => {
        const v = (window as any).ed.view;
        v.dispatch({ selection: { anchor: v.state.doc.length } });
      });
      await observeCaret('document end');
      await page.keyboard.press('Backspace');
      await observeCaret('Backspace at document end');
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), before + table, label + ' protected source at document end');
      const edges = '\n' + table + '\n', empty = await mount(edges);
      for (const first of [true, false]) {
        await page.mouse.click(empty.right, first ? empty.top : empty.bottom);
        await page.keyboard.press(first ? 'Delete' : 'Backspace');
        await expectBody(edges, first ? 0 : edges.length, 'preserve the only editable line at this edge');
      }
    }
    if (!html) {
      const only = table + padding;
      await mount(only);
      await page.evaluate(() => (window as any).ed.view.focus());
      await observeCaret('initial focus');
      await page.evaluate(() => (window as any).ed.view.dispatch({ selection: { anchor: 0 } }));
      await observeCaret('document start');
      await page.keyboard.press('Delete');
      await observeCaret('Delete at document start');
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), only, label + ' protected source at document start');
      if (large) {
        await page.evaluate(() => (window as any).ed.scrollToLine(11000, 'center'));
        await page.waitForFunction(() => !document.querySelector('.meo-md-html-table-shell'));
      }
      await jump('Home');
      assert.deepEqual(await cellCaret(), ['Field', 0, 0], label + ' Ctrl+Home enters the first visible cell');
      assert.ok((await observeCaret('Ctrl+Home')).every(sample => sample.scroll === 0), label + ' document start remains visible');
      assert.equal(await page.evaluate(() => {
        const clipboardData = new DataTransfer();
        clipboardData.setData('text/plain', 'New\tHeader');
        const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
        document.activeElement!.dispatchEvent(event);
        return event.defaultPrevented;
      }), true, label + ' paste enters the table');
      const pasted = only.replace('Field | Value', 'New | Header');
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), pasted, label + ' pasted header');
      for (const action of ['undo', 'redo'] as const) {
        assert.equal(await page.evaluate(action => (window as any).ed[action](), action), true);
        await observeCaret(action + ' header paste');
        assert.equal(await page.evaluate(() => (window as any).ed.getText()), action === 'undo' ? only : pasted, label + ' ' + action);
        assert.equal((await cellCaret())?.[0], action === 'undo' ? 'Field' : 'New', label + ' header paste ' + action);
      }
      const tail = before + table + (large ? padding + '\n\n' + table : '');
      await mount(tail);
      await page.evaluate(() => (window as any).ed.view.focus());
      await jump('End');
      assert.deepEqual(await cellCaret(), ['Data', 4, 4], label + ' Ctrl+End enters the last visible cell');
      await page.keyboard.type('Z');
      await observeCaret('Ctrl+End');
      assert.deepEqual(await cellCaret(), ['DataZ', 5, 5], label + ' type after Ctrl+End');
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), tail.slice(0, -2) + 'Z |', label + ' typing only updates the last row');
      const first = await mount(only);
      await page.evaluate(() => (window as any).ed.focus());
      assert.deepEqual(await cellCaret(), ['Field', 0, 0], label + ' initial editor focus has a real input');
      await page.keyboard.type('字');
      await observeCaret('first character');
      assert.deepEqual(await cellCaret(), ['字Field', 1, 1], label + ' first character stays in the focused header');
      assert.equal(await page.evaluate(() => (window as any).ed.undo()), true);
      await frames();
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), only, label + ' undo first character');
      assert.deepEqual(await cellCaret(), ['Field', 0, 0], label + ' undo returns to the first cell');
      await page.click('.meo-md-html-table-wrap tbody td');
      await frames(3);
      await page.keyboard.press('Home');
      await page.keyboard.type('z');
      await page.mouse.click(first.right, first.top);
      await observeCaret('no adjacent line after editing');
      assert.equal(await cellCaret(), null, label + ' exit the edited cell');
      for (const action of ['commit', 'undo', 'redo'] as const) {
        if (action !== 'commit') assert.equal(await page.evaluate(action => (window as any).ed[action](), action), true);
        await observeCaret(action + ' cell', 10);
        const undo = action === 'undo';
        assert.equal(await page.evaluate(() => (window as any).ed.getText()), undo ? only : only.replace('Key', 'zKey'), label + ' ' + action);
        if (action !== 'commit') assert.deepEqual(await cellCaret(), undo ? ['Key', 0, 0] : ['zKey', 1, 1], label + ' ' + action);
      }
      const tallText = before + table + '\n| Key | Data |'.repeat(37) + '\n| Center | Cell |'
        + '\n| Key | Data |'.repeat(large ? 802 : 42) + '\n\nAfter' + padding;
      const tall = await mount(tallText);
      assert.equal(await page.evaluate(() => !!document.querySelector('table[data-meo-table-windowed]')), large,
        label + ' exercise both mounted and virtualized rows');
      await page.evaluate(() => { (window as any).ed.view.scrollDOM.scrollTop = 800; });
      await frames();
      const scrolled = await geometry(), prior = await selection();
      assert.ok(scrolled.top < 0 && scrolled.bottom > 800, label + ' both table ends are outside the viewport');
      await page.mouse.click(tall.right, 278);
      const samples = await observeCaret('tall table', 10);
      assert.ok(samples.every(s => s.scroll === 800), label + ' margin click cannot scroll to a distant end');
      assert.deepEqual(await selection(), prior, label + ' tall table selection');
      const readMiddle = async () => {
        await page.evaluate(() => (window as any).ed.scrollToLine(50, 'center'));
        const reading = (await observeCaret('center row', 12)).at(-1)!;
        assert.ok(reading.body && reading.head === tallText.indexOf('| Center') && reading.scroll > 800,
          label + ' reading a row keeps document focus');
        return reading.scroll;
      };
      for (const [key, modifier, row, caret] of [
        ['ArrowRight', null, 50, ['Center', 0, 0]], ['ArrowLeft', null, 49, ['Data', 4, 4]],
        ['ArrowUp', null, 49, ['Key', 0, 0]], ['ArrowDown', null, 51, ['Key', 0, 0]],
        ['Home', null, 50, ['Center', 0, 0]], ['End', null, 50, ['Cell', 4, 4]],
        ['Tab', null, 50, ['Center', 0, 0]], ['Tab', 'Shift', 50, ['Cell', 4, 4]],
        ['ArrowRight', 'Shift', 50, ['Center', 0, 1]], ['End', 'Shift', 50, ['Center', 0, 6]],
        ['ArrowRight', wordKey, 50, ['Center', 6, 6]]
      ] as const) {
        const top = await readMiddle(), phase = label + ' reading row ' + (modifier ?? '') + key;
        if (modifier) await page.keyboard.down(modifier);
        try { await page.keyboard.press(key); } finally { if (modifier) await page.keyboard.up(modifier); }
        assert.deepEqual(await cellCaret(), caret, phase);
        assert.equal(await page.evaluate(() => document.activeElement?.closest('tr')?.dataset.sourceLineNumber), String(row), phase);
        assert.ok((await observeCaret(phase)).every(s => Math.abs(s.scroll - top) <= 1), phase + ' keeps the viewport');
      }
      for (const key of ['PageDown', 'PageUp'] as const) {
        const from = await readMiddle(), sign = key === 'PageDown' ? 1 : -1;
        const height = await page.evaluate(() => (window as any).ed.view.scrollDOM.clientHeight);
        await page.keyboard.press(key);
        const samples = await observeCaret(key, 12), landed = samples.at(-1)!;
        assert.ok(samples.every(s => s.body && (s.scroll - from) * sign >= -1 && (s.scroll - from) * sign <= height + 1)
          && (landed.scroll - from) * sign > height / 2, label + ' one page stays within the table ' + JSON.stringify(samples));
        const line = tallText.slice(0, landed.head).split('\n').length;
        assert.ok((line - 50) * sign > 0 && Math.abs(line - 50) < 32, label + ' page addresses a nearby row');
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.closest('tr')?.dataset.sourceLineNumber), String(line));
        assert.ok((await observeCaret(key + ' enter')).every(s => Math.abs(s.scroll - landed.scroll) <= 1),
          label + ' the landing row stays in the usable viewport');
      }
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), tallText, label + ' reading keys preserve markup');
      const middleTop = await readMiddle();
      const session = await page.createCDPSession();
      const savedText = () => page.evaluate(() => (window as any).ed.getTextForSave());
      try {
        for (const cancel of [true, false]) {
          await session.send('Input.imeSetComposition', { text: '测', selectionStart: 1, selectionEnd: 1 });
          await frames(4);
          assert.deepEqual(await cellCaret(), ['测Center', 1, 1], label + ' IME belongs to the addressed cell');
          assert.equal(await savedText(), tallText, label + ' save excludes the unconfirmed candidate');
          if (cancel) {
            await session.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 });
            await frames();
            assert.equal(await savedText(), tallText, label + ' IME cancel');
            assert.deepEqual(await page.evaluate(() => (window as any).ed.getHistoryDepth()), { undo: 0, redo: 0 }, label + ' no preedit history');
            await readMiddle();
          } else await session.send('Input.insertText', { text: '测试' });
        }
      } finally { await session.detach(); }
      for (const action of ['confirm', 'undo', 'redo'] as const) {
        if (action !== 'confirm') assert.equal(await page.evaluate(action => (window as any).ed[action](), action), true);
        const undo = action === 'undo', phase = label + ' ' + action + ' IME';
        assert.ok((await observeCaret(phase, 10)).every(s => Math.abs(s.scroll - middleTop) <= 1), phase + ' keeps the row in place');
        assert.equal(await savedText(), undo ? tallText : tallText.replace('Center', '测试Center'), phase);
        assert.deepEqual(await cellCaret(), undo ? ['Center', 0, 0] : ['测试Center', 2, 2], phase);
      }
      for (const kind of ['host', 'text', 'cells'] as const) {
        await mount(tallText);
        await readMiddle();
        const phase = label + ' ' + kind + ' paste at the reading row';
        assert.equal(await page.evaluate(kind => {
          if (kind === 'host') return (window as any).ed.pastePlainText('x\ty');
          const clipboardData = new DataTransfer();
          clipboardData.setData('text/plain', kind === 'cells' ? 'x\ty' : 'abc');
          const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
          document.activeElement!.dispatchEvent(event);
          return event.defaultPrevented;
        }, kind), true, phase);
        const value = kind === 'host' ? 'x\tyCenter' : kind === 'cells' ? 'x' : 'abcCenter';
        const pasted = tallText.replace('| Center | Cell |', kind === 'cells' ? '| x | y |' : '| ' + value + ' | Cell |');
        await frames(5);
        assert.equal((await cellCaret())?.[0], value, phase);
        assert.equal(await savedText(), pasted, phase);
        for (const action of ['undo', 'redo'] as const) {
          assert.equal(await page.evaluate(action => (window as any).ed[action](), action), true);
          await observeCaret(phase + ' ' + action);
          assert.equal(await savedText(), action === 'undo' ? tallText : pasted, phase + ' ' + action);
          assert.equal((await cellCaret())?.[0], action === 'undo' ? 'Center' : value, phase + ' ' + action);
        }
      }
      if (large) {
        const longTable = '| Headers | Values |\n| --- | --- |\n'
          + Array.from({ length: 850 }, (_, i) => '| Row ' + i + ' | Item ' + i + ' |').join('\n');
        const far = padding + '\n\n' + longTable, position = far.indexOf('| Row 546 |');
        await openDocument(far);
        await page.evaluate(() => (window as any).ed.scrollToLine(12551, 'center'));
        const reading = (await observeCaret('distant row', 16)).at(-1)!;
        assert.ok(reading.body && reading.head === position && reading.scroll > 200000, 'land on the distant reading row');
        assert.ok(await page.evaluate(() => {
          const dom = (window as any).ed.view.contentDOM;
          return !!dom.querySelector(':scope > .cm-gap') && !dom.querySelector(':scope > .cm-line');
        }), 'force a native window containing only a virtual spacer and table');
        for (const key of ['Shift', 'Delete', 'Backspace'] as const) {
          await page.keyboard.press(key);
          assert.ok((await observeCaret('virtual gap ' + key)).every(s => s.body && s.head === position
            && Math.abs(s.scroll - reading.scroll) <= 1), 'the virtual spacer cannot steal the reading position');
          assert.equal(await savedText(), far, 'a gap is never a deletion target');
        }
        await page.keyboard.type('a字');
        assert.deepEqual(await cellCaret(), ['a字Row 546', 2, 2], 'first input cannot leak to document start');
        const edited = far.replace('| Row 546 |', '| a字Row 546 |');
        assert.equal(await savedText(), edited);
        for (const action of ['undo', 'redo'] as const) {
          assert.equal(await page.evaluate(action => (window as any).ed[action](), action), true);
          await observeCaret('virtual gap ' + action, 12);
          assert.equal(await savedText(), action === 'undo' ? far : edited, 'distant row ' + action);
          assert.equal(await page.evaluate(() => document.activeElement?.closest('tr')?.dataset.sourceLineNumber), '12551');
        }
        await page.evaluate(() => (window as any).ed.scrollToLine(12551, 'center'));
        await frames();
        await jump('Home');
        await expectBody(edited, 0, 'explicit document start still works across a spacer');

        await openDocument(longTable + '\n\n' + padding);
        await page.evaluate(() => (window as any).ed.scrollToLine(40, 'center'));
        let top = (await observeCaret('near table start', 12)).at(-1)!.scroll;
        assert.ok(top > 600);
        for (let i = 0; i < 4; i++) {
          await page.keyboard.press('PageUp');
          const samples = await observeCaret('repeat PageUp', 10);
          assert.ok(samples.every(s => s.scroll <= top + 1), 'PageUp at the start cannot wrap to the bottom of a table');
          top = samples.at(-1)!.scroll;
        }
        assert.equal(top, 0);
        await page.evaluate(() => (window as any).ed.scrollToLine(877, 'top'));
        await frames(16);
        const witness = () => page.evaluate(() => {
          const view = (window as any).ed.view;
          return { y: view.coordsAtPos(view.state.doc.line(877).from)?.top,
            mounted: !!view.contentDOM.querySelector('table[data-meo-table-windowed]') };
        });
        const below = await witness();
        assert.ok(!below.mounted && below.y >= 0 && below.y < 30, 'the previous page is a table placeholder');
        await page.keyboard.press('PageUp');
        await observeCaret('page into a virtual table', 14);
        const entered = await witness();
        assert.ok(entered.mounted && entered.y > 400 && entered.y < 800,
          'paging toward a table keeps the previous edge in view ' + JSON.stringify(entered));
      }
    } else if (!large) {
      for (const tag of ['<div>text</div>', '<pre>one\ntwo</pre>', '<details open><summary>Title</summary>Body</details>']) {
        const source = before + tag + '\n\nAfter', area = await mount(source);
        await page.mouse.click(area.right, area.bottom, { clickCount: 2 });
        await expectBody(source, before.length + tag.length + 1, 'double click beside ' + tag);
      }
    }
    await page.evaluate(() => { (window as any).ed.destroy(); delete (window as any).ed; });
    cases++;
  }
  if (!only || only === 'inline') for (const large of [false, true]) {
    const prefix = 'Before\n'.repeat(60);
    const suffix = '\n\nAfter\n\n[ref]: file.md\n\n[^1]: Note\n\n' + 'Following\n'.repeat(large ? 12000 : 60);
    for (const [source, size, selector, count = 1] of [
      ['[↑ 返回核心判断](#sec-1) | [↑ 返回方案总览](#sec-2)', 15, '.meo-md-link-open-btn', 2],
      ['[external](https://example.com)', 16, '.meo-md-link-open-btn'],
      ['[relative](./file.md)', 20, '.meo-md-link-open-btn'],
      ['[reference][ref]', 16, '.meo-md-link-open-btn'],
      ['https://example.com', 16, '.meo-md-link-open-btn'],
      ['<https://example.com>', 16, '.meo-md-link-open-btn'],
      ['[[Example|Alias]]', 16, '.meo-md-link-open-btn'],
      ['x[^1]', 18, '.meo-md-footnote-ref'],
      ['x $x^2$', 13, '.meo-md-math-inline']
    ] as const) {
      const text = prefix + '\n' + source + suffix, blank = prefix.length;
      const label = `${large ? 'large' : 'ordinary'}/${source}/${size}px`;
      assert.equal(assessLargeDocument(text).boundedEditorWork, large, label);
      await page.evaluate(({ text, blank, size }) => {
        const w = window as any;
        w.ed?.destroy();
        document.documentElement.style.setProperty('--meo-font-live-size', size + 'px');
        w.ed = w.MermaidEditingHarness.createEditor({ parent: document.getElementById('app'), text,
          initialMode: 'live', sourceLineNumbers: 'on', onApplyChanges() {} });
        const v = w.ed.view;
        v.focus();
        v.dispatch({ selection: { anchor: blank }, effects: v.constructor.scrollIntoView(blank, { y: 'center' }) });
      }, { text, blank, size });
      await frames();
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      const start = await page.evaluate(blank => {
        const w = window as any, v = w.ed.view, r = v.coordsAtPos(blank);
        return { x: r.left + 400, y: (r.top + r.bottom) / 2, height: v.defaultLineHeight,
          scroll: v.scrollDOM.scrollTop, top: r.top, large: w.MermaidEditingHarness.usesLargeDocumentDerivedWorkBudget(v.state) };
      }, blank);
      assert.equal(start.large, large, label);
      assert.ok(start.scroll > 100 && start.y > 100 && start.y < 650, label + ': scrolled into view');
      for (let cycle = 0; cycle < 3; cycle++) for (const enter of [true, false]) {
        // Clicking to the right lands at the boundary between text and its inline control.
        await page.mouse.click(start.x, start.y + (enter ? start.height : 0));
        const result = await page.evaluate(async ({ blank, selector }) => {
          const v = (window as any).ed.view, samples = [];
          for (let i = 0; i < 5; i++) {
            await new Promise(requestAnimationFrame);
            samples.push([v.scrollDOM.scrollTop, v.coordsAtPos(blank)?.top]);
          }
          const node = v.domAtPos(blank + 2).node;
          const line = (node.nodeType === 1 ? node : node.parentElement).closest('.cm-line');
          return { samples, head: v.state.selection.main.head, rendered: line.querySelectorAll(selector).length };
        }, { blank, selector });
        assert.ok(enter ? result.head > blank && result.head <= blank + 1 + source.length : result.head === blank, label);
        assert.equal(result.rendered, count - Number(enter), label + ': presentation');
        if (result.samples.some(([scroll, top]) => scroll !== start.scroll || top !== start.top))
          failures.push(`${label} cycle ${cycle} enter=${enter}: ${start.scroll}/${start.top} -> ${JSON.stringify(result.samples)}`);
      }
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), text, label);
      cases++;
    }
    // A real height change above the click still requires compensation.
    const longLink = '[wrap](https://example.com/' + 'section/'.repeat(40) + ')';
    const text = prefix + '\n' + longLink + ' adjacent' + suffix, after = text.indexOf('After');
    assert.equal(assessLargeDocument(text).boundedEditorWork, large);
    await page.evaluate(({ text, after }) => {
      const w = window as any;
      w.ed.destroy();
      document.documentElement.style.removeProperty('--meo-font-live-size');
      w.ed = w.MermaidEditingHarness.createEditor({ parent: document.getElementById('app'), text,
        initialMode: 'live', sourceLineNumbers: 'on', onApplyChanges() {} });
      const v = w.ed.view;
      v.focus();
      v.dispatch({ selection: { anchor: after }, effects: v.constructor.scrollIntoView(after, { y: 'center' }) });
    }, { text, after });
    await frames();
    const point = (pos: number) => page.evaluate(pos => {
      const v = (window as any).ed.view, r = v.coordsAtPos(pos);
      return { x: r.left, y: (r.top + r.bottom) / 2, top: r.top, scroll: v.scrollDOM.scrollTop };
    }, pos);
    const before = await point(after), link = await point(prefix.length + 2);
    await page.mouse.click(link.x + 5, link.y);
    await frames();
    const expanded = await point(after);
    assert.ok(expanded.top > before.top + 24 && expanded.scroll === before.scroll, 'link source wraps below the click');
    await page.mouse.click(expanded.x + 2, expanded.y);
    await frames();
    const collapsed = await point(after);
    assert.ok(collapsed.scroll < expanded.scroll - 24 && Math.abs(collapsed.top - expanded.top) <= 1,
      'collapsing wrapped source keeps the clicked line in place ' + JSON.stringify({ expanded, collapsed }));
    const adjacent = text.indexOf('adjacent'), reopen = await point(prefix.length + 2);
    await page.mouse.click(reopen.x + 5, reopen.y);
    await frames();
    const wrapped = await point(adjacent);
    assert.ok(wrapped.top > reopen.top + 24, 'neighboring text wraps in the same paragraph');
    await page.mouse.click(wrapped.x + 8, wrapped.y);
    await frames();
    const unwrapped = await point(adjacent);
    assert.ok(unwrapped.scroll < wrapped.scroll - 24 && Math.abs(unwrapped.top - wrapped.top) <= 1,
      'collapsing source retains the clicked visual row ' + JSON.stringify({ wrapped, unwrapped }));
    for (const edge of ['top', 'bottom']) {
      await page.evaluate(({ after, edge }) => {
        const v = (window as any).ed.view, r = v.coordsAtPos(after), bounds = v.scrollDOM.getBoundingClientRect();
        v.scrollDOM.scrollTop += edge === 'top' ? r.top - bounds.top - 3 : r.bottom - bounds.bottom + 3;
      }, { after, edge });
      await frames();
      const visible = await point(after);
      await page.mouse.click(visible.x + 15, visible.y);
      await frames();
      assert.equal((await point(after)).scroll, visible.scroll, 'fully visible caret near ' + edge);
    }
    cases++;
    await page.evaluate(() => {
      (window as any).ed.destroy(); delete (window as any).ed;
      document.documentElement.style.removeProperty('--meo-font-live-size');
    });
  }
  for (const [fontSize, lineHeight] of [[14, 1.5], [12, 1.25]] as const) {
    if (only && only !== 'alert') continue;
    // A scrolled document exposes drift that the top scroll limit can mask.
    const prefix = Array.from({ length: 60 }, (_, i) => 'Before ' + i).join('\n');
    const text = prefix + '\n\n> [!NOTE] Title\n\nAfter target\n\n' + prefix;
    const style = await page.addStyleTag({ content:
      `:root{--meo-font-live:Consolas,monospace;--meo-font-live-size:${fontSize}px;--meo-line-height-live:${lineHeight}}` });
    await page.evaluate(text => {
      const w = window as any;
      w.ed = w.MermaidEditingHarness.createEditor({ parent: document.getElementById('app'), text,
        initialMode: 'live', onApplyChanges() {} });
      w.ed.scrollToLine(w.ed.view.state.doc.lineAt(text.indexOf('After target')).number, 'center');
    }, text);
    await frames();
    const measure = () => page.evaluate(() => {
      const view = (window as any).ed.view;
      const title = view.dom.querySelector('.cm-line.meo-md-alert') as HTMLElement;
      const after = Array.from(document.querySelectorAll<HTMLElement>('.cm-line')).find(line => line.textContent?.includes('After target'))!;
      const rect = title.getBoundingClientRect();
      return { top: rect.top, height: rect.height, after: after.getBoundingClientRect().top,
        scroll: view.scrollDOM.scrollTop as number, rendered: !!title.querySelector('.meo-md-alert-icon') };
    });
    const start = await measure();
    assert.ok(start.rendered && start.scroll > 0 && start.top > 40 && start.after < 740);
    for (const enter of [true, false, true, false]) {
      const point = await page.evaluate(enter => {
        const needle = enter ? 'Title' : 'After target';
        const view = (window as any).ed.view;
        const r = view.coordsAtPos(view.state.doc.toString().indexOf(needle) + 2);
        return { x: r.left, y: (r.top + r.bottom) / 2 };
      }, enter);
      await page.mouse.click(point.x, point.y);
      for (let frame = 0; frame < 5; frame++) {
        await frames(1);
        const sample = await measure();
        for (const key of ['height', 'top', 'after', 'scroll'] as const) {
          assert.ok(Math.abs(sample[key] - start[key]) < 0.5,
            `Alert ${fontSize}px ${enter ? 'entry' : 'exit'} frame ${frame} changed ${key}: ${start[key]} -> ${sample[key]}`);
        }
        if (frame === 4) assert.equal(sample.rendered, !enter, 'Click must switch the alert between label and source');
      }
    }
    assert.equal(await page.evaluate(() => (window as any).ed.getText()), text);
    await page.evaluate(() => { (window as any).ed.destroy(); delete (window as any).ed; });
    await style.evaluate(element => element.remove());
    cases++;
  }
  for (const large of [false, true]) for (const kind of ['footnote', 'math'] as const) {
    if (only && only !== kind) continue;
    for (const length of kind === 'footnote' ? [1, 8] : [1, 26]) {
      if (process.argv.includes('--minimal') && length !== 1) continue;
      const block = kind === 'footnote' ? (length === 1 ? '' : length === 8 ? '# ' : '')
        + 'CLICK HERE with a footnote[^long-note-reference].' + (length === 26 ? ' More prose with note[^long-note-reference].'.repeat(8) : '')
        : '$$\n' + Array.from({ length }, () => '\\frac{a+b}{c+d}').join(' + ') + '\n$$';
      const prefix = Array.from({ length: 40 }, (_, i) => `Before paragraph ${i}\n`).join('\n') + '\n'
        + (kind === 'footnote' ? 'PREVIOUS ' + 'text[^long-note-reference] '.repeat(20) + '\n\n' : '');
      const text = prefix + block + '\n\nAFTER TARGET\n\n' + Array.from({ length: large ? 12000 : 60 }, (_, i) => `Following ${i}\n`).join('\n')
        + '\n[^long-note-reference]: Note.';
      const label = `${large ? 'large' : 'ordinary'}/${kind}/${length}`;
      assert.equal(assessLargeDocument(text).boundedEditorWork, large, label + ': production size policy');
      const body = prefix.length + (kind === 'math' ? 3 : length === 8 ? 2 : 0);
      const after = text.indexOf('AFTER TARGET');
      await page.evaluate(text => {
        const w = window as any;
        w.ed?.destroy(); document.getElementById('app')!.replaceChildren();
        w.ed = w.MermaidEditingHarness.createEditor({ parent: document.getElementById('app'), text,
          initialMode: 'live', sourceLineNumbers: 'on', onApplyChanges() {} });
      }, text);
      await frames(16);
      assert.equal(await page.evaluate(() => (window as any).MermaidEditingHarness.usesLargeDocumentDerivedWorkBudget(
        (window as any).ed.view.state)), large, label + ': actual derived-work budget');
      const snapshot = () => page.evaluate(({ body, after }) => {
        const v = (window as any).ed.view;
        const rows = [body, after].map(pos => {
          const r = v.coordsAtPos(pos);
          const n = v.state.doc.lineAt(pos).number;
          const gutter = Array.from((v.dom as HTMLElement).querySelectorAll<HTMLElement>('.cm-lineNumbers > .cm-gutterElement'))
            .find(e => e.textContent === String(n) && getComputedStyle(e).visibility !== 'hidden');
          const node = v.domAtPos(pos).node;
          const line = (node.nodeType === 1 ? node : node.parentElement)?.closest('.cm-line');
          return { top: r?.top, bottom: r?.bottom, lineTop: line?.getBoundingClientRect().top,
            gutter: gutter?.getBoundingClientRect().top, hidden: gutter?.classList.contains('meo-md-hide-line-number'), n };
        });
        return { rows, scroll: v.scrollDOM.scrollTop, head: v.state.selection.main.head,
          refs: v.dom.querySelectorAll('.meo-md-footnote-ref').length,
          editing: !!v.dom.querySelector('.meo-math-live-result') };
      }, { body, after });
      const center = async (pos: number) => {
        await page.evaluate(pos => { const v = (window as any).ed.view; v.dispatch({ effects: v.constructor.scrollIntoView(pos, { y: 'center' }) }); }, pos);
        await frames();
      };
      const click = async (pos: number, retain = false) => {
        const point = await page.evaluate(pos => { const r = (window as any).ed.view.coordsAtPos(pos)!;
          return { x: Math.ceil(r.left + 2), y: Math.floor((r.top + r.bottom) / 2) }; }, pos);
        const before = await snapshot();
        const top = retain ? await page.evaluate(({ pos, needle }) => {
          const w = window as any, v = w.ed.view, dom = v.domAtPos(pos).node;
          const line = (dom.nodeType === 1 ? dom : dom.parentElement).closest('.cm-line');
          const mark = () => { for (const row of v.contentDOM.querySelectorAll('.cm-line'))
            if (row.textContent.includes(needle) && !row.hasAttribute('data-pointer-layout-target')) row.setAttribute('data-pointer-layout-target', ''); };
          mark(); w.pointerLayoutObserver = new MutationObserver(mark);
          w.pointerLayoutObserver.observe(v.contentDOM, { childList: true, subtree: true, attributes: true,
            attributeFilter: ['data-pointer-layout-target'] });
          return line.getBoundingClientRect().top;
        }, { pos, needle: kind === 'footnote' ? 'CLICK HERE' : 'AFTER TARGET' }) : 0;
        const client = retain ? await page.createCDPSession() : null, paints: string[] = [];
        if (client) {
          client.on('Page.screencastFrame', event => { paints.push(event.data); void client.send('Page.screencastFrameAck', { sessionId: event.sessionId }); });
          await frames(3); await client.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 }); await frames(2);
        }
        assert.ok(point.y > 40 && point.y < 780, label + ': visible pointer target');
        await page.mouse.move(point.x, point.y); await page.mouse.down(); await frames(3);
        const held = await snapshot();
        if (Math.abs(held.rows[kind === 'footnote' ? 0 : 1]!.top! - before.rows[kind === 'footnote' ? 0 : 1]!.top!) > 2)
          failures.push(`${kind}/${length}: held pointer moves target ${JSON.stringify({ before, held })}`);
        await page.mouse.up();
        const samples = [];
        for (let i = 0; i < 12; i++) { await frames(1); samples.push(await snapshot()); }
        if (client) {
          await client.send('Page.stopScreencast'); await client.detach();
          assert.ok(paints.length >= 2, label + ': observe actual compositor frames');
          for (const encoded of paints) {
            const { data, info } = await sharp(Buffer.from(encoded, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
            let paintedTop = -1;
            for (let y = 0; y < info.height && paintedTop < 0; y++) {
              let count = 0;
              for (let x = 0; x < info.width; x++) {
                const i = (y * info.width + x) * info.channels;
                if (data[i]! > 240 && data[i + 1]! < 20 && data[i + 2]! > 240) count++;
              }
              if (count > 100) paintedTop = y;
            }
            assert.ok(paintedTop >= 0 && Math.abs(paintedTop - Math.round(top)) <= 2,
              label + ': painted pointer target moved ' + JSON.stringify({ top, paintedTop }));
            paintedFrames++;
          }
          await page.evaluate(() => { (window as any).pointerLayoutObserver.disconnect();
            document.querySelector('[data-pointer-layout-target]')?.removeAttribute('data-pointer-layout-target'); });
        }
        return samples;
      };
      await center(body);
      if (kind === 'footnote') {
        await page.evaluate(pos => { const v = (window as any).ed.view; v.dispatch({ selection: { anchor: pos } }); v.focus(); }, text.indexOf('PREVIOUS'));
        await frames(); await center(body);
      }
      const reading = await snapshot();
      const entered = await click(body, kind === 'footnote');
      const entry = entered.at(-1)!;
      if (kind === 'footnote') {
        if (Math.abs(entry.rows[0]!.top! - reading.rows[0]!.top!) > 2)
          failures.push(`${kind}/${length}: click moves line ${JSON.stringify({ reading, entry })}`);
      } else {
        // Inspect actual document line numbers while source is expanded.
        assert.ok(entry.editing, label + ': formula source entered');
        for (const sample of entered) for (const row of sample.rows) {
          if (row.top !== undefined && row.top > 0 && row.top < 780 && (row.gutter === undefined || row.hidden
            || row.lineTop === undefined || Math.abs(row.lineTop - row.gutter) > 1))
            failures.push(`${kind}/${length}: entry gutter drift ${JSON.stringify(sample)}`);
        }
        await center(after);
        const before = await snapshot();
        const exited = await click(after, true);
        for (const sample of exited) {
          if (Math.abs(sample.rows[1]!.top! - before.rows[1]!.top!) > 2)
            failures.push(`${kind}/${length}: exit moves target ${JSON.stringify({ before, sample })}`);
          const row = sample.rows[1]!;
          if (row.gutter === undefined || row.hidden || row.lineTop === undefined || Math.abs(row.lineTop - row.gutter) > 1)
            failures.push(`${kind}/${length}: exit gutter drift ${JSON.stringify(sample)}`);
        }
        assert.equal(exited.at(-1)!.editing, false, label + ': formula source retired');
      }
      assert.equal(await page.evaluate(() => (window as any).ed.getText()), text, label + ': text unchanged');
      const final = await snapshot(), target = kind === 'footnote' ? body : after;
      assert.ok(final.head >= target && final.head < target + 12, label + ': clicked text owns the caret');
      fs.mkdirSync('.local/live-pointer-layout', { recursive: true });
      await page.screenshot({ path: `.local/live-pointer-layout/${label.replaceAll('/', '-')}.png` });
      cases++;
    }
  }
  assert.deepEqual([...new Set(failures)], []);
  assert.deepEqual(errors, []);
  console.log(`Live pointer layout passed: ${cases} ordinary/large cases, ${marginFrames} block margin samples and ${paintedFrames} painted frames`);
} catch (error) { failure = error; }
if (failure === undefined) await closeTestBrowser(browser); else await closeTestBrowser(browser, failure);
