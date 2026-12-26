import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchTestBrowser } from './browser-test-helpers';
import { documentWorkLimits } from '../src/foundation/largeDocument';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-table-context-menu-'));

type ComputedColor = { red: number; green: number; blue: number; alpha: number };

function parseComputedColor(value: string): ComputedColor {
  const components = value.match(/[\d.]+/g)?.map(Number) ?? [];
  if (value.startsWith('color(srgb ') && components.length >= 3) {
    return {
      red: components[0] * 255,
      green: components[1] * 255,
      blue: components[2] * 255,
      alpha: components[3] ?? 1
    };
  }
  if ((value.startsWith('rgb(') || value.startsWith('rgba(')) && components.length >= 3) {
    return {
      red: components[0],
      green: components[1],
      blue: components[2],
      alpha: components[3] ?? 1
    };
  }
  throw new Error(`Unsupported computed color: ${value}`);
}

function assertOpaqueColor(value: string, label: string): void {
  assert.equal(parseComputedColor(value).alpha, 1, `${label} must be fully opaque: ${value}`);
}

async function waitForFrames(page: import('puppeteer-core').Page, count = 6): Promise<void> {
  await page.evaluate(async (frameCount) => {
    for (let index = 0; index < frameCount; index += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function checkInlineTint(page: import('puppeteer-core').Page, large: boolean) {
  const text = '| Name | Value |\n| --- | --- |\n| `a   b` | other |\n| first | second |' +
    (large ? '\n| more | data |'.repeat(1200) : '');
  assert.equal(documentWorkLimits(text).boundedEditorWork, large);
  await page.evaluate(({ text, large }) => {
    const harness = (window as any).TableStabilityHarness;
    harness.applyBuiltInVisualBaseline(large ? 'light' : 'dark');
    (window as any).editor = harness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: large ? 'zh-CN' : 'en', onApplyChanges() {}
    });
  }, { text, large });
  const code = 'tbody td .meo-md-inline-code';
  await page.waitForSelector(code, { visible: true, timeout: 3000 });
  await waitForFrames(page);
  assert.equal(await page.$eval(code, el => el.closest('table')!.hasAttribute('data-meo-table-windowed')), large);
  // Sample the whitespace between glyphs, not just the cell behind the code.
  const pixel = async () => {
    const clip = await page.$eval(code, el => {
      const r = el.getBoundingClientRect();
      return { x: Math.floor(r.left + r.width / 2), y: Math.floor(r.top + r.height / 2), width: 1, height: 1 };
    });
    const png = await page.screenshot({ clip, captureBeyondViewport: false, encoding: 'base64' });
    return page.evaluate(async data => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + data;
      await image.decode();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      return Array.from(ctx.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }, png);
  };
  const base = await pixel();
  await page.hover('thead th:first-child');
  await waitForFrames(page);
  await page.click('.meo-edge-column');
  await page.waitForSelector('td.meo-md-html-table-cell-selected .meo-md-inline-code', { timeout: 1500 });
  const menu = await pixel();
  await page.keyboard.press('Escape');
  await page.hover('tbody td:first-child');
  await page.mouse.down();
  await page.hover('tbody tr:nth-child(2) td:nth-child(2)');
  await page.mouse.up();
  await page.mouse.move(5, 300);
  await waitForFrames(page);
  assert.ok(await page.$('.meo-md-html-table-cell-selected .meo-md-inline-code'));
  const selection = await pixel();
  const columnHint = large ? '列操作（2列）' : 'Column actions (2 columns)';
  assert.equal(await page.$eval('.meo-edge-column', b => (b as HTMLElement).dataset.tooltip), columnHint);
  assert.equal(await page.$eval('.meo-edge-row', b => (b as HTMLElement).dataset.tooltip),
    large ? '行操作（2行）' : 'Row actions (2 rows)');
  await page.click('.meo-edge-column');
  assert.equal(await page.$eval('.meo-edge-menu', el => el.ariaLabel), columnHint);
  assert.ok(await page.$('thead th:nth-child(2).meo-md-html-table-cell-selected-right'));
  const expanded = await pixel();
  const fill = parseComputedColor(await page.$eval(code, el => getComputedStyle(el.closest('td')!, '::before').backgroundColor));
  const tint = (rgb: number[]) => [fill.red, fill.green, fill.blue].map((c, i) => c * 0.14 + rgb[i] * 0.86);
  const matches = (rgb: number[], expected: number[]) => rgb.every((c, i) => Math.abs(c - expected[i]) <= 2);
  assert.ok([menu, selection, expanded].every(color => matches(color, tint(base))),
    JSON.stringify({ base, menu, selection, expanded, fill }));
  fs.mkdirSync(path.resolve('tmp'), { recursive: true });
  await page.screenshot({ path: path.resolve('tmp/table-inline-tint-' + (large ? 'light' : 'dark') + '.png'),
    captureBeyondViewport: false });
  await page.keyboard.press('Escape');
  assert.deepEqual(await pixel(), selection);
  if (large) {
    await page.$eval('.cm-scroller', el => { el.scrollTop = el.scrollHeight; });
    await page.waitForSelector('td[data-table-row="1202"].meo-md-html-table-cell-selected-bottom', { timeout: 2500 });
    await waitForFrames(page);
    assert.ok(await page.$('.meo-md-html-table-sticky-chrome.is-visible th.meo-md-html-table-cell-selected-right'));
    assert.ok(await page.$$eval('tbody td[data-table-row]', cells =>
      cells.some(cell => Number(cell.getAttribute('data-table-row')) > 1100 &&
        Number(cell.getAttribute('data-table-row')) < 1202)
      && cells.every(cell => cell.classList.contains('meo-md-html-table-cell-selected'))));
  }
  await page.keyboard.press('Escape');
  await waitForFrames(page);
  assert.equal(await page.$('.meo-md-html-table-cell-selected'), null);
  await page.evaluate(() => (window as any).editor.destroy());
}

async function checkAxisSwitch(page: import('puppeteer-core').Page, large: boolean) {
  const columns = ['A', 'B', 'C', 'D', 'E'];
  const rows = [columns, ...[1, 2, 3, 4].map(row => columns.map(col => col + row))];
  const text = [columns, columns.map(() => '---'), ...rows.slice(1)]
    .map(values => '| ' + values.join(' | ') + ' |').join('\n') + (large ? '\n| a | b | c | d | e |'.repeat(1200) : '');
  await page.evaluate(text => {
    (window as any).editor = (window as any).TableStabilityHarness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: 'zh-CN', onApplyChanges() {}
    });
  }, text);
  const table = 'table.meo-md-html-table:not(.meo-md-html-table-sticky-table)';
  const cell = (row: number, col: number) => table + ` [data-table-row="${row}"][data-table-col="${col}"]:is(td,th)`;
  await page.waitForSelector(cell(4, 3), { visible: true });
  await waitForFrames(page);
  assert.equal(await page.$eval(table, el => el.hasAttribute('data-meo-table-windowed')), large);
  const drag = async () => {
    await page.hover(cell(2, 1));
    await page.mouse.down();
    await page.hover(cell(4, 3));
    await page.mouse.up();
    await page.mouse.move(5, 300);
    await waitForFrames(page, 2);
  };
  const copy = () => page.$eval(table + ':focus', el => {
    const clipboardData = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }));
    return clipboardData.getData('text/plain');
  });
  const hint = (edge: string) => page.$eval('.meo-edge-' + edge, el => (el as HTMLElement).dataset.tooltip);
  await drag();
  assert.equal(await hint('column'), '列操作（3列）');
  assert.equal(await hint('row'), '行操作（3行）');
  await page.hover(cell(0, 4));
  assert.equal(await hint('column'), '列操作');
  assert.equal(await copy(), 'B2\tC2\tD2\nB3\tC3\tD3\nB4\tC4\tD4', 'Hover does not select E');
  await page.click('.meo-edge-column');
  assert.equal(await copy(), 'E\nE1\nE2\nE3\nE4' + (large ? '\ne'.repeat(1200) : ''));
  await page.hover(cell(2, 0));
  assert.equal(await hint('row'), '行操作');
  await page.click('.meo-edge-row');
  assert.equal(await copy(), rows[2].join('\t'), 'E to row 2 cannot resurrect rows 2–4');
  await page.click('.meo-edge-row[aria-expanded=true]');
  assert.equal(await page.$('.meo-edge-menu'), null);
  assert.equal(await copy(), rows[2].join('\t'));
  await drag();
  await page.click('.meo-edge-row');
  const wholeRows = rows.slice(2).map(row => row.join('\t')).join('\n');
  assert.equal(await copy(), wholeRows);
  await page.keyboard.press('Escape');
  await waitForFrames(page, 2);
  await page.click('.meo-edge-row');
  assert.equal(await copy(), wholeRows, 'Reopening on the same axis keeps the selected rows');
  await page.keyboard.press('Escape');
  await page.hover(cell(0, 2));
  await page.click('.meo-edge-column');
  assert.equal(await copy(), 'C\nC1\nC2\nC3\nC4' + (large ? '\nc'.repeat(1200) : ''));
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
  await page.keyboard.press('Backspace');
  await waitForFrames(page);
  const cleared = await page.evaluate(() => (window as any).editor.getText() as string);
  assert.deepEqual(cleared.split('\n').slice(0, 6).map(line => line.replaceAll(' ', '')),
    ['|A|B||D|E|', '|---|---|---|---|---|', ...[1, 2, 3, 4].map(i => `|A${i}|B${i}||D${i}|E${i}|`)]);
  if (large) assert.equal(cleared.split('\n').at(-1)?.replaceAll(' ', ''), '|a|b||d|e|');
  await page.evaluate(() => (window as any).editor.undo());
  await waitForFrames(page);
  assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
  await page.evaluate(() => (window as any).editor.destroy());
}

