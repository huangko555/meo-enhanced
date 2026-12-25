import assert from 'node:assert/strict';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { browser, frames, open } from './input-presentation-test-helpers';
import { expectHost, holdMarkdownWorker, replay } from './history-table-paint';
import { assertHistoryCoverage, assertHistoryRoundTrip, captureHistoryInteraction, type HistoryInteractionState } from './history-interaction-contract';

const selection = (start: number, end = start, backward = false) => ({ start, end, backward });
const source = (value: string) => value.replaceAll('<br>\n', '<br>');

/** A text diff cannot disambiguate positions within a run of identical
 * digits. Check both native selection endpoints and the Markdown head. */
export async function checkCellHistorySelection() {
  const labels: string[] = [];
  for (const large of [false, true]) await checkCellSelections(large, labels);
  assertHistoryCoverage(labels);
}

async function checkCellSelections(large: boolean, labels: string[]) {
  const original = '0666666 tail', lines = 'ab6<br>\n8888888 后半段';
  const cases = [
    { key: 'type', before: selection(3), after: selection(5), value: '066666666 tail' },
    { key: '六', before: selection(2, 5, true), after: selection(3), value: '06六66 tail' },
    { key: 'X', before: selection(1, 6), after: selection(2), value: '0X6 tail' },
    { key: 'Backspace', before: selection(3), after: selection(2), value: '066666 tail' },
    { key: 'Delete', before: selection(3), after: selection(3), value: '066666 tail' },
    { key: 'ime', before: selection(3), after: selection(4), value: '066六6666 tail' },
    { key: 'bold', before: selection(3, 6, true), after: selection(5, 8, true), value: '066**666**6 tail' },
    { key: 'break', before: selection(3, 5, true), after: selection(8), value: '066<br>\n66 tail' },
    { key: '(', before: selection(7), after: selection(8), value: '0666666() tail' },
    { key: '合并', initial: lines, before: selection(2, 9, true), after: selection(4), value: 'ab合并888888 后半段' },
    { key: '88', initial: lines, before: selection(11), after: selection(13), value: 'ab6<br>\n888888888 后半段' },
    { key: 'cut', initial: lines, before: selection(2, 10, true), after: selection(2), value: 'ab88888 后半段' },
    { key: 'paste', before: selection(2, 6, true), after: selection(5), value: '06无格式6 tail' },
    { key: 'multiline paste', before: selection(2, 6, true), after: selection(9), value: '06中<br>\n后6 tail' },
    { key: 'ime', before: selection(2, 5, true), after: selection(3), value: '06六66 tail' },
    { key: 'Backspace', initial: lines, before: selection(8), after: selection(3), value: 'ab68888888 后半段' },
    { key: 'Delete', initial: lines, before: selection(3), after: selection(3), value: 'ab68888888 后半段' },
    { key: '六', initial: 'a👩‍💻b', before: selection(6), after: selection(7), value: 'a👩‍💻六b' },
    { key: '（', before: selection(1, 6, true), after: selection(2, 7, true), value: '0（66666）6 tail' }
  ];
  const prefix = (i: number) => '| ' + i + ' | ';
  const text = '# Cell input\n\n| Order | Value |\n| --- | --- |\n'
    + cases.map(({ initial }, i) => prefix(i) + source(initial ?? original) + ' |').join('\n')
    + '\n\n' + 'ordinary text.\n'.repeat(large ? 8200 : 6);
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  let clipboard = '';
  const page = await browser.newPage(), host = await open(page, text, false, 'live', {
    shortcuts: { plain: ['Ctrl + Shift + V'] }, readClipboard: () => clipboard
  });
  try {
    await page.setViewport({ width: 1050, height: 960 });
    await frames(page, 14);
    const witness = 'Cell input';
    let expected = text;
    for (const [i, { key, before, after, value, initial = original }] of cases.entries()) {
      const label = [large ? 'large' : 'ordinary', 'cell', i, key].join(' ');
      const selector = '.meo-md-html-table:not(.meo-md-html-table-sticky-table) td[data-table-row="' + (i + 1) + '"][data-table-col="1"]';
      const point = await page.$eval(selector, el => {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + 14, y: rect.top + 12 };
      });
      await page.mouse.click(point.x, point.y);
      await frames(page, 3);
      await page.evaluate(({ start, end, backward }) => (document.activeElement as HTMLTextAreaElement)
        .setSelectionRange(start, end, backward ? 'backward' : 'forward'), before);
      const capture = async (revision: string, content: string, range: ReturnType<typeof selection>) => {
        const state = await captureHistoryInteraction(page, { witness });
        assert.equal(state.text === revision, true, label + ': accepted source before replay');
        assert.deepEqual(state.focus, { kind: 'table', row: String(i + 1), col: '1', from: range.start, to: range.end,
          direction: range.backward ? 'backward' : 'forward', value: content, sourceLine: i + 5 }, label + ': edit boundary');
        // Committing a native draft does not move CodeMirror to its final
        // caret. Undo and Redo must target the exact directed source head.
        const head = revision.indexOf(prefix(i)) + prefix(i).length
          + source(content.slice(0, range.backward ? range.start : range.end)).length;
        return { ...state, ranges: [{ anchor: head, head }], mainIndex: 0 };
      };
      const check = async (label: string, before: HistoryInteractionState, after: HistoryInteractionState) => {
        labels.push(label);
        await assertHistoryRoundTrip(page, { witness, label, before, after, exactCellSelection: true,
          settle: direction => expectHost(page, host.readHost, direction === 'undo' ? before.text : after.text, label) });
      };
      const prior = await capture(expected, initial, before);
      if (key === 'Backspace' || key === 'Delete') await page.keyboard.press(key);
      else if (key === 'type') await page.keyboard.type('66');
      else if (key === 'bold' || key === 'break') {
        const modifier = key === 'bold' ? 'Control' : 'Shift';
        await page.keyboard.down(modifier);
        try { await page.keyboard.press(key === 'bold' ? 'b' : 'Enter'); }
        finally { await page.keyboard.up(modifier); }
      } else if (key === 'cut') {
        const cut = await page.evaluate(() => {
          const data = new DataTransfer();
          const event = new ClipboardEvent('cut', { clipboardData: data, cancelable: true, bubbles: true });
          document.activeElement!.dispatchEvent(event);
          return event.defaultPrevented ? data.getData('text/plain') : null;
        });
        assert.equal(cut, '6<br>88');
      } else if (key === 'paste' || key === 'multiline paste') {
        clipboard = key === 'paste' ? '无格式' : '中\r\n后';
        await page.keyboard.down('Control');
        await page.keyboard.down('Shift');
        try { await page.keyboard.press('v'); }
        finally { await page.keyboard.up('Shift'); await page.keyboard.up('Control'); }
      } else if (key === 'ime') {
        const session = await page.createCDPSession();
        try {
          await session.send('Input.imeSetComposition', { text: 'li', selectionStart: 2, selectionEnd: 2 });
          await frames(page, 2);
          await session.send('Input.insertText', { text: '六' });
        } finally { await session.detach(); }
      } else await page.keyboard.sendCharacter(key);
      const changed = expected.replace(prefix(i) + source(initial), prefix(i) + source(value));
      await expectHost(page, host.readHost, changed, label);
      const edited = await capture(changed, value, after);
      await check(label, prior, edited);
      if (key === '(') {
        await page.keyboard.press('Backspace');
        await expectHost(page, host.readHost, expected, 'Delete automatic pair after Redo');
        await check(label + ' delete pair', edited, await capture(expected, initial, before));
      } else expected = changed;
    }
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

/** A wheel gesture can move the reading band without moving the caret.
 * Inspect DOM only so an early CodeMirror measure cannot hide a raw frame. */
export async function checkOffscreenInput() {
  const body = '# Nearby title\n\nA **reading witness**.\n\n> Quote\n\n$$\nx^2\n$$\n\n| Name | Date |\n| --- | --- |\n| one | two |\n\n';
  const line = 'Plain typing here.\n\n', away = '# Parking\n\nUnrelated content.\n\n';
  for (const large of [false, true]) for (const kind of ['insert', 'paste', 'continue', 'delete'] as const) {
    const bottom = kind === 'paste' || kind === 'continue';
    const text = (bottom ? away : line + body) + 'Paragraph.\n\n'.repeat(large ? 6500 : 360) + (bottom ? body + line : away);
    assert.equal(assessLargeDocument(text).boundedEditorWork, large);
    const from = text.indexOf(line) + 7, label = (large ? 'large ' : 'ordinary ') + kind;
    const page = await browser.newPage();
    await page.setViewport({ width: 1030, height: 740 });
    const host = await open(page, text, false, 'live', { outlineVisible: false });
    try {
      await page.evaluate(from => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        view.focus();
        view.dispatch({ selection: { anchor: from }, effects: view.constructor.scrollIntoView(from, { y: 'center' }) });
      }, from);
      await frames(page, 24);
      const release = large ? await holdMarkdownWorker(page) : undefined;
      const prefix = kind === 'continue' ? 'xyz' : '';
      if (prefix) await page.keyboard.type(prefix);
      await page.mouse.move(344, 331);
      await page.mouse.wheel({ deltaY: bottom ? -1e6 : 1e6 });
      await frames(page, 40);
      const trace = await page.evaluateHandle(() => {
        const content = document.querySelector<HTMLElement>('.editor-host .cm-content')!;
        const view = (content as any).cmTile.root.view;
        const samples: { head: number; focus: boolean; ready: boolean; visible: boolean }[] = [];
        let raf = 0;
        const sample = () => {
          const bounds = view.scrollDOM.getBoundingClientRect();
          const input = [...content.querySelectorAll('.cm-line')].find(node => node.textContent?.startsWith('Plain '));
          const rect = input?.getBoundingClientRect();
          samples.push({ head: view.state.selection.main.head, focus: document.activeElement === content,
            visible: !!rect && rect.top < bounds.bottom && rect.bottom > bounds.top,
            ready: content.querySelector('.meo-md-strong')?.textContent === 'reading witness'
              && !!content.querySelector('.meo-md-h1') && !!content.querySelector('.katex')
              && !!content.querySelector('table.meo-md-html-table') });
          raf = requestAnimationFrame(sample);
        };
        sample();
        return (stop = false) => { if (stop) cancelAnimationFrame(raf); return samples; };
      });
      const parked = await trace.evaluate(read => read()[0]!);
      assert.ok(parked.focus && !parked.visible && !parked.ready && parked.head === from + prefix.length, label);
      if (kind === 'delete') await page.keyboard.press('Backspace');
      else if (kind === 'paste') await page.evaluate(() => {
        const data = new DataTransfer();
        data.setData('text/plain', '粘贴');
        document.activeElement!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
      });
      else await page.keyboard.sendCharacter('字');
      const added = prefix + (kind === 'delete' ? '' : kind === 'paste' ? '粘贴' : '字');
      const start = kind === 'delete' ? from - 1 : from;
      await frames(page, 20);
      const held = await trace.evaluate(read => read().at(-1)!);
      assert.ok(held.visible && held.ready && held.head === start + added.length, label + ': delayed syntax must not hide the input window');
      await release?.();
      await expectHost(page, host.readHost, text.slice(0, start) + added + text.slice(from), label);
      await frames(page, 24);
      const samples = await trace.evaluate(read => read(true));
      await trace.dispose();
      const first = samples.findIndex(frame => frame.visible);
      assert.ok(first > 0 && samples.every(frame => frame.focus) && samples.slice(first).every(frame =>
        frame.visible && frame.ready && frame.head === start + added.length), label + ': incomplete first frame or lost focus');
      if (!prefix) {
        await replay(page, 'z');
        await expectHost(page, host.readHost, text, label + ' undo');
      }
      assert.deepEqual(host.errors, []);
    } finally { host.dispose(); await page.close(); }
  }
}

