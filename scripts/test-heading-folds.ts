import assert from 'node:assert/strict';
import { browser, server, open, frames, captureResult } from './input-presentation-test-helpers';
import { closeTestBrowser } from './browser-test-helpers';
import { documentWorkLimits } from '../src/foundation/largeDocument';

const sample = [
  '# Alpha', '', 'Introduction', '', '## Bravo', '', 'Needle words', '',
  '| First | Second |', '| --- | --- |', '| a | b |', '', '```md', '# Literal', '```', '',
  '# Charlie', '', 'Independent', '', 'Setext', '------', '', 'Last words', '', '## Empty', '## Final'
].join('\n');
const arrow = (line: number) => '.meo-section-arrow[data-fold-line="' + line + '"]';
const long = '# Alpha\n\n' + ('Long content ' + 'x'.repeat(110) + '\n\n').repeat(3000)
  + '## Bravo\n\nNeedle words\n\n# Charlie\n\nTail';

async function exerciseReadingPosition(mode: 'source' | 'live' | 'preview', large: boolean) {
  const text = Array.from({ length: 80 }, (_, i) =>
    '# Chapter ' + i + '\n\n' + 'reading text\n\n'.repeat(5)).join('') + (large ? long : '');
  assert.equal(documentWorkLimits(text).windowedPreview, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, mode);
  try {
    const surface = mode === 'preview' ? (await (await page.$('.preview-frame'))!.contentFrame())! : page;
    await surface.waitForSelector('.meo-section-arrow');
    if (mode === 'preview') assert.equal(await surface.evaluate(() => document.documentElement.dataset.meoPreviewWindowed), String(large));
    await surface.evaluate(() => { (document.querySelector('.cm-scroller') ?? document.scrollingElement)!.scrollTop = 2200; });
    await frames(page, 10);
    const chapter = await surface.evaluate(() => {
      const scroller = document.querySelector('.cm-scroller');
      const top = scroller?.getBoundingClientRect().top ?? 0;
      const heading = [...document.querySelectorAll('.cm-line, h1')].find(el =>
        el.textContent?.includes('Chapter ') && el.getBoundingClientRect().top > top)!;
      (scroller ?? document.scrollingElement)!.scrollTop += heading.getBoundingClientRect().top - top + 75;
      return heading.textContent!.match(/Chapter \d+/)![0];
    });
    await frames(page, 6);
    for (const action of ['Fold all sections', 'Expand all sections']) {
      await page.click('[data-action="quickActions"]');
      await page.type('.meo-actions-search input', action);
      await frames(page, 2);
      await page.keyboard.press('Enter');
      await frames(page, 10);
      const result = await surface.evaluate(chapter => {
        const heading = [...document.querySelectorAll('.cm-line, h1')].find(el => el.textContent?.match(/Chapter \d+/)?.[0] === chapter);
        const top = document.querySelector('.cm-scroller')?.getBoundingClientRect().top ?? 0;
        return { y: heading && heading.getBoundingClientRect().top - top, folded: !!heading?.querySelector('.meo-section-end') };
      }, chapter);
      const label = JSON.stringify({ mode, large, chapter, action, result });
      assert.ok(result.y !== undefined && Math.abs(result.y) < 5, label);
      assert.equal(result.folded, action === 'Fold all sections', label);
    }
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
    console.log('Bulk folding preserves reading position:', mode, large ? 'large' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}

async function exerciseFoldKeyboard(mode: 'source' | 'live', large: boolean) {
  const text = '# Alpha\n' + 'body content\n'.repeat(100) + '\n# Next\n\n' +
    (large ? 'more prose\n'.repeat(100) + long : 'tail') + '\n\n# Last\nfinal';
  assert.equal(documentWorkLimits(text).lightweightSourceSyntax, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, mode);
  try {
    await page.setViewport({ width: 920, height: 530 });
    const control = arrow(1);
    const titleEnd = text.indexOf('\n'), next = text.indexOf('\n# Next');
    const read = () => page.$eval('.cm-content', el => {
      const view = (el as any).cmTile.root.view;
      const { head } = view.state.selection.main;
      const caret = view.coordsAtPos(head), box = view.scrollDOM.getBoundingClientRect();
      return { head, scroll: view.scrollDOM.scrollTop, visible: !!caret && caret.top >= box.top - 1 && caret.bottom <= box.bottom + 1,
        folded: !!el.querySelector('.meo-section-end') };
    });
    const place = async (anchor: number) => {
      await page.evaluate(anchor => window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'revealSelection', anchor, head: anchor, focus: true }
      })), anchor);
      await frames(page, 4);
    };
    const fold = async () => {
      await place(4);
      await page.waitForSelector(control + '[aria-expanded="true"]');
      await page.click(control);
      await page.waitForSelector(control + '[aria-expanded="false"]');
      await frames(page, 3);
    };
    await fold();
    // Click the blank line immediately below the collapsed section.
    const point = await page.$eval('.cm-content', (el, pos) => {
      const rect = (el as any).cmTile.root.view.coordsAtPos(pos);
      return { x: rect.left + 1, y: (rect.top + rect.bottom) / 2 };
    }, next);
    await page.mouse.click(point.x, point.y);
    await frames(page);
    assert.deepEqual(await read(), { head: next, scroll: 0, visible: true, folded: true });
    await page.$eval('.cm-content', el => {
      const view = (el as any).cmTile.root.view;
      window.addEventListener('keydown', () => requestAnimationFrame(() => {
        const caret = view.coordsAtPos(view.state.selection.main.head), box = view.scrollDOM.getBoundingClientRect();
        (window as any).firstFoldFrame = !!caret && caret.top >= box.top - 1 && caret.bottom <= box.bottom + 1;
      }), { capture: true, once: true });
    });
    await page.keyboard.down('Backspace');
    await frames(page, 8);
    const opened = await read();
    assert.equal(opened.head, next);
    assert.ok(!opened.folded && opened.visible, mode + ' Backspace must reveal the original insertion point');
    assert.ok(await page.evaluate(() => (window as any).firstFoldFrame), 'caret is visible on the first frame');
    await page.keyboard.down('Backspace');
    await page.keyboard.up('Backspace');
    await frames(page);
    assert.equal(host.readHost(), text, 'auto-repeat must not delete the newline');
    await page.keyboard.press('Backspace');
    await frames(page);
    assert.equal(host.readHost(), text.slice(0, next - 1) + text.slice(next));
    await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
    await frames(page);
    assert.equal(host.readHost(), text);
    // A deferred undo restore must not take the caret back into the chapter
    // after an explicit jump to its heading.
    await place(4);
    await frames(page, 16);
    assert.deepEqual(await read(), { head: 4, scroll: 0, visible: true, folded: false }, 'navigation supersedes undo');
    for (const key of ['Delete', 'Enter'] as const) {
      await fold();
      await page.keyboard.press('End');
      await frames(page);
      assert.deepEqual(await read(), { head: titleEnd, scroll: 0, visible: true, folded: true }, 'End stops before the placeholder');
      for (const [key, head] of [['ArrowRight', next], ['ArrowLeft', titleEnd]] as const) {
        await page.keyboard.press(key);
        await frames(page);
        assert.deepEqual(await read(), { head, scroll: 0, visible: true, folded: true }, key);
      }
      await page.keyboard.down(key); await page.keyboard.down(key); await page.keyboard.up(key);
      await frames(page);
      assert.deepEqual(await read(), { head: titleEnd, scroll: 0, visible: true, folded: false }, key);
      assert.equal(host.readHost(), text, key + ' only reveals until release');
    }
    await fold();
    await place(next);
    await page.click(control);
    await frames(page, 8);
    assert.equal((await read()).scroll, 0, 'a pointer toggle keeps the heading in place');
    assert.equal((await read()).head, next);
    if (mode === 'source') {
      await page.click('.source-preview-button');
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
        ?.querySelector('#alpha .meo-section-arrow'));
      await fold();
      await place(next);
      await page.keyboard.press('Backspace');
      await frames(page, 10);
      const split = await read();
      assert.ok(split.head === next && split.visible && !split.folded, 'split Source owns the insertion point');
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
        ?.querySelector('main')?.innerText.includes('body content'));
      // A windowed follower can unmount the title while showing the end of the body.
      await place(4);
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
        ?.querySelector('#alpha .meo-section-arrow[aria-expanded="true"]'));
      await page.click('.source-preview-button');
    }
    const nextControl = arrow(text.slice(0, next + 1).split('\n').length);
    await place(next + '\n# Next\n\n'.length);
    await page.click(nextControl);
    await frames(page, 5);
    assert.equal((await read()).head, text.indexOf('# Next') + '# Next'.length, 'folding a body moves its caret to the title');
    await page.click(nextControl);
    const end = text.lastIndexOf('\n');
    await place(end - 2);
    const last = arrow(text.split('\n').length - 1);
    await page.waitForSelector(last);
    await page.click(last);
    await page.waitForSelector(last + '[aria-expanded="false"]');
    await page.keyboard.press('End'); await page.keyboard.press('ArrowRight');
    await frames(page);
    const eof = await read();
    assert.ok(eof.folded && eof.visible && eof.head === end, 'stop before the folded EOF');
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
    console.log('Fold keyboard and viewport passed:', mode, large ? 'large' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}

