import assert from 'node:assert/strict';
import type { Frame, Page } from 'puppeteer-core';

/** Blink can scroll by one device pixel even when both integer widths match. */
export async function checkBlockMenuOverflow(frame: Frame, short: boolean) {
  const geometry = await frame.$eval('.meo-block-menu:popover-open', menu => {
    menu.scrollLeft = 1000;
    const horizontal = menu.scrollLeft;
    menu.scrollLeft = 0;
    const rect = menu.getBoundingClientRect();
    return {
      horizontal,
      vertical: menu.scrollHeight > menu.clientHeight,
      bar: (menu as HTMLElement).offsetHeight - menu.clientHeight - 2 * menu.clientTop,
      fits: rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
    };
  });
  assert.equal(geometry.horizontal, 0, JSON.stringify(geometry));
  assert.ok(geometry.bar <= 1 && geometry.fits, JSON.stringify(geometry));
  assert.equal(geometry.vertical, short, JSON.stringify(geometry));
}

/** Exercise the real popover and its owner document, including a Preview iframe. */
export async function checkShortBlockMenu(page: Page, frame: Frame, trigger: string) {
  await frame.$eval(trigger, button => (button as HTMLElement).focus({ preventScroll: true }));
  const readingTop = () => frame.evaluate(() =>
    (document.querySelector('.cm-scroller') ?? document.scrollingElement)!.scrollTop);
  const before = await readingTop();
  const check = async (key: 'ArrowUp' | 'ArrowDown' | 'Home' | 'End', last: boolean) => {
    await page.keyboard.press(key);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const state = await frame.$eval('.meo-block-menu:popover-open', (menu, last) => {
      const items = menu.querySelectorAll('[role=menuitem]:not([hidden],:disabled,[aria-disabled=true])');
      const target = items[last ? items.length - 1 : 0]!;
      const row = target.getBoundingClientRect();
      const top = menu.getBoundingClientRect().top + menu.clientTop;
      return { focused: target === document.activeElement, ring: getComputedStyle(target).outlineStyle === 'solid',
        visible: row.top >= top - 1 && row.bottom <= top + menu.clientHeight + 1,
        hit: target.contains(document.elementFromPoint(row.left + row.width / 2, row.top + row.height / 2)) };
    }, last);
    assert.deepEqual(state, { focused: true, ring: true, visible: true, hit: true }, key + ' must reveal its focused command');
  };
  await check('ArrowUp', true);
  await checkBlockMenuOverflow(frame, true);
  await check('ArrowDown', false);
  await check('End', true);
  await check('Home', false);
  await check('End', true);
  await page.keyboard.press('Escape');
  assert.ok(await frame.$(trigger + ':focus'));
  await check('ArrowDown', false);
  assert.equal(await frame.$eval('.meo-block-menu:popover-open', menu => menu.scrollTop), 0);
  const openMenu = await frame.$('.meo-block-menu:popover-open');
  const box = await openMenu?.boundingBox();
  assert.ok(box);
  // Stay inside the thumb, below the native up arrow in forced colors.
  await page.mouse.move(box.x + box.width - 7, box.y + 26);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 7, box.y + box.height - 18, { steps: 5 });
  await page.mouse.up();
  const end = await frame.$eval('.meo-block-menu:popover-open', menu => {
    const target = [...menu.querySelectorAll('[role=menuitem]:not([hidden])')].at(-1)!;
    const row = target.getBoundingClientRect(), bounds = menu.getBoundingClientRect();
    const hit = target.contains(document.elementFromPoint(row.left + row.width / 2, row.top + row.height / 2));
    // Compare with the actual scroll limit, independent of integer layout metrics.
    const dragged = menu.scrollTop;
    menu.scrollTop = menu.scrollHeight;
    return { atEnd: dragged > 0 && menu.scrollTop === dragged, visible: row.top >= bounds.top && row.bottom <= bounds.bottom, hit };
  });
  assert.deepEqual(end, { atEnd: true, visible: true, hit: true }, 'Dragging reaches the last command without activating it');
  await page.keyboard.press('Escape');
  assert.equal(await readingTop(), before, 'Menu navigation must leave the document in place');
}
