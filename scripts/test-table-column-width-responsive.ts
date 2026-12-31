import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchTestBrowser, closeTestBrowser } from './browser-test-helpers';
import exportRuntime from '../src/export/runtime';
import type { ElementHandle, Frame, Page } from 'puppeteer-core';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-table-responsive-'));
const entry = path.join(temporary, 'entry.ts');
fs.writeFileSync(entry, `
  import { createEditor } from ${JSON.stringify(path.resolve(import.meta.dir, 'test-editor-factory.ts'))};
  import { applyBuiltInVisualBaseline } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/helpers/theme.ts'))};
  import { openDocumentTableLayout } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/editor/tableLayoutPanel.ts'))};
  import { TableLayouts } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/application/tableLayouts.ts'))};
  import { documentWorkLimits } from ${JSON.stringify(path.resolve(import.meta.dir, '../src/foundation/largeDocument.ts'))};
  (window as any).openCurrentTablePanel = () => {
    openDocumentTableLayout(() => (window as any).editor.getText(), (window as any).layouts, 'en', false, {
      contentStyles: '', renderInline: value => value, resolveImage: async () => null
    });
  };
  (window as any).openLongTable = (text: string) => {
    openDocumentTableLayout(() => text, new TableLayouts(), 'en', false, {
      contentStyles: '', renderInline: value => value, resolveImage: async () => null
    });
    return documentWorkLimits(text).boundedEditorWork && !!document.querySelector('.meo-layout-list[aria-busy="true"]');
  };
  (window as any).mount = (text: string, saved?: any) => {
    const layouts = new TableLayouts();
    layouts.start(saved, state => { (window as any).savedWidths = state; });
    (window as any).layouts = layouts;
    applyBuiltInVisualBaseline('dark');
    (window as any).editor = createEditor({parent: document.getElementById('app')!, text, initialMode: 'live',
      tableLayouts: layouts, onApplyChanges() {}});
    return documentWorkLimits(text).boundedEditorWork;
  };
`);
const description = '这一列是较长的中文说明。空间不足时，希望主要由说明列换行，编号和状态仍保持易读，不要因为平均分配宽度而被挤成一字一行。';
const fixture = [
  '| 编号 | 状态 | 说明 |', '| --- | --- | --- |',
  `| A01 | 完成 | ${description} |`, '',
  '| 类别 | 内容 | 备注 |', '| --- | --- | --- |', `| 路径 | ${'table_width_example_'.repeat(20)} | 长路径 |`
].join('\n');
const selector = '.meo-md-html-table:not(.meo-md-html-table-sticky-table)';

async function settle(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
  // Preview's ResizeObserver schedules its projection on the iframe's clock.
  // Outer-document frames alone can sample the previous wrapper width.
  await page.evaluate(async () => {
    const host = document.querySelector<HTMLElement>('.preview-host');
    const frame = document.querySelector<HTMLIFrameElement>('.preview-frame');
    if (!host || host.hidden || host.inert || !host.getClientRects().length || !frame?.contentWindow) return;
    const view = frame.contentWindow;
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Preview document frame clock did not settle')), 5000);
      let remaining = 3;
      const tick = () => {
        if (--remaining === 0) { clearTimeout(timeout); resolve(); }
        else view.requestAnimationFrame(tick);
      };
      view.requestAnimationFrame(tick);
    });
  });
}

async function dragColumn(page: Page, column: number, delta: number) {
  const handle = `${selector}:first-of-type thead th:nth-child(${column + 1}) [data-table-resize-column]`;
  await page.$eval(handle, node => node.scrollIntoView({ block: 'center' }));
  await settle(page);
  const point = await page.$eval(handle, node => {
    const rect = node.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.bottom - 10 };
  });
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  try {
    await page.mouse.move(point.x + delta, point.y, { steps: 12 });
  } finally {
    await page.mouse.up();
  }
  await settle(page);
  return { x: point.x + delta, y: point.y };
}

async function checkIcons(page: Page, panel = '.meo-edge-menu') {
  const items = await page.$$eval(panel + ' > .meo-column-actions button', buttons => buttons.map(button => {
    const icon = button.querySelector('svg');
    const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode()!;
    const range = document.createRange();
    range.selectNodeContents(text);
    return { action: button.getAttribute('data-table-action'),
      widthIcon: button.matches('[data-width-action=reset], [data-width-action=priority], [data-width-action=matching]'),
      count: button.querySelectorAll('svg').length, icon: icon?.getAttribute('aria-hidden'),
      rightInset: icon && button.getBoundingClientRect().right - icon.getBoundingClientRect().right,
      width: icon?.getBoundingClientRect().width, iconX: icon?.getBoundingClientRect().left, x: range.getBoundingClientRect().left };
  }));
  for (const item of items) {
    const illustrated = !!item.action || item.widthIcon;
    assert.equal(item.count, illustrated ? 1 : 0, JSON.stringify(item));
    assert.equal(item.icon, illustrated ? 'true' : undefined, JSON.stringify(item));
    if (illustrated) assert.equal(item.width, 16);
    if (item.action !== 'align-center' && item.action !== 'align-right') {
      if (item.action === 'table-menu') assert.ok(Math.abs(item.rightInset! - 12) < 1, 'Only the trailing submenu arrow is shown');
      else if (illustrated) assert.ok(Math.abs(item.iconX! - items[0].iconX!) < 1, JSON.stringify(item) + ' vs ' + JSON.stringify(items[0]));
      assert.ok(Math.abs(item.x - items[0].x) < 1, JSON.stringify(items));
    }
  }
  if (items.some(item => item.action === 'align-left')) {
    const segments = await page.$$eval('.meo-edge-menu .meo-table-alignments button', buttons => buttons.map(button => {
      const parent = button.closest('.meo-column-actions')!.getBoundingClientRect();
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return { offset: rect.left - parent.left, width: rect.width, full: parent.width,
        edgeHit: document.elementFromPoint(rect.left + 1, rect.top + rect.height / 2) === button,
        inset: style.backgroundClip === 'padding-box' && parseFloat(style.borderLeftWidth) > 0
          && parseFloat(style.borderTopLeftRadius) > parseFloat(style.borderLeftWidth),
        divider: getComputedStyle(button, '::before').content !== 'none',
        selected: button.ariaPressed === 'true', background: style.backgroundColor };
    }));
    assert.deepEqual(segments.map(b => b.divider), [false, false, false]);
    assert.equal(segments.filter(b => b.selected).length, 1);
    for (const [index, b] of segments.entries()) {
      assert.ok(Math.abs(b.width - b.full / 3) < 1 && Math.abs(b.offset - index * b.full / 3) < 1);
      assert.ok(b.inset && b.edgeHit, 'Inset the rounded fill without shrinking the click target');
      assert.equal(b.background !== 'rgba(0, 0, 0, 0)', b.selected);
    }
  }
}