/** Scroll and type through real Worker latency. A newer gesture supersedes a
 * pending reveal. A keystroke alone still belongs to the accepted Undo target. */
export async function checkPendingReading() {
  const paragraphs = (from: number, count: number) =>
    Array.from({ length: count }, (_, i) => 'Paragraph ' + (i + from) + ' 文字以及其他的内容。').join('\n');
  const table = (name: string, length = 12) => ['| ' + name + ' | Status | Details |', '| -- | -- | -- |',
    ...Array.from({ length }, (_, i) => '| A' + i + ' | **完成** | [说明](abc) <br> 一段代码' + i + ' |'), ''].join('\n');
  const precedingInput = new Map<string, [string, string]>([
    ['forward', ['Paragraph 85', 'xy']], ['punctuation', ['Paragraph 85', '。']],
    ['heading', ['Section tit', 'le']], ['quote', ['Quote here', ',']],
    ['task', ['Task it', '项']], ['emphasis', ['Some **form', 'A']],
    ['mixed', ['混排段', '落']], ['blank', ['Join the next line\nhere.\n', '新段落']],
    ['multiline', ['Paragraph 85', '正文\n\n第二段\n结尾']],
    ['merge', ['Join the next line\n', '']], ['undo-enter', ['Paragraph 85', '']],
    ['enter', ['Paragraph 85', '\n']], ['fence', ['Paragraph 85', '```\n']]
  ]);
  for (const mode of ['cell-transfer', 'cell-sequence', 'cell-continue', 'cell-switch', ...precedingInput.keys(),
    'return', 'edit', 'undo-wheel', 'undo-click', 'undo-ime']) {
    const sequence = mode === 'cell-sequence';
    const adjacent = mode === 'cell-transfer' || sequence;
    const startTables = adjacent ? table('Tool', 2) + '\n| Extra | Value |\n| --- | --- |\n| Middle | Entry |\n' : table('Tool');
    const text = [paragraphs(0, 85), '', '## Section title', '', '> Quote here and more.', '',
      '- [ ] Task item', '', 'Some **formatted** prose.', '',
      '📖 混排段文字，含 `code`、[链接](abc)、$x^2$ 与 ~~删除线~~。', '',
      'Join the next line', 'here.', '', paragraphs(85, 175),
      '## Target heading', startTables, '', paragraphs(300, 350),
      '> **User target** original content.', '', '## Start heading', table('Start'), '',
      ...(sequence ? [paragraphs(700, 350), '## Fourth heading', table('Fourth', 3), '', paragraphs(1050, 7850)]
        : [paragraphs(700, 8200)])].join('\n');
    assert.ok(assessLargeDocument(text).boundedEditorWork);
    const origin = text.indexOf('Paragraph 85 ') + 12, target = text.indexOf('User target') + 'User target'.length;
    const insert = (pos: number, value: string) => text.slice(0, pos) + value + text.slice(pos);
    const page = await browser.newPage(), host = await open(page, text, false, 'live', { outlineVisible: true });
    try {
      await page.setViewport({ width: 1040, height: 635 });
      await frames(page, 10);
      const go = async (anchor: number) => {
        await page.evaluate(anchor => {
          const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
          view.focus();
          view.dispatch({ selection: { anchor }, effects: view.constructor.scrollIntoView(anchor, { y: 'center' }) });
        }, anchor);
        await frames(page, 15);
      };
      // These edits stay inside cells. Track each original table by line,
      // even after an earlier cell changes all subsequent source offsets.
      const tableLine = (name: string) => text.slice(0, text.indexOf('| ' + name + ' |')).split('\n').length;
      const inputLines = mode.startsWith('cell-') ? (adjacent ? ['Tool', 'Extra'] : ['Tool']).map(tableLine) : [];
      const read = () => page.evaluate(lines => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        const rect = view.scrollDOM.getBoundingClientRect();
        const visible = (node: Element) => {
          const box = node.getBoundingClientRect();
          return box.top < rect.bottom && box.bottom > rect.top;
        };
        const title = [...document.querySelectorAll('.cm-line.meo-md-h2')].find(visible);
        const table = [...document.querySelectorAll('.meo-md-html-table-shell')].find(visible);
        const active = document.activeElement;
        return { scroll: view.scrollDOM.scrollTop, head: view.state.selection.main.head,
          inputHeights: lines.map(line => view.lineBlockAt(view.state.doc.line(line).from).height),
          tableLine: table?.getAttribute('data-meo-rendered-block-start-line'),
          focus: active instanceof HTMLTextAreaElement ? [active.value, active.selectionStart] : view.hasFocus,
          table: table?.getBoundingClientRect().top, heading: title?.textContent,
          height: title?.getBoundingClientRect().height, placeholder: [...document.querySelectorAll('.meo-live-viewport-placeholder')].some(visible) };
      }, inputLines);
      if (mode.startsWith('cell-')) {
        const clickCell = async (value: string, at: number) => {
          const point = await page.evaluate(value => {
            const input = [...document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea')].find(e =>
              e.value === value && !e.closest('.meo-md-html-table-sticky-table') && e.getBoundingClientRect().top > 0)!;
            const box = input.closest('th,td')!.getBoundingClientRect();
            return { x: box.left + 12, y: box.top + 12 };
          }, value);
          await page.mouse.click(point.x, point.y);
          await page.evaluate(({ value, at }) => {
            const active = document.activeElement;
            if (!(active instanceof HTMLTextAreaElement) || active.value !== value) throw Error('Missed cell ' + value);
            active.setSelectionRange(at, at);
          }, { value, at });
        };
        await go(text.indexOf('Target heading'));
        await page.mouse.move(272, 320);
        await page.mouse.wheel({ deltaY: (await read()).table! - 205 });
        await frames(page, 10);
        await clickCell('A0', 2);
        const measured = (await read()).inputHeights;
        const release = await holdMarkdownWorker(page);
        const edited = text.replace('| A0 |', '| A0xy |');
        const first = adjacent ? edited.replace('| Middle |', '| MiddleV |') : edited;
        const deltaY = await page.evaluate(pos => {
          const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
          return Math.round(view.documentTop + view.lineBlockAt(pos).top - 203);
        }, text.indexOf('| Start |'));
        await page.keyboard.type('xy');
        assert.equal(host.readHost() === text, true, 'Exercise a draft before the auto-commit timer');
        if (adjacent) {
          await clickCell('Middle', 6);
          await page.keyboard.type('V');
        }
        await page.mouse.wheel({ deltaY });
        await frames(page, 10);
        await expectHost(page, host.readHost, first, mode + ': first cell saved on leaving');
        const away = await read();
        assert.deepEqual(away.inputHeights, measured, mode + ': scrolling away discarded a measured table height');
        assert.ok(!away.placeholder && away.table !== undefined && away.heading?.includes('Start heading'),
          mode + ': the second table is usable during the first commit');
        assert.deepEqual(away.focus, adjacent ? ['MiddleV', 7] : ['A0xy', 4], 'Scrolling alone must not discard the focused native input');
        const transfer = mode !== 'cell-continue';
        if (transfer) await clickCell('Start', 2);
        await page.keyboard.type('Z');
        await frames(page, 8);
        let final = transfer ? first.replace('| Start |', '| StZart |') : first.replace('A0xy', 'A0xyZ');
        const revisions = adjacent ? [text, edited, first, final] : [text, first, final];
        let before = await read();
        assert.deepEqual(before.inputHeights, measured, mode + ': changing focus discarded a measured table height');
        assert.deepEqual(before.focus, transfer ? ['StZart', 3] : ['A0xyZ', 5], mode + ': next key reached its owner');
        assert.equal(before.height, away.height, mode + ': heading must be styled before parser publication');
        if (sequence) {
          // This table was still an estimate in the original document window.
          // A second jump must retire the newly measured window as well.
          inputLines.push(tableLine('Start'));
          const third = await read();
          measured.push(third.inputHeights.at(-1)!);
          const step = await page.evaluate(line => {
            const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
            return Math.round(view.documentTop + view.lineBlockAt(view.state.doc.line(line).from).top - 203);
          }, tableLine('Fourth'));
          await page.mouse.wheel({ deltaY: step });
          await frames(page, 10);
          await expectHost(page, host.readHost, final, mode + ': third table saved on leaving');
          const next = await read();
          assert.ok(!next.placeholder && next.heading?.includes('Fourth heading'));
          assert.deepEqual(next.focus, third.focus);
          assert.deepEqual(next.inputHeights, measured);
          await clickCell('Fourth', 2);
          await page.keyboard.type('K');
          await frames(page, 8);
          final = final.replace('| Fourth |', '| FoKurth |');
          revisions.push(final);
          before = await read();
          assert.deepEqual(before.focus, ['FoKurth', 3]);
          assert.deepEqual(before.inputHeights, measured, 'A second transfer lost the newly measured window');
          assert.deepEqual([before.scroll, before.table, before.height], [next.scroll, next.table, next.height]);
        }
        await release();
        await expectHost(page, host.readHost, final, mode + ': all cell edits preserved');
        await frames(page, 24);
        const after = await read();
        assert.deepEqual(after.inputHeights, measured, mode + ': Worker publication discarded a measured table height');
        assert.deepEqual([after.focus, after.height, after.table, after.scroll], [before.focus, before.height, before.table, before.scroll],
          mode + ': Worker publication changed the active target or its layout');
        for (const key of ['z', 'y'] as const) {
          for (const expected of key === 'z' ? revisions.slice(0, -1).reverse() : revisions.slice(1)) {
            await replay(page, key);
            await expectHost(page, host.readHost, expected, mode + ': independent ' + key);
            await frames(page, 18);
          }
        }
        assert.deepEqual((await read()).focus, before.focus, mode + ': Redo must restore the final caret');
        assert.deepEqual(host.errors, []);
        continue;
      }
      const preceding = precedingInput.get(mode), undo = !preceding && mode.startsWith('undo-');
      const start = preceding ? text.indexOf(preceding[0]) + (mode === 'fence' ? 0 : preceding[0].length) : target;
      const inserted = preceding?.[1] ?? 'xy';
      await go(start);
      if (mode === 'undo-enter') {
        await page.keyboard.press('Enter');
        await expectHost(page, host.readHost, insert(start, '\n'), 'Prepare Undo of a line break');
        await frames(page, 20);
      } else if (undo) {
        await page.keyboard.sendCharacter('654');
        await expectHost(page, host.readHost, insert(target, '654'), 'Prepare remote Undo');
        await frames(page, 20);
        await go(origin);
      }
      const base = await read(), release = await holdMarkdownWorker(page);
      if (undo || mode === 'undo-enter') await replay(page, 'z');
      else if (mode === 'enter') await page.keyboard.press('Enter');
      else if (mode === 'merge') await page.keyboard.press('Backspace');
      else if (inserted === 'xy') await page.keyboard.type(inserted);
      else await page.keyboard.sendCharacter(inserted);
      await frames(page, 3);
      let expected = mode === 'merge' ? text.slice(0, start - 1) + text.slice(start) : undo ? text : insert(start, inserted);
      const head = mode === 'merge' ? start - 1 : undo ? target : start + inserted.length;
      assert.equal((await read()).head, head, mode + ': immediate logical target');
      if (mode === 'undo-ime') {
        const session = await page.createCDPSession();
        try {
          await session.send('Input.imeSetComposition', { text: '输入', selectionStart: 2, selectionEnd: 2 });
          await frames(page, 3);
          await session.send('Input.insertText', { text: '输入' });
        } finally { await session.detach(); }
        expected = insert(target, '输入');
      } else if (mode === 'undo-click') {
        await page.mouse.click(261, 230);
        const at = (await read()).head;
        assert.ok(at > 0 && at < text.indexOf('| Tool |'), 'Click took ownership at the reading position');
        await page.keyboard.type('!');
        expected = insert(at, '!');
      } else {
        const deltaY = await page.evaluate(() => {
          const v = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
          return Math.round(v.documentTop + v.lineBlockAt(v.state.doc.toString().indexOf('| Tool |')).top - 203);
        });
        await page.mouse.move(272, 320);
        await page.mouse.wheel({ deltaY });
        await frames(page, 10);
        const arrived = await read();
        if (mode === 'fence') {
          // An unclosed fence now owns all following lines. Never expose a
          // stale editable table while waiting for the long code block.
          assert.equal(arrived.table, undefined, 'Structural input must not reuse old Markdown');
          await release();
          await expectHost(page, host.readHost, expected, mode);
          await frames(page, 32);
          assert.equal((await read()).table, undefined);
          assert.deepEqual(host.errors, []);
          continue;
        }
        assert.ok(!arrived.placeholder && arrived.table !== undefined && arrived.heading?.includes('Target heading'),
          mode + ': expected a usable table and heading before publication ' + JSON.stringify(arrived));
        assert.equal(arrived.tableLine, String(expected.slice(0, expected.indexOf('| Tool |')).split('\n').length),
          mode + ': the first painted table already refers to the current source line');
        if (mode === 'return') {
          await page.mouse.wheel({ deltaY: base.scroll - arrived.scroll });
          await frames(page, 12);
          const back = await read();
          assert.ok(!back.placeholder && back.table !== undefined && back.heading?.includes('Start heading') && back.height === base.height,
            'Returning to an edited window must retain its table and line height ' + JSON.stringify(back));
        } else if (mode === 'edit') {
          const point = await page.$eval('.meo-md-html-table:not(.meo-md-html-table-sticky-table) th', e => {
            const box = e.getBoundingClientRect();
            return { x: box.left + 18, y: box.top + 13 };
          });
          await page.mouse.click(point.x, point.y);
          const { focus } = await read();
          assert.ok(Array.isArray(focus) && focus[0] === 'Tool', 'Click reached the projected header');
          const at = expected.indexOf('Tool') + Number(focus[1]);
          await page.keyboard.type('Q');
          expected = expected.slice(0, at) + 'Q' + expected.slice(at);
        }
      }
      await frames(page, 6);
      const before = await read();
      await release();
      await expectHost(page, host.readHost, expected, mode);
      await frames(page, 32);
      const after = await read();
      assert.equal(after.scroll, before.scroll, mode + ': late background work moved the viewport');
      assert.equal(after.table, before.table, mode + ': table position changed');
      assert.equal(after.height, before.height, mode + ': heading height changed');
      assert.deepEqual(after.focus, before.focus, mode + ': native focus changed');
      if (mode !== 'edit') assert.equal(after.head, before.head, mode + ': logical selection changed');
      assert.deepEqual(host.errors, []);
    } finally { host.dispose(); await page.close(); }
  }
}