async function checkCursorClearance(page: import('puppeteer-core').Page, x: number, y: number) {
  // Browser screenshots omit the native cursor. Reserve its footprint around the hotspot.
  const box = await page.$eval('.meo-table-drag-count', el => el.getBoundingClientRect().toJSON());
  assert.ok(box.bottom <= y - 12 || box.top >= y + 32 || box.left >= x + 24 || box.right <= x - 16,
    'Count overlaps the cursor: ' + JSON.stringify({ box, x, y }));
  assert.ok(box.left >= 0 && box.top >= 0 && box.right <= page.viewport()!.width && box.bottom <= page.viewport()!.height);
  return box;
}

async function checkDragSelection(page: import('puppeteer-core').Page, large: boolean) {
  const text = '| A | B | C | D | E |\n| --- | --- | --- | --- | --- |' +
    '\n| a | b | c | d | e |'.repeat(large ? 1200 : 60);
  assert.equal(documentWorkLimits(text).boundedEditorWork, large);
  await page.evaluate(text => {
    (window as any).editor = (window as any).TableStabilityHarness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: 'zh-CN', onApplyChanges() {}
    });
  }, text);
  const table = 'table.meo-md-html-table:not(.meo-md-html-table-sticky-table)';
  const cell = (row: number, col: number) => table + ` :is(td,th)[data-table-row="${row}"][data-table-col="${col}"]`;
  await page.waitForSelector(cell(4, 3), { visible: true });
  await waitForFrames(page);
  assert.equal(await page.$eval(table, el => el.hasAttribute('data-meo-table-windowed')), large);
  const center = (selector: string) => page.$eval(selector, el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const press = async (selector: string) => {
    const p = await center(selector);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    return p;
  };
  const top = () => page.$eval('.cm-scroller', el => el.scrollTop);
  const view = await page.$eval('.cm-scroller', el => el.getBoundingClientRect().toJSON());
  const selected = '.meo-md-html-table-cell-selected';
  const count = '.meo-table-drag-count';
  const readCount = () => page.$eval(count, el => el.textContent);
  const scrollDown = async (x: number, wholeRows: boolean) => {
    await page.mouse.move(x, view.bottom - 3);
    const endRow = () => page.$eval(table + ' td' + selected + '-bottom',
      el => Number(el.getAttribute('data-table-row')));
    const initial = await endRow();
    await waitForFrames(page, 18);
    assert.ok(await top() > 60, 'Stationary pointer at lower edge scrolls the table');
    assert.ok(await endRow() > initial, 'Selection grows while the pointer is stationary');
    const feedback = await page.evaluate(({ count, table, selected }) => {
      const label = document.querySelector(count)!;
      const last = document.querySelector(table + ' td' + selected + '-bottom')!;
      const rect = label.getBoundingClientRect();
      return { text: label.textContent, rows: Number(last.getAttribute('data-table-row')) - 1,
        visible: rect.top >= 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth,
        hit: getComputedStyle(label).pointerEvents };
    }, { count, table, selected });
    assert.equal(feedback.text, feedback.rows + (wholeRows ? ' 行' : ' 行 × 1 列'));
    assert.ok(feedback.visible);
    assert.equal(feedback.hit, 'none');
  };
  const start = await press(cell(2, 1));
  assert.equal(await page.$(count), null);
  const end = await center(cell(5, 3));
  await page.mouse.move(end.x, end.y);
  assert.equal(await readCount(), '4 行 × 3 列');
  await checkCursorClearance(page, end.x, end.y);
  const first = await center(count);
  await page.mouse.move(end.x + 10, end.y);
  await waitForFrames(page, 2);
  assert.ok(Math.abs((await center(count)).x - first.x - 10) < 1);
  await page.mouse.move(start.x, start.y);
  assert.equal(await readCount(), '1 行 × 1 列');
  await scrollDown(start.x, false);
  const down = await top();
  await page.mouse.move(start.x, view.top + 3);
  await waitForFrames(page, 12);
  assert.ok(await top() < down, 'Dragging back up reverses scrolling');
  await page.mouse.up();
  assert.equal(await page.$(count), null);
  await page.evaluate(() => { document.querySelector('.cm-scroller')!.scrollTop = 0; });
  await page.keyboard.press('Escape');
  await waitForFrames(page);
  const col = '.meo-edge-column';
  const row = '.meo-edge-row';
  const menu = '.meo-edge-menu';
  await page.hover(cell(0, 1));
  const off = await press(col);
  await page.mouse.move(off.x, off.y + 30);
  assert.equal(await page.$(count), null);
  await page.mouse.up();
  assert.equal(await page.$(menu), null, 'Dragging off perpendicularly still cancels a click');
  await page.hover(cell(0, 1));
  const b = await press(col);
  const d = await center(cell(0, 3));
  await page.mouse.move(d.x, b.y);
  await waitForFrames(page, 2);
  assert.equal(await page.$(menu), null);
  assert.equal((await page.$$(table + ' th' + selected)).length, 3);
  assert.equal(await readCount(), '3 列');
  const below = await checkCursorClearance(page, d.x, b.y);
  assert.ok(below.left > d.x && below.top > b.y, 'The top edge needs a diagonal fallback');
  fs.mkdirSync(path.resolve('tmp'), { recursive: true });
  await page.screenshot({ path: path.resolve('tmp/table-count-clearance-' + (large ? 'large' : 'ordinary') + '.png') });
  assert.ok(Math.abs((await center(col)).x - (b.x + d.x) / 2) < 2);
  const right = page.viewport()!.width - 5;
  await page.mouse.move(right, b.y);
  assert.ok((await checkCursorClearance(page, right, b.y)).right < right);
  const a = await center(cell(0, 0));
  await page.mouse.move(a.x, b.y + 60);
  assert.equal(await readCount(), '2 列');
  const above = await checkCursorClearance(page, a.x, b.y + 60);
  assert.ok(above.bottom < b.y + 60 && Math.abs((above.left + above.right) / 2 - a.x) < 1);
  await page.mouse.up();
  assert.equal(await page.$(count), null);
  await waitForFrames(page, 2);
  assert.equal(await page.$eval(menu, el => el.ariaLabel), '列操作（2列）');
  await page.screenshot({ path: path.resolve('tmp/table-drag-' + (large ? 'large' : 'ordinary') + '.png') });
  assert.ok(await page.$(cell(0, 0) + selected));
  // A focus cycle may preserve a click, but must cancel a real drag.
  for (const cancel of ['Escape', 'blur']) {
    await press(col);
    await page.mouse.move(d.x, b.y);
    await waitForFrames(page, 2);
    assert.equal(await page.$(menu), null);
    assert.equal((await page.$$(table + ' th' + selected)).length, 4);
    assert.equal(await readCount(), '4 列');
    if (cancel === 'Escape') await page.keyboard.press('Escape');
    else await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    assert.equal(await page.$(count), null);
    await page.mouse.up();
    await waitForFrames(page, 2);
    assert.equal(await page.$(menu), null);
    assert.equal((await page.$$(table + ' th' + selected)).length, 2);
  }
  await page.hover(cell(2, 1));
  const r = await press(row);
  await page.mouse.move(r.x, end.y);
  assert.equal(await readCount(), '4 行');
  await checkCursorClearance(page, r.x, end.y);
  assert.ok(Math.abs((await center(count)).y - end.y) < 1);
  await scrollDown(r.x, true);
  await page.mouse.up();
  await waitForFrames(page);
  const stopped = await top();
  assert.ok(await page.$(menu + '[data-menu-edge=row]'));
  assert.ok(await page.$(cell(2, 0) + selected));
  assert.ok(stopped > 0);
  await page.keyboard.press('Home');
  await waitForFrames(page);
  assert.equal(await top(), stopped, 'Home after a row drag navigates the menu, not the document');
  assert.ok(await page.$(menu + ' [data-keyboard-active][data-table-action=insert-row-above]'));
  await page.keyboard.press('Escape');
  assert.ok(await page.$(cell(2, 0) + selected));
  const sticky = '.meo-md-html-table-sticky-chrome.is-visible';
  await page.hover(sticky + ' th:nth-child(2)');
  const header = await press(col);
  await page.mouse.move(d.x, header.y);
  await waitForFrames(page, 2);
  assert.equal((await page.$$(sticky + ' th' + selected)).length, 3);
  assert.equal(await readCount(), '3 列');
  await checkCursorClearance(page, d.x, header.y);
  await page.mouse.up();
  assert.equal(await page.$eval(menu, el => el.ariaLabel), '列操作（3列）');
  assert.equal(await top(), stopped, 'Sticky drag does not navigate to the source header');
  await page.keyboard.press('Escape');
  await page.hover(sticky + ' th:nth-child(2)');
  await page.click(col);
  assert.equal(await page.$(menu + ' [data-keyboard-active]'), null);
  for (const [key, action] of [['Home', 'insert-column-left'], ['End', 'delete-column'],
    ['ArrowDown', 'insert-column-left'], ['ArrowUp', 'delete-column']] as const) {
    await page.keyboard.press(key);
    await waitForFrames(page, 3);
    assert.equal(await top(), stopped, key + ' in a pointer-opened column menu must not scroll the document');
    assert.equal(await page.$eval(menu + ' [data-keyboard-active]', el => el.getAttribute('data-table-action')), action);
    assert.ok(await page.$('table:focus[aria-activedescendant="meo-table-menu-item"]'));
  }
  await page.keyboard.press('Escape');
  assert.equal(await page.$('table[aria-activedescendant], table[aria-controls="meo-table-menu"]'), null);
  await page.keyboard.press('Escape');
  assert.equal(await page.$(table + ' ' + selected), null);
  assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
  await page.evaluate(() => (window as any).editor.destroy());
}