async function exerciseFoldEditing(mode: 'live' | 'source', large: boolean) {
  const text = 'Long introductory paragraph\n# Alpha\n## Child\nprivate body\n# Next long title\ntail'
    + (large ? '\n\n' + long.replace('# Alpha', '# Appendix') : '');
  assert.equal(documentWorkLimits(text).lightweightSourceSyntax, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, mode);
  try {
    const start = text.indexOf('Alpha'), title = start + 5, next = text.indexOf('# Next');
    const closed = (line: number) => arrow(line) + '[aria-expanded="false"]';
    const fold = async (line: number) => {
      await page.waitForSelector(arrow(line));
      await page.click(arrow(line));
      await page.waitForSelector(closed(line));
      await frames(page);
    };
    const place = async (anchor: number) => {
      await page.evaluate(anchor => window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'revealSelection', anchor, head: anchor, focus: true }
      })), anchor);
      await frames(page);
    };
    const expect = async (anchor: number, head = anchor) => {
      await frames(page);
      assert.deepEqual(await page.$eval('.cm-content', el => {
        const v = (el as any).cmTile.root.view, s = v.state.selection.main;
        return [s.anchor, s.head, v.hasFocus, v.scrollDOM.scrollTop];
      }), [anchor, head, true, 0]);
      assert.ok(await page.$(closed(2)), 'the chapter remains folded');
    };
    const modified = async (key: 'End' | 'ArrowRight' | 'ArrowDown' | 'ArrowUp', modifier: 'Shift' | 'Control' | 'Alt') => {
      await page.keyboard.down(modifier); await page.keyboard.press(key); await page.keyboard.up(modifier);
    };
    await fold(3);
    await fold(2);
    await place(start + 2);
    await modified('End', 'Shift');
    await expect(start + 2, title);
    await place(22);
    await page.keyboard.press('ArrowDown');
    await expect(title);
    await modified('ArrowRight', 'Control');
    await expect(next);
    await place(next + 15);
    await page.keyboard.press('ArrowUp');
    await expect(title);
    await modified('ArrowRight', 'Shift');
    await expect(title, next - 1);
    await page.keyboard.press('ArrowRight');
    await expect(title);
    const point = await page.$eval('.cm-content', (el, pos) => {
      const r = (el as any).cmTile.root.view.coordsAtPos(pos);
      return { x: r.left, y: (r.top + r.bottom) / 2 };
    }, start + 2);
    await page.mouse.click(point.x, point.y, { clickCount: 3 });
    await expect(start - 2, title);
    await place(title);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    await page.mouse.move(point.x + 230, point.y, { steps: 8 });
    await page.mouse.up();
    await expect(start + 2, title);
    await page.keyboard.type('X');
    await frames(page, 20);
    assert.equal(host.readHost(), text.replace('Alpha', 'AlX'), 'replacing a title suffix must preserve the body');
    await expect(start + 3);
    await page.click(arrow(2));
    await page.waitForSelector(closed(3));
    await fold(2);
    await place(start);
    await page.keyboard.down('Alt');
    await page.keyboard.down('ArrowDown'); await page.keyboard.down('ArrowDown');
    await page.keyboard.up('ArrowDown'); await page.keyboard.up('Alt');
    await frames(page);
    assert.ok(await page.$(arrow(2) + '[aria-expanded="true"]'));
    assert.equal(host.readHost(), text.replace('Alpha', 'AlX'), 'line moves reveal before rearranging hidden text');
    assert.deepEqual(host.errors, []);
    console.log('Folded heading editing passed:', mode, large ? 'large' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}