async function checkStickyColumnApproach(page: Page, selector = '.meo-edge-column.is-flush', neighbour?: string) {
  const marker = (await page.waitForSelector(selector, { visible: true, timeout: 1500 }))!;
  const box = (await marker.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  assert.ok(y > 24, 'Leave room above the editor for pointer overshoot');
  await page.mouse.move(x, y);
  // Preview retains its extra 4px hit area above the 10px handle.
  for (const offset of [selector === '.meo-column-marker' ? 10 : 6, 16]) {
    await page.mouse.move(x, y - offset, { steps: 3 });
    await settle(page);
    assert.ok(await marker.evaluate((button, x, y) => button.isConnected && !button.matches(':hover')
      && !button.contains(document.elementFromPoint(x, y)), x, y - offset),
    'Keep the same sticky handle visible above its hit area without intercepting the toolbar');
  }
  await page.mouse.move(x, y);
  assert.ok(await marker.evaluate(button => button.matches(':hover')), 'Return directly to the handle');
  await page.mouse.move(x, y - 24);
  await settle(page);
  assert.equal(await page.$('.meo-edge-column, .meo-column-marker'), null, 'Leaving the approach band releases the handle');
  await page.mouse.move(x, y - 16);
  await settle(page);
  const revealed = await page.$(selector);
  assert.ok(revealed, 'Approaching a pinned header from above reveals the column without visiting the header first');
  assert.ok(await revealed.evaluate((button, x, y) => {
    const rect = button.getBoundingClientRect();
    return Math.abs(rect.left + rect.width / 2 - x) < 1 && !button.contains(document.elementFromPoint(x, y));
  }, x, y - 16), 'Reveal the corresponding column without covering the toolbar');
  if (neighbour) {
    const nextX = await page.$eval(neighbour, el => {
      const rect = el.getBoundingClientRect();
      return rect.left + rect.width / 2;
    });
    await page.mouse.move(nextX, y - 16);
    await settle(page);
    assert.ok(await page.$eval(selector, (button, nextX) => {
      const rect = button.getBoundingClientRect();
      return Math.abs(rect.left + rect.width / 2 - nextX) < 1;
    }, nextX), 'Moving across the top margin follows the neighbouring column');
    assert.equal(await page.$('.meo-edge-row'), null);
  }
  await page.mouse.move(x, y - 24);
  await settle(page);
  assert.equal(await page.$(selector), null);
}

async function exerciseTableEdges(page: Page) {
  const table = ['| Alpha | Beta | Gamma |', '| --- | --- | --- |',
    '| a2 | b2 | c2 |', '| a1 | b1 | c1 |', '| a3 | b3 | c3 |'].join('\n');
  const body = (row: number, col: number) => selector + ' td[data-table-row="' + row + '"][data-table-col="' + col + '"]';
  const text = () => page.evaluate(() => (window as any).editor.getText() as string);
  const selected = '.meo-md-html-table-cell-selected';
  const checkSelectedColumns = async (columns: number[]) => {
    assert.ok(await page.$$eval(selector + ' :is(th, td)[data-table-col]', (cells, columns) =>
      cells.length > 0 && cells.every(cell => cell.classList.contains('meo-md-html-table-cell-selected')
        === columns.includes(Number(cell.getAttribute('data-table-col')))), columns),
    'Only the selected columns are highlighted across the entire mounted table');
  };
  const start = async () => {
    await page.evaluate(text => {
      (window as any).editor?.destroy();
      (window as any).mount(text);
    }, table);
    await settle(page);
    await page.waitForSelector(body(1, 0), { visible: true, timeout: 2000 });
  };
  const edge = async (name: string) => {
    const trigger = '.meo-edge-' + name;
    await page.waitForSelector(trigger, { visible: true, timeout: 1500 });
    await page.click(trigger);
    await page.waitForSelector('[data-menu-edge="' + name + '"]', { visible: true, timeout: 1500 });
    assert.equal(await page.$$eval('.meo-edge-menu', nodes => nodes.length), 1);
  };
  const checkGap = async (side: 'row' | 'column', above = false) => {
    const anchor = (await (await page.$('.meo-edge-' + side + '[aria-expanded=true]'))!.boundingBox())!;
    const panel = (await (await page.$('.meo-edge-menu'))!.boundingBox())!;
    const gapY = above ? anchor.y - panel.y - panel.height : panel.y - anchor.y - anchor.height;
    assert.ok(Math.abs(panel.x - anchor.x - anchor.width - 5) < 1
      && Math.abs(gapY - (side === 'row' ? 5 : 4)) < 1, JSON.stringify({ side, above, anchor, panel }));
  };
  const cmd = (name: string) => '[data-table-action="' + name + '"]';
  const groups = (panel = '.meo-edge-menu') => page.$$eval(panel + ' > .meo-column-actions :is(button, hr)', items =>
    items.map(item => item.tagName === 'HR' ? '|' : item.getAttribute('data-table-action')
      ?? item.getAttribute('data-width-action')).join(' '));
  const gapBefore = (selector: string) => page.$eval(selector, el => {
    const previous = el.previousElementSibling!;
    const row = previous.querySelector('button') ?? previous;
    return el.getBoundingClientRect().top - row.getBoundingClientRect().bottom
      + parseFloat(getComputedStyle(row).borderBottomWidth)
      + (el.matches('button') ? parseFloat(getComputedStyle(el).borderTopWidth) : 0);
  });
  const apply = async (name: string) => {
    await page.click(cmd(name));
    await settle(page);
  };
  const observeHandles = () => page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll<HTMLElement>('.meo-table-edge'));
    (window as any).heldHandles = buttons;
    return buttons.length;
  });
  const checkHeldHandles = async () => {
    await settle(page);
    assert.ok(await page.evaluate(() => {
      const buttons: HTMLElement[] = (window as any).heldHandles;
      return buttons.length === document.querySelectorAll('.meo-table-edge').length && buttons.every(button =>
        button.isConnected && button.checkVisibility({ opacityProperty: true, visibilityProperty: true })
        && getComputedStyle(button).pointerEvents === 'none');
    }), 'Selection retains the visible handles without intercepting the drag');
  };
  const select = async () => {
    const a = (await (await page.$(body(1, 0)))!.boundingBox())!;
    const b = (await (await page.$(body(2, 1)))!.boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await observeHandles();
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 });
    await checkHeldHandles();
    await page.mouse.up();
    await page.mouse.move(5, 300);
    await settle(page);
    assert.equal(await page.$$eval('.meo-md-html-table-cell-selected', cells => cells.length), 4);
    assert.equal(await page.$$eval('.meo-edge-column', buttons => buttons.length), 1);
    assert.equal(await page.$$eval('.meo-edge-row', buttons => buttons.length), 1);
    const positions = await page.evaluate(() => ['.meo-edge-row', '.meo-edge-column'].map(selector => {
      const r = document.querySelector(selector)!.getBoundingClientRect();
      return [r.x + r.width / 2, r.y + r.height / 2];
    }));
    assert.ok(Math.abs(positions[0][1] - (a.y + b.y + b.height) / 2) < 1);
    assert.ok(Math.abs(positions[1][0] - (a.x + b.x + b.width) / 2) < 1);
  };
  for (const large of [false, true]) {
    const sample = 'Above the table.\n\n' + table + (large ? '\n| a | b | c |'.repeat(1200) : '');
    assert.equal(await page.evaluate(value => {
      (window as any).editor?.destroy();
      return (window as any).mount(value);
    }, sample), large);
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    const headerSpace = () => page.$eval(selector, el => {
      const shell = el.closest('.meo-md-html-table-shell')!;
      return el.getBoundingClientRect().top - shell.getBoundingClientRect().top;
    });
    assert.equal(await headerSpace(), 0, 'An existing blank line is enough clearance');
    const changeGap = async (blank: boolean) => {
      await page.evaluate(blank => {
        const view = (window as any).editor.view;
        const from = view.state.doc.line(2).from;
        view.dispatch({ changes: { from, to: from + (blank ? 0 : 1), insert: blank ? '\n' : '' } });
      }, blank);
      await settle(page);
    };
    await changeGap(false);
    assert.equal(await headerSpace(), 9, 'Reserve the column hit area before hover when prose touches the table');
    await page.hover(selector + ' th:first-child');
    await settle(page);
    assert.ok(await page.$eval('.meo-edge-column', button => {
      const r = button.getBoundingClientRect(), style = getComputedStyle(button);
      const line = document.querySelector('.cm-line')!.getBoundingClientRect();
      return r.top + parseFloat(getComputedStyle(button, '::before').top) >= line.bottom - .1
        && document.elementFromPoint(r.left + r.width / 2, line.bottom - 1) !== button
        && style.boxShadow === 'none' && style.borderRadius === '4px';
    }), 'Leave the previous line selectable above the borderless column button');
    assert.equal(await headerSpace(), 9, 'Hover must not move the table');
    await page.mouse.move(5, 300);
    await changeGap(true);
    assert.equal(await headerSpace(), 0, 'Remove the extra clearance when the blank line returns');
    const head = (await (await page.$(selector + ' th:nth-child(2)'))!.boundingBox())!;
    const row = (await (await page.$(body(2, 0)))!.boundingBox())!;
    const x = head.x + head.width / 2, y = row.y + row.height / 2;
    const move = async (x: number, y: number) => {
      await page.mouse.move(x, y);
      await settle(page);
    };
    await move(x, y);
    const readingRow = (await page.$('.meo-edge-row'))!;
    await move(head.x + head.width, y);
    assert.ok(await readingRow.evaluate(button => button.isConnected), 'Crossing a body divider keeps the row handle');
    assert.equal(await page.$('.meo-edge-column'), null);
    await move(x, head.y - 25);
    assert.equal(await page.$('.meo-table-edge'), null);
    await move(x, head.y - 17);
    assert.equal(await page.$eval('.meo-edge-column', b => b.getAttribute('aria-label')), 'Beta');
    assert.equal(await page.$('.meo-edge-table'), null);
    const column = (await page.$('.meo-edge-column'))!;
    for (const offset of [15, 12, 8, 4, 0]) {
      await move(x, head.y - offset);
      assert.ok(await column.evaluate(button => button.isConnected), 'Keep the same column handle throughout the approach');
    }
    await edge('column');
    await checkIcons(page);
    const checkRow = async (center: number) => {
      const rect = (await (await page.$('.meo-edge-row[aria-expanded=false]'))?.boundingBox());
      assert.ok(rect && Math.abs(rect.y + rect.height / 2 - center) < 1, 'Approach the intended row with a menu open');
    };
    await move(row.x - 43, y);
    await checkRow(y);
    assert.equal(await page.$eval('[data-menu-edge=column]', menu => menu.ariaLabel), 'Beta');
    await edge('row');
    await move(x, head.y - 16);
    assert.equal(await page.$eval('.meo-edge-column', b => b.ariaLabel), 'Beta', 'Approach from above while the row menu is open');
    await edge('column');
    const third = (await (await page.$(selector + ' th:nth-child(3)'))!.boundingBox())!;
    await move(third.x + third.width / 2, third.y - 16);
    assert.equal(await page.$eval('[data-menu-edge=column]', menu => menu.ariaLabel), 'Beta', 'Hover cannot retarget an open menu');
    await checkSelectedColumns([1]);
    assert.equal(await page.$eval('.meo-edge-column[aria-expanded=true]', b => b.ariaLabel), 'Beta');
    await page.click('.meo-edge-column[aria-expanded=false]');
    assert.equal(await page.$$eval('.meo-edge-column', buttons => buttons.length), 1);
    assert.equal(await page.$eval('[data-menu-edge=column]', menu => menu.ariaLabel), 'Gamma');
    await checkSelectedColumns([2]);
    await page.keyboard.press('Escape');
    await checkSelectedColumns([2]);
    await move(row.x - 42, head.y - 15);
    await edge('column');
    await page.hover(cmd('table-menu'));
    await page.waitForSelector('[data-menu-edge=table]', { visible: true, timeout: 1500 });
    await move(row.x - 43, y);
    await checkRow(y);
    await edge('row');
    const pinnedRow = (await page.$('.meo-edge-row[aria-expanded=true]'))!;
    await move(row.x - 43, y + row.height);
    assert.ok(await pinnedRow.evaluate(b => b.isConnected && b.ariaExpanded === 'true'));
    await checkRow(y + row.height);
    await page.click('.meo-edge-row[aria-expanded=false]');
    assert.ok(await pinnedRow.evaluate(b => !b.isConnected));
    assert.equal(await page.$$eval('.meo-edge-row[aria-expanded=true]', buttons => buttons.length), 1);
    assert.equal(await page.$eval('[data-menu-edge=row] [data-table-action=move-row-down]', el => (el as HTMLButtonElement).disabled), !large);
    await page.keyboard.press('Escape');
    assert.equal(await page.$$eval(selector + ' ' + selected, cells => cells.length), 3);
    await page.keyboard.press('Escape');
    await move(row.x - 54, y);
    assert.equal(await page.$('.meo-table-edge'), null);
    await move(row.x - 43, y);
    assert.ok(await page.$eval('.meo-edge-row', (button, y, left) => {
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return Math.abs(rect.top + rect.height / 2 - y) < 1 && Math.abs(left - rect.right - 2) < 1
        && rect.width === 10 && rect.height === 26
        && style.borderRadius === '4px' && style.boxShadow === 'none'
        && getComputedStyle(button, '::after').boxShadow === 'none'
        && button.querySelectorAll('svg[aria-hidden="true"] circle').length === 3
        && getComputedStyle(button.querySelector('svg')!).pointerEvents === 'none'
        && document.elementFromPoint(left - 17, y) === button
        && document.elementFromPoint(left - 1, y) === button
        && document.elementFromPoint(left + 1, y)?.closest('td')?.dataset.tableCol === '0';
    }, y, row.x), 'The 2px gap is clickable without taking space from the first cell');
    const handle = (await page.$('.meo-edge-row'))!;
    for (const offset of [47, 38, 23, 16, 7, 3]) {
      await move(row.x - offset, y);
      assert.ok(await handle.evaluate(button => button.isConnected), 'Keep the same row handle throughout the approach');
    }
    await edge('row');
    await apply('insert-row-below');
    assert.ok(await page.$('textarea:focus[data-table-row="3"]'));
    await page.mouse.move(x, head.y - 17);
    await page.mouse.click(x, head.y - 17);
    await settle(page);
    assert.equal(await page.$('.meo-edge-menu, .meo-table-edge'), null, 'Approach does not steal clicks above the header');
  }
  const layoutColumns = () => page.evaluate(() => {
    const app = window as any;
    return app.layouts.output(app.editor.getText())?.find((layout: { line: number }) => layout.line === 1)?.columns;
  });
  for (const large of [false, true]) for (const side of ['left', 'right']) {
    const original = table.replace('Beta', large ? 'Alpha' : '') + (large ? '\n| a4 | b4 | c4 |'.repeat(1200) : '');
    assert.equal(await page.evaluate(value => {
      (window as any).editor?.destroy();
      return (window as any).mount(value);
    }, original), large);
    await settle(page);
    const openSecond = async (priority: boolean) => {
      await page.hover(selector + ' thead th:nth-child(2)');
      await settle(page);
      assert.equal(!!await page.$('.meo-edge-column.is-priority'), priority, 'Show priority before opening the menu');
      assert.equal(await page.$eval('.meo-edge-column', button =>
        getComputedStyle(button).boxShadow.includes('rgb(49, 109, 202)')), priority, 'Use the column resize guide blue only for priority');
      await edge('column');
      await checkIcons(page);
      assert.equal(!!await page.$('.meo-edge-menu .meo-column-status'), priority);
    };
    await openSecond(false);
    await page.click('.meo-edge-menu [data-width-action=priority]');
    await settle(page);
    const initial = ['auto', 'expand', 'auto'];
    assert.deepEqual(await layoutColumns(), initial);
    await openSecond(true);
    await apply('insert-column-' + side);
    const expected = [...initial];
    expected.splice(side === 'left' ? 1 : 2, 0, 'auto');
    const label = 'Insert ' + side + (large ? ' next to repeated header' : ' next to blank header');
    assert.deepEqual(await layoutColumns(), expected, label);
    await page.evaluate(() => (window as any).editor.undo());
    await settle(page);
    assert.equal(await text(), original);
    assert.deepEqual(await layoutColumns(), initial, label + ' undo');
    await page.evaluate(() => (window as any).editor.redo());
    await settle(page);
    assert.deepEqual(await layoutColumns(), expected, label + ' redo');
    await page.evaluate(() => {
      const app = window as any, value = app.editor.getText();
      app.layouts.checkpoint(value);
      app.editor.destroy();
      app.mount(value, app.savedWidths);
    });
    await settle(page);
    assert.deepEqual(await layoutColumns(), expected, label + ' reopen');
    await page.click(selector + ' thead th:nth-child(' + (side === 'left' ? 2 : 3) + ')');
    await page.keyboard.type('New');
    await page.click(body(1, 0));
    await settle(page);
    assert.ok((await text()).includes('New'));
    assert.deepEqual(await layoutColumns(), expected, label + ' name the new column');
  }
  const blank = table.replace('Alpha', '').replace('Beta', '').replace('Gamma', '');
  await page.evaluate(value => {
    const app = window as any;
    app.editor.destroy();
    app.mount(value);
    app.layouts.sync(value);
    app.layouts.apply(1, ['expand', 'auto', 'expand']);
    app.editor.setMode('source');
    app.editor.view.dispatch({ selection: { anchor: value.indexOf('c2') + 1 } });
  }, blank);
  await settle(page);
  assert.equal(await page.evaluate(() => (window as any).editor.executeCommand('columnAfter')), true);
  await settle(page);
  assert.deepEqual(await layoutColumns(), ['expand', 'auto', 'expand', 'auto'], 'Source insertion at the right edge');
  await page.evaluate(() => (window as any).editor.undo());
  await settle(page);
  assert.equal(await text(), blank);
  assert.deepEqual(await layoutColumns(), ['expand', 'auto', 'expand']);
  await page.evaluate(() => (window as any).editor.redo());
  await settle(page);
  assert.deepEqual(await layoutColumns(), ['expand', 'auto', 'expand', 'auto']);
  const checkInsertedCell = async (row: number, column: number) => {
    const target = selector + ' textarea[data-table-row="' + row + '"][data-table-col="' + column + '"]';
    await page.waitForSelector(target + ':focus', { timeout: 2000 });
    await settle(page);
    assert.ok(await page.$eval(target, el => {
      const input = el as HTMLTextAreaElement;
      const rect = input.getBoundingClientRect(), view = input.closest('.cm-scroller')!.getBoundingClientRect();
      return input === document.activeElement && input.value === '' && input.selectionStart === 0 && input.selectionEnd === 0
        && rect.top >= view.top - 1 && rect.bottom <= view.bottom + 1;
    }), 'The new first cell is visible and ready for typing');
  };
  for (const [command, row, column] of [
    ['insert-row-above', 2, 0], ['insert-row-below', 3, 0],
    ['insert-column-left', 0, 1], ['insert-column-right', 0, 2]
  ] as const) {
    await start();
    const isRow = command.startsWith('insert-row');
    await page.hover(isRow ? body(2, 1) : selector + ' thead th:nth-child(2)');
    await edge(isRow ? 'row' : 'column');
    await apply(command);
    await checkInsertedCell(row, column);
    await page.keyboard.type('X');
    assert.equal(await page.$eval('textarea:focus', el => (el as HTMLTextAreaElement).value), 'X');
  }
  await start();
  await select();
  await edge('column');
  await apply('insert-column-right');
  await checkInsertedCell(0, 2);
  await start();
  await select();
  await edge('row');
  await apply('insert-row-below');
  await checkInsertedCell(3, 0);
  // Scrolling from a focused paragraph leaves the editor caret outside the table.
  // Selecting a column transfers focus without revealing or editing the old paragraph.
  for (const large of [false, true]) for (const below of [false, true]) {
    const intro = 'Before the table\n'.repeat(100) + '\n';
    const sample = intro + table + '\n| tail | b | c |'.repeat(large ? 1200 : 0)
      + '\n\n' + 'After the table\n'.repeat(100) + 'End';
    assert.equal(await page.evaluate(value => {
      (window as any).editor.destroy();
      return (window as any).mount(value);
    }, sample), large);
    await settle(page);
    await page.click('.cm-line');
    if (below) {
      await page.keyboard.down('Control');
      await page.keyboard.press('End');
      await page.keyboard.up('Control');
    }
    await settle(page);
    const caret = await page.evaluate(offset => {
      const view = (window as any).editor.view;
      view.scrollDOM.scrollTop = view.lineBlockAt(offset).top - 120;
      return view.state.selection.main.head as number;
    }, intro.length);
    assert.ok(below ? caret === sample.length : caret < intro.length);
    await page.waitForSelector(body(1, 0), { visible: true });
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    await page.hover(selector + ' th:nth-child(2)');
    await edge('column');
    const before = await page.evaluate(() => {
      const view = (window as any).editor.view;
      const block = view.lineBlockAt(view.state.selection.main.head);
      const { scrollTop, clientHeight } = view.scrollDOM;
      return { scrollTop, focused: document.activeElement?.tagName, outside: block.bottom < scrollTop || block.top > scrollTop + clientHeight };
    });
    assert.ok(before.focused === 'TABLE' && before.outside);
    await apply('align-right');
    await settle(page);
    const aligned = sample.replace('| --- | --- | --- |', '| --- | ---: | --- |');
    const mapped = below ? caret + 1 : caret;
    assert.equal(await text(), aligned);
    assert.deepEqual(await page.evaluate(() => {
      const view = (window as any).editor.view;
      return [view.scrollDOM.scrollTop, document.activeElement?.tagName, view.state.selection.main.head];
    }), [before.scrollTop, 'TABLE', mapped], 'Alignment must not scroll to the offscreen paragraph');
    await checkSelectedColumns([1]);
    await page.keyboard.type('X');
    assert.equal(await text(), aligned, 'Typing cannot leak to the previous offscreen caret');
  }
  for (const large of [false, true]) for (const multi of [false, true]) {
    const sample = table.replace('| --- | --- | --- |', '|  ---- | ---  | ----- |')
      .replace('| a2 | b2 | c2 |', '| a2  | b2 | c2 |') + '\n| tail | b | c |'.repeat(large ? 1200 : 100);
    assert.equal(await page.evaluate(value => {
      (window as any).editor.destroy();
      return (window as any).mount(value);
    }, sample), large);
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    if (multi) await select();
    await page.$eval('.cm-scroller', el => { el.scrollTop = 480; });
    const sticky = '.meo-md-html-table-sticky-chrome.is-visible th:nth-child(2)';
    await page.waitForSelector(sticky, { visible: true });
    await settle(page);
    const original = await page.$(selector);
    const top = await page.$eval('.cm-scroller', el => el.scrollTop);
    for (const alignment of ['center', 'center', 'right', 'left']) {
      await page.hover(sticky);
      await edge('column');
      assert.equal(!!await page.$(cmd('sort-ascending')), !multi);
      const before = await page.evaluate(() => {
        const app = window as any;
        const scroller = app.editor.view.scrollDOM;
        const chrome = document.querySelector('.meo-md-html-table-sticky-chrome')!;
        const frames: number[] = [];
        let id = 0;
        const read = () => {
          frames.push(chrome.isConnected && chrome.classList.contains('is-visible') ? scroller.scrollTop : -1);
          id = requestAnimationFrame(read);
        };
        read();
        app.finishAlignment = () => { cancelAnimationFrame(id); return frames; };
        return { text: app.editor.getText(), depth: app.editor.getHistoryDepth().undo };
      });
      await apply('align-' + alignment);
      const mark = (dashes: string) => (alignment === 'right' ? '' : ':') + dashes + (alignment === 'left' ? '' : ':');
      const expected = sample.replace('|  ---- | ---  |', '|  ' + (multi ? mark('----') : '----') + ' | ' + mark('---') + '  |');
      await settle(page);
      const frames: number[] = await page.evaluate(() => (window as any).finishAlignment());
      assert.ok(frames.every(y => y === top), 'No hidden sticky header or scroll jump: ' + frames.join(','));
      assert.equal(await text(), expected, 'Only the chosen delimiter markers change');
      assert.ok(await original!.evaluate(el => el.isConnected), 'Alignment reuses the mounted table');
      assert.equal(await page.$eval(sticky, el => getComputedStyle(el).textAlign), alignment);
      assert.equal(await page.$eval(body(25, 1) + ' .meo-md-html-table-cell-preview', el => getComputedStyle(el).textAlign), alignment);
      await checkSelectedColumns(multi ? [0, 1] : [1]);
      assert.equal(await page.$('textarea:focus'), null, 'Formatting must not start editing a cell');
      assert.equal(await page.evaluate(() => (window as any).editor.getHistoryDepth().undo),
        before.depth + Number(before.text !== expected));
    }
  }
  const toolbarSpace = await page.addStyleTag({ content: '#app { box-sizing: border-box; padding-top: 40px; }' });
  for (const large of [false, true]) {
    const sample = table + '\n| tail | b | c |'.repeat(large ? 1200 : 100);
    assert.equal(await page.evaluate(value => {
      (window as any).editor.destroy();
      return (window as any).mount(value);
    }, sample), large);
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    for (const [edge, cell, deltaY] of [
      ['column', selector + ' thead th:nth-child(2)', 80], ['row', body(8, 0), -80]
    ] as const) {
      await page.hover(cell);
      await settle(page);
      const handle = '.meo-edge-' + edge;
      await page.hover(handle);
      await page.$eval(handle + ':hover', button => {
        (window as any).handleWheel = false;
        button.addEventListener('wheel', event => { (window as any).handleWheel = event.isTrusted; },
          { once: true, passive: true });
      });
      const start = await page.$eval('.cm-scroller', el => el.scrollTop);
      await page.mouse.wheel({ deltaY });
      await settle(page);
      assert.ok(await page.evaluate(() => (window as any).handleWheel), `Wheel starts on the ${edge} handle`);
      assert.equal(await page.$eval('.cm-scroller', el => el.scrollTop) - start, deltaY,
        `The ${edge} handle must pass wheel movement to the native scrollport (large=${large})`);
      assert.equal(await text(), sample);
    }
    await page.$eval('.cm-scroller', el => { el.scrollTop = 480; });
    await page.waitForSelector('.meo-md-html-table-sticky-chrome.is-visible', { visible: true });
    const floatingHeader = '.meo-md-html-table-sticky-chrome.is-visible thead th:nth-child(2)';
    await page.hover(floatingHeader);
    await checkStickyColumnApproach(page, undefined, '.meo-md-html-table-sticky-chrome.is-visible thead th:first-child');
    await page.hover(floatingHeader);
    await settle(page);
    assert.equal(await page.$('.meo-edge-row'), null, 'A floating header has no row action');
    assert.ok(await page.$('.meo-edge-column'));
    assert.equal(await page.$('.meo-edge-table'), null);
    await edge('column');
    await page.waitForSelector(floatingHeader + selected, { timeout: 1500 });
    assert.ok(await page.$(body(25, 1) + selected));
    await page.click(cmd('table-menu'));
    assert.ok(await page.$('[data-menu-edge=table] [data-table-action=copy-table]'));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    const lowRow = await page.$$eval(selector + ' td[data-table-col="1"]', cells => cells.find(cell => {
      const r = cell.getBoundingClientRect();
      return r.bottom < innerHeight - 10 && r.top > innerHeight - 130;
    })?.getAttribute('data-table-row'));
    assert.ok(lowRow, 'A mounted row near the bottom exercises upward placement');
    await page.hover(body(Number(lowRow), 1));
    await edge('row');
    await checkGap('row', true);
    await page.keyboard.press('Escape');
    await page.hover(body(25, 1));
    await edge('row');
    await apply('insert-row-below');
    await checkInsertedCell(26, 0);
    const header = (await (await page.waitForSelector(floatingHeader, { visible: true, timeout: 2000 }))!.boundingBox())!;
    await page.mouse.move(header.x + header.width / 2, header.y + header.height / 2);
    await settle(page);
    assert.ok(await page.$eval('.meo-edge-row', (button, bottom) =>
      button.getBoundingClientRect().top >= bottom - 1, header.y + header.height),
    'The active body row keeps its handle below the floating copy');
    assert.equal(await page.$('.meo-edge-table'), null);
    await edge('column');
    await apply('insert-column-right');
    await checkInsertedCell(0, 2);
    assert.equal(await page.$('.meo-md-html-table-sticky-chrome.is-visible'), null, 'The editable header is exposed');
  }
  await toolbarSpace.evaluate(style => style.remove());
  await start();
  await page.hover(selector + ' thead th:first-child');
  await settle(page);
  assert.equal(await page.$('.meo-edge-table'), null);
  await edge('column');
  await page.click(cmd('table-menu'));
  await page.waitForSelector('[data-menu-edge="table"]', { visible: true, timeout: 1500 });
  await edge('row');
  assert.equal(await page.$('[data-menu-edge=table]'), null);
  assert.ok(await page.$(cmd('delete-row') + ':disabled'));
  await apply('insert-row-below');
  await checkInsertedCell(1, 0);
  const leave = async (x: number, y: number) => {
    await page.mouse.click(x, y);
    await settle(page);
    assert.equal(await page.$$eval('.meo-table-edge, .meo-edge-menu, .meo-md-html-table-shell.is-interacting', nodes => nodes.length), 0,
      'No controls or cell interaction after leaving the table');
  };
  await start();
  await page.hover(body(1, 0));
  const firstLetter = await page.$eval(body(1, 0) + ' .meo-md-html-table-cell-preview', preview => {
    const rect = preview.getBoundingClientRect();
    const text = document.createRange();
    const node = document.createTreeWalker(preview, NodeFilter.SHOW_TEXT).nextNode()!;
    text.setStart(node, 0);
    text.setEnd(node, 1);
    const letter = text.getBoundingClientRect();
    return { x: letter.left - 1, y: rect.top + rect.height / 2, end: letter.right };
  });
  await page.mouse.click(firstLetter.x, firstLetter.y);
  await settle(page);
  const selection = () => page.$eval('textarea:focus', el => [(el as HTMLTextAreaElement).selectionStart, (el as HTMLTextAreaElement).selectionEnd]);
  assert.deepEqual(await selection(), [0, 0], 'Click before the first character');
  await page.click(body(2, 0));
  await settle(page);
  await page.mouse.move(firstLetter.x, firstLetter.y);
  assert.equal(await observeHandles(), 2, 'Editing a cell shows both handles before a text drag');
  await page.mouse.down();
  await page.mouse.move(firstLetter.end, firstLetter.y, { steps: 5 });
  await checkHeldHandles();
  await page.mouse.up();
  await settle(page);
  assert.deepEqual(await selection(), [0, 1], 'Drag from before the first character');
  await edge('row');
  await edge('column');
  await edge('row');
  assert.ok(await page.$(selector + ':focus'));
  assert.equal(await page.$$eval(selector + ' ' + selected, cells => cells.length), 3);
  await leave(1100, firstLetter.y);
  await start();
  await select();
  await edge('column');
  await edge('row');
  await edge('column');
  await checkSelectedColumns([0]);
  await leave(5, 300);
  const widths = () => page.$$eval(selector + ' thead th', cells => cells.map(cell => cell.getBoundingClientRect().width));
  const checkWidths = async (expected: number[], phase: string) => {
    const actual = await widths();
    assert.ok(actual.length === expected.length && actual.every((value, i) => Math.abs(value - expected[i]) < 2),
      JSON.stringify({ phase, expected, actual }));
  };
  for (const large of [false, true]) {
    const textBefore = (large ? table.replace('Beta', 'Alpha') : table)
      + (large ? '\n| a4 | b4 | c4 |'.repeat(1200) : '');
    assert.equal(await page.evaluate(value => {
      (window as any).editor?.destroy();
      return (window as any).mount(value);
    }, textBefore), large);
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    await dragColumn(page, 0, 152);
    await dragColumn(page, 1, 67);
    const before = await widths();
    assert.ok(before[0] > before[1] + 30 && before[1] > before[2] + 30);
    await page.hover(selector + ' thead th:first-child');
    await edge('column');
    await apply('move-column-right');
    assert.ok((await text()).includes('| b2 | a2 | c2 |'));
    await checkWidths([before[1], before[0], before[2]], 'right');
    await page.evaluate(() => (window as any).editor.undo());
    await settle(page);
    assert.equal(await text(), textBefore);
    await checkWidths(before, 'undo');
    await page.evaluate(() => (window as any).editor.redo());
    await settle(page);
    await checkWidths([before[1], before[0], before[2]], 'redo');
    await page.evaluate(() => {
      const app = window as any, value = app.editor.getText();
      app.layouts.checkpoint(value);
      app.editor.destroy();
      app.mount(value, app.savedWidths);
    });
    await settle(page);
    await checkWidths([before[1], before[0], before[2]], 'reopen');
    await page.hover(selector + ' thead th:nth-child(2)');
    await edge('column');
    await apply('move-column-left');
    await checkWidths(before, 'left');
    await select();
    await edge('column');
    await apply('move-column-right');
    await checkWidths([before[2], before[0], before[1]], 'move two');
  }
  await start();
  await page.hover(body(2, 2));
  assert.equal(await page.$('.meo-edge-column'), null, 'Reading the body only offers the row control');
  await edge('row');
  await apply('insert-row-above');
  assert.deepEqual((await text()).split('\n').map(row => row.replaceAll(' ', '')), [
    '|Alpha|Beta|Gamma|', '|---|---|---|', '|a2|b2|c2|', '||||', '|a1|b1|c1|', '|a3|b3|c3|'
  ]);
  await start();
  await select();
  await edge('row');
  await checkGap('row');
  assert.equal(await page.$$eval(selector + ' ' + selected, cells => cells.length), 6);
  assert.ok(await page.$eval(body(1, 0), cell => {
    const fill = getComputedStyle(cell, '::before').backgroundColor;
    return fill.includes('0.14') && getComputedStyle(cell).boxShadow === 'none'
      && getComputedStyle(cell, '::after').boxShadow !== 'none';
  }), 'Menu selection paints a single fill and outline');
  assert.ok(await page.$(body(1, 2) + selected + '-right'), 'The outline moves to the right edge of the table');
  assert.equal(await page.$(body(1, 1) + selected + '-right'), null);
  await checkIcons(page);
  assert.equal(await groups(), 'insert-row-above insert-row-below move-row-up move-row-down | table-menu | delete-row');
  assert.equal(await gapBefore(cmd('move-row-up')), 8);
  assert.equal(await page.$eval(cmd('delete-row'), b => b.textContent), 'Delete 2 rows');
  assert.equal(await page.$eval(cmd('move-row-down'), b => b.textContent), 'Move 2 rows down');
  assert.equal(await page.$(cmd('clear-cells')), null);
  await page.keyboard.press('Escape');
  await settle(page);
  assert.equal(await page.$$eval(selector + ' ' + selected, cells => cells.length), 6, 'Escape closes only the popup');
  await select();
  await edge('column');
  await checkGap('column');
  assert.equal(await page.$$eval(selector + ' ' + selected, cells => cells.length), 8);
  assert.equal(await groups(), 'insert-column-left insert-column-right move-column-left move-column-right | '
    + 'align-left align-center align-right | priority reset table-menu | delete-column');
  assert.equal(await page.$eval(cmd('delete-column'), b => b.textContent), 'Delete 2 columns');
  assert.equal(await page.$eval(cmd('move-column-right'), b => b.textContent), 'Move 2 columns right');
  assert.equal(await page.$eval('.meo-edge-menu [data-width-action=priority]', b => b.textContent), 'Prioritize selected columns');
  assert.equal(await page.$(cmd('sort-ascending')), null, 'Multi-column sorts have no implicit key');
  assert.equal(await gapBefore('.meo-table-alignments + hr'), 4, 'Only the regular divider gap remains without sorting');
  await apply('align-right');
  assert.equal((await text()).split('\n')[1], '| ---: | ---: | --- |');
  await start();
  await page.hover(selector + ' thead th:nth-child(2)');
  await edge('column');
  const selectedPriority = '.meo-edge-menu [data-width-action=priority]';
  await page.click(selectedPriority);
  await settle(page);
  await select();
  assert.equal(await page.$('.meo-edge-column.is-priority'), null, 'Mixed selection is not fully prioritized');
  await edge('column');
  assert.equal(await page.$eval(selectedPriority + ' .meo-column-status', status => status.textContent), 'Partial');
  await page.click(selectedPriority);
  await settle(page);
  assert.deepEqual(await layoutColumns(), ['expand', 'expand', 'auto']);
  await edge('column');
  assert.equal(await page.$eval(selectedPriority + ' .meo-column-status', status => status.textContent), 'Prioritized');
  await page.keyboard.press('Escape');
  for (const large of [false, true]) {
    const original = table + (large ? '\n| a4 | b4 | c4 |'.repeat(1200) : '');
    assert.equal(await page.evaluate(value => {
      (window as any).editor.destroy();
      return (window as any).mount(value);
    }, original), large);
    await settle(page);
    assert.equal(await page.$eval(selector, el => el.hasAttribute('data-meo-table-windowed')), large);
    // Start the range in a rendered cell. The active textarea owns native text drags.
    await page.click(body(2, 2));
    await settle(page);
    assert.equal(await observeHandles(), 2);
    await select();
    for (const expected of [['expand', 'expand', 'auto'], undefined]) {
      await edge('column');
      await page.click(selectedPriority);
      await settle(page);
      assert.deepEqual(await layoutColumns(), expected);
      assert.equal(await text(), original);
      await checkSelectedColumns([0, 1]);
    }
    await page.evaluate(() => (window as any).layouts.undo());
    await settle(page);
    assert.deepEqual(await layoutColumns(), ['expand', 'expand', 'auto'], 'A single undo restores both priorities');
  }
  await start();
  await select();
  await edge('row');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await settle(page);
  assert.deepEqual((await text()).split('\n').slice(2).map(row => row.replaceAll(' ', '')), ['||||', '||||', '|a3|b3|c3|']);
  await start();
  await select();
  await edge('row');
  await apply('delete-row');
  assert.equal(await text(), table.split('\n').filter((_, i) => i < 2 || i === 4).join('\n'));
  await start();
  await select();
  await edge('column');
  await apply('delete-column');
  assert.equal(await text(), '| Gamma |\n| --- |\n| c2 |\n| c1 |\n| c3 |');
  await start();
  await page.hover(selector + ' thead th:nth-child(2)');
  await edge('column');
  assert.equal(await groups(), 'insert-column-left insert-column-right move-column-left move-column-right | '
    + 'align-left align-center align-right | sort-ascending sort-descending | priority reset table-menu | delete-column');
  assert.equal(await gapBefore(cmd('move-column-left')), 8);
  assert.equal(await gapBefore('.meo-table-alignments + hr'), 4, 'Alignment has a single divider before sorting');
  await apply('sort-ascending');
  assert.deepEqual((await text()).split('\n').slice(2), ['| a1 | b1 | c1 |', '| a2 | b2 | c2 |', '| a3 | b3 | c3 |']);
  await start();
  await page.click(body(2, 1));
  await page.keyboard.type('Q');
  await page.mouse.move(1, 1);
  await settle(page);
  await edge('row');
  await page.click(cmd('table-menu'));
  await checkIcons(page, '[data-menu-edge=table]');
  assert.equal(await groups('[data-menu-edge=table]'), 'copy-table | reset manage | delete-table');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async writeText(value: string) { (window as any).copiedTable = value; }
    } });
  });
  await apply('copy-table');
  const copied = await page.evaluate(() => {
    Reflect.deleteProperty(navigator, 'clipboard');
    return (window as any).copiedTable as string;
  });
  assert.ok(copied.includes('Q'), 'Copy includes the current cell edit');
  assert.equal(copied.replace('Q', ''), table);
  await edge('column');
  await page.click(cmd('table-menu'));
  await apply('delete-table');
  assert.ok(await page.$(cmd('delete-table') + '.is-armed'));
  await page.keyboard.press('Escape');
  await settle(page);
  assert.ok(await page.$(body(2, 1)), 'Cancelling table deletion preserves the table');
  assert.ok(await page.$('[data-menu-edge=column]'));
  await page.click(cmd('table-menu'));
  await apply('delete-table');
  await apply('delete-table');
  assert.equal((await text()).trim(), '');
  assert.equal(await page.$('.meo-edge-menu'), null);
  await page.evaluate(() => (window as any).editor.destroy());
}