async function checkTallDrag(page: import('puppeteer-core').Page, large: boolean) {
  const text = '| A | B |\n| --- | --- |\n| first | 1 |\n| tall | ' + 'line<br>'.repeat(44) + 'end |' +
    '\n| next | 3 |'.repeat(large ? 1200 : 24);
  assert.equal(documentWorkLimits(text).boundedEditorWork, large);
  await page.evaluate(text => {
    (window as any).editor = (window as any).TableStabilityHarness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: 'zh-CN', onApplyChanges() {}
    });
  }, text);
  const cell = '.meo-md-html-table-wrap td[data-table-row="2"][data-table-col="0"]';
  const row = '.meo-edge-row', count = '.meo-table-drag-count';
  await page.waitForSelector(cell, { visible: true });
  await waitForFrames(page);
  const rect = await page.$eval(cell, el => el.getBoundingClientRect().toJSON());
  const view = await page.$eval('.cm-scroller', el => el.getBoundingClientRect().toJSON());
  assert.equal(await page.$eval(cell, el => el.closest('table')!.hasAttribute('data-meo-table-windowed')), large);
  assert.ok(rect.height > view.height + 100, 'The next row must start below the viewport');
  const top = () => page.$eval('.cm-scroller', el => el.scrollTop);
  // A short cell next to the viewport boundary still supports text dragging.
  await page.$eval('.cm-scroller', (el, bottom) => {
    el.scrollTop = document.querySelector('td[data-table-row="3"]')!.getBoundingClientRect().bottom - bottom + 3;
  }, view.bottom);
  await waitForFrames(page);
  const x = rect.left + 20;
  await page.mouse.move(x, view.bottom - 23);
  await page.mouse.down();
  const held = await top();
  await page.mouse.move(x + 15, view.bottom - 9);
  await waitForFrames(page, 5);
  assert.equal(await top(), held);
  assert.equal(await page.$(count), null);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await page.$eval('.cm-scroller', el => { el.scrollTop = 0; });
  await waitForFrames(page);
  const point = async () => page.$eval(row, el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const start = async () => {
    const p = await point();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(p.x, view.bottom - 2);
  };
  await page.mouse.move(rect.left + 20, rect.top + 20);
  await waitForFrames(page, 2);
  await start();
  await waitForFrames(page, 5);
  assert.ok(await top() > 0, 'Holding at the edge must scroll before crossing a tall row');
  assert.equal(await page.$(count), null, 'Scrolling inside the original row does not expand it');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const stopped = await top();
  await waitForFrames(page, 4);
  assert.equal(await top(), stopped);
  assert.equal(await page.$('.meo-edge-menu, .meo-md-html-table-cell-selected'), null);
  await page.mouse.move(rect.left + 20, view.bottom / 2);
  await waitForFrames(page, 2);
  await start();
  await page.waitForSelector(count, { visible: true, timeout: 4000 });
  await page.mouse.up();
  await waitForFrames(page, 3);
  assert.ok(await page.$('.meo-edge-menu[data-menu-edge=row]'));
  assert.ok(await page.$(cell + '.meo-md-html-table-cell-selected-top'));
  const endRow = () => page.$eval('.meo-md-html-table-wrap td.meo-md-html-table-cell-selected-bottom',
    el => Number(el.getAttribute('data-table-row')));
  const last = await endRow();
  assert.ok(last >= 3);
  await page.keyboard.press('Escape');
  await page.$eval('.cm-scroller', el => { el.scrollTop = 0; });
  await waitForFrames(page);
  await start();
  await page.waitForSelector(count, { visible: true, timeout: 4000 });
  await page.mouse.up();
  assert.ok(await endRow() > last, 'A multi-row range taller than the viewport can be extended');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.$eval('.cm-scroller', el => { el.scrollTop = 0; });
  await waitForFrames(page);
  await page.mouse.move(x, rect.top + 35);
  await page.mouse.down();
  await page.mouse.move(x, view.bottom - 3);
  await page.waitForSelector(count, { visible: true, timeout: 4000 });
  await page.mouse.up();
  assert.ok(await endRow() >= 3, 'Cell selection can start inside the tall row');
  await page.keyboard.press('Escape');
  await page.mouse.move(x, view.top + view.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, view.top + 2);
  await page.waitForFunction(() => document.querySelector('.cm-scroller')!.scrollTop < 60, { timeout: 4000 });
  await page.mouse.up();
  assert.ok(await page.$(cell + '.meo-md-html-table-cell-selected'), 'Reverse cell drag crosses the tall row');
  assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
  await page.evaluate(() => (window as any).editor.destroy());
}