async function exerciseFoldedBlocks(large: boolean) {
  // Each block must end its chapter. A trailing preview can otherwise be hidden
  // by the rest of the replacement even when the block enters edit mode.
  const blocks = [
    ['Formula', '$$\nE=mc^2\n$$', '.meo-md-math-fenced-display'],
    ['Diagram', '```mermaid\nflowchart LR\nA-->B\n```', '.meo-mermaid-block'],
    ['Table', '| a | b |\n| --- | --- |\n| 1 | 2 |', '.meo-md-html-table-shell'],
    ['HTML', '<div>HTML body</div>', '.meo-md-html-block'],
    ['Image', '![example](example.png)', '.meo-md-image-img'],
    ['Code', '```ts\nconst x = 1\n```', '.meo-code-language-label'],
    ['URL', 'https://example.com', '.meo-md-link-open-btn'],
    ['File', 'file:///example.txt', '.meo-md-link-open-btn'],
    ['Long code', '```ts\n' + 'example();\n'.repeat(20) + '```', '.meo-md-long-code-placeholder'],
    ['Fenced formula', '```math\nx+y\n```', '.meo-md-math-fenced-display']
  ] as const;
  let text = 'Start here\n\n';
  const controls = blocks.map(([title, body]) => {
    const control = arrow(text.split('\n').length);
    text += '## ' + title + '\n\n' + body + '\n\n';
    return control;
  });
  text += '## Finish\n\n' + (large ? long : 'Tail');
  assert.equal(documentWorkLimits(text).lightweightSourceSyntax, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, 'live', {
    resolveImageSrc: () => 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
  });
  try {
    for (const [i, control] of controls.entries()) {
      const [title, , selector] = blocks[i]!;
      await page.waitForSelector('.cm-content ' + selector, { timeout: 5000 });
      if (title === 'Long code') {
        await page.click(selector + ' .meo-long-code-action');
        await page.waitForSelector('.meo-md-long-code-footer');
      }
      await page.click(control);
      await page.waitForSelector(control + '[aria-expanded="false"]');
    }
    const widgets = [...blocks.map(block => block[2]), '.meo-math-live-result', '.meo-mermaid-editing-preview',
      '.meo-mermaid-side-space', '.meo-mermaid-inline-preview', '.meo-md-long-code-footer'].join(',');
    assert.deepEqual(await page.$$eval(widgets, els => els.map(el => el.className)), [], 'fold chapter controls');
    async function checkHidden(action: string) {
      await frames(page, 5);
      assert.equal(await page.$$eval('.meo-section-end.is-selected', els => els.length), blocks.length, action);
      assert.deepEqual(await page.$$eval(widgets, els => els.map(el => el.className)), [], action);
    }
    await frames(page);
    const points = await page.evaluate(() => ['Start', 'Finish'].map(word => {
      const row = [...document.querySelectorAll('.cm-line')].find(el => el.textContent?.includes(word))!;
      const rect = row.getBoundingClientRect();
      return { x: rect.left + 32, y: rect.top + rect.height / 2 };
    }));
    for (const [start, end] of [points, [...points].reverse()]) {
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(end.x, end.y, { steps: 10 });
      await checkHidden('drag over folded blocks');
      await page.mouse.up();
      await checkHidden('release over folded blocks');
    }
    await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
    await checkHidden('select all');
    await page.click(controls[0]!);
    await page.waitForSelector('.meo-math-live-result');
    await page.click(controls[0]!);
    await checkHidden('refold selected formula');
    await page.keyboard.press('ArrowLeft');
    for (const [i, [title, , selector]] of blocks.entries()) {
      if (title !== 'URL' && title !== 'File' && title !== 'Long code') continue;
      await page.click(controls[i]!);
      await page.waitForSelector(title === 'Long code' ? '.meo-md-long-code-footer' : selector);
      await page.click(controls[i]!);
      await page.waitForSelector(controls[i]! + '[aria-expanded="false"]');
    }
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
    console.log('Folded Live blocks passed:', large ? 'large' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}

async function exerciseSelection(large: boolean, mode: 'source' | 'live' | 'preview') {
  const text = 'Start here\n\n' + (large ? long : '# Alpha\n\n## Bravo\n\nNeedle words\n\n# Charlie\n\nTail');
  const policy = documentWorkLimits(text);
  assert.equal(policy.lightweightSourceSyntax, large);
  assert.equal(policy.windowedPreview, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, mode);
  try {
    const preview = mode === 'preview';
    const surface = preview ? (await (await page.$('.preview-frame'))!.contentFrame())! : page;
    const control = preview ? '#alpha .meo-section-arrow' : arrow(3);
    const closed = control + '[aria-expanded="false"]';
    await surface.waitForSelector(control);
    await frames(page);
    const box = (await (await surface.$(control))!.boundingBox())!;
    const visible = () => surface.$eval(control, el => Number(getComputedStyle(el).opacity) > 0);
    const move = async (offset: number, expected: boolean) => {
      await page.mouse.move(box.x + box.width + offset, box.y + box.height / 2);
      assert.equal(await visible(), expected, `${mode} large=${large} hover at arrow edge + ${offset}`);
    };
    await move(180, false);
    await move(36, false);
    await move(11, true);
    if (!large) await captureResult(page, 'fold-hover-' + mode);
    await move(2, true);
    await move(-6, true);
    await move(2, true);
    await move(11, true);
    if (large) {
      await page.mouse.wheel({ deltaY: 100 });
      await frames(page, 6);
      assert.ok(await surface.evaluate(() => (document.querySelector('.cm-scroller') ?? document.scrollingElement)!.scrollTop > 0));
      assert.equal(await visible(), false, mode + ' scrolling away clears hover');
      await page.mouse.wheel({ deltaY: -100 });
      await frames(page, 6);
      await move(11, true);
    }
    await move(36, false);
    await page.keyboard.press('Shift');
    await surface.focus(control);
    assert.ok(await visible(), mode + ' keyboard focus shows the arrow');
    await surface.$eval(control, el => (el as HTMLElement).blur());
    assert.equal(await visible(), false, mode + ' blur hides the arrow');
    await surface.click(control);
    await surface.waitForSelector(closed);
    await page.mouse.move(0, 0);
    assert.ok(await visible(), mode + ' folded arrow stays visible');
    await frames(page);
    const end = (await (await surface.$('.meo-section-end'))!.boundingBox())!;
    const x = end.x + end.width, y = end.y + end.height / 2;
    await page.mouse.click(x + 2, y);
    await frames(page);
    assert.ok(await surface.$(closed), mode + ' clicking just past the ellipsis must not expand the section');
    if (!preview) {
      const start = text.indexOf('Alpha') + 'Alpha'.length;
      const readSelection = () => page.$eval('.editor-host .cm-content', el => {
        const { anchor, head } = (el as any).cmTile.root.view.state.selection.main;
        return { anchor, head };
      });
      assert.deepEqual(await readSelection(), { anchor: start, head: start });
      await page.mouse.click(x + 80, y, { clickCount: 2 });
      await frames(page);
      assert.deepEqual(await readSelection(), { anchor: start, head: start }, 'double-click must not select hidden text');
      const bodyEnd = text.indexOf('\n\n# Charlie');
      const pointAt = (head: number) => page.$eval('.cm-content', (el, pos) => {
        const rect = (el as any).cmTile.root.view.coordsAtPos(pos);
        return { x: rect.left, y: (rect.top + rect.bottom) / 2 };
      }, head);
      for (const [anchor, head] of [[start, start - 3], [bodyEnd, text.indexOf('Charlie') + 1]] as const) {
        const point = await pointAt(head);
        await page.mouse.move(x + 80, y);
        await page.mouse.down();
        await page.mouse.move(point.x, point.y, { steps: 6 });
        await page.mouse.up();
        await frames(page);
        assert.deepEqual(await readSelection(), { anchor, head }, 'dragging from blank space excludes the hidden body');
        assert.ok(await surface.$(closed));
        // Click beyond the floating selection toolbar to retract the drag.
        await page.keyboard.down('Shift');
        await page.mouse.click(x + 690, y);
        await page.keyboard.up('Shift');
        await frames(page);
        assert.deepEqual(await readSelection(), { anchor: start, head: start }, 'retracting to blank space returns to the title');
        assert.ok(await surface.$(closed));
        // Live may now show the Markdown prefix of the destination heading.
        const caret = await pointAt(head);
        await page.mouse.click(caret.x, caret.y);
        await frames(page);
        assert.deepEqual(await readSelection(), { anchor: head, head });
        await page.keyboard.down('Shift');
        await page.mouse.click(x + 80, y);
        await page.keyboard.up('Shift');
        await frames(page);
        assert.deepEqual(await readSelection(), { anchor: head, head: anchor }, 'Shift+click keeps the original anchor');
      }
      await page.evaluate(anchor => window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'revealSelection', anchor, head: anchor, focus: true }
      })), start);
      await page.keyboard.down('Shift');
      await page.keyboard.press('ArrowRight');
      await frames(page);
      assert.ok(await surface.$(closed), 'Shift+Right crosses a single placeholder');
      assert.deepEqual(await readSelection(), { anchor: start, head: bodyEnd });
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.up('Shift');
      await frames(page);
      assert.deepEqual(await readSelection(), { anchor: start, head: start });
      assert.equal(await surface.$('.meo-section-end.is-selected'), null);
      const tail = arrow(text.split('\n').length - 2);
      await surface.click(tail);
      await frames(page);
      const last = (await (await surface.$$('.meo-section-end'))[1]!.boundingBox())!;
      await page.mouse.click(last.x + last.width + 80, last.y + last.height / 2);
      await frames(page);
      const tailEnd = text.indexOf('\n\nTail');
      assert.deepEqual(await readSelection(), { anchor: tailEnd, head: tailEnd }, 'blank click after a folded EOF');
      assert.ok(await surface.$(tail + '[aria-expanded="false"]'));
      await page.keyboard.press('ArrowDown');
      assert.deepEqual(await readSelection(), { anchor: tailEnd, head: tailEnd }, 'Down at folded EOF');
      await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
      assert.deepEqual(await readSelection(), { anchor: tailEnd, head: tailEnd }, 'Ctrl+End at folded EOF');
      await page.evaluate(([first, second]) => {
        const view = (document.querySelector('.cm-content') as any).cmTile.root.view;
        const Selection = view.state.selection.constructor;
        view.dispatch({ selection: Selection.create([Selection.cursor(first), Selection.cursor(second)]) });
      }, [start - 2, tailEnd - 2]);
      await page.keyboard.down('Shift'); await page.keyboard.press('End'); await page.keyboard.up('Shift');
      await frames(page);
      assert.deepEqual(await page.$eval('.cm-content', el => (el as any).cmTile.root.view.state.selection.ranges
        .map((r: any) => [r.anchor, r.head])), [[start - 2, start], [tailEnd - 2, tailEnd]], 'multi-cursor title suffixes');
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await frames(page);
      assert.deepEqual(await readSelection(), { anchor: 0, head: text.length });
      assert.equal(await page.$$eval('.meo-section-end.is-selected', ends => ends.length), 2, 'select all includes a folded EOF');
      await page.keyboard.press('ArrowLeft');
      assert.deepEqual(await readSelection(), { anchor: 0, head: 0 });
      await surface.click(tail);
      await frames(page);
    }
    if (!large) {
      await captureResult(page, 'fold-tint-' + mode);
      if (preview) {
        await page.click('[data-preview-appearance-choice="light"]');
      } else {
        await page.click('.more-tools-wrapper > .format-button');
        await page.locator('.editor-appearance-button[data-editor-appearance=light]').click();
        await page.click('.more-tools-wrapper > .format-button');
        await page.waitForSelector('.more-tools-panel[hidden]');
      }
      await frames(page);
      await surface.waitForSelector(closed);
      await captureResult(page, 'fold-light-' + mode);
    }
    const ends = await surface.evaluate(() => {
      function point(word: string) {
        const walker = document.createTreeWalker(document.querySelector('.cm-content,main.meo-export-doc')!, NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode());) {
          const index = n.textContent!.indexOf(word);
          if (index < 0) continue;
          const r = document.createRange();
          r.setStart(n, index + 1); r.collapse(true);
          const rect = r.getBoundingClientRect();
          if (rect.height) return { x: rect.left, y: rect.top + rect.height / 2 };
        }
        throw new Error('Missing visible text ' + word);
      }
      return [point('Start'), point('Charlie')];
    });
    const offset = preview ? (await (await page.$('.preview-frame'))!.boundingBox())! : { x: 0, y: 0 };
    for (const [start, finish] of [ends, [...ends].reverse()]) {
      await page.mouse.move(start.x + offset.x, start.y + offset.y);
      await page.mouse.down();
      await page.mouse.move(finish.x + offset.x, finish.y + offset.y, { steps: 10 });
      await frames(page, 2);
      assert.ok(await surface.$(closed), mode + ' drag must not unfold');
      await page.mouse.up();
      await frames(page);
      assert.ok(await surface.$(closed), mode + ' release must not unfold');
      const appearance = await surface.$eval('.meo-section-end', end => {
        const row = end.closest('.cm-line,h1')!;
        return { tint: getComputedStyle(row).backgroundImage, selected: getComputedStyle(end).backgroundColor,
          color: getComputedStyle(end, '::after').color, heading: getComputedStyle(row).color };
      });
      assert.notEqual(appearance.tint, 'none');
      assert.notEqual(appearance.selected, 'rgba(0, 0, 0, 0)', mode + ' selected placeholder');
      if (preview) assert.notEqual(appearance.color, appearance.heading);
    }
    if (!large) await captureResult(page, 'fold-selection-' + mode);
    // Capture writes without modifying the system clipboard.
    if (preview && large) await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        async write(items: ClipboardItem[]) {
          const html = await (await items[0].getType('text/html')).text();
          if (/meo-section-(arrow|end)|data-meo-fold-/.test(html)) throw new Error('Copied folding controls');
          (window as any).copied = await (await items[0].getType('text/plain')).text();
        },
        async writeText(value: string) { (window as any).copied = value; }
      } });
    });
    const copy = (type: 'copy' | 'cut' = 'copy') => surface.evaluate(type => {
      const data = new DataTransfer();
      const target = document.querySelector('.cm-content,main.meo-export-doc')!;
      target.dispatchEvent(new ClipboardEvent(type, { bubbles: true, cancelable: true, clipboardData: data }));
      if (/meo-section-(arrow|end)|data-meo-fold-/.test(data.getData('text/html'))) throw new Error('Copied folding controls');
      return data.getData('text/plain');
    }, type);
    if (preview) {
      assert.equal(await surface.evaluate(() => document.documentElement.dataset.meoPreviewWindowed), String(large));
      const copied = await copy();
      if (large) await page.waitForFunction(() => !!(window as any).copied);
      const value = large ? await page.evaluate(() => (window as any).copied) : copied;
      assert.match(value, /^tart here[\s\S]*Needle words[\s\S]*C$/);
      await surface.click('#charlie .meo-section-arrow');
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await frames(page);
      assert.equal(await surface.$$eval('.meo-section-end.is-selected', els => els.length), 2, 'Preview select all includes a folded EOF');
      await page.evaluate(() => { (window as any).copied = ''; });
      const all = await copy();
      if (large) await page.waitForFunction(() => !!(window as any).copied);
      assert.match(large ? await page.evaluate(() => (window as any).copied) : all, /Start here[\s\S]*Needle words[\s\S]*Tail/);
    } else {
      const end = text.indexOf('Charlie') + 1;
      assert.equal(await copy(), text.slice(1, end));
      if (mode === 'live' && !large) assert.equal(await copy('cut'), text.slice(1, end));
      else if (large) await page.keyboard.type('!');
      else await page.keyboard.press('Delete');
      await frames(page, 10);
      const changed = text.slice(0, 1) + (large ? '!' : '') + text.slice(end);
      assert.equal(host.readHost(), changed);
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await frames(page, 10);
      assert.equal(host.readHost(), text);
      assert.equal(await copy(), text.slice(1, end));
      await page.keyboard.down('Control'); await page.keyboard.press('y'); await page.keyboard.up('Control');
      await frames(page, 10);
      assert.equal(host.readHost(), changed);
    }
    assert.deepEqual(host.errors, []);
    console.log('Folded drag and copy passed:', mode, large ? 'optimized' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}