/** Jump from a just-edited line into a row that is both outside the Live
 * band and outside the mounted row window. A parser receipt can arrive on
 * either side of the first jump or after a newer user gesture. */
export async function checkPendingLineJump() {
  const lead = '# Title\n\nBefore\n\n' + 'Paragraph.\n'.repeat(360) + '\n| Key | Value |\n| --- | --- |\n';
  const text = lead + Array.from({ length: 800 }, (_, i) =>
    '| Cell' + i + ' | ' + (i % 17 === 1 ? '换行<br>'.repeat(10) : 'notes') + ' |\n').join('')
    + '\nTail\n\n' + 'After text.\n'.repeat(8200);
  const target = lead.split('\n').length + 125;
  for (const mode of ['edit', 'structure', 'newer', 'wheel', 'escape', 'fence']) {
    const page = await browser.newPage(), host = await open(page, text, false, 'live', { outlineVisible: true });
    try {
      await page.setViewport({ width: 980, height: 650 });
      await frames(page, 12);
      await page.evaluate(() => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        view.focus();
        view.dispatch({ selection: { anchor: view.state.doc.line(3).to } });
      });
      await frames(page, 3);
      const release = await holdMarkdownWorker(page);
      const value = mode === 'edit' ? '新' : mode === 'fence' ? '\n\n```\n' : ' <i>text</i>';
      await page.keyboard.sendCharacter(value);
      const jump = async (line: number) => {
        await page.focus('.line-jump-input');
        await page.keyboard.type(String(line));
        await page.keyboard.press('Enter');
      };
      await page.evaluate(line => {
        const scope = window as any, view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        const trace = scope.jumpTrace = [] as { scroll: number; row: number | null; lostFocus: boolean }[];
        const sample = () => {
          const row = document.querySelector('.meo-md-html-table:not(.meo-md-html-table-sticky-table) tr[data-source-line-number="' + line + '"]');
          trace.push({ scroll: view.scrollDOM.scrollTop, lostFocus: document.activeElement === document.body,
            row: row ? row.getBoundingClientRect().top - view.scrollDOM.getBoundingClientRect().top : null });
          scope.jumpFrame = requestAnimationFrame(sample);
        };
        sample();
      }, target);
      await jump(target);
      const read = () => page.evaluate(() => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        const input = document.activeElement;
        return { scroll: view.scrollDOM.scrollTop, line: view.state.doc.lineAt(view.state.selection.main.head).number,
          focus: input instanceof HTMLTextAreaElement ? input.value : input === view.contentDOM ? 'document'
            : input instanceof HTMLInputElement ? input.value : null };
      });
      let expected = text.replace('Before', 'Before' + value);
      if (mode === 'edit') {
        await page.keyboard.type('AB');
        expected = expected.replace('| Cell125 |', '| ABCell125 |');
      }
      await frames(page, 9);
      if (mode !== 'edit') {
        const waiting = await read();
        assert.equal(waiting.scroll, 0, mode + ': no landing on a placeholder');
        assert.equal(waiting.focus, String(target), mode + ': do not send the next key to the old line');
      }
      if (mode === 'newer') await jump(8);
      if (mode === 'escape') await page.keyboard.press('Escape');
      if (mode === 'wheel') {
        await page.mouse.move(340, 310);
        await page.mouse.wheel({ deltaY: 285 });
      }
      await frames(page, 8);
      const before = await read();
      await release();
      await expectHost(page, host.readHost, expected, 'Line jump ' + mode);
      await frames(page, 34);
      const after = await read();
      const trace: { scroll: number; row: number | null; lostFocus: boolean }[] = await page.evaluate(() => {
        const w = window as any; cancelAnimationFrame(w.jumpFrame); return w.jumpTrace;
      });
      if (mode === 'structure' || mode === 'edit') {
        assert.ok(trace.every(frame => !frame.lostFocus), mode + ': no frame may drop keyboard ownership');
        if (mode === 'edit') assert.equal(before.focus, 'ABCell125');
        assert.equal(after.focus, mode === 'edit' ? 'ABCell125' : 'Cell125');
        assert.equal(after.line, target);
        const moved = trace.filter(frame => frame.scroll !== 0);
        assert.ok(moved.length && moved.every(frame => frame.row !== null && Math.abs(frame.row - moved.at(-1)!.row!) <= 1),
          mode + ': the first moved frame must already contain the correct row ' + JSON.stringify(moved.slice(0, 6)));
      } else if (mode === 'fence') {
        assert.equal(after.line, target);
        assert.equal(after.focus, 'document', 'A new code fence must retire the old table');
        assert.ok(after.scroll > 0 && trace.every(frame => frame.row === null));
      } else {
        assert.deepEqual(after, before, mode + ': publication must not revive cancelled navigation');
        assert.equal(after.line, mode === 'newer' ? 8 : 3);
        if (mode === 'wheel') assert.ok(after.scroll > 0);
        assert.ok(trace.every(frame => frame.row === null));
      }
      assert.deepEqual(host.errors, []);
    } finally { host.dispose(); await page.close(); }
  }
}