async function checkWideDrag(page: import('puppeteer-core').Page) {
  const cells = '| value '.repeat(20) + '|';
  const text = [cells, '| --- '.repeat(20) + '|', cells, cells].join('\n');
  await page.evaluate(text => {
    (window as any).editor = (window as any).TableStabilityHarness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: 'en', onApplyChanges() {}
    });
  }, text);
  // Automatic widths fit the viewport. Narrow it after a manual resize to
  // exercise a genuinely scrollable table with minimum column widths.
  const grip = '.meo-md-html-table-wrap th [data-table-resize-column]';
  await page.waitForSelector(grip, { visible: true });
  await waitForFrames(page);
  const point = await page.$eval(grip, el => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 20, point.y, { steps: 5 });
  await page.mouse.up();
  await waitForFrames(page);
  const narrow = await page.addStyleTag({ content: '#app { width: 260px; }' });
  const wrap = '.meo-md-html-table-wrap.is-table-overflowing';
  await page.waitForSelector(wrap, { visible: true, timeout: 3000 });
  await waitForFrames(page);
  const right = await page.$eval(wrap, el => el.getBoundingClientRect().right);
  for (const button of [false, true]) {
    await page.hover(wrap + (button ? ' th:nth-child(2)' : ' td:nth-child(2)'));
    const start = button ? '.meo-edge-column' : wrap + ' td:nth-child(2)';
    const y = await page.$eval(start, el => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    await page.hover(start);
    await page.mouse.down();
    await page.mouse.move(right - 2, y);
    // Stop in the middle of the table so a second drag still has columns to add.
    await page.waitForFunction(wrap => document.querySelector(wrap)!.scrollLeft > 90, { timeout: 3500 }, wrap);
    await page.mouse.move(right - 40, y);
    assert.ok(await page.$eval(wrap, el => el.scrollLeft) > 50);
    const hint = await page.$eval('.meo-table-drag-count', el => el.textContent!);
    await checkCursorClearance(page, right - 40, y);
    assert.match(hint, button ? /^\d+ columns$/ : /^1 row × \d+ columns$/);
    await page.mouse.up();
    await waitForFrames(page, 3);
    assert.equal(!!await page.$('.meo-edge-menu'), button);
    await page.keyboard.press('Escape');
    await page.$eval(wrap, el => { el.scrollLeft = 0; });
    await waitForFrames(page);
    if (button) {
      const original = (await page.$$(wrap + ' th.meo-md-html-table-cell-selected')).length;
      assert.ok(original < 20, 'The original selection must leave columns to extend into');
      await page.hover('.meo-edge-column');
      await page.mouse.down();
      await page.mouse.move(right - 2, y);
      await page.waitForFunction((n, wrap) => {
        const selected = document.querySelectorAll(wrap + ' th.meo-md-html-table-cell-selected');
        return selected.length > n;
      }, { timeout: 3500 }, original, wrap);
      await page.mouse.up();
      assert.ok(await page.$('.meo-edge-menu[data-menu-edge=column]'));
    }
  }
  await page.evaluate(() => (window as any).editor.destroy());
  await narrow.evaluate(el => el.remove());
}