async function exerciseDocument(text: string, mode: 'source' | 'live' | 'preview') {
  const large = text === long;
  const policy = documentWorkLimits(text);
  assert.equal(policy.lightweightSourceSyntax, large);
  assert.equal(policy.windowedPreview, large);
  const page = await browser.newPage();
  const host = await open(page, text, false, mode);
  try {
    const preview = mode === 'preview';
    const surface = preview ? (await (await page.$('.preview-frame'))!.contentFrame())! : page;
    const control = preview ? '#alpha .meo-section-arrow' : arrow(1);
    const expanded = control + '[aria-expanded="true"]', closed = control + '[aria-expanded="false"]';
    await surface.waitForSelector(expanded);
    if (preview) assert.equal(await surface.evaluate(() => document.documentElement.dataset.meoPreviewWindowed), String(large));
    const height = () => surface.evaluate(() => document.querySelector('.cm-scroller')?.scrollHeight ?? document.documentElement.scrollHeight);
    const before = await height();
    await surface.click(control);
    await surface.waitForSelector(closed);
    await surface.waitForFunction(() => (document.querySelector('.cm-content') ?? document.querySelector('main'))?.textContent?.includes('Charlie'));
    if (large) assert.ok(await height() < before / 10, 'hidden virtual rows must stop occupying space');
    await surface.click('.meo-section-end');
    await surface.waitForSelector(expanded);
    if (large) await surface.waitForFunction(() => (document.querySelector('.cm-scroller')?.scrollHeight ?? document.documentElement.scrollHeight) > 50000);
    await surface.click(control);
    await surface.waitForSelector(closed);
    if (!preview) {
      await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
        data: { type: 'revealSelection', anchor: 7, head: 7, focus: true }
      })));
      await frames(page);
      await page.keyboard.press('Delete');
      await surface.waitForSelector(expanded);
      await page.keyboard.type('!');
      await frames(page, 10);
      assert.equal(host.readHost(), text.replace('Alpha', 'Alpha!'), 'Delete at a fold edge only reveals the body');
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      await frames(page, 10);
      assert.equal(host.readHost(), text, 'fold changes do not enter undo history');
      await surface.waitForSelector(expanded);
      await surface.click(control);
    }
    await page.click('[data-action="find"]');
    await page.type('.find-input', 'Needle');
    if (preview && large) await page.waitForFunction(() => document.querySelector('.find-status')?.textContent?.includes('1'));
    await page.keyboard.press('Enter');
    await surface.waitForFunction(() => Array.from(document.querySelectorAll('p,.cm-line'))
      .some(el => el.textContent?.includes('Needle') && el.getClientRects().length && el.getBoundingClientRect().top < innerHeight));
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
    console.log('Heading fold navigation and history passed:', mode, large ? 'optimized' : 'ordinary');
  } finally { host.dispose(); await page.close(); }
}
const heading = '# Alpha with a long heading that wraps when the editor is narrow';
const content = [heading, '', 'Current paragraph', '', '## Child', '', 'Current child', '', '# Charlie', '', 'Outside'].join('\n');
const baseline = content.replace('Alpha', 'Earlier').replace('Current paragraph', 'Previous paragraph')
  .replace('Current child', 'Previous child').replace('Outside', 'Previous outside');