async function exerciseUi(browser: Awaited<ReturnType<typeof launchTestBrowser>>): Promise<void> {
  const build = await Bun.build({ entrypoints: ['scripts/test-preview-reading-surface-production-entry.ts'], target: 'browser', format: 'iife' });
  assert.ok(build.success, build.logs.map(String).join('\n'));
  const empty = ['| 编号 | | 说明 | 备注 |', '| --- | --- | --- | --- |', `| A01 | | ${description} | |`, '| A02 | | | 待补充 |', '| | | | |'].join('\n');
  const alternate = ['| 类型 | 内容 | 标记 | 日期 |', '| --- | --- | --- | --- |', `| 混排 | ${description.repeat(2)} | 是 | 10-17 |`].join('\n');
  const labels = Array.from({ length: 12 }, (_, index) => String(index + 1));
  const many = `| ${labels.join(' | ')} |\n| ${labels.map(() => '---').join(' | ')} |\n| ${labels.map(() => '内容').join(' | ')} |`;
  const outlier = ['| 编号或链接 | 详细说明 |', '| --- | --- |', ...Array.from({ length: 30 }, (_, index) => (
    `| ${index === 2 ? `<https://example.test/${'long-path-'.repeat(24)}>` : `A0${index}`} | ${description.repeat(2)} |`
  ))].join('\n');
  const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const rich = ['| Asset | Check<br>Notes |', '| --- | ---: |', '| ![Logo](' + pixel + ') | **One**<br>Two<br>Three<br>Four |',
    '| [Docs](https://example.test) | `a\\|b` |', '| End | Final verification result |'].join('\n');
  const text = ['# Tables', '', '## Description at right', '', fixture.replace('A01', '`A01`'), '', '## Empty column', '', empty, '',
    '## Description in middle', '', alternate, '', '## Many columns', '', many, '', '## Single long link', '', outlier, '',
    '## Compact sample', '', rich, '', rich, '', '## HTML tables', '',
    `<table id="html-long"><thead><tr><th>编号</th><th>状态</th><th>说明</th></tr></thead><tbody><tr><td>H01</td><td>完成</td><td>${description}</td></tr></tbody></table>`, '',
    `<table id="html-merged"><thead><tr><th rowspan="2">分组</th><th colspan="2">检查内容</th></tr><tr><th>项目</th><th>说明</th></tr></thead><tbody><tr><td rowspan="2">编辑</td><td>短内容</td><td>${description}</td></tr><tr><td>恢复</td><td>${description}</td></tr></tbody></table>`, '',
    `<table id="html-many"><thead><tr>${labels.map(label => `<th>${label}</th>`).join('')}</tr></thead><tbody><tr>${labels.map(() => '<td>内容</td>').join('')}</tr></tbody></table>`
  ].join('\n');
  let checked = 0;
  async function openDocument(text: string, theme: 'dark' | 'light') {
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setViewport({ width: 1600, height: 1000 });
    await page.setContent(`<!doctype html><style>html,body,#app{height:100%;margin:0}</style><body class="vscode-${theme}"><div id="app"></div></body>`);
    // VS Code supplies its own global code color, even inside modal dialogs.
    await page.addStyleTag({ content: 'code { color: #e2b759; }' });
    await page.addStyleTag({ path: 'webview/src/styles.css' });
    await page.exposeFunction('__renderTables', (message: any) => {
      if (message.type === 'editorService' && message.action === 'checkDocument') {
        return { type: 'editorServiceResult', requestId: message.requestId, result: { ok: true, value: { issues: [] } } };
      }
      if (message.type !== 'requestPreviewRender') return null;
      return {
        type: 'previewRenderResult', requestId: message.requestId, result: { ok: true, value: exportRuntime.renderPreviewDocument({
          markdownText: message.text, sourceDocumentPath: 'C:/table-responsive.md', uiLanguage: 'en',
          styleEnvironment: message.environment, preset: message.preset, contentWidth: message.contentWidth
        }) }
      };
    });
    await page.addScriptTag({ content: `window.__tableMessages=[];window.acquireVsCodeApi=()=>({getState(){return {sourcePreviewScrollSyncEnabled:false}},setState(){},postMessage(message){window.__tableMessages.push(message);window.__renderTables(message).then(response=>{if(response)window.dispatchEvent(new MessageEvent('message',{data:response}));});}});` });
    await page.addScriptTag({ content: await build.outputs[0].text() });
    await page.evaluate(({ text, theme }) => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'init', documentId: 'file:///table-responsive.md', text, version: 1, savedRevision: { version: 1, text },
      diagnostics: [], mode: 'live', uiLanguage: 'en', sourceLineNumbers: 'on',
      previewAppearance: theme, previewFontFamily: '', previewSourceColoring: false, previewShowComments: false,
      editorAppearance: theme, gitChangesGutter: false, gitDiffLineHighlights: false, gitDiffDetailsVisible: false,
      diffBaselineMode: 'current-edit', fixedBaselinePinned: false, fixedBaselineActive: false,
      contentMaxWidthEnabled: false, findOptions: { wholeWord: false, caseSensitive: false },
      outlinePosition: 'right', outlineVisible: false, outlineWidth: 260,
      vscodeTheme: { name: 'fixture', type: theme, colors: {}, tokenColors: [] }
    } })), { text, theme });
    await page.waitForSelector(selector);
    return { page, errors };
  }
  for (const large of [false, true]) {
    const first = '| ID | Notes |\n| --- | --- |\n| a | First |';
    const second = '| ID | Notes |\n| --- | --- |\n| b | Second |';
    const documentText = [first, 'Paragraph.\n\n'.repeat(large ? 4100 : 60), second, 'End.\n\n'.repeat(24)].join('\n\n');
    const line = documentText.slice(0, documentText.indexOf(second)).split('\n').length;
    const { page, errors } = await openDocument(documentText, large ? 'light' : 'dark');
    await page.setViewport({ width: 900, height: 580 });
    if (large) await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: {
      type: 'uiLanguageChanged', uiLanguage: 'zh-CN', uiLanguagePreference: 'zh-CN', automaticUiLanguage: 'en'
    } })));
    const open = async () => {
      await page.click('[data-action="quickActions"]');
      await page.locator('.meo-quick-actions[open] input').fill(large ? '调整表格列宽' : 'Adjust table column widths');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.meo-table-layout[open]');
      await settle(page);
    };
    const locate = '.meo-layout-locate';
    const last = '.meo-layout-list section:last-child ' + locate;
    await open();
    assert.deepEqual(await page.$$eval(locate, buttons => buttons.map(b => b.getAttribute('aria-label'))),
      large ? ['定位到表格 1', '定位到表格 2'] : ['Go to Table 1', 'Go to Table 2']);
    await page.click(last);
    await page.waitForSelector('.meo-md-html-table-shell[data-meo-rendered-block-start-line="' + line + '"] th textarea:focus', { timeout: 5000 });
    assert.ok(await page.$eval('th textarea:focus', el => el.getBoundingClientRect().top > 0 && el.getBoundingClientRect().bottom <= innerHeight));
    await page.click('button[data-mode="source"]');
    await settle(page);
    await open();
    await page.focus(locate);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.closest('.cm-editor') &&
      document.querySelector('.cm-activeLine')?.textContent?.includes('ID') &&
      document.querySelector('.cm-scroller')!.scrollTop < 50, { timeout: 5000 });
    await page.click('button[data-mode="preview"]');
    await page.waitForFunction(() => !!document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('table'));
    await open();
    await page.click(last);
    await page.waitForFunction(line => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
      const table = doc.querySelector('table[data-source-line="' + line + '"]');
      const box = table?.getBoundingClientRect();
      return box && box.top >= 0 && box.top < doc.documentElement.clientHeight && doc.hasFocus();
    }, { timeout: 5000 }, line);
    assert.ok(await page.evaluate(() => !(window as any).__tableMessages.some((m: any) =>
      m.type === 'tableLayoutsChanged' || m.type === 'saveDocumentRevision')), 'Navigation alone never changes widths or saves text');
    await open();
    await page.click('.meo-layout-header');
    await page.click('.meo-layout-actions [data-width-action=priority]');
    await page.click(locate);
    await page.screenshot({ path: path.resolve('tmp/table-apply-locate-' + (large ? 'zh' : 'en') + '.png') });
    await page.keyboard.press('Escape');
    assert.ok(await page.$('.meo-table-layout[open] .meo-layout-header.is-priority'), 'Cancel keeps pending changes');
    await page.click(locate);
    await page.click('.settings-confirm-popover [data-emphasis=primary]');
    await page.waitForFunction(() => !document.querySelector('dialog.meo-table-layout')
      && (window as any).__tableMessages.some((m: any) => m.type === 'tableLayoutsChanged' && m.state.layouts[0]?.columns[0] === 'expand')
      && document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.scrollingElement!.scrollTop < 50, { timeout: 5000 });
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Table location passed: ' + (large ? 'large' : 'ordinary'));
  }
  for (const theme of ['dark', 'light'] as const) {
    const { page, errors } = await openDocument(text, theme);
    const seen = new Map<string, number[]>();
    const outlierSurfaces = new Set<string>();
    const check = async (surface: string, stage: string) => {
      await settle(page);
      const tables = await page.evaluate(surface => {
        const frameDocument = document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument;
        const doc = surface === 'live' ? document : frameDocument!;
        const elements = doc.querySelectorAll<HTMLTableElement>(surface === 'live'
          ? '.meo-md-html-table:not(.meo-md-html-table-sticky-table), .meo-md-html-content table'
          : '.meo-table-scroll > table, .meo-export-html-block table');
        return Array.from(elements).filter(table => table.getClientRects().length > 0).map(table => {
          const wrapper = table.closest<HTMLElement>('.meo-md-html-table-wrap, .meo-md-html-content, .meo-table-scroll, .meo-export-html-block')!;
          const headers = Array.from(table.rows[0].cells).map(cell => cell.textContent?.trim());
          return {
            key: table.id || headers.join('/'), headers,
            widths: Array.from(table.rows[0].cells).map(cell => cell.getBoundingClientRect().width),
            available: wrapper.clientWidth, total: table.getBoundingClientRect().width,
            overhang: table.getBoundingClientRect().right - wrapper.getBoundingClientRect().right,
            scroll: wrapper.scrollWidth - wrapper.clientWidth,
            overflowX: getComputedStyle(wrapper).overflowX,
            fixed: table.style.tableLayout === 'fixed',
            sticky: table.closest('.meo-md-html-table-shell')?.querySelector<HTMLTableElement>('.meo-md-html-table-sticky-table')
              ? Array.from(table.closest('.meo-md-html-table-shell')!.querySelectorAll<HTMLElement>('.meo-md-html-table-sticky-table colgroup > col')).map(col => Number.parseFloat(col.style.width)) : null
          };
        });
      }, surface);
      assert.ok(tables.length > 0, `${theme}/${surface}/${stage}: tables must be present`);
      for (const table of tables) {
        const context = JSON.stringify({ theme, surface, stage, table });
        assert.ok(table.fixed && table.widths.every(width => width > 0) && table.overhang <= 1, context);
        // Below one glyph per track, paint can exceed a cell by a few pixels.
        // The automatic layout must still fit and must not enable a scrollbar.
        assert.ok(table.scroll <= 1 || ['clip', 'hidden'].includes(table.overflowX), context);
        if (table.sticky) assert.ok(table.sticky.every((width, index) => Math.abs(width - table.widths[index]) < 1), context);
        if (table.available >= 450 && table.headers.join('/') === '编号/状态/说明') {
          assert.ok(table.widths[2] > table.widths[1] * 2, context);
        }
        if (table.available >= 450 && table.headers.join('/') === '编号//说明/备注') {
          assert.ok(table.widths[2] > table.widths[1] * 2 && table.widths[1] <= Math.max(100, table.total * 0.2), context);
        }
        if (table.available >= 450 && table.available <= 800 && table.headers.join('/') === '编号或链接/详细说明') {
          assert.ok(table.widths[1] > table.widths[0] * 2, `A single long link must leave room for typical descriptions: ${context}`);
          outlierSurfaces.add(surface);
        }
        const key = `${surface}:${table.key}:${Math.round(table.available)}`;
        const previous = seen.get(key);
        if (previous) assert.ok(table.widths.every((width, index) => Math.abs(width - previous[index]) < 2), `Same container must restore automatic widths: ${context}; previous=${previous}`);
        else seen.set(key, table.widths);
        checked++;
      }
    };
    for (const surface of ['live', 'preview', 'source+preview']) {
      await page.click(`button[data-mode="${surface === 'source+preview' ? 'source' : surface}"]`);
      await page.waitForFunction(mode => document.querySelector<HTMLElement>('.editor-root')?.dataset.mode === mode, {}, surface === 'source+preview' ? 'source' : surface);
      if (surface === 'source+preview') await page.click('.source-preview-button');
      if (surface !== 'live') await page.waitForFunction(() => !document.querySelector<HTMLElement>('.preview-host')!.inert
        && document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument?.querySelector('table')?.style.tableLayout === 'fixed');
      for (const width of [1600, 1200, 900, 720, 480, 360, 480, 720, 900, 1200, 1600]) {
        await page.setViewport({ width, height: 1000 });
        await check(surface, `window-${width}`);
      }
      // Exercise actual outline buttons rather than dispatching layout events.
      await page.click('[data-action="outline"]');
      await check(surface, 'outline-open');
      await page.click('.outline-item[data-tooltip="Empty column"]');
      await check(surface, 'outline-navigate-empty');
      await page.click('[data-action="outline"]');
      await check(surface, 'outline-close');
      await page.click('[data-action="outline"]');
      await page.click('.outline-item[data-tooltip="Description at right"]');
      await check(surface, 'outline-navigate-back');
      await page.click('[data-action="outline"]');
      await check(surface, 'outline-restore');
      await page.click('[data-action="outline"]');
      await page.click('.outline-header-button[data-action="toggle-mode"]');
      await check(surface, 'floating-outline-open');
      await page.click('[data-action="outline"]');
      await check(surface, 'floating-outline-close');
      await page.click('[data-action="outline"]');
      await page.click('.outline-header-button[data-action="toggle-mode"]');
      await page.click('[data-action="outline"]');
      await check(surface, 'fixed-outline-restore');
      await page.setViewport({ width: surface === 'source+preview' ? 1480 : 800, height: 1000 });
      await page.click('[data-action="outline"]');
      await page.click('.outline-item[data-tooltip="Single long link"]');
      await page.click('[data-action="outline"]');
      await check(surface, 'single-long-link');
      assert.ok(outlierSurfaces.has(surface), `The long-link geometry must be verified in ${surface}`);
    }
    fs.mkdirSync(path.resolve('tmp'), { recursive: true });
    await page.click('button[data-mode="live"]');
    await page.setViewport({ width: 1600, height: 1000 });
    await page.click('[data-action="outline"]');
    await page.click('.outline-item[data-tooltip="Description at right"]');
    await page.click('[data-action="outline"]');
    await settle(page);
    const firstWidths = () => page.$eval(selector, table => Array.from((table as HTMLTableElement).rows[0].cells).map(cell => cell.getBoundingClientRect().width));
    const before = await firstWidths();
    const continueDrag = async (x: number, y: number) => {
      // No intervening movement. A fast second press may also generate a native dblclick.
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.move(x - 12, y, { steps: 4 });
      await page.mouse.up({ clickCount: 2 });
      await settle(page);
    };
    const released = await dragColumn(page, 0, 80);
    const firstDragWidth = (await firstWidths())[0];
    const liveHover = () => page.evaluate(({ x, y }) => {
      const handle = document.elementFromPoint(x, y)!;
      return [getComputedStyle(handle).cursor, getComputedStyle(handle, '::after').content !== 'none'];
    }, released);
    assert.deepEqual(await liveHover(), ['col-resize', true], 'Live keeps the divider highlighted after release');
    await new Promise(resolve => setTimeout(resolve, 550));
    assert.equal(await page.$('.meo-column-menu'), null, 'Releasing a drag never opens the menu');
    await continueDrag(released.x, released.y);
    const manual = await firstWidths();
    assert.ok(Math.abs(firstDragWidth - manual[0] - 12) < 2, 'Live accepts a second drag without moving away');
    assert.ok(manual[0] > before[0] + 50, 'UI drag must change the first table');
    for (let toggle = 0; toggle < 4; toggle++) {
      await page.click('[data-action="outline"]');
      await settle(page);
      const actual = await firstWidths();
      assert.ok(actual.every((width, index) => Math.abs(width - manual[index]) < 2), 'Manual columns that fit must remain fixed while the outline opens/closes');
    }
    const saved = () => page.evaluate(() => (window as any).__tableMessages.filter((m: any) => m.type === 'tableLayoutsChanged'));
    const dragged = await saved();
    assert.ok(dragged.length && dragged.at(-1).state.layouts.length === 1, 'A drag commits only the selected table');
    const expected = manual.map(width => width * 100 / manual.reduce((a, b) => a + b));
    const header = selector + ' thead th:first-child';
    await page.click('button[data-mode="preview"]');
    await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
      ?.querySelector('table[data-meo-column-layout]'));
    await settle(page);
    const output = await page.evaluate(() => {
      const first = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector('table')!;
      return Array.from(first.rows[0].cells, cell => cell.getBoundingClientRect().width * 100 / first.getBoundingClientRect().width);
    });
    assert.ok(output.every((width, i) => Math.abs(width - expected[i]) < 0.25), JSON.stringify({ output, expected }));
    await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'requestExportSnapshot', requestId: 'table-widths' } })));
    await page.waitForFunction(() => (window as any).__tableMessages.some((message: any) => message.type === 'exportSnapshotResult'));
    const snapshot = await page.evaluate(() => (window as any).__tableMessages.find((m: any) => m.type === 'exportSnapshotResult').result.value);
    assert.equal(snapshot.text, text, 'Adjusting widths leaves Markdown byte-for-byte unchanged');
    const liveSizing = dragged.at(-1).state.layouts[0];
    assert.ok(liveSizing.widthPercent > 0 && liveSizing.widthPercent < 100);
    assert.deepEqual(snapshot.tableLayouts, [{ line: 5, columns: liveSizing.columns, widthPercent: liveSizing.widthPercent }]);
    const choosePreset = async (preset: string) => {
      await page.click('.preview-preset-dropdown');
      await page.click('.preview-preset-dropdown-panel [data-value="' + preset + '"]');
      await page.waitForFunction(id => document.querySelector<HTMLIFrameElement>('.preview-frame')
        ?.contentDocument?.documentElement?.dataset.meoPreviewPreset === id, {}, preset);
      await settle(page);
    };
    // With room available the dragged track alone changes, including the
    // last one. A centered table shifts by half the growth on each side.
    for (const preset of ['default', 'whitey', 'obsidian-minimal']) {
      if (preset !== 'default') await choosePreset(preset);
      const preview = (await (await page.$('.preview-frame'))!.contentFrame())!;
      const target = (await preview.waitForSelector('table[data-meo-column-layout]'))!;
      await target.evaluate(t => t.scrollIntoView({ block: 'center' }));
      await settle(page);
      const geometry = () => target.evaluate(t => {
        const rect = t.getBoundingClientRect(), container = t.parentElement!.getBoundingClientRect();
        const cells = Array.from(t.querySelectorAll('thead th'), th => th.getBoundingClientRect());
        return { offset: rect.left - container.left, end: container.right - rect.right,
          widths: cells.map(c => c.width), edges: cells.map(c => c.right) };
      });
      for (const [i, delta] of [[0, 12], [2, -16]] as const) {
        const initial = await geometry();
        const centered = preset !== 'default';
        assert.ok(Math.abs(initial.offset - (centered ? initial.end : 0)) < 1, JSON.stringify({ preset, initial }));
        const box = (await (await target.$$('thead th'))[i].boundingBox())!;
        const x = box.x + box.width - 2, y = box.y + box.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + delta, y, { steps: 8 });
        const moving = await geometry();
        await page.mouse.up();
        await settle(page);
        const applied = await geometry();
        const details = JSON.stringify({ preset, i, initial, moving, applied });
        assert.ok(Math.abs(moving.edges[i] - initial.edges[i] - delta) < 1, details);
        assert.ok(applied.widths.every((width, j) =>
          Math.abs(width - initial.widths[j] - (j === i ? delta * (centered ? 2 : 1) : 0)) < 1), details);
        assert.ok(applied.edges.every((edge, j) => Math.abs(edge - moving.edges[j]) < 1), details);
      }
    }
    await choosePreset('default');
    await page.click('button[data-mode="live"]');
    await settle(page);
    const fromPreview = await firstWidths();
    await dragColumn(page, 2, 32);
    const grown = await firstWidths();
    const beforeCancel = await saved();
    assert.ok(grown.every((width, i) => Math.abs(width - fromPreview[i] - (i === 2 ? 32 : 0)) < 1),
      'A saved table width must not cap a subsequent live drag: ' + JSON.stringify({ fromPreview, grown }));
    const grip = header + ' [data-table-resize-column]';
    const tooltip = '.meo-tooltip[role="tooltip"].is-visible';
    const resetHint = 'Double-click to reset table column widths';
    const checkResetHint = async (surface: Page | Frame, target: string, scope = '') => {
      const hint = await surface.waitForSelector(scope + tooltip, { visible: true, timeout: 2500 });
      assert.equal(await hint!.$eval('.meo-tooltip-text', el => el.textContent), resetHint);
      assert.ok(await hint!.evaluate((el, target) => {
        const anchor = el.ownerDocument.querySelector(target);
        const style = el.ownerDocument.defaultView!.getComputedStyle(el);
        return anchor?.getAttribute('aria-describedby')?.split(' ').includes(el.id)
          && style.position === 'fixed' && style.pointerEvents === 'none';
      }, target), 'The shared tooltip describes the hovered divider in its own document');
    };
    const rect = await page.$eval(grip, el => {
      const box = el.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.move(rect.x, rect.y);
    await page.mouse.down();
    await page.mouse.move(rect.x + 42, rect.y);
    const duringDrag = await firstWidths();
    assert.ok(Math.abs(duringDrag[0] - grown[0] - 42) < 1, 'Dragging previews the new widths immediately');
    assert.equal(await page.$('.meo-column-share, ' + tooltip), null, 'Dragging leaves the table unobstructed');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.deepEqual(await saved(), beforeCancel, 'Escape never commits a preview');
    assert.ok((await firstWidths()).every((width, index) => Math.abs(width - grown[index]) < 1));
    const bodyGrip = selector + ' tbody td:first-child [data-table-resize-column]';
    await page.hover(bodyGrip);
    await checkResetHint(page, bodyGrip);
    const menu = '.meo-column-menu';
    const branch = '[data-table-action=table-menu]';
    const checkMenuLanguage = async () => {
      const live = !!await page.$(branch);
      if (live) await page.click(branch);
      for (const language of ['zh-CN', 'en']) {
        await page.evaluate(uiLanguage => window.dispatchEvent(new MessageEvent('message', { data: {
          type: 'uiLanguageChanged', uiLanguage, uiLanguagePreference: uiLanguage, automaticUiLanguage: 'en'
        } })), language);
        await settle(page);
        assert.equal(await page.$(menu + ' > .meo-actions-group'), null, 'Language changes keep the menu caption-free');
        assert.equal(await page.$eval(menu + ' [data-width-action=manage]', el => el.textContent),
          language === 'zh-CN' ? '调整表格列宽…' : 'Adjust table column widths…');
        if (live) assert.equal(await page.$eval(branch, el => el.textContent), language === 'zh-CN' ? '整表操作' : 'Table actions');
        assert.deepEqual(await page.$$eval('[data-width-action=reset]', items => items.map(el => el.textContent)),
          [language === 'zh-CN' ? '重置表格列宽' : 'Reset table column widths']);
        assert.ok(await page.$('[data-width-action=reset]:has(> svg) + ' + (live ? branch : '[data-width-action=manage]')));
        if (!live) {
          assert.ok(await page.$('[data-width-action=priority] > svg[aria-hidden=true]'));
          await page.screenshot({ path: path.resolve('tmp/table-priority-' + language + '-' + theme + '.png') });
        }
      }
      if (live) await page.keyboard.press('Escape');
    };
    assert.equal(await page.$(menu), null, 'Body hover only suggests the header action');
    const marker = '.meo-column-marker';
    assert.equal(await page.$(marker), null, 'Body hover leaves the column menu hidden');
    const checkRetention = async () => {
      const panel = (await page.$(menu))!;
      await page.mouse.move(1, 1);
      await new Promise(resolve => setTimeout(resolve, 300));
      assert.ok(await panel.evaluate(el => el.isConnected), 'Leaving the table keeps the clicked menu open');
      assert.equal(await page.$eval(menu + ' button', el => getComputedStyle(el).cursor), 'pointer');
    };
    const clickMarker = async (x: number, y: number) => {
      const button = (await page.waitForSelector(marker, { visible: true, timeout: 1500 }))!;
      const rect = (await button.boundingBox())!;
      assert.ok(Math.abs(rect.x + rect.width / 2 - x) < 1.1 && Math.abs(rect.y + rect.height / 2 - y) < 1.1
        && rect.width === 26 && rect.height === 10, JSON.stringify({ rect, x, y }));
      assert.equal(await page.$(menu), null, 'Hover only reveals the capsule');
      assert.ok(await button.evaluate(el => {
        const r = el.getBoundingClientRect();
        return getComputedStyle(el).cursor === 'pointer' && [r.top + 1, r.bottom - 1].every(y =>
          document.elementFromPoint(r.left + r.width / 2, y) === el);
      }), 'Both halves of the capsule accept clicks');
      await button.click();
      const panel = (await page.waitForSelector(menu, { visible: true, timeout: 1500 }))!;
      const popup = (await panel.boundingBox())!;
      assert.equal(await button.evaluate(el => el.ariaExpanded), 'true');
      assert.equal(await page.$('.meo-column-arrow'), null);
      const expectedY = popup.y < y ? y - popup.height - 9 : y + 9;
      assert.ok(Math.abs(popup.y - expectedY) < 1.1, 'Column menu always keeps the vertical gap from the capsule');
      const expectedX = rect.x + rect.width + 5 + popup.width <= page.viewport()!.width - 8
        ? rect.x + rect.width + 5 : rect.x - popup.width - 5;
      assert.ok(Math.abs(popup.x - expectedX) < 1, JSON.stringify({ rect, popup, expectedX }));
    };
    const openColumn = async (target: string | ElementHandle<Element>, checkMiss = false) => {
      const handle = typeof target === 'string' ? (await page.$(target))! : target;
      await handle.hover();
      if (checkMiss) {
        await new Promise(resolve => setTimeout(resolve, 350));
        assert.equal(await page.$(menu), null);
        assert.ok(await page.evaluate(() => !document.querySelector('.meo-column-marker')
          || !!document.querySelector('.meo-md-html-table-shell.is-interacting')), 'The divider does not trigger a menu');
        assert.notEqual(await handle.evaluate(el => getComputedStyle(el, '::after').content), 'none');
      }
      const box = await handle.evaluate(el => el.closest('th')!.getBoundingClientRect().toJSON());
      const x = box.x + box.width / 2;
      await page.mouse.move(x, box.y + box.height / 2);
      if (checkMiss) await new Promise(resolve => setTimeout(resolve, 320));
      await clickMarker(x, box.y);
      assert.equal(await handle.evaluate(el => getComputedStyle(el, '::after').content), 'none');
      if (checkMiss) {
        await page.click(marker);
        assert.equal(await page.$(menu), null, 'Second click dismisses the menu');
        await page.mouse.move(x, box.y + box.height / 2);
        await clickMarker(x, box.y);
      }
    };
    await openColumn(grip, true);
    await checkRetention();
    await checkMenuLanguage();
    assert.equal(await page.$eval(menu, el => el.getAttribute('aria-label')), '编号');
    assert.equal(await page.$eval(menu + ' button', el => getComputedStyle(el).textAlign), 'left');
    assert.deepEqual(await page.$$eval(menu + ' .meo-column-actions > button:not([data-table-action])', items => items.map(el => el.textContent)),
      ['Prioritize this column', 'Prioritize matching columns 2 total', 'Reset table column widths']);
    const priorityIcons = await page.$$eval(menu + ' [data-width-action]:not([data-width-action=reset]) > svg', icons => icons.map(icon => icon.innerHTML));
    assert.equal(priorityIcons.length, 2);
    assert.notEqual(priorityIcons[0], priorityIcons[1], 'Matching columns have a distinct expansion arrow');
    assert.equal(await page.$eval(menu + ' .meo-column-count', count => {
      const row = count.parentElement!;
      return count.textContent === '2 total' && row.nextElementSibling?.matches('[data-width-action=reset]')
        && row.previousElementSibling?.matches('[data-width-action=priority]')
        && getComputedStyle(count).color !== getComputedStyle(row).color;
    }), true, 'Width operations stay together with a subdued count');
    await page.hover(menu + ' [data-width-action=priority]');
    await page.hover(branch);
    await page.waitForSelector('[data-menu-edge=table]', { visible: true, timeout: 1500 });
    assert.deepEqual(await page.$$eval('[data-menu-edge=table] [data-width-action]', items => items.map(el => el.textContent)),
      ['Adjust table column widths…'], 'The column submenu must not duplicate the reset action');
    await checkIcons(page, '[data-menu-edge=table]');
    await page.screenshot({ path: path.resolve('tmp/table-column-menu-' + theme + '.png') });
    await page.hover(marker);
    const activePoint = await page.$eval(marker, el => {
      const box = el.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.down();
    await page.mouse.move(activePoint.x + 35, activePoint.y, { steps: 5 });
    await page.mouse.up();
    await page.mouse.move(activePoint.x, activePoint.y);
    assert.deepEqual(await firstWidths(), grown, 'Dragging the capsule does not resize Live columns');
    assert.deepEqual(await saved(), beforeCancel, 'Hovering does not modify the table');
    // The anchored menu can cover the divider's midpoint. Double-click its exposed top.
    const offset = { x: 3, y: 3 };
    assert.ok(await page.$eval(grip, (handle, offset) => {
      const r = handle.getBoundingClientRect();
      return document.elementFromPoint(r.left + offset.x, r.top + offset.y) === handle;
    }, offset), 'The exposed part of the divider remains clickable outside the menu');
    await page.click(grip, { count: 2, offset });
    await settle(page);
    assert.equal(await page.$(menu), null, 'Outside click closes the column menu');
    assert.equal(await page.$(tooltip), null);
    assert.deepEqual((await saved()).at(-1).state.layouts, [], 'Double-click resets every column of this table');
    assert.ok((await firstWidths()).every((width, index) => Math.abs(width - before[index]) < 2), 'Natural widths restored');
    const countAfterReset = (await saved()).length;
    await page.click(grip, { count: 2 });
    assert.equal((await saved()).length, countAfterReset, 'Automatic refresh does not persist widths');
    assert.equal(await page.$eval(grip, el => el.getBoundingClientRect().width), 6);
    await page.click('[data-action="outline"]');
    await page.click('.outline-item[data-tooltip="Single long link"]');
    await page.click('[data-action="outline"]');
    await settle(page);
    await page.mouse.move(400, 300);
    await page.mouse.wheel({ deltaY: 450 });
    const stickyGrip = '.meo-md-html-table-sticky-chrome.is-visible th:last-child [data-table-resize-column]';
    await page.waitForSelector(stickyGrip, { visible: true, timeout: 2000 });
    await settle(page);
    await page.hover('.meo-md-html-table-sticky-chrome.is-visible th:last-child');
    await checkStickyColumnApproach(page);
    await openColumn(stickyGrip, true);
    assert.ok(await page.$eval(menu, panel => {
      const th = document.querySelector('.meo-md-html-table-sticky-chrome.is-visible th:last-child')!.getBoundingClientRect();
      const popup = panel.getBoundingClientRect();
      const button = document.querySelector('.meo-edge-column')!.getBoundingClientRect();
      return th.width > 300 && Math.abs(popup.top - button.bottom - 4) < 1
        && Math.abs(popup.left - button.right - 5) < 1;
    }), 'Wide sticky headers do not push the column menu down or away from the handle');
    assert.ok(await page.$eval(stickyGrip, handle => {
      const row = handle.closest('th')!.getBoundingClientRect();
      const chrome = handle.closest('.meo-md-html-table-sticky-chrome')!.getBoundingClientRect();
      return Math.abs(row.top - chrome.top) <= 1 && Math.abs(row.bottom - chrome.bottom) <= 1;
    }), 'Sticky header is flush with the viewport');
    await page.screenshot({ path: path.resolve('tmp/table-column-sticky-' + theme + '.png') });
    await checkMenuLanguage();
    assert.equal(await page.$eval(menu, el => el.getAttribute('aria-label')), '详细说明');
    assert.equal(await page.$$eval(menu + ' .meo-column-actions > button:not([data-table-action])', items => items.length), 2, 'Unique headers show priority and reset only');
    const firstAction = menu + ' [data-width-action=priority]';
    await page.hover(firstAction);
    const fill = () => page.$eval(firstAction, el => getComputedStyle(el).backgroundColor);
    const hovered = await fill();
    await page.mouse.down();
    await settle(page);
    assert.notEqual(await fill(), hovered, 'A held column action has a distinct pressed state');
    assert.equal((await saved()).length, countAfterReset, 'The action waits for release');
    await page.mouse.up();
    await settle(page);
    assert.deepEqual((await saved()).at(-1).state.layouts.map((entry: any) => entry.columns), [['auto', 'expand']]);
    await openColumn(stickyGrip);
    assert.ok(await page.$(marker + '.is-priority[aria-expanded=true]'), 'Floating header reflects the source priority');
    assert.equal(await page.$eval(menu + ' [data-width-action=priority] .meo-column-status', el => el.textContent), 'Prioritized');
    await page.click(menu + ' [data-width-action=reset]');
    await settle(page);
    assert.deepEqual((await saved()).at(-1).state.layouts, [], 'Reset via floating header affects its source table');
    await page.click('[data-action="outline"]');
    await page.click('.outline-item[data-tooltip="Description at right"]');
    await page.click('[data-action="outline"]');
    await settle(page);
    await openColumn(grip);
    assert.equal(await page.$$eval(menu + ' .meo-column-actions > button:not([data-table-action])', items => items.length), 3);
    await page.click(menu + ' [data-width-action=matching]');
    await settle(page);
    const inlineBatch = (await saved()).at(-1).state.layouts;
    assert.equal(inlineBatch.length, 2);
    assert.ok(inlineBatch.every((entry: any) => entry.columns[0] === 'expand'));
    await page.click('button[data-mode="preview"]');
    await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
      ?.querySelectorAll('table[data-meo-column-layout*="expand"]').length === 2);
    await settle(page);
    const frame = await (await page.$('.preview-frame'))!.contentFrame();
    const divider = async () => {
      const target = await frame!.waitForSelector('.meo-table-scroll > table thead th');
      const bounds = (await target!.boundingBox())!;
      // Resetting priority can wrap the header before the next visit.
      const center = await target!.evaluate(cell => {
        const style = getComputedStyle(cell);
        return parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2;
      });
      return { x: bounds.x + bounds.width - 1, y: bounds.y + center };
    };
    const previewMenu = async () => {
      await frame!.$eval('.meo-table-scroll > table thead th', el => el.scrollIntoView({ block: 'center' }));
      await settle(page);
      const box = (await (await frame!.$('.meo-table-scroll > table thead th'))!.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await clickMarker(box.x + box.width / 2, box.y);
    };
    await frame!.$eval('.meo-table-scroll > table thead th', el => el.scrollIntoView({ block: 'center' }));
    await settle(page);
    const approach = (await (await frame!.$('.meo-table-scroll > table thead th'))!.boundingBox())!;
    await page.mouse.move(approach.x + approach.width / 2, approach.y - 16);
    await settle(page);
    assert.ok(await page.$(marker), 'Preview also reveals a column handle from above');
    assert.ok(await page.$(marker + '.is-priority'), 'Preview shows priority before opening the menu');
    await page.mouse.move(approach.x + approach.width / 2, approach.y - 12);
    await clickMarker(approach.x + approach.width / 2, approach.y);
    assert.ok(await frame!.$eval('.meo-table-scroll > table tbody td:first-child', cell => getComputedStyle(cell).boxShadow !== 'none'));
    const inlineTint = () => frame!.$eval('.meo-table-scroll > table tbody td:first-child code',
      code => getComputedStyle(code).backgroundImage.includes('linear-gradient'));
    assert.equal(await inlineTint(), true, 'Preview tints the code surface inside the active column');
    for (const index of [2, 1]) {
      const next = (await frame!.$('.meo-table-scroll > table thead th:nth-child(' + index + ')'))!;
      const bounds = (await next.boundingBox())!;
      const before = await page.$eval(menu, el => el.ariaLabel);
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y - 16);
      await settle(page);
      assert.equal(await page.$eval(menu, el => el.ariaLabel), before);
      assert.ok(await page.$(marker + '[aria-expanded=true]'));
      await page.click(marker + '[aria-expanded=false]');
      assert.equal(await inlineTint(), index === 1, 'The tint follows the menu without changing other columns');
      assert.ok(await next.evaluate(cell => cell.matches('[data-meo-menu-scope]')
        && cell.parentElement!.querySelectorAll('[data-meo-menu-scope]').length === 1));
      assert.equal(await page.$$eval(menu, nodes => nodes.length), 1);
      assert.equal(await page.$eval(menu, el => el.ariaLabel), await next.evaluate(el => (el as HTMLElement).innerText.trim()));
    }
    await checkMenuLanguage();
    assert.equal(await page.$eval(menu + ' button', item => item.textContent), 'Remove priority Prioritized');
    assert.equal(await page.$eval(menu + ' [data-width-action=matching]', el => el.textContent),
      'Remove priority from matching columns 2 total', 'Matching action shows only the count');
    assert.ok(await page.$eval(menu, panel => {
      const status = panel.querySelector('.meo-column-status')!;
      const count = panel.querySelector('.meo-column-count')!;
      return Math.abs(status.getBoundingClientRect().right - count.getBoundingClientRect().right) < 1
        && getComputedStyle(status).color === getComputedStyle(count).color;
    }), 'Priority and matching count share the right edge and text color');
    await page.click(menu + ' [data-width-action=matching]');
    await settle(page);
    assert.deepEqual((await saved()).at(-1).state.layouts, [], 'Preview can undo the matching priorities set in Live');
    const tall = (await frame!.$('.meo-table-scroll > table:has(tbody tr:nth-child(18)) thead th'))!;
    const viewport = (await (await page.$('.preview-frame'))!.boundingBox())!;
    await tall.evaluate(cell => { (cell as HTMLElement).style.height = '150px'; });
    await settle(page);
    for (const bottom of [viewport.height + 95, viewport.height - 30, 50, -30]) {
      await page.keyboard.press('Escape');
      await page.waitForSelector(menu, { hidden: true, timeout: 2000 });
      await page.mouse.move(viewport.x + viewport.width / 2, viewport.y + viewport.height / 2);
      // Preview disallows frame scripts. Listen from the editor, like the production bindings.
      const beforeScroll = await page.evaluate(() => {
        const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
        const scope = window as Window & { previewWheel?: number };
        delete scope.previewWheel;
        doc.addEventListener('wheel', e => {
          if (e.isTrusted) scope.previewWheel = e.deltaY;
        }, { once: true, passive: true, capture: true });
        return doc.scrollingElement!.scrollTop;
      });
      const deltaY = Math.round(await tall.evaluate(cell => cell.getBoundingClientRect().bottom) - bottom);
      await settle(page);
      await page.mouse.wheel({ deltaY });
      await page.waitForFunction((start, delta) => {
        const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
        return (window as Window & { previewWheel?: number }).previewWheel === delta
          && Math.abs(doc.scrollingElement!.scrollTop - start - delta) < 2;
      }, { timeout: 3000 }, beforeScroll, deltaY);
      await settle(page);
      const box = (await tall.boundingBox())!;
      assert.ok(Math.abs(box.y + box.height - viewport.y - bottom) < 2, 'Scrolled the tall preview header into position');
      const x = box.x + box.width / 2;
      const y = Math.max(viewport.y + 6, box.y);
      await page.mouse.move(x, Math.max(viewport.y + 15, Math.min(viewport.y + viewport.height - 3, box.y + box.height - 10)));
      if (bottom < 0) {
        assert.equal(await page.$(marker), null, 'A fully scrolled-out Preview header has no floating trigger');
        continue;
      }
      if (bottom === 50) {
        await checkStickyColumnApproach(page, marker);
        await page.mouse.move(x, viewport.y + 15);
      }
      await clickMarker(x, y);
      const above = bottom > viewport.height;
      assert.equal(await page.$eval(menu, el => el.classList.contains('is-above')), above);
      if (above || bottom === 50) await checkRetention();
      assert.ok(await page.$eval(menu + ' button', button => {
        const rect = button.getBoundingClientRect();
        return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === button;
      }), 'The menu stays visible above the preview');
      if (bottom === 50) await page.screenshot({ path: path.resolve('tmp/table-column-clipped-' + theme + '.png'),
        captureBeyondViewport: false, clip: { x: Math.max(0, box.x + box.width - 350), y: viewport.y - 5, width: 540, height: 300 } });
      if (above) await page.screenshot({ path: path.resolve('tmp/table-column-above-' + theme + '.png'),
        captureBeyondViewport: false, clip: { x: Math.max(0, x - 350), y: box.y - 205, width: 540, height: 370 } });
    }
    await page.mouse.move(0, 0);
    await page.waitForSelector(menu, { hidden: true, timeout: 2000 });
    await tall.evaluate(cell => (cell as HTMLElement).style.removeProperty('height'));
    await previewMenu();
    await page.click(menu + ' [data-width-action=manage]');
    const checkLocatedTable = async () => {
      const state = await page.$eval('.meo-layout-list section[aria-current]', section => {
        const effect = getComputedStyle(section, '::before');
        const highlight = (element: Element) => element.getAnimations({ subtree: true }).find(animation =>
          animation.effect instanceof KeyframeEffect && animation.effect.pseudoElement === '::before'
          && animation.effect.getKeyframes().some(frame => 'opacity' in frame));
        const animation = highlight(section)!;
        const { delay, duration, iterations } = animation.effect!.getTiming();
        // Sample the actual background between pulses, independent of frame rate.
        const start = animation.currentTime;
        const opacity = [0, 0.35, 0.95, 1.35, 1.95].map(phase => {
          animation.currentTime = delay + Number(duration) * phase;
          return Number(effect.opacity);
        });
        animation.currentTime = start;
        return {
          delay, iterations, opacity,
          onTable: !!highlight(section.querySelector('table')!),
          other: [...section.parentElement!.querySelectorAll('section:not([aria-current])')].some(highlight),
          full: Math.abs(parseFloat(effect.width) - section.parentElement!.clientWidth) < 1
            && parseFloat(effect.top) < 0 && parseFloat(effect.bottom) < 0
            && parseFloat(effect.height) > section.getBoundingClientRect().height,
          background: effect.backgroundColor
        };
      });
      assert.ok(!state.onTable && !state.other && state.full, 'Highlight the whole entry behind the caption, table and remaining rows');
      assert.match(state.background, /^rgba\(128, 128, 128, /);
      assert.equal(state.iterations, 2);
      assert.ok(state.delay > 0, 'Show the destination before the first pulse');
      assert.deepEqual(state.opacity, [0, 1, 0, 1, 0]);
    };
    await page.waitForSelector('.meo-table-layout section[aria-current][data-line="5"]');
    await checkLocatedTable();
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.meo-table-layout', { hidden: true });
    const edge = await divider();
    await page.mouse.move(edge.x - 10, edge.y);
    const previewColumn = (await page.waitForSelector(marker, { visible: true, timeout: 1500 }))!;
    await page.mouse.move(edge.x, edge.y);
    await frame!.waitForSelector('.meo-table-divider-guide', { visible: true, timeout: 1500 });
    for (const offset of [-3, 5]) {
      await page.mouse.move(edge.x + offset, edge.y);
      assert.ok(await frame!.$('.meo-table-divider-guide'), 'Preview keeps the guide across both sides of the same divider');
      assert.ok(await previewColumn.evaluate(button => button.isConnected), 'Preview keeps the originating column on the guide');
    }
    await page.mouse.move(edge.x + 8, edge.y);
    assert.equal(await frame!.$('.meo-table-divider-guide'), null, 'Preview clears the guide beyond the holding range');
    assert.ok(!await previewColumn.evaluate(button => button.isConnected), 'Preview switches columns beyond the guide');
    assert.ok(await page.$(marker));
    await page.mouse.move(edge.x - 4, edge.y);
    assert.equal(await frame!.$('.meo-table-divider-guide'), null, 'Text next to the divider remains outside the hit zone');
    await page.mouse.down();
    await page.mouse.move(edge.x, edge.y);
    assert.equal(await frame!.$('.meo-table-divider-guide'), null, 'Selecting across the divider does not activate its controls');
    await page.mouse.move(edge.x + 10, edge.y);
    await page.mouse.up();
    await page.mouse.click(edge.x - 10, edge.y);
    await page.mouse.move(edge.x, edge.y);
    await checkResetHint(frame!, '.meo-table-scroll > table thead th');
    const dragGeometry = () => frame!.$eval('.meo-table-scroll > table', element => {
      const table = element as HTMLTableElement;
      const wrapper = table.parentElement!;
      const bounds = table.getBoundingClientRect();
      const first = table.rows[0].cells[0];
      const style = getComputedStyle(first);
      const minimum = [style.fontSize, style.paddingLeft, style.paddingRight, style.borderLeftWidth,
        style.borderRightWidth].reduce((sum, value) => sum + parseFloat(value), 0);
      return {
        shrinkRoom: Math.max(0, first.getBoundingClientRect().width - minimum),
        width: bounds.width, overhang: bounds.right - wrapper.getBoundingClientRect().right,
        overflow: wrapper.scrollWidth - wrapper.clientWidth,
        edges: Array.from(table.rows[0].cells, cell => cell.getBoundingClientRect().right)
      };
    });
    const original = await dragGeometry();
    assert.equal(await page.$(marker), null, 'Preview divider hover only shows the resize guide');
    assert.equal(await page.$(menu), null, 'Waiting over a Preview divider does not open a menu');
    await previewMenu();
    await page.hover(marker);
    await page.mouse.down();
    await page.mouse.move(edge.x + 32, edge.y, { steps: 5 });
    await page.mouse.up();
    assert.deepEqual(await dragGeometry(), original, 'Dragging the capsule cannot resize Preview columns');
    // The popup can cover the middle of a narrow header. Grab the exposed top of its divider.
    const exposed = (await (await frame!.$('.meo-table-scroll > table thead th'))!.boundingBox())!;
    await page.mouse.move(edge.x, exposed.y + 3);
    await page.mouse.down();
    assert.equal(await page.$(menu), null, 'Pressing the divider dismisses the menu immediately');
    // At full width growth comes from all columns to the right. Shrinking
    // leaves those columns unchanged and moves the table edge with the pointer.
    for (const delta of [12, -8, 16]) {
      await page.mouse.move(edge.x + delta, edge.y, { steps: 18 });
      const current = await dragGeometry();
      const details = JSON.stringify({ original, current, delta });
      assert.ok(current.overhang <= 0.1 && current.overflow === 0, 'Drag crossed the preview boundary: ' + details);
      const expectedDelta = Math.max(delta, -original.shrinkRoom);
      assert.ok(Math.abs(current.width - original.width - Math.min(expectedDelta, 0)) < 0.5, 'Incorrect table width: ' + details);
      const rightWidth = original.edges[2] - original.edges[0];
      assert.ok(current.edges.every((right, i) => {
        const shift = delta < 0 ? expectedDelta : delta * (original.edges[2] - original.edges[i]) / rightWidth;
        return Math.abs(right - original.edges[i] - shift) < 0.5;
      }), 'Divider drifted during drag: ' + details);
    }
    const beforeRelease = await dragGeometry();
    await page.mouse.up();
    await settle(page);
    const afterRelease = await dragGeometry();
    assert.ok(afterRelease.edges.every((right, i) => Math.abs(right - beforeRelease.edges[i]) < 0.5),
      'Committing the drag should not move the column edges');
    const firstPreviewDrag = await divider();
    assert.equal(await frame!.$eval('.meo-table-scroll > table thead th', th => getComputedStyle(th).cursor),
      'col-resize', 'Preview keeps the resize cursor at the released divider');
    await continueDrag(edge.x + 16, edge.y);
    assert.ok(Math.abs(firstPreviewDrag.x - (await divider()).x - 12) < 2, 'Preview accepts a second drag in place');
    await page.mouse.down();
    await page.mouse.move(edge.x - 100, edge.y, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    assert.ok((await divider()).x - (edge.x - 100) > 6, 'The pointer passed the minimum-width stop');
    assert.equal(await frame!.$('th[style*="col-resize"]'), null, 'Releasing outside the hit area clears the resize cursor');
    const stopped = await divider();
    await page.mouse.move(stopped.x, stopped.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + 8, edge.y, { steps: 6 });
    await page.mouse.up();
    await settle(page);
    const previewDrag = (await saved()).at(-1).state.layouts;
    assert.equal(previewDrag.length, 1, 'Preview commits a manual layout');
    const previewShares = previewDrag[0].columns.map((c: { share: number }) => c.share);
    assert.ok(previewShares[0] > 0 && previewShares[1] > 0);
    await page.click('button[data-mode="live"]');
    await settle(page);
    const live = await firstWidths();
    assert.ok(live.every((width, i) => Math.abs(width * 100 / live.reduce((a, b) => a + b) - previewShares[i]) < 0.3),
      'Preview and Live must share the same proportions: ' + JSON.stringify({ live, previewShares }));
    await page.click('button[data-mode="preview"]');
    await settle(page);
    const openManager = async () => {
      await page.hover('.preview-export-trigger');
      await page.click('.preview-manage-widths');
      await page.waitForSelector('.meo-table-layout[open]');
      // The panel projects the measured widths on the next animation frame.
      await settle(page);
    };
    await openManager();
    assert.equal(await page.$eval('#meo-layout-heading', title => title.textContent), 'Adjust table column widths');
    const [arrowFill, dotsFill] = await page.$$eval('.meo-layout-priority-hint svg',
      icons => icons.map(icon => getComputedStyle(icon).backgroundColor));
    assert.notEqual(arrowFill, 'rgba(0, 0, 0, 0)', 'The priority arrow keeps its filled circle');
    assert.equal(dotsFill, 'rgba(0, 0, 0, 0)', 'The three dots must not paint a circle over the outlined marker');
    const firstHeader = '.meo-layout-list section:first-child th:first-child button';
    assert.equal(await page.$$eval('.meo-layout-list section', items => items.length), 8);
    assert.equal(await page.$$eval('.meo-layout-caption .meo-layout-locate:enabled', items => items.length), 8);
    assert.equal(await page.$('.meo-layout-list section[aria-current]'), null, 'Export entry starts at the document level');
    assert.equal(await page.$$eval('.meo-layout-section', headings =>
      headings.filter(heading => heading.textContent === 'Compact sample').length), 1, 'Do not repeat a shared chapter title');
    // The preceding preview drag can already have compressed the second column
    // to its minimum. Borrow space from the long description in column three.
    const sampleHeader = '.meo-layout-list section:first-child th:nth-child(2) button';
    const sample = (await (await page.$(sampleHeader))!.boundingBox())!;
    const x = sample.x + sample.width - 1, y = sample.y + sample.height / 2;
    await page.mouse.move(x, y);
    await checkResetHint(page, '.meo-layout-list section:first-child th:nth-child(2)', 'dialog.meo-table-layout > ');
    await page.mouse.down();
    assert.equal(await page.$(tooltip), null, 'Pressing the divider dismisses the hint');
    await page.mouse.move(x + 20, y, { steps: 4 });
    await page.mouse.up();
    const firstSampleDrag = (await (await page.$(sampleHeader))!.boundingBox())!;
    assert.ok(firstSampleDrag.width > sample.width + 10, JSON.stringify({ sample, firstSampleDrag, previewShares }));
    assert.equal(await page.$eval(sampleHeader, button => getComputedStyle(button).cursor), 'col-resize');
    await continueDrag(x + 20, y);
    const resized = (await (await page.$(sampleHeader))!.boundingBox())!;
    assert.ok(Math.abs(firstSampleDrag.width - resized.width - 12) < 2, 'The manager accepts a second drag in place');
    assert.equal(await page.$('.meo-layout-actions'), null, 'A divider drag does not open the header menu');
    await page.mouse.click(resized.x + resized.width - 1, y, { count: 2 });
    assert.equal(await page.$eval('.meo-layout-list section:first-child .meo-layout-caption button:last-child', button => (button as HTMLButtonElement).disabled), true);
    await page.click(firstHeader);
    assert.equal(await page.$('.is-priority'), null, 'Inspecting a header does not toggle it');
    assert.equal(await page.$$eval('.meo-layout-actions button', items => items.length), 2);
    assert.equal(await page.$('.meo-layout-actions .meo-column-status'), null);
    assert.deepEqual(await page.$$eval('.meo-layout-actions [data-width-action] > svg', icons => icons.map(icon => icon.innerHTML)), priorityIcons);
    await page.click('.meo-layout-actions [data-width-action=priority]');
    await page.click(firstHeader);
    assert.equal(await page.$eval('.meo-layout-actions [data-width-action=priority] .meo-column-status', el => el.textContent),
      'Prioritized', 'Use pending panel changes');
    assert.equal(await page.$('.meo-layout-actions [data-width-action=matching] .meo-column-status'), null);
    assert.equal(await page.$$eval('.meo-layout-actions [data-width-action] > svg', items => items.length), 2);
    await page.click('.meo-layout-actions [data-width-action=priority]');
    await page.click(firstHeader);
    await page.click('.meo-layout-actions button:last-child');
    assert.equal(await page.$$eval('.is-priority', items => items.length), 2);
    await page.screenshot({ path: path.resolve('tmp/table-layout-panel-' + theme + '.png') });
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.meo-table-layout', { hidden: true });
    const previewFocused = () => page.evaluate(() => document.activeElement === document.querySelector('.preview-frame')
      && document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.hasFocus());
    assert.ok(await previewFocused(), 'Cancelling restores focus inside Preview');
    assert.deepEqual((await saved()).at(-1).state.layouts, previewDrag, 'Cancelling leaves manual settings unchanged');
    await openManager();
    await page.click(firstHeader);
    await page.click('.meo-layout-actions button:last-child');
    await page.click('.meo-layout-apply');
    await settle(page);
    assert.ok(await previewFocused(), 'Applying restores Preview focus');
    const batch = (await saved()).at(-1).state.layouts;
    assert.equal(batch.length, 2);
    assert.ok(batch.every((layout: any) => layout.columns[0] === 'expand'));
    const adjusted = await divider();
    const currentFrame = await (await page.$('.preview-frame'))!.contentFrame();
    const bodyCell = '.meo-table-scroll > table tbody td';
    const bodyRect = (await (await currentFrame!.$(bodyCell))!.boundingBox())!;
    await page.mouse.move(bodyRect.x + bodyRect.width - 1, bodyRect.y + bodyRect.height / 2);
    await currentFrame!.waitForSelector('.meo-table-divider-guide', { visible: true, timeout: 1500 });
    await checkResetHint(currentFrame!, bodyCell);
    assert.ok(await currentFrame!.$('.meo-table-divider-guide'));
    assert.equal(await page.$(menu), null);
    await page.mouse.click(adjusted.x, adjusted.y, { count: 2 });
    await settle(page);
    assert.deepEqual((await saved()).at(-1).state.layouts, batch.filter((entry: any) => entry.line !== 5),
      'Double-click in preview resets one entire table, preserving the other match');
    const retained = (await saved()).at(-1).state.layouts;
    await choosePreset('github-readme');
    const github = await (await page.$('.preview-frame'))!.contentFrame();
    assert.equal(await github!.$('table[data-meo-column-layout], colgroup[data-meo-preview-columns]'), null);
    const compact = await github!.waitForSelector('.meo-table-scroll > table:has(th:nth-child(12))');
    await compact!.evaluate(table => table.scrollIntoView({ block: 'center' }));
    await settle(page);
    const natural = await compact!.evaluate(t => t.getBoundingClientRect().width);
    assert.ok(await compact!.evaluate(t => t.getBoundingClientRect().width < t.parentElement!.clientWidth - 50));
    const cell = await compact!.$('th:nth-child(6)');
    const box = (await cell!.boundingBox())!;
    const pointer = { x: box.x + box.width - 1, y: box.y + box.height / 2 };
    await page.mouse.move(pointer.x, pointer.y);
    assert.equal(await github!.$('.meo-table-divider-guide'), null, 'Native GitHub dividers have no inline controls');
    await page.mouse.down();
    await page.mouse.move(pointer.x + 8, pointer.y, { steps: 5 });
    await page.mouse.up();
    await page.mouse.click(pointer.x, pointer.y, { count: 2 });
    await settle(page);
    assert.notEqual(await cell!.evaluate(el => getComputedStyle(el).cursor), 'col-resize');
    assert.deepEqual(await cell!.boundingBox(), box, 'GitHub keeps the native divider position');
    assert.equal(await compact!.evaluate(t => t.getBoundingClientRect().width), natural);
    assert.deepEqual((await saved()).at(-1).state.layouts, retained);
    await page.hover('.preview-export-trigger');
    await page.hover('.preview-manage-widths');
    await page.waitForFunction(() => document.querySelector('.meo-tooltip.is-visible')?.textContent?.includes('Live and Word exports'));
    assert.equal(await page.$eval('.meo-tooltip.is-visible', el => el.textContent),
      'Widths apply only in Live and Word exports.\nThe Markdown stays unchanged.');
    await page.click('.preview-manage-widths');
    assert.match(await page.$eval('dialog.meo-table-layout header p', el => el.textContent!), /GitHub README.*Word export/);
    await page.keyboard.press('Escape');
    for (const format of ['html', 'pdf', 'docx']) {
      const requestId = 'github-' + format;
      await page.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })),
        { type: 'requestExportSnapshot', requestId, format });
      await page.waitForFunction(id => (window as any).__tableMessages.some((m: any) =>
        m.type === 'exportSnapshotResult' && m.requestId === id), {}, requestId);
      const result = await page.evaluate(id => (window as any).__tableMessages.find((m: any) =>
        m.type === 'exportSnapshotResult' && m.requestId === id).result.value, requestId);
      assert.equal(result.preset, 'github-readme');
      assert.equal(result.text, text);
      assert.deepEqual(result.tableLayouts, format === 'docx'
        ? retained.map(({ line, columns }: any) => ({ line, columns })) : undefined);
    }
    await choosePreset('default');
    const restored = await (await page.$('.preview-frame'))!.contentFrame();
    assert.deepEqual(await restored!.$$eval('table[data-meo-column-layout]', tables =>
      tables.map(table => JSON.parse(table.getAttribute('data-meo-column-layout')!))), retained.map((entry: any) => entry.columns));
    await openManager();
    await page.click('.meo-table-layout > footer button:first-child');
    await page.click('#meo-reset-document-widths [data-emphasis="danger"]');
    await page.click('.meo-layout-apply');
    assert.deepEqual((await saved()).at(-1).state.layouts, []);
    await openManager();
    const last = '.meo-layout-list section:last-child';
    await page.$eval(last, section => section.scrollIntoView({ block: 'center' }));
    await page.waitForSelector(last + ' .meo-layout-image img');
    await page.waitForSelector(last + ' .is-clipped');
    await settle(page);
    const shortHeader = last + ' th:first-child .meo-layout-header';
    const labelHeights = await page.$$eval(last + ' .meo-layout-label', nodes => nodes.map(node => node.clientHeight));
    assert.ok(labelHeights[0] < labelHeights[1], 'The sample must mix single- and two-line headers');
    const headerBox = (await (await page.$(last + ' th'))!.boundingBox())!;
    const centerX = headerBox.x + headerBox.width / 2;
    await page.mouse.move(centerX, headerBox.y + 3);
    assert.ok(await page.$eval(shortHeader, button => button.matches(':hover')), 'Hover reaches the top of a short header');
    await page.mouse.click(centerX, headerBox.y + headerBox.height - 3);
    assert.equal(await page.$eval(shortHeader, button => button.getAttribute('aria-expanded')), 'true');
    await page.click('.meo-layout-actions button:first-child');
    await page.click(last + ' th:last-child .meo-layout-header');
    await page.click('.meo-layout-actions button:first-child');
    const highlights = await page.$$eval(last + ' .meo-layout-header.is-priority', buttons => buttons.map(button => {
      const th = button.parentElement!;
      return button.clientHeight === th.clientHeight && getComputedStyle(button).boxShadow !== 'none';
    }));
    assert.deepEqual(highlights, [true, true], 'Both priority highlights must fill their header cells');
    await page.click(last + ' .meo-layout-caption button:last-child');
    assert.equal(await page.$eval(last + ' .meo-layout-image', image => image.textContent), '', 'Loaded thumbnails replace the fallback text');
    const styles = await page.$eval(last, section => {
      const code = getComputedStyle(section.querySelector('code')!);
      return {
        foreground: code.color, ink: code.webkitTextFillColor, background: code.backgroundColor,
        border: getComputedStyle(section.querySelector('th')!).borderBottomColor,
        link: getComputedStyle(section.querySelector('.meo-layout-link')!).color,
        handle: getComputedStyle(section.querySelector('.meo-layout-edge')!, '::before').content,
        outline: getComputedStyle(section.querySelector('.meo-layout-grid')!, '::after').content
      };
    });
    assert.equal(styles.handle, 'none');
    assert.equal(styles.outline, 'none');
    assert.notEqual(styles.foreground, 'rgb(226, 183, 89)');
    const excerpt = await page.$eval(last, section => ({
      more: section.querySelector('.meo-layout-sample + .meo-layout-remaining')?.textContent,
      previewRows: section.querySelectorAll('tbody tr').length,
      bold: section.querySelector('td strong')?.textContent,
      breaks: section.querySelectorAll('td br').length,
      link: section.querySelector('.meo-layout-link')?.textContent,
      code: section.querySelector('td code')?.textContent,
      activeLinks: section.querySelectorAll('a').length,
      height: section.querySelector('.is-clipped')!.clientHeight
    }));
    assert.deepEqual(excerpt, { more: '1 row not shown', previewRows: 2, bold: 'One', breaks: 3,
      link: 'Docs', code: 'a|b', activeLinks: 0, height: 40 });
    assert.equal(await page.$('.meo-layout-list tfoot, .meo-layout-list tbody button, .meo-layout-list table [colspan]'), null);
    assert.equal(await page.$('.meo-layout-list section:first-child .meo-layout-remaining'), null);
    assert.equal(await page.$eval('.meo-layout-list section:nth-child(6) .meo-layout-sample + .meo-layout-remaining', el => el.textContent), '28 rows not shown');
    const gripSelector = last + ' .meo-layout-edge';
    const bounds = () => page.$eval(last + ' table', table => table.getBoundingClientRect().width);
    const initialWidth = await bounds();
    assert.ok(await page.$eval(last + ' th:last-child', th => th.getBoundingClientRect().width > 135),
      'The hidden third row must contribute to the Notes column');
    assert.equal(await page.$eval(last, el => el.textContent!.includes('Final verification result')), false);
    const firstTrack = () => page.$eval(last + ' th', cell => cell.getBoundingClientRect().width);
    const firstTrackWidth = await firstTrack();
    assert.ok(initialWidth < 400, 'A compact sample does not stretch across the dialog');
    const outerGrip = (await (await page.$(gripSelector))!.boundingBox())!;
    const hoverOuter = async (offset: number) => {
      const x = outerGrip.x + outerGrip.width / 2 + offset, y = outerGrip.y + 8;
      await page.mouse.move(x, y);
      return page.evaluate((x, y) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, x, y);
    };
    assert.equal(await hoverOuter(0), 'col-resize');
    await new Promise(resolve => setTimeout(resolve, 120));
    assert.equal(await hoverOuter(4), 'col-resize', 'The outer guide stays active into the blank margin');
    assert.notEqual(await hoverOuter(7), 'col-resize');
    assert.notEqual(await hoverOuter(4), 'col-resize');
    const dragEdge = async (delta: number) => {
      const grip = (await (await page.$(gripSelector))!.boundingBox())!;
      await page.mouse.move(grip.x + grip.width / 2, grip.y + 8);
      await page.mouse.down();
      await page.mouse.move(grip.x + grip.width / 2 + delta, grip.y + 8, { steps: 5 });
      await settle(page);
    };
    await dragEdge(86);
    assert.ok(Math.abs(await bounds() - initialWidth - 86) < 1);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await bounds(), initialWidth, 'Escape reverts an outer-edge drag without closing the dialog');
    await dragEdge(120);
    await page.mouse.up();
    assert.ok(Math.abs(await bounds() - initialWidth - 120) < 1);
    assert.ok(Math.abs(await firstTrack() - firstTrackWidth) < 1, 'Right edge changes only the last column while there is room');
    await page.click('.meo-layout-apply');
    await settle(page);
    const outer = (await saved()).at(-1).state.layouts[0];
    assert.ok(outer.columns.every((column: { share: number }) => column.share > 0));
    assert.ok(outer.widthPercent > 30 && outer.widthPercent < 60);
    const span = await restored!.$eval('table[data-meo-table-width]', table =>
      table.getBoundingClientRect().width / table.parentElement!.clientWidth * 100);
    assert.ok(Math.abs(span - outer.widthPercent) < 0.5, JSON.stringify({ span, outer }));
    await openManager();
    await settle(page);
    assert.ok(Math.abs(await bounds() - initialWidth - 120) < 1, 'Saved width survives reopening');
    await page.keyboard.press('Escape');
    await page.click('button[data-mode="live"]');
    await page.click('[data-action="outline"]');
    await page.click('.outline-item[data-tooltip="Compact sample"]');
    await page.click('[data-action="outline"]');
    await settle(page);
    const liveSpan = await page.$$eval(selector, tables => {
      const table = tables.filter(node => node.querySelector('th')?.textContent?.trim() === 'Asset').at(-1)!;
      return table.getBoundingClientRect().width / table.parentElement!.clientWidth * 100;
    });
    assert.ok(Math.abs(liveSpan - outer.widthPercent) < 1, JSON.stringify({ liveSpan, outer }));
    const liveTable = (await page.$$(selector + ':has(.meo-md-inline-code)')).at(-1)!;
    const liveStyles = await liveTable.evaluate(table => {
      const code = getComputedStyle(table.querySelector('.meo-md-inline-code')!);
      return {
        foreground: code.color, ink: code.webkitTextFillColor, background: code.backgroundColor,
        border: getComputedStyle(table.querySelector('th')!).borderBottomColor,
        link: getComputedStyle(table.querySelector('.meo-md-link')!).color
      };
    });
    assert.deepEqual(styles, { ...liveStyles, handle: 'none', outline: 'none' });
    const sampleCell = (await liveTable.$('tbody tr:last-child td:last-child .meo-md-html-table-cell-preview'))!;
    await sampleCell.click();
    await page.waitForSelector('.meo-edge-row', { visible: true, timeout: 1500 });
    await page.keyboard.down('Shift');
    await page.keyboard.press('F10');
    await page.keyboard.up('Shift');
    await page.waitForSelector('[data-menu-edge="row"]', { visible: true, timeout: 1500 });
    assert.equal(await page.$('[data-menu-edge="row"] [data-width-action]'), null);
    await page.keyboard.press('Escape');
    await settle(page);
    await openColumn((await liveTable.$('th [data-table-resize-column]'))!, true);
    await page.click(branch);
    await page.click(menu + ' [data-width-action=manage]');
    await page.waitForSelector(last + '[aria-current="true"]');
    await settle(page);
    await checkLocatedTable();
    await page.waitForFunction(selector => Number(getComputedStyle(document.querySelector(selector)!, '::before').opacity) > 0.9,
      { timeout: 2000 }, last);
    await page.screenshot({ path: path.resolve('tmp/table-layout-locate-' + theme + '.png') });
    await page.waitForFunction(selector => !document.querySelector(selector)!.getAnimations({ subtree: true }).length,
      { timeout: 3000 }, last);
    assert.equal(await page.$eval(last, el => getComputedStyle(el, '::before').opacity), '0',
      'The full-width background disappears after the second pulse');
    const position = await page.$eval(last, section => {
      const list = section.parentElement!;
      const rect = section.getBoundingClientRect();
      return { line: Number((section as HTMLElement).dataset.line), scroll: list.scrollTop,
        visible: rect.top >= list.getBoundingClientRect().top && rect.bottom <= list.getBoundingClientRect().bottom + 1 };
    });
    assert.equal(position.line, text.slice(0, text.lastIndexOf(rich)).split('\n').length);
    assert.ok(position.visible && position.scroll > 0, JSON.stringify(position));
    await page.keyboard.press('Escape');
    await page.waitForSelector('dialog.meo-table-layout', { hidden: true });
    assert.ok(await page.evaluate(() => !!document.activeElement?.closest('.cm-editor')), 'Closing a table menu adjustment restores Live focus');
    const reduced = theme === 'light';
    if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await sampleCell.click();
    await page.click('[data-action="quickActions"]');
    await page.locator('.meo-quick-actions[open] input').fill('Adjust table column widths');
    await page.keyboard.press('Enter');
    await page.waitForSelector(last + '[aria-current="true"]', { timeout: 2500 });
    await checkLocatedTable();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog.meo-table-layout'));
    if (reduced) await page.emulateMediaFeatures([]);
    assert.deepEqual((await saved()).at(-1).state.layouts, [outer], 'Jumping to a specific table never changes widths');
    await page.click('button[data-mode="preview"]');
    await settle(page);
    await openManager();
    await page.$eval(gripSelector, el => el.scrollIntoView({ block: 'center' }));
    await settle(page);
    await dragEdge(850);
    await page.mouse.up();
    await page.click('.meo-layout-apply');
    await settle(page);
    assert.equal((await saved()).at(-1).state.layouts[0].widthPercent, 100);
    await choosePreset('whitey');
    const whitey = (await (await page.$('.preview-frame'))!.contentFrame())!;
    const full = (await whitey.waitForSelector('table[data-meo-table-width="100"]'))!;
    await full.evaluate(t => t.scrollIntoView({ block: 'center' }));
    await settle(page);
    const ratio = () => full.evaluate(t => t.getBoundingClientRect().width / t.parentElement!.clientWidth);
    assert.ok(await ratio() > 0.99, 'A deliberate full width survives a preset switch');
    const split = (await (await full.$('thead th'))!.boundingBox())!;
    await page.mouse.click(split.x + split.width - 2, split.y + split.height / 2, { count: 2 });
    await settle(page);
    assert.deepEqual((await saved()).at(-1).state.layouts, []);
    assert.ok(await ratio() < 0.6, 'Reset returns the short table to natural width');
    assert.ok(await full.evaluate(t => {
      const r = t.getBoundingClientRect(), p = t.parentElement!.getBoundingClientRect();
      return Math.abs(r.left - p.left - (p.right - r.right)) < 1;
    }), 'Whitey centers the reset table');
    await page.click('button[data-mode="live"]');
    await page.click('[data-action="outline"]');
    await page.click('.outline-item[data-tooltip="Many columns"]');
    await page.click('[data-action="outline"]');
    await settle(page);
    await page.setViewport({ width: 720, height: 700 });
    const manyHeaders = selector + ':has(thead th:nth-child(12)) thead th';
    for (const language of ['en', 'zh-CN']) {
      if (language === 'zh-CN') await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: {
        type: 'uiLanguageChanged', uiLanguage: 'zh-CN', uiLanguagePreference: 'zh-CN', automaticUiLanguage: 'en'
      } })));
      await settle(page);
      await page.waitForSelector(manyHeaders, { visible: true, timeout: 2500 });
      for (const side of ['first', 'last']) {
        await openColumn(manyHeaders + ':' + side + '-child [data-table-resize-column]');
        assert.equal(await page.$eval(menu + ' [data-width-action=priority]', el => el.textContent),
          language === 'zh-CN' ? '优先展开此列' : 'Prioritize this column');
        assert.ok(await page.$eval(menu, (panel, side) => {
          const column = document.querySelector('.meo-column-marker[aria-expanded=true]')!.getBoundingClientRect();
          const popup = panel.getBoundingClientRect();
          const row = document.querySelector('.meo-edge-row.is-header-row')!;
          const rect = row.getBoundingClientRect();
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          const gap = side === 'first' ? popup.left - column.right : column.left - popup.right;
          return Math.abs(gap - 5) < 1 && popup.left >= 7 && popup.right <= window.innerWidth - 7 && hit === row;
        }, side), 'Open beside the first and last handles on opposite sides and keep the row handle clickable');
        await checkIcons(page);
        await page.hover(branch);
        await page.waitForSelector('[data-menu-edge=table]', { visible: true, timeout: 1500 });
        assert.ok(await page.$eval('[data-menu-edge=table]', (child, side) => {
          const parent = child.parentElement!.getBoundingClientRect();
          const rect = child.getBoundingClientRect();
          return rect.left >= 7 && rect.right <= innerWidth - 7 && rect.top >= 7 && rect.bottom <= innerHeight - 7
            && Math.abs(side === 'first' ? rect.left - parent.right : rect.right - parent.left) < 1;
        }, side), 'Submenu stays visible and opens against the available side');
        const point = await page.$eval(branch, (el, side) => {
          const r = el.getBoundingClientRect();
          return { x: side === 'first' ? r.right - 12 : r.left + 12, y: r.top + r.height / 2 };
        }, side);
        await page.mouse.move(point.x, point.y, { steps: 8 });
        assert.ok(await page.$(branch + ':hover'), 'The trigger stays highlighted when moving towards either side');
        assert.ok(await page.$('[data-menu-edge=table]'));
        await page.keyboard.press('Escape');
        await page.screenshot({ path: path.resolve('tmp/table-column-' + language + '-' + side + '-' + theme + '.png') });
        await page.keyboard.press('Escape');
        await page.waitForSelector(menu, { hidden: true, timeout: 2000 });
      }
    }
    assert.deepEqual(errors, [], `${theme}: browser errors`);
    await page.close();
  }
  console.log(`Responsive production UI: ${checked} table states across themes, continuous window resizing, outline navigation and Source/Live/Preview passed`);
}