async function checkMenuFit(page: import('puppeteer-core').Page, large: boolean) {
  const text = '| A | B |\n| --- | --- |\n' + '| first | second |\n'.repeat(large ? 1204 : 4);
  await page.setViewport({ width: 900, height: 510 });
  const layout = await page.addStyleTag({ content: '#app { position: fixed; top: 226px; height: 276px; }' });
  await page.evaluate(text => {
    (window as any).editor = (window as any).TableStabilityHarness.createEditor({
      parent: document.querySelector('#app'), text, initialMode: 'live', uiLanguage: 'zh-CN', onApplyChanges() {}
    });
  }, text);
  const table = 'table.meo-md-html-table:not(.meo-md-html-table-sticky-table)';
  const last = table + ' td[data-table-row="4"][data-table-col="0"]';
  await page.waitForSelector(last, { visible: true });
  await waitForFrames(page);
  assert.equal(await page.$eval(table, el => el.hasAttribute('data-meo-table-windowed')), large);
  const open = async (edge: 'row' | 'column', short = false) => {
    await page.click('.meo-edge-' + edge);
    const menu = '.meo-edge-menu[data-menu-edge="' + edge + '"]';
    await page.waitForSelector(menu, { visible: true, timeout: 1500 });
    const metrics = await page.$eval(menu, el => {
      const r = el.getBoundingClientRect();
      const actions = el.querySelector('.meo-column-actions')!;
      const lastAction = actions.querySelector(':scope > button:last-child')!;
      const button = lastAction.getBoundingClientRect();
      return { top: r.top, bottom: innerHeight - r.bottom, overflow: actions.scrollHeight - actions.clientHeight,
        lastVisible: lastAction.contains(document.elementFromPoint(button.left + 20, button.top + button.height / 2)) };
    });
    assert.ok(metrics.top >= 7.5 && metrics.bottom >= 7.5, JSON.stringify(metrics));
    if (short) {
      assert.ok(metrics.overflow > 0 && metrics.top <= 8.5 && metrics.bottom <= 8.5, JSON.stringify(metrics));
    } else {
      assert.deepEqual([metrics.overflow, metrics.lastVisible], [0, true], edge + ' ' + JSON.stringify(metrics));
    }
    await page.keyboard.press('Escape');
  };
  await page.click(last + ' .meo-md-html-table-cell-preview');
  await page.waitForSelector('.meo-edge-column', { visible: true });
  await open('row');
  await page.hover(table + ' th:first-child');
  await open('column');
  await layout.evaluate(el => el.remove());
  await page.setViewport({ width: 900, height: 160 });
  await waitForFrames(page);
  await page.hover(table + ' th:first-child');
  await open('column', true);
  assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
  await page.evaluate(() => (window as any).editor.destroy());
  await page.setViewport({ width: 900, height: 620 });
}