async function exerciseGutters(mode: 'source' | 'live' | 'preview') {
  const page = await browser.newPage();
  const host = await open(page, content, false, mode);
  try {
    const preview = mode === 'preview';
    const surface = preview ? (await (await page.$('.preview-frame'))!.contentFrame())! : page;
    const control = preview ? 'h1[data-source-line="1"] .meo-section-arrow' : '.meo-section-arrow[data-fold-line="1"]';
    await surface.waitForSelector(control);
    const read = () => surface.evaluate(selector => {
      const button = document.querySelector<HTMLElement>(selector)!;
      const box = button.getBoundingClientRect();
      const line = button.closest('h1') ?? Array.from(document.querySelectorAll('.cm-line')).find(el => el.textContent?.includes('Alpha'))!;
      const rect = line.getBoundingClientRect();
      const centerX = box.x + box.width / 2, centerY = box.y + box.height / 2;
      const stripe = document.querySelector<HTMLElement>('.meo-git-gutter-marker.is-modified .meo-git-gutter-stripe');
      const numberGutter = document.querySelector('.cm-lineNumbers');
      const firstText = document.createTreeWalker(line, NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      if (firstText) range.selectNodeContents(firstText);
      const first = range.getClientRects()[0] ?? rect;
      return {
        hit: document.elementFromPoint(centerX, centerY) === button,
        touchesText: document.elementFromPoint(rect.left - 1, centerY) === button,
        x: box.x, width: box.width, right: box.right, left: rect.left, centerY,
        firstY: first.top + first.height / 2, textLeft: first.left,
        numberRight: numberGutter?.getBoundingClientRect().right,
        stripeRight: stripe && getComputedStyle(stripe).visibility === 'visible' ? stripe.getBoundingClientRect().right : null,
        lineNumbers: !!numberGutter,
        details: !!document.querySelector('.meo-git-diff-details-visible'),
        original: Array.from(document.querySelectorAll('.meo-git-diff-original-content'), el => el.textContent),
        visibleText: (document.querySelector<HTMLElement>('.cm-content,main.meo-export-doc'))!.innerText,
        opacity: getComputedStyle(button).opacity, expanded: button.getAttribute('aria-expanded'),
        overflow: (document.querySelector('.cm-scroller') ?? document.documentElement).scrollWidth
          - (document.querySelector('.cm-scroller') ?? document.documentElement).clientWidth
      };
    }, control);
    const toggleBeforeContent = async () => {
      await page.evaluate(() => {
        document.querySelector<HTMLButtonElement>('.changes-review-trigger')!.click();
        document.querySelector<HTMLButtonElement>('[data-toggle="before-content"]')!.click();
      });
      await page.keyboard.press('Escape');
    };
    for (const width of [1440, 360]) {
      await page.setViewport({ width, height: 860 });
      for (const numbers of preview ? [false] : [true, false]) {
        if (!preview) await page.evaluate(enabled => {
          if (Boolean(document.querySelector('.cm-lineNumbers')) !== enabled)
            document.querySelector<HTMLButtonElement>('[data-action="sourceLineNumbers"]')!.click();
        }, numbers);
        for (const markers of preview ? [false] : [false, true]) {
          if (!preview) await page.evaluate(({ enabled, baseText }) => {
            window.dispatchEvent(new MessageEvent('message', { data: { type: 'gitChangesGutterChanged', enabled } }));
            if (enabled) window.dispatchEvent(new MessageEvent('message', { data: { type: 'gitBaselineChanged', version: 1,
              payload: { available: true, tracked: true, mode: 'current-edit', generation: 1, baseText } } }));
          }, { enabled: markers, baseText: baseline });
          if (markers) await page.waitForSelector('.meo-git-gutter-marker.is-modified');
          for (const details of mode === 'source' && markers ? [false, true] : [false]) {
            const label = JSON.stringify({ mode, width, numbers, markers, details });
            if (details) {
              await toggleBeforeContent();
              await page.waitForSelector('.meo-git-diff-original-content');
            }
            await page.mouse.move(0, 0);
            await frames(page, 5);
            const before = await read();
            assert.equal(before.expanded, 'true', label);
            assert.equal(before.opacity, '0', label);
            assert.ok(before.hit && !before.touchesText && before.x >= -0.5 && before.right <= before.left - 3, label);
            assert.equal(before.width, 12, label);
            assert.ok(Math.abs(before.centerY - before.firstY) < 5, label);
            assert.equal(before.lineNumbers, numbers, label);
            assert.equal(before.details, details, label);
            assert.equal(before.stripeRight !== null, markers && !details, label);
            if (before.stripeRight !== null) assert.ok(before.stripeRight <= before.x, label);
            if (numbers) assert.ok(before.numberRight! <= before.x, label);
            assert.ok(before.overflow <= 1, label);
            if (details) assert.deepEqual(before.original, [heading.replace('Alpha','Earlier'), 'Previous paragraph','Previous child','Previous outside'], label);
            if (!preview) {
              await page.mouse.click(before.left + 0.5, before.firstY);
              const cursor = await page.$eval('.editor-host .cm-content', el => (el as any).cmTile.root.view.state.selection.main.head as number);
              assert.ok(cursor === 0 || mode === 'live' && cursor === 2, label + ': title start ' + cursor);
              assert.equal((await read()).expanded, 'true', label);
            }
            await surface.click(control);
            await page.mouse.move(0, 0);
            await frames(page, 4);
            const folded = await read();
            assert.equal(folded.expanded, 'false', label);
            assert.ok(Number(folded.opacity) > 0 && folded.hit, label);
            assert.equal(folded.textLeft, before.textLeft, label);
            assert.doesNotMatch(folded.visibleText, /Current paragraph|Current child|Previous paragraph|Previous child/, label);
            assert.match(folded.visibleText, /Charlie/, label);
            if (details) assert.deepEqual(folded.original, [heading.replace('Alpha','Earlier'), 'Previous outside'], label);
            if (!preview) {
              await page.mouse.click(folded.left + 0.5, folded.firstY);
              assert.equal((await read()).expanded, 'false', label);
            }
            await surface.click(control);
            await frames(page, 4);
            const restored = await read();
            assert.equal(restored.textLeft, before.textLeft, label);
            assert.equal(restored.visibleText, before.visibleText, label);
            assert.deepEqual(restored.original, before.original, label);
            if (details) {
              await toggleBeforeContent();
            }
          }
        }
      }
    }
    assert.deepEqual(host.errors, []);
    assert.equal(host.readHost(), content);
    console.log('Heading fold gutter combinations passed:', mode);
  } finally { host.dispose(); await page.close(); }
}

async function exerciseLongLineNumbers(count: number) {
  const page = await browser.newPage();
  const prefix = 'x\n\n'.repeat(count / 2);
  const text = prefix + '# Alpha\n\nBody';
  const host = await open(page, text, false, 'source');
  try {
    await page.setViewport({ width: 360, height: 560 });
    await page.evaluate(({ baseText, anchor }) => {
      for (const data of [
        { type: 'gitChangesGutterChanged', enabled: true },
        { type: 'gitBaselineChanged', version: 1,
          payload: { available: true, tracked: true, mode: 'current-edit', generation: 1, baseText } },
        { type: 'revealSelection', anchor, head: anchor, focus: true }
      ]) window.dispatchEvent(new MessageEvent('message', { data }));
    }, { baseText: text.replace('Alpha', 'Earlier'), anchor: prefix.length });
    await page.waitForSelector('.meo-git-gutter-marker.is-modified');
    await page.evaluate(() => {
      document.querySelector<HTMLButtonElement>('.changes-review-trigger')!.click();
      document.querySelector<HTMLButtonElement>('[data-toggle="before-content"]')!.click();
    });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.meo-git-diff-original-content');
    await page.waitForSelector('.meo-section-arrow');
    await frames(page, 6);
    const gaps = await page.evaluate(() => ['current','original'].map(kind => {
      const sign = document.querySelector('.meo-git-diff-sign.is-' + kind)!;
      const cell = document.querySelector('.cm-lineNumbers .meo-git-diff-' + kind + '-gutter-row')!;
      const r = document.createRange();
      r.selectNodeContents(cell.firstChild!);
      const num = r.getBoundingClientRect();
      const arrow = document.querySelector('.meo-section-arrow')!.getBoundingClientRect();
      return { digits: cell.textContent,
        gap: num.left - sign.getBoundingClientRect().right, arrowGap: arrow.left - num.right };
    }));
    for (const row of gaps) {
      assert.equal(row.digits, String(count + 1));
      assert.ok(row.gap >= 4 && row.arrowGap >= 4, JSON.stringify(row));
    }
    const control = arrow(count + 1);
    await page.click(control);
    await page.waitForSelector(control + '[aria-expanded="false"]');
    assert.equal(host.readHost(), text);
    assert.deepEqual(host.errors, []);
    console.log('Heading fold and before-content gutter passed at line', count + 1);
  } finally { host.dispose(); await page.close(); }
}

async function exerciseReopen() {
  const records: string[][] = [];
  const memory = (initial: string[]) => ({
    headingFoldRestore: initial,
    onWebviewMessage(message: any) {
      if (message.type === 'headingFoldsChanged') records.push(message.keys);
    }
  });
  const original = '# Alpha\n\n## Bravo\n\nNeedle words\n\n# Charlie\n\nTail';
  const first = await browser.newPage();
  const initial = await open(first, original, false, 'source', memory([]));
  try {
    await first.click(arrow(3));
    await first.click(arrow(1));
    await frames(first);
    assert.deepEqual(records.map(keys => keys.length), [1, 2]);
    assert.ok(records.flat().every(key => /^[0-9a-f]{16}$/.test(key)));
    assert.equal(initial.readHost(), original);
  } finally { initial.dispose(); await first.close(); }
  const saved = records[1];
  const editing = await browser.newPage();
  records.length = 0;
  const active = await open(editing, original, false, 'source', memory(saved));
  try {
    assert.ok(await editing.$(arrow(1) + '[aria-expanded="false"]'));
    await editing.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'revealSelection', anchor: 7, head: 7, focus: true }
    })));
    await editing.keyboard.type(' changed');
    await frames(editing, 24);
    assert.ok(await editing.$(arrow(1) + '[aria-expanded="false"]'));
    const renamed = records.at(-1)!;
    assert.equal(renamed.length, 2);
    assert.ok(renamed.every(key => !saved.includes(key)), 'a local rename must replace both old paths');
    assert.equal(active.readHost(), original.replace('Alpha', 'Alpha changed'));
  } finally { active.dispose(); await editing.close(); }
  const renamedKeys = records.at(-1)!;
  const renamedPage = await browser.newPage();
  const reopened = await open(renamedPage, original.replace('Alpha', 'Alpha changed'), false, 'live', memory(renamedKeys));
  try {
    assert.ok(await renamedPage.$(arrow(1) + '[aria-expanded="false"]'));
    await renamedPage.click(arrow(1));
    await renamedPage.waitForSelector(arrow(3) + '[aria-expanded="false"]');
    await renamedPage.click(arrow(1));
    await renamedPage.waitForSelector(arrow(1) + '[aria-expanded="false"]');
    await renamedPage.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'revealSelection', anchor: 2, head: 15, focus: true }
    })));
    await renamedPage.keyboard.sendCharacter('Charlie');
    await renamedPage.waitForSelector(arrow(1) + '[aria-expanded="true"]');
    assert.equal(reopened.readHost(), original.replace('Alpha', 'Charlie'));
    assert.deepEqual(records.at(-1), [], 'a local rename to a duplicate must discard both paths');
  } finally { reopened.dispose(); await renamedPage.close(); }
  for (const large of [false, true]) for (const mode of ['source', 'live', 'preview'] as const) {
    const page = await browser.newPage();
    const text = 'Inserted paragraph\n\n' + (large ? long : original);
    const policy = documentWorkLimits(text);
    assert.equal(policy.windowedPreview, large);
    assert.equal(policy.lightweightSourceSyntax, large);
    records.length = 0;
    const host = await open(page, text, false, mode, { ...memory(saved),
      readingPositionRestore: { line: text.split('\n').length - 4, lineOffset: 0 } });
    try {
      const preview = mode === 'preview';
      const surface = preview ? (await (await page.$('.preview-frame'))!.contentFrame())! : page;
      const parent = preview ? '#alpha .meo-section-arrow' : arrow(3);
      const child = preview ? '#bravo .meo-section-arrow' : arrow(text.split('\n').length - 6);
      if (preview) assert.equal(await surface.evaluate(() => document.documentElement.dataset.meoPreviewWindowed), String(large));
      assert.ok(await surface.$(parent + '[aria-expanded="false"]'), 'the first ready surface must already be folded');
      if (large) assert.ok(await surface.evaluate(() =>
        (document.querySelector('.cm-scroller')?.scrollHeight ?? document.documentElement.scrollHeight) < 5000),
        'the restored body must not occupy virtual scroll space');
      assert.deepEqual(records, [], 'restoring an unchanged snapshot must not write it back');
      await surface.click(parent);
      if (large) {
        await page.keyboard.down('Control'); await page.keyboard.press('End'); await page.keyboard.up('Control');
      }
      await surface.waitForSelector(child + '[aria-expanded="false"]', { timeout: 4000 });
      await frames(page);
      assert.deepEqual(records.at(-1), [saved[1]]);
      await page.click('[data-action="quickActions"]');
      await page.type('.meo-actions-search input', 'Expand all sections');
      await frames(page, 2);
      await page.keyboard.press('Enter');
      await frames(page);
      assert.deepEqual(records.at(-1), []);
      assert.equal(host.readHost(), text);
      assert.deepEqual(host.errors, []);
      console.log('Reopened nested folds:', mode, large ? 'optimized' : 'ordinary');
    } finally { host.dispose(); await page.close(); }
  }
  for (const text of [original.replace('Alpha', 'Revised'), original + '\n\n# Alpha\n\nAnother body']) {
    const page = await browser.newPage();
    records.length = 0;
    const host = await open(page, text, false, 'live', memory(saved));
    try {
      await page.waitForSelector(arrow(3) + '[aria-expanded="true"]');
      assert.equal(await page.$('.meo-section-end'), null);
      assert.deepEqual(records, [[]], 'discard stale or ambiguous paths, including their descendants');
    } finally { host.dispose(); await page.close(); }
  }
}