try {
  const build = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'iife' });
  assert.ok(build.success, build.logs.map(String).join('\n'));
  const browser = await launchTestBrowser();
  let primaryError: unknown;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1450, height: 1400 });
    await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><body class="vscode-dark"><div id="app"></div></body>');
    await page.addStyleTag({ path: path.resolve('webview/src/styles.css') });
    await page.addScriptTag({ content: await build.outputs[0].text() });
    await page.evaluate(text => (window as any).mount(text), fixture);
    await page.waitForFunction(selector => document.querySelectorAll(`${selector}[style*="table-layout: fixed"]`).length === 2, {}, selector);
    const geometry = () => page.$$eval(selector, tables => tables.map(node => {
      const table = node as HTMLTableElement;
      return {
        widths: Array.from(table.rows[0].cells).map(cell => cell.getBoundingClientRect().width),
        available: table.parentElement!.clientWidth,
        total: table.getBoundingClientRect().width
      };
    }));
    // A newline immediately after a retained table must not strand its width
    // projection. One body row deliberately rules out automatic prioritization.
    const repeated = '| A | Text | B |\n|---|---|---|\n| ' + 'x'.repeat(55) + ' | ' + 'text '.repeat(50) + ' | ' + 'z'.repeat(56) + ' |';
    const remount = async (value?: string) => {
      await page.evaluate(value => {
        const app = window as any;
        const source = value ?? app.editor.getText();
        app.editor.destroy();
        app.mount(source, value ? undefined : app.savedWidths);
      }, value);
      await settle(page);
    };
    // Content edits keep columns stable until an explicit reset. Fresh widths
    // must match a new mount, including for rows outside the rendered window.
    for (const panel of [false, true]) for (const rows of [3, 520]) {
      const long = '这里有一段较长的操作说明，需要多行显示。'.repeat(7), short = '简要说明'.repeat(4);
      const source = '| 编号 | 说明 | 备注 |\n|---|---|---|\n' + Array.from({ length: rows },
        (_, i) => '| ' + i + ' | ' + long + ' | ' + short + ' |').join('\n');
      await remount(source);
      if (panel) {
        await page.hover(selector + ' thead th:nth-child(2)');
        await page.click('.meo-edge-column');
        await page.click('.meo-edge-menu [data-width-action=priority]');
        await settle(page);
      }
      const initial = (await geometry())[0].widths;
      assert.ok(initial[1] > initial[2] * 2);
      const edited = await page.evaluate(({ long, short }) => {
        const view = (window as any).editor.view;
        const changes = [...(view.state.doc.toString() as string).matchAll(new RegExp(long + '|' + short, 'g'))]
          .map(match => ({ from: match.index!, to: match.index! + match[0].length, insert: match[0] === long ? short : long }));
        view.dispatch({ changes, userEvent: 'input.paste' });
        return view.state.doc.toString() as string;
      }, { long, short });
      // A large paste defers the replacement widget until the input settles.
      await page.waitForSelector(selector + '[style*="table-layout: fixed"]');
      await settle(page);
      assert.deepEqual((await geometry())[0].widths, initial, 'Editing does not continuously reflow the table');
      if (rows === 520) assert.ok(await page.$('table[data-meo-table-windowed]'));
      if (panel) {
        await page.evaluate(() => (window as any).openCurrentTablePanel());
        if (rows === 3) await page.click('dialog button[data-tooltip^="Reset to automatic"]');
        else {
          await page.click('.meo-table-layout > footer button:first-child');
          await page.click('#meo-reset-document-widths [data-emphasis="danger"]');
        }
        await page.click('.meo-layout-apply');
      } else if (rows === 3) {
        await page.hover(selector + ' thead th:nth-child(2)');
        await page.click('.meo-edge-column');
        await page.click('.meo-edge-menu [data-width-action=reset]');
      } else {
        await page.click(selector + ' thead th [data-table-resize-column]', { count: 2 });
      }
      await settle(page);
      const reset = (await geometry())[0].widths;
      assert.ok(reset[2] > reset[1] * 2, JSON.stringify({ rows, initial, reset }));
      assert.equal(await page.evaluate(() => (window as any).editor.getText()), edited);
      assert.equal(await page.evaluate(() => (window as any).layouts.canUndo), panel);
      await remount(edited);
      assert.deepEqual((await geometry())[0].widths, reset, 'Reset and reopen agree');
    }
    const match = async () => {
      await page.hover(selector + ' thead th:nth-child(2)');
      await page.click('.meo-edge-column');
      await page.click('.meo-edge-menu [data-width-action=matching]');
      await settle(page);
    };
    const pair = 'hello\n\n' + repeated + '\n\n' + repeated;
    await remount(pair);
    const original = await geometry();
    for (const insert of ['\n', ' new', '| a | b | c |\n']) {
      await remount(pair);
      await page.$eval(selector, (node, insert) => {
        const end = Number((node as HTMLElement).dataset.tableTo);
        (window as any).editor.view.dispatch({ changes: { from: insert.startsWith('|') ? end + 1 : end, insert } });
      }, insert);
      await settle(page);
      await match();
      const current = await geometry();
      assert.equal(current.length, 2);
      assert.ok(current.every((table, i) => table.widths[1] > original[i].widths[1] + 50),
        'Both matching columns update immediately after ' + JSON.stringify(insert));
      await remount();
      assert.deepEqual(await geometry(), current, 'Reopening agrees with the live matching action');
      await match();
      assert.ok((await geometry()).every((table, i) => Math.abs(table.widths[1] - original[i].widths[1]) < 1),
        'Removing matching priorities restores both tables');
    }
    // Adding a second consistent row should select the same priority without
    // storing a manual setting. A different explicit choice still takes over.
    await remount(repeated + '\n' + repeated.split('\n')[2]);
    const inferred = (await geometry())[0].widths;
    assert.ok(inferred[1] > original[0].widths[1] + 50);
    assert.equal(await page.evaluate(() => (window as any).layouts.get(1)), undefined);
    await page.evaluate(() => {
      const app = window as any;
      app.layouts.sync(app.editor.getText());
      app.layouts.apply(1, ['expand', 'auto', 'auto']);
    });
    await settle(page);
    assert.ok((await geometry())[0].widths[0] > inferred[0] + 50);
    await page.evaluate(() => (window as any).layouts.resetTable(1));
    await settle(page);
    assert.deepEqual((await geometry())[0].widths, inferred);
    await remount(fixture);
    const wide = (await geometry())[0];
    const boundary = Math.ceil(wide.total + 1450 - wide.available);
    for (const width of [900, 240, 600]) {
      await page.setViewport({ width, height: 1400 });
      await settle(page);
      const actual = await geometry();
      if (width >= 600) {
        assert.ok(actual[0].widths[2] > actual[0].widths[1] * 2, `Description must remain wider than status after resize: ${JSON.stringify({ width, actual })}`);
      }
    }
    let previous: Awaited<ReturnType<typeof geometry>> | null = null;
    for (let width = boundary + 40; width >= boundary - 40; width -= 2) {
      await page.setViewport({ width, height: 1400 });
      await settle(page);
      const current = await geometry();
      if (previous) assert.ok(current[0].widths.every((value, index) => value <= previous![0].widths[index] + 1),
        `Shrinking the window must not suddenly enlarge a column: ${JSON.stringify({ width, previous, current })}`);
      previous = current;
    }
    await page.setViewport({ width: 1450, height: 1400 });
    await settle(page);
    const initial = await geometry();
    for (const [column, delta] of [[0, 220], [0, -1000], [1, 2000], [2, -1000], [2, 2000]]) {
      const before = await geometry();
      await dragColumn(page, column, delta);
      const manual = await geometry();
      assert.ok(manual[0].widths.every(width => width > 0) && manual[0].total <= manual[0].available + 1, JSON.stringify({ column, delta, manual }));
      if (column === 0) assert.ok(delta > 0
        ? manual[0].widths[0] > before[0].widths[0] + 100
        : manual[0].widths[0] < before[0].widths[0] - 100, 'Dragging must actually change the active column');
      assert.ok(manual[1].widths.every((width, index) => Math.abs(width - initial[1].widths[index]) < 2), 'Dragging must not change another table');
      for (const width of [600, 360, 720, 1450]) {
        await page.setViewport({ width, height: 1400 });
        await settle(page);
        const constrained = await geometry();
        assert.ok(constrained[0].widths.every(value => value > 0) && constrained[0].total <= constrained[0].available + 1, JSON.stringify({ column, delta, width, constrained }));
      }
      const restored = await geometry();
      await page.setViewport({ width: 600, height: 1400 });
      await settle(page);
      await page.setViewport({ width: 1450, height: 1400 });
      await settle(page);
      const repeated = await geometry();
      assert.ok(repeated[0].widths.every((width, index) => Math.abs(width - restored[0].widths[index]) < 2), 'Manual width restoration must not drift on repeated window resizing');
      await page.evaluate(() => (window as any).editor.setMode('source'));
      await page.evaluate(() => (window as any).editor.setMode('live'));
      await settle(page);
      const remounted = await geometry();
      assert.ok(remounted[0].widths.every((width, index) => Math.abs(width - repeated[0].widths[index]) < 2), 'Mode changes must preserve manual column intent');
    }
    assert.equal(await page.evaluate(() => (window as any).editor.getText()), fixture, 'Width presentation must not modify Markdown');
    await page.evaluate(() => (window as any).editor.destroy());
    await page.evaluate(text => (window as any).mount(text), fixture);
    await settle(page);
    const beforeEditing = await geometry();
    await page.click(`${selector}:first-of-type tbody tr:first-child td:nth-child(3)`);
    await page.keyboard.press('End');
    await page.keyboard.type(' editing-width-stability');
    await settle(page);
    assert.ok(await page.evaluate(() => (window as any).editor.getText().includes('editing-width-stability')), 'Editing check must reach a real table cell');
    const afterEditing = await geometry();
    assert.ok(afterEditing[0].widths.every((width, index) => Math.abs(width - beforeEditing[0].widths[index]) < 2), 'Typing must not repeatedly redistribute columns');
    await page.evaluate(() => (window as any).editor.destroy());
    const longTable = '| ID | Notes |\n|---|---|\n' + '| 1 | short |\n'.repeat(1200) + '| 2 | ' + 'long '.repeat(60) + '|';
    for (const large of [false, true]) {
      const text = (large ? longTable : fixture).replace(' |\n', '<br>Details |\n');
      assert.equal(await page.evaluate(text => (window as any).mount(text), text), large);
      const first = (await page.waitForSelector(selector + ' th:first-child [data-table-resize-column]'))!;
      await settle(page);
      assert.equal(await first.evaluate(el => el.closest('table')!.hasAttribute('data-meo-table-windowed')), large);
      assert.equal(await page.$('.meo-md-html-table-sticky-chrome.is-visible'), null,
        'At the start of the document the editable header remains uncovered');
      await page.click(selector + ' thead th:first-child .meo-md-html-table-cell-preview');
      assert.ok(await page.$('th textarea:focus'), 'The first header can still be edited');
      await page.click(selector + ' tbody td:first-child .meo-md-html-table-cell-preview');
      await page.keyboard.press('End');
      const input = (await page.waitForSelector('textarea:focus', { timeout: 2000 }))!;
      assert.ok(await input.evaluate(el => (el as HTMLTextAreaElement).selectionStart > 0));
      await settle(page);
      const box = (await first.boundingBox())!;
      const x = box.x + box.width / 2;
      const positions = () => page.evaluate(() => ['.meo-edge-row', '.meo-edge-column'].map(selector => {
        const rect = document.querySelector(selector)!.getBoundingClientRect();
        return [rect.x, rect.y];
      }));
      const pinned = await positions();
      await page.mouse.move(x + 12, box.y + box.height - 10);
      const hovered = await positions();
      assert.notEqual(hovered[0][1], pinned[0][1]);
      assert.notEqual(hovered[1][0], pinned[1][0]);
      await page.mouse.move(x, box.y + box.height - 10);
      assert.deepEqual(await positions(), hovered, 'Entering the divider from the right must not restore the edited cell');
      await new Promise(resolve => setTimeout(resolve, 320));
      assert.deepEqual(await positions(), hovered, 'The blue guide keeps both handles in place');
      assert.equal(await page.$('.meo-column-menu'), null, 'The old bottom position remains drag-only');
      const cell = await first.evaluate(el => el.closest('th')!.getBoundingClientRect().toJSON());
      assert.ok(cell.height > 35, 'Exercise a real multiline header');
      await page.mouse.move(10, 10);
      await settle(page);
      assert.deepEqual(await positions(), pinned, 'Leaving the table restores the edited cell');
      assert.equal(await page.$$('.meo-edge-column').then(items => items.length), 1);
      assert.ok(await page.$('.meo-edge-row'), 'Editing pins both edge controls without hover');
      await page.click('.meo-column-marker');
      const popup = (await page.waitForSelector('.meo-column-menu', { visible: true, timeout: 2000 }))!;
      const markerRect = (await (await page.$('.meo-column-marker'))!.boundingBox())!;
      assert.ok(Math.abs(markerRect.y + markerRect.height / 2 - cell.y) < 1 && markerRect.y >= 0);
      const menuRect = (await popup.boundingBox())!;
      assert.ok(Math.abs(menuRect.y - markerRect.y - markerRect.height - 4) < 1,
        JSON.stringify({ cell, menuRect, markerRect }));
      await page.mouse.move(x, box.y + box.height + 100);
      await new Promise(resolve => setTimeout(resolve, 270));
      assert.ok(await popup.evaluate(el => el.isConnected), 'Ordinary and windowed menus stay open away from the header');
      await settle(page);
      assert.ok(await input.evaluate(el => el.closest('table') === document.activeElement
        && el.closest('td')?.classList.contains('meo-md-html-table-cell-selected')),
        'Pressing the capsule replaces native editing with a whole-column selection');
      await page.keyboard.press('Escape');
      assert.equal(await page.$('.meo-column-menu'), null);
      await settle(page);
      assert.ok(await page.$('.meo-edge-column') && await page.$('.meo-edge-row'), 'Escape keeps the selection pinned');
      assert.equal(await first.evaluate(el => getComputedStyle(el, '::after').opacity), '1');
      assert.equal(await page.evaluate(() => (window as any).editor.getText()), text);
      await page.evaluate(() => (window as any).editor.destroy());
    }
    await exerciseTableEdges(page);
    for (const cancel of [true, false]) {
      assert.ok(await page.evaluate(text => (window as any).openLongTable(text), longTable),
        'The optimized document shows the panel before all hidden cells are measured');
      assert.equal(await page.$$eval('.meo-layout-list tbody tr', rows => rows.length), 2);
      if (!cancel) {
        await page.waitForSelector('.meo-layout-list:not([aria-busy])');
        assert.ok(await page.$eval('.meo-layout-grid', grid => grid.getBoundingClientRect().width > 350),
          'The final unshown row must contribute to natural width');
      }
      await page.keyboard.press('Escape');
      // The asynchronous close handler removes the old dialog and its bindings.
      await page.waitForFunction(() => !document.querySelector('dialog.meo-table-layout'));
    }
    await page.close();
    await exerciseUi(browser);
  } catch (error) {
    primaryError = error;
  } finally {
    if (primaryError === undefined) await closeTestBrowser(browser);
    else await closeTestBrowser(browser, primaryError);
  }
  console.log('Responsive table width lifecycle passed');
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