async function main(): Promise<void> {
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-table-stability-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 620, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><style>
      :root {
        --vscode-menu-background: #182c40;
        --vscode-menu-foreground: #d7e9fb;
        --vscode-menu-border: #46617c;
        --vscode-menu-selectionBackground: #3b526b;
        --vscode-menu-selectionForeground: #f8d2ab;
        --vscode-radio-activeBackground: #235176;
        --vscode-radio-activeForeground: #a9f3c6;
        --vscode-editor-font-family: monospace;
        --vscode-editor-font-size: 14px;
        --vscode-editor-line-height: 20px;
        --vscode-editor-background: #22272e;
        --vscode-editor-foreground: #d7dde5;
        --vscode-sideBar-background: #22272e;
        --vscode-descriptionForeground: #8c98a5;
        --vscode-panel-border: #444c56;
        --vscode-toolbar-hoverBackground: #323942;
        --vscode-editor-selectionBackground: #264f78;
        --meo-color-base01: #d7dde5;
        --meo-color-base02: #8c98a5;
        --meo-color-base03: #444c56;
        --meo-semantic-tableSelectionBorder: #316dca;
      }
      body { margin: 0; background: #20252b; }
      #app { width: 780px; height: 580px; }
      #app .cm-editor { height: 100%; }
    </style><main id="app"></main>`);
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });

    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    const menu = '.meo-edge-menu';
    const scope = () => page.$$eval('table:not(.meo-md-html-table-sticky-table) .meo-md-html-table-cell-selected', cells =>
      cells.map(cell => {
        const { tableRow, tableCol } = (cell as HTMLElement).dataset;
        return [tableRow, tableCol, getComputedStyle(cell, '::before').backgroundColor.includes('0.14')].join('/');
      }));
    const selected = () => page.$eval(menu + ' [data-keyboard-active]', el => el.getAttribute('data-table-action'));
    const open = async () => {
      await page.keyboard.down('Shift');
      await page.keyboard.press('F10');
      await page.keyboard.up('Shift');
      await page.waitForSelector(menu + ' [data-keyboard-active]', { timeout: 2000 });
    };
    for (const large of [false, true]) {
      await page.evaluate(long => {
        const app = document.getElementById('app')!;
        app.classList.add('editor-host');
        (window as any).editor = (window as any).TableStabilityHarness.createEditor({
          parent: app,
          text: ['intro', '', '| A | B | C |', '| --- | --- | --- |', '| one | two | three |',
            '| four | five | six |', '', ...Array(long ? 30000 : 24).fill('trailing text')].join('\n'),
          initialMode: 'live', onApplyChanges() {}
        });
      }, large);
      await page.waitForSelector('tbody td .meo-md-html-table-cell-preview');
      await waitForFrames(page);
      assert.equal(await page.$('.meo-md-html-table-context-trigger, .meo-md-html-table-context-menu'), null);
      const resize = 'tbody td:first-child > .meo-md-html-table-column-resize-handle';
      await page.mouse.move(850, 580);
      assert.equal(await page.$eval(resize, el => getComputedStyle(el, '::after').content), 'none');
      await page.hover(resize);
      await page.waitForFunction(selector => getComputedStyle(document.querySelector(selector)!, '::after').content !== 'none',
        { timeout: 1500 }, resize);
      assert.deepEqual(await page.$eval(resize, el => [getComputedStyle(el, '::after').content, getComputedStyle(el).cursor]),
        ['""', 'col-resize']);
      await page.click('tbody td .meo-md-html-table-cell-preview');
      await page.waitForSelector('.meo-edge-row');
      await page.waitForSelector('.meo-edge-column');
      const handles = await page.$$('.meo-table-edge');
      assert.equal(handles.length, 2);
      const checkHandles = async (pressed: boolean) => {
        await waitForFrames(page, 2);
        for (const handle of handles) {
          assert.ok(await handle.evaluate((button, held) => {
            const r = button.getBoundingClientRect();
            const style = getComputedStyle(button);
            return button.isConnected && r.width > 0 && r.height > 0 && style.visibility === 'visible'
              && style.opacity !== '0' && (style.pointerEvents === 'none') === held;
          }, pressed), 'Keep the same visible handles through a cell press, passive only while held');
        }
      };
      await page.hover('textarea:focus');
      await page.mouse.down();
      await checkHandles(true);
      await page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
        window.dispatchEvent(new Event('focus'));
      });
      await checkHandles(true);
      await page.mouse.up();
      await checkHandles(false);
      for (const end of ['pointermove', 'pointercancel', 'lostpointercapture']) {
        await page.evaluate(() => window.addEventListener('pointerdown', event => {
          (window as any).pressedPointer = event.pointerId;
        }, { capture: true, once: true }));
        await page.mouse.down();
        await checkHandles(true);
        await page.$eval('textarea:focus', (input, type) => {
          input.dispatchEvent(new PointerEvent(type, {
            bubbles: true, pointerId: (window as any).pressedPointer, pointerType: 'mouse', buttons: 0
          }));
        }, end);
        await checkHandles(false);
        await page.mouse.up();
      }
      const input = await page.$eval('textarea:focus', el => {
        const r = el.getBoundingClientRect();
        return { left: r.left + 1, right: r.right - 1, y: r.top + r.height / 2 };
      });
      await page.mouse.move(input.left, input.y);
      await page.mouse.down();
      await page.mouse.move(input.right, input.y, { steps: 5 });
      await checkHandles(true);
      await page.mouse.up();
      await checkHandles(false);
      assert.ok(await page.$eval('textarea:focus', el => (el as HTMLTextAreaElement).selectionEnd >
        (el as HTMLTextAreaElement).selectionStart), 'Dragging in the active cell selects text');
      await page.evaluate(() => {
        const cell = document.activeElement as HTMLTextAreaElement;
        cell.setSelectionRange(0, 2, 'backward');
      });
      await open();
      await page.evaluate(() => (window as any).editor.focus());
      assert.ok(await page.$('table:focus.has-table-cell-selection'), 'Editor focus return keeps the menu selection');
      assert.equal(await selected(), 'insert-row-above');
      assert.ok(await page.$eval(menu, panel => {
        const button = document.querySelector('.meo-edge-row')!.getBoundingClientRect();
        const rect = panel.getBoundingClientRect();
        return Math.abs(rect.top - button.bottom - 5) < 1 && Math.abs(rect.left - button.right - 5) < 1;
      }), 'Keyboard row menu starts below and to the right of its handle');
      assert.deepEqual(await scope(), ['1/0/true', '1/1/true', '1/2/true']);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      assert.equal(await selected(), 'move-row-down', 'Skip disabled move-up on the first row');
      await page.keyboard.press('End');
      assert.equal(await selected(), 'delete-row');
      await page.keyboard.press('ArrowDown');
      assert.equal(await selected(), 'insert-row-above');
      await page.keyboard.press('ArrowRight');
      assert.equal(await selected(), 'insert-column-left');
      assert.ok(await page.$eval(menu, panel => {
        const button = document.querySelector('.meo-edge-column')!.getBoundingClientRect();
        const rect = panel.getBoundingClientRect();
        return Math.abs(rect.left - button.right - 5) < 1 && Math.abs(rect.top - button.bottom - 4) < 1;
      }), 'Switching to the column anchors the menu to its handle');
      assert.deepEqual(await page.$eval(menu, panel => {
        const rows = panel.querySelectorAll<HTMLElement>('.meo-column-actions > button');
        const first = rows[0]!, second = rows[1]!, move = rows[2]!, last = rows[rows.length - 1]!;
        const box = panel.getBoundingClientRect();
        const style = getComputedStyle(first);
        const x = parseFloat(style.borderLeftWidth), y = parseFloat(style.borderTopWidth);
        const a = first.getBoundingClientRect(), b = second.getBoundingClientRect();
        const line = panel.querySelector('hr')!.getBoundingClientRect();
        return {
          radius: getComputedStyle(panel).borderRadius, clip: style.backgroundClip,
          innerRadius: style.borderTopLeftRadius.split(' ').map((n, i) => parseFloat(n) - (i ? y : x)),
          edges: [a.top + y - box.top, a.left + x - box.left, box.right - a.right + x,
            box.bottom - last.getBoundingClientRect().bottom + y].map(Math.round),
          hitGap: b.top - a.bottom, paintGap: b.top - a.bottom + 2 * y,
          moveGap: move.getBoundingClientRect().top - b.bottom + 2 * y,
          separator: [Math.abs(line.width - box.width) < .5, line.top - rows[3]!.getBoundingClientRect().bottom + y]
        };
      }), { radius: '9px', clip: 'padding-box', innerRadius: [6, 6], edges: [4, 4, 4, 4],
        hitGap: 0, paintGap: 2, moveGap: 8, separator: [true, 4] });
      assert.deepEqual(await scope(), ['0/0/true', '1/0/true', '2/0/true']);
      assert.ok(await page.$('[data-table-action="move-column-left"]:disabled'));
      assert.ok(await page.$('[data-table-action="align-left"][aria-pressed="true"]'));
      const appearance = await page.evaluate(() => {
        const panel = document.querySelector('.meo-edge-menu')!;
        const align = document.querySelector('[data-table-action="align-left"]')!;
        return [getComputedStyle(panel).backgroundColor, getComputedStyle(align).backgroundColor,
          getComputedStyle(document.querySelector('[data-keyboard-active]')!).outlineStyle];
      });
      assertOpaqueColor(appearance[0], 'Menu');
      assertOpaqueColor(appearance[1], 'Selected alignment');
      assert.notEqual(appearance[0], appearance[1]);
      assert.notEqual(appearance[2], 'none');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await selected(), 'insert-row-above');
      await page.keyboard.press('End');
      await page.keyboard.press('ArrowUp');
      assert.equal(await selected(), 'table-menu');
      await page.keyboard.press('ArrowRight');
      assert.equal(await selected(), 'copy-table');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await selected(), 'table-menu');
      await page.keyboard.press('Enter');
      assert.equal(await selected(), 'copy-table');
      await page.keyboard.press('ArrowUp');
      assert.equal(await selected(), 'delete-table');
      await page.keyboard.press('Enter');
      assert.ok(await page.$('[data-keyboard-active].is-armed'));
      await page.keyboard.press('Escape');
      assert.equal(await selected(), 'table-menu');
      assert.equal(await page.$('[data-menu-edge=table]'), null);
      await page.keyboard.press('Escape');
      assert.equal(await page.$(menu), null);
      assert.deepEqual(await scope(), ['1/0/true', '1/1/true', '1/2/true']);
      assert.deepEqual(await page.evaluate(() => {
        const table = document.activeElement!;
        const clipboardData = new DataTransfer();
        table.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }));
        return [table.tagName, clipboardData.getData('text/plain'),
          table.hasAttribute('aria-activedescendant'), table.hasAttribute('aria-controls')];
      }), ['TABLE', 'one\ttwo\tthree', false, false]);
      await page.keyboard.press('ContextMenu');
      assert.equal(await selected(), 'insert-row-above');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 3 &&
        document.activeElement === document.querySelector('tbody tr:nth-child(2) textarea'), { timeout: 2500 });
      assert.equal(await page.$(menu), null);
      await page.click('thead th .meo-md-html-table-cell-preview');
      await open();
      assert.equal(await selected(), 'insert-row-below', 'Header only supports inserting below');
      await page.keyboard.press('Escape');
      const readText = () => page.evaluate(() => (window as any).editor.getText());
      const before = await readText();
      await page.hover('.meo-edge-row');
      await page.mouse.down();
      assert.equal(await page.$(menu), null, 'Pressing the trigger keeps the editor stable until release');
      await page.mouse.up();
      await page.waitForSelector('[data-menu-edge="row"]');
      assert.ok(await page.$eval(menu, el => {
        const r = el.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      }));
      assert.ok(await page.$('[data-table-action="delete-row"]:disabled'));
      const insert = '[data-table-action="insert-row-below"]';
      const branch = '[data-table-action=table-menu]';
      const background = () => page.$eval(branch, el => getComputedStyle(el).backgroundColor);
      const idle = await background();
      await page.hover(branch);
      assert.notEqual(await background(), idle);
      const row = await page.$eval(branch, el => {
        const r = el.getBoundingClientRect();
        return { x: r.right - 18, y: r.top + r.height / 2 };
      });
      await page.mouse.move(row.x, row.y, { steps: 8 });
      assert.ok(await page.$(branch + ':hover'), 'Moving across the trigger towards the flyout keeps the row under the pointer');
      assert.notEqual(await background(), idle);
      await page.hover(branch);
      const target = await page.$eval('.meo-table-submenu [data-table-action=delete-table]', el => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(target.x, target.y, { steps: 12 });
      assert.ok(await page.$('.meo-table-submenu [data-table-action=delete-table]:hover'));
      assert.equal(await background(), idle);
      await page.mouse.move(850, 400);
      assert.ok(await page.$('.meo-table-submenu'));
      await page.hover(branch);
      await page.hover(insert);
      assert.equal(await page.$('.meo-table-submenu'), null, 'A sibling command closes the flyout immediately');
      const hover = await page.$eval(insert, el => getComputedStyle(el).backgroundColor);
      await page.mouse.down();
      assert.notEqual(await page.$eval(insert, el => getComputedStyle(el).backgroundColor), hover);
      assert.equal(await readText(), before);
      await page.mouse.move(850, 400);
      await page.mouse.up();
      assert.equal(await readText(), before, 'Dragging off a pressed action cancels the command');
      await page.mouse.click(850, 400);
      assert.equal(await page.$(menu), null);
      await page.setViewport({ width: 340, height: 480 });
      await waitForFrames(page);
      await page.hover('tbody td:first-child');
      await page.click('.meo-edge-row');
      await page.hover(branch);
      assert.equal(await page.$('.meo-table-submenu'), null, 'Hover cannot replace the menu under the pointer');
      await page.click(branch);
      assert.ok(await page.$eval('.meo-table-submenu', el => {
        const r = el.getBoundingClientRect();
        return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
          el.contains(document.elementFromPoint(r.left + 24, r.top + 20));
      }));
      await page.click('.meo-table-submenu button:first-child');
      assert.equal(await page.$('.meo-table-submenu'), null);
      assert.equal(await page.$eval(branch, el => el.ariaExpanded), 'false');
      assert.equal(await readText(), before);
      await page.keyboard.press('Escape');
      await page.setViewport({ width: 900, height: 620 });
      await waitForFrames(page);
      await page.click('tbody td .meo-md-html-table-cell-preview');
      await open();
      await page.$eval('.cm-scroller', el => { el.scrollTop = 120; });
      await waitForFrames(page);
      assert.equal(await page.$(menu), null, 'Scrolling away dismisses the anchored menu');
      await page.evaluate(() => (window as any).editor.destroy());
      await waitForFrames(page);
      assert.equal(await page.$('.meo-table-edge, .meo-edge-menu'), null);
    }
    for (const large of [false, true]) await checkDragSelection(page, large);
    for (const large of [false, true]) await checkTallDrag(page, large);
    await checkWideDrag(page);
    for (const large of [false, true]) await checkInlineTint(page, large);
    for (const large of [false, true]) await checkAxisSwitch(page, large);
    for (const large of [false, true]) await checkMenuFit(page, large);
    assert.deepEqual(errors, []);
    console.log('Table edge menus passed keyboard, focus, selection, appearance, command and disposal checks');
  } finally {
    await browser.close();
  }
}

main()
  .finally(() => fs.rmSync(tempDir, { recursive: true, force: true }))
  .catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  });