let failed = false, failure: unknown;
try {
  for (const large of [false, true]) for (const mode of ['source', 'live', 'preview'] as const) await exerciseReadingPosition(mode, large);
  for (const large of [false, true]) for (const mode of ['source', 'live'] as const) await exerciseFoldKeyboard(mode, large);
  for (const large of [false, true]) for (const mode of ['source', 'live'] as const) await exerciseFoldEditing(mode, large);
  for (const large of [false, true]) await exerciseFoldedBlocks(large);
  await exerciseReopen();
  for (const large of [false, true]) for (const mode of ['source', 'live', 'preview'] as const) await exerciseSelection(large, mode);
  for (const mode of ['live', 'source', 'preview'] as const) {
    const page = await browser.newPage();
    const host = await open(page, sample, false, mode, { outlineVisible: true });
    const switchTo = async (mode: string) => {
      await page.click('button[data-mode="' + mode + '"]');
      await page.waitForFunction(mode => document.querySelector<HTMLElement>('#app')?.dataset.mode === mode
        && !document.querySelector('.mode-group [aria-busy="true"]'), {}, mode);
      await frames(page);
    };
    const query = async (text: string) => {
      await page.click('[data-action="quickActions"]');
      await page.type('.meo-actions-search input', text);
      await frames(page, 2);
    };
    const choose = async (text: string) => {
      await query(text);
      await page.keyboard.press('Enter');
      await frames(page);
    };
    try {
      await page.waitForSelector('.outline-item[data-tooltip="Bravo"]');
      if (mode !== 'preview') {
        await page.waitForSelector(arrow(1));
        assert.deepEqual(await page.$$eval('.meo-section-arrow', els => els.map(el => el.getAttribute('data-fold-line'))),
          ['1', '5', '17', '21'], 'only nonempty Markdown chapters');
        assert.equal(await page.$eval(arrow(1), el => getComputedStyle(el).opacity), '0');
        await page.hover('.editor-host .cm-line');
        assert.equal(await page.$eval(arrow(1), el => getComputedStyle(el).opacity), '0', 'row center keeps arrow hidden');
        await page.click(arrow(5));
        await page.click(arrow(1));
        await frames(page);
        assert.equal(await page.$('.outline-item[data-tooltip="Bravo"]'), null);
        assert.doesNotMatch(await page.$eval('.cm-content', el => el.textContent!), /Needle|Introduction|First|Literal/);
        await page.click('.outline-fold-button:not(:disabled)');
        assert.ok(await page.$('.outline-item[data-tooltip="Bravo"]'));
        assert.ok(await page.$(arrow(1) + '[aria-expanded="false"]'));
        await page.click('.outline-item[data-tooltip="Bravo"]');
        await page.waitForSelector(arrow(5) + '[aria-expanded="false"]');
        await switchTo(mode === 'live' ? 'source' : 'live');
        await page.waitForSelector(arrow(5) + '[aria-expanded="false"]');
        await switchTo('preview');
      }
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('h1 .meo-section-arrow'));
      const frame = (await (await page.$('.preview-frame'))!.contentFrame())!;
      assert.equal(await frame.$eval('#bravo .meo-section-arrow', el => el.getAttribute('aria-expanded')), String(mode === 'preview'));
      await frame.click('#alpha .meo-section-arrow');
      assert.equal(await frame.$eval('#bravo', el => el.getClientRects().length), 0);
      await switchTo('source');
      await page.waitForSelector(arrow(1) + '[aria-expanded="false"]');
      await page.click('.source-preview-button');
      await page.waitForFunction(() => document.querySelector('.editor-surface')?.hasAttribute('data-source-preview')
        && document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('#alpha [aria-expanded="false"]'));
      assert.ok(await page.evaluate(() => {
        const frame = document.querySelector<HTMLIFrameElement>('.preview-frame')!;
        const h = frame.contentDocument!.querySelector('#alpha')!;
        const css = frame.contentWindow!.getComputedStyle(h);
        return css.backgroundImage !== 'none' && frame.contentWindow!.getComputedStyle(h.querySelector('.meo-section-end')!, '::after').color !== css.color;
      }), 'split preview uses the same folded tint and neutral placeholder');
      await page.click(arrow(1));
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('#bravo')?.getClientRects().length);
      await page.click('.source-preview-button');
      await choose('Fold all sections');
      assert.ok(await page.$(arrow(1) + '[aria-expanded="false"]'));
      await page.click('[data-action="find"]');
      await page.type('.find-input', 'Needle');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('.cm-content')?.textContent?.includes('Needle'));
      await page.keyboard.press('Escape');
      assert.ok(await page.$(arrow(17) + '[aria-expanded="false"]'), 'search must not open other sections');
      await choose('Expand all sections');
      await query('Fold by heading level');
      await page.keyboard.press('Enter');
      assert.equal(await page.$$eval('.meo-actions-list [role=option]', els => els.length), 2);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForSelector(arrow(5) + '[aria-expanded="false"]');
      assert.ok(await page.$(arrow(1) + '[aria-expanded="true"]'));
      assert.equal(host.readHost(), sample);
      assert.deepEqual(host.errors, []);
      console.log('Heading folds passed:', mode);
    } catch (error) {
      console.error(mode, host.errors, await page.$$eval('.meo-section-arrow', els => els.map(el => el.outerHTML)));
      await page.screenshot({ path: 'tmp/heading-fold-failure.png' });
      throw error;
    } finally { host.dispose(); await page.close(); }
  }
  for (const text of [sample, long]) for (const mode of ['source', 'live', 'preview'] as const) await exerciseDocument(text, mode);
  for (const mode of ['source', 'live', 'preview'] as const) await exerciseGutters(mode);
  for (const count of [10000, 100000]) await exerciseLongLineNumbers(count);
} catch (error) { failed = true; failure = error; }
finally {
  server.stop(true);
  if (failed) await closeTestBrowser(browser, failure);
  else await closeTestBrowser(browser);
}
if (failed) throw failure;
