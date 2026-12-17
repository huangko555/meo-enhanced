import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchTestBrowser } from './browser-test-helpers';
import assert from 'node:assert/strict';
import { createTextSearch } from '../webview/src/application/searchCaseFolding';

for (const locale of ['en', 'tr']) {
  const next = createTextSearch('istanbul', false, locale)('İstanbul I\u0307stanbul');
  assert.deepEqual(next(), { start: 0, end: 8 });
  assert.deepEqual(next(), { start: 9, end: 18 });
  assert.equal(next(), null);
}
const lithuanianMatches = createTextSearch('cat', false, 'lt')('Ì cat I\u0301 cat');
assert.deepEqual(lithuanianMatches(), { start: 2, end: 5 });
assert.deepEqual(lithuanianMatches(), { start: 9, end: 12 });

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-search-replace-production-'));

async function waitForFrames(page: import('puppeteer-core').Page, count = 8): Promise<void> {
  await page.evaluate(async (frameCount) => {
    for (let frame = 0; frame < frameCount; frame += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function main(): Promise<void> {
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-input-cursor-navigation-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 980, height: 620, deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><style>html,body{margin:0} .test-host{height:520px}</style><div id="search" class="test-host"></div>');
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addStyleTag({
      content: ':root{--meo-background:#fff;--meo-foreground:#111;--meo-code-background:#f4f4f4;--meo-surface-background:#fff;--meo-font-live:Arial;--meo-font-live-weight:400;--meo-font-live-size:16px;--meo-font-source:monospace;--meo-font-source-weight:400;--meo-font-source-size:14px;--meo-line-height-live:1.6;--meo-line-height-source:1.5}'
    });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });

    for (const large of [false, true]) {
      await page.evaluate(async large => {
        const parent = document.getElementById('search')!;
        const image = '![photo](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==)';
        const link = '[caption](docs/hidden-path.md)';
        const content = '**bold** ' + link + ' `literal` $x+42$ ' + image;
        const text = 'intro\n\n' + content + '\n\n| A | B |\n|---|---|\n| ' + content + ' | **rest** |\n\n'
          + '## Heading\n\n**outer [inside](nested.md)** <kbd>Ctrl</kbd> [[private|alias]]\n\n'
          + '$$\ny+77\n$$\n\n<div title="htmlTarget">HTML body</div>\n\n'
          + '![gone](missing-photo.png)\n\n'
          + (large ? 'Other paragraph.\n\n'.repeat(36_000) : '') + '[deep](last-target.md)';
        const editor = (window as any).__createInputCursorEditor({ parent, text, initialMode: 'live', onApplyChanges() {} });
        const settle = async () => {
          for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        };
        const check = (ok: unknown, label: string) => {
          if (!ok) throw new Error(`Live search (large=${large}) ${label}: ${parent.innerText.slice(0, 450)}`);
        };
        const find = async (query: string, previous = false) => {
          editor.setSearchQuery(query);
          const result = previous ? editor.findPrevious(query, { focusEditor: false }) : editor.findNext(query, { focusEditor: false });
          await settle();
          check(result.total > 0 && !parent.querySelector('td .is-editing'), query + ' navigation');
          const active = parent.querySelector<HTMLElement>('.meo-search-match-active');
          check(active?.textContent === query && active.getBoundingClientRect().width > 0, query + ' visible highlight');
        };
        try {
          await settle();
          check(editor.boundedEditorWork === large, 'document policy');
          const cell = parent.querySelector<HTMLElement>('tbody td .meo-md-html-table-cell-preview')!;
          const photo = cell.querySelector('.meo-md-image');
          check(photo && !photo.classList.contains('meo-md-image-fallback'), 'loaded photo');
          await find('**');
          check(parent.innerText.includes('**bold**') && !cell.innerText.includes('**'), 'body delimiters');
          await find('**');
          await find('**');
          check(cell.innerText.includes('**bold**') && !parent.innerText.includes('**rest**'), 'cell delimiters');
          editor.view.dispatch({ selection: { anchor: 0 } });
          for (const query of ['bold', 'caption', 'literal']) {
            await find(query);
            check(!parent.innerText.includes('hidden-path') && !parent.innerText.includes('**')
              && !parent.innerText.includes('`literal`'), query + ' must stay rendered');
          }
          for (const [query, source] of [['hidden-path', link], ['base64', image], ['42', '$x+42$']] as const) {
            editor.view.dispatch({ selection: { anchor: 0 } });
            const copies = () => parent.innerText.replace(/\n/g, '').split(source).length - 1;
            await find(query);
            check(copies() === 1 && !cell.innerText.includes(source), query + ' single source');
            await find(query);
            check(copies() === 1 && cell.innerText.includes(source) && cell.querySelector('.meo-md-image') === photo
              && cell.querySelector('strong'), query + ' switch and preserve siblings');
            await find(query, true);
            editor.setSearchQuery('');
            await settle();
            check(copies() === 0 && editor.getText() === text, query + ' close');
          }
          editor.view.dispatch({ selection: { anchor: 0 } });
          for (const query of ['Heading', 'inside', 'Ctrl', 'alias', 'HTML body']) {
            await find(query);
            check(!/## Heading|nested\.md|<kbd>|private|\*\*outer|htmlTarget/.test(parent.innerText), query + ' rendered label');
          }
          for (const [query, raw] of [['nested.md', 'nested.md'], ['private', '[[private|alias]]'],
            ['77', '$$'], ['htmlTarget', 'htmlTarget'], ['last-target', 'last-target.md']] as const) {
            await find(query);
            check(parent.innerText.includes(raw) && !parent.innerText.includes('**outer'), query + ' minimum source');
            editor.setSearchQuery('');
            await settle();
            check(!parent.innerText.includes(raw) && editor.getText() === text, query + ' restore');
          }
          await find('missing-photo');
          check(parent.innerText.split('missing-photo').length === 2, 'failed image shown once');
        } finally {
          editor.destroy();
          parent.replaceChildren();
        }
      }, large);
      await page.evaluate(async large => {
        const parent = document.getElementById('search')!;
        const cell = '**<1> 基础规则**<br>- **待确认** [详情](hidden-target.md)<br>**<2> 交互规则**<br>- `待补充` ![图](missing-image.png) \\_';
        const text = 'intro\n\n| A | B |\n| --- | --- |\n| ' + cell + ' | **待办** |\n\n'
          + (large ? 'Distant paragraph.\n\n'.repeat(36_000) : '');
        const editor = (window as any).__createInputCursorEditor({ parent, text, initialMode: 'live', onApplyChanges() {} });
        const settle = async () => {
          for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame);
        };
        try {
          await settle();
          const preview = parent.querySelector<HTMLElement>('tbody td .meo-md-html-table-cell-preview')!;
          const image = preview.querySelector('.meo-md-image');
          const height = preview.getBoundingClientRect().height;
          const check = (condition: unknown, message: string) => {
            if (!condition) throw new Error(`Live table search (large=${large}): ${message}: ${preview.innerText}`);
          };
          check(image && preview.querySelectorAll('li').length === 2, 'formatted fixture');
          editor.setSearchQuery('待');
          await settle();
          check(preview.querySelector('li strong .meo-search-match')?.textContent === '待'
            && preview.querySelector('li code .meo-search-match')?.textContent === '待'
            && parent.querySelectorAll('tbody strong .meo-search-match').length === 2, 'highlight formatted matches');
          editor.findNext('待', { focusEditor: false });
          await settle();
          check(preview.querySelector('strong .meo-search-match-active')?.textContent === '待', 'first hit');
          editor.findNext('待', { focusEditor: false });
          await settle();
          check(preview.querySelector('code .meo-search-match-active')?.textContent === '待'
            && preview.querySelectorAll('.meo-search-match-active').length === 1, 'next hit');
          check(preview.getBoundingClientRect().height === height && !preview.innerText.includes('<br>')
            && !preview.innerText.includes('**') && preview.querySelector('.meo-md-image') === image, 'preserve layout and image');
          editor.setSearchQuery('hidden-target');
          editor.findNext('hidden-target', { focusEditor: false });
          await settle();
          check(preview.querySelector('.meo-search-match-active')?.textContent === 'hidden-target'
            && preview.querySelector('.meo-search-match-active')?.closest('li') === preview.querySelector('li')
            && preview.querySelectorAll('li').length === 2 && preview.querySelector('.meo-md-image') === image, 'hidden link destination');
          editor.setSearchQuery('');
          editor.focus();
          await settle();
          const input = document.activeElement;
          check(input instanceof HTMLTextAreaElement && input.value.slice(input.selectionStart, input.selectionEnd) === 'hidden-target'
            && !preview.innerText.includes('hidden-target') && !preview.innerText.includes('<br>'), 'close retains typing target without syntax');
          editor.setSearchQuery('missing-image');
          editor.findNext('missing-image', { focusEditor: false });
          await settle();
          check(preview.querySelector('.meo-search-match-active')?.textContent === 'missing-image'
            && preview.innerText.split('missing-image').length === 2
            && !preview.innerText.includes('hidden-target') && preview.querySelector('.meo-md-image') === image, 'image path only once');
          const start = text.indexOf('待补充');
          const regex = { key: editor.view.state.doc, matches: [{ start, end: start + 1 }] };
          editor.setSearchQuery('待(?=补充)', { regex });
          editor.findNext('待(?=补充)', { regex, focusEditor: false });
          await settle();
          check(preview.querySelector('code .meo-search-match-active')?.textContent === '待'
            && parent.querySelectorAll('tbody .meo-search-match').length === 1, 'accepted regex coordinates');
          editor.setSearchQuery('_');
          editor.findNext('_', { focusEditor: false });
          await settle();
          check(preview.querySelector('.meo-search-match-active')?.textContent === '_'
            && preview.innerText.split('_').length === 2, 'highlight escaped punctuation once');
          editor.setSearchQuery('');
          await settle();
          check(!preview.querySelector('.meo-search-match') && !preview.innerText.includes('hidden-target')
            && preview.querySelector('.meo-md-image') === image && editor.getText() === text, 'clear without editing');
        } finally {
          editor.destroy();
          parent.replaceChildren();
        }
      }, large);
    }

    for (const large of [false, true]) {
      await page.evaluate(async large => {
        const parent = document.getElementById('search')!;
        const link = 'prefix [label](hidden.md) after';
        const cell = link + '<br>- item';
        const text = 'start\n\n' + link + '\n\n| a | b |\n|---|---|\n| row | ' + cell + ' |\n\n'
          + (large ? 'other paragraph\n\n'.repeat(12_000) : '');
        const editor = (window as any).__createInputCursorEditor({ parent, text, initialMode: 'live', onApplyChanges() {} });
        const settle = async () => { for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame); };
        try {
          await settle();
          const crossing = 'prefix [label](hidden';
          for (const [query, index] of [[crossing, 1], [crossing, 2], ['after<br>- item', 1], ['- item', 1]] as const) {
            editor.setSearchQuery(query);
            const result = editor.findNext(query, { focusEditor: false });
            await settle();
            const visible = [...parent.querySelectorAll('.meo-search-match-active')]
              .filter(mark => mark.getBoundingClientRect().width).map(mark => mark.textContent).join('');
            if (result.current !== index || visible !== query) throw new Error(`Partial visible hit: ${visible} for ${query} (large=${large})`);
          }
          const start = text.indexOf(cell);
          const pattern = '(?=prefix [^|]*<br>)|(?=hidden[^|]*<br>)|(?=- item)|(?<=item)';
          const matches = [0, cell.indexOf('hidden'), cell.indexOf('- item'), cell.length]
            .map(offset => ({ start: start + offset, end: start + offset }));
          const options = { regex: { key: editor.view.state.doc, matches }, focusEditor: false };
          editor.setSearchQuery(pattern, options);
          for (const [action, index] of [['findNext', 3], ['findNext', 0], ['findNext', 1], ['findNext', 2], ['findPrevious', 1]] as const) {
            editor[action](pattern, options);
            await settle();
            const markers = parent.querySelectorAll('.meo-md-html-table .meo-search-empty.is-active');
            if (markers.length !== 1 || !markers[0]!.getBoundingClientRect().height
              || Number(markers[0]!.getAttribute('data-meo-source-from')) !== matches[index]!.start - start
              || editor.view.state.selection.main.from !== matches[index]!.start) throw new Error('Lost empty table match ' + index);
          }
          editor.setSearchQuery(''); await settle();
          if (parent.querySelector('.meo-search-empty, .meo-search-match-active') || parent.innerText.includes('hidden.md')
            || editor.getText() !== text) throw new Error('Search projection survived clear');
        } finally { editor.destroy(); parent.replaceChildren(); }
      }, large);
      await page.evaluate(async large => {
        const parent = document.getElementById('search')!;
        const text = 'start\n\n' + 'other text\n\n'.repeat(120)
          + '| A | B |\n| --- | --- |\n| row | [label](unique-hit.md) |\n\n'
          + 'end\n\n'.repeat(large ? 12_000 : 30);
        const editor = (window as any).__createInputCursorEditor({ parent, text, initialMode: 'live', onApplyChanges() {} });
        const { contentDOM, scrollDOM } = editor.view;
        const frames = async (count: number) => {
          for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame);
        };
        try {
          await frames(8);
          if ((window as any).__usesInputCursorLargeBudget(editor) !== large) throw new Error('Wrong search input budget');
          for (const cancel of [true, false]) {
            contentDOM.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
            editor.setSearchQuery('unique-hit');
            const result = editor.findNext('unique-hit', { focusEditor: false });
            // Keep the input owner active beyond the table mount retry window.
            await frames(12);
            if (!result.found || scrollDOM.scrollTop !== 0) throw new Error('Expected an unscrolled match during composition');
            if (cancel) editor.setSearchQuery('');
            contentDOM.dispatchEvent(new CompositionEvent('compositionend', { data: '', bubbles: true }));
            // Composition ends on a timer. Start measuring the mount budget
            // from publication, independently of the browser's frame rate.
            const deadline = performance.now() + 2000;
            while (editor.view.dom.__meoSearchState?.text !== (cancel ? '' : 'unique-hit')) {
              if (performance.now() > deadline) throw new Error('Search state was not published after composition');
              await frames(1);
            }
            await frames(12);
            const mark = parent.querySelector('.meo-md-html-table .meo-search-match-active');
            const rect = mark?.getBoundingClientRect(), viewport = scrollDOM.getBoundingClientRect();
            if (cancel ? mark || scrollDOM.scrollTop !== 0
              : !rect || mark?.textContent !== 'unique-hit' || rect.top < viewport.top || rect.bottom > viewport.bottom) {
              throw new Error(`Deferred table search large=${large} cancel=${cancel} scroll=${scrollDOM.scrollTop} top=${rect?.top}`);
            }
          }
          if (editor.getText() !== text) throw new Error('Deferred table search edited the document');
        } finally { editor.destroy(); parent.replaceChildren(); }
      }, large);
    }

    const searchWork = await page.evaluate(async () => {
      const parent = document.getElementById('search')!;
      const line = 'needle ordinary text\n';
      const count = 12_000;
      const editor = (window as any).__createInputCursorEditor({
        parent, text: line.repeat(count), initialMode: 'source', onApplyChanges() {}
      });
      try {
        let idleSearchEvents = 0;
        const countIdleEvent = () => { idleSearchEvents++; };
        editor.view.dom.addEventListener('meo-search-state-change', countIdleEvent);
        editor.view.dispatch({ selection: { anchor: 1 } });
        editor.view.dispatch({ selection: { anchor: 0 } });
        for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
        editor.view.dom.removeEventListener('meo-search-state-change', countIdleEvent);
        if (idleSearchEvents) throw new Error('Idle selection changes notified table search consumers');
        const measure = (window as any).__countSearchDecorations;
        const queryWork = measure(() => editor.setSearchQuery('needle'));
        const selectionWork = measure(() => editor.findNext('needle', { focusEditor: false }));
        const active = editor.view.dom.querySelector('.meo-search-match-active')?.textContent;
        const last = (count - 1) * line.length;
        editor.revealSelection(last, last + 6, { focusEditor: false, align: 'center' });
        for (let frame = 0; frame < 6; frame++) await new Promise(requestAnimationFrame);
        const lastMark = editor.view.dom.querySelector('.meo-search-match-active');
        const doc = editor.view.state.doc;
        const lineAt = doc.lineAt;
        let anchorReads = 0;
        doc.lineAt = function (position: number) { anchorReads++; return lineAt.call(this, position); };
        try {
          const anchor = editor.getSearchAnchor();
          if (anchor?.line !== count || anchor.occurrence !== 0) throw new Error('Lost the last source hit');
          editor.setSearchAnchor(anchor);
          if (anchorReads > 2) throw new Error('Reading/restoring a hit visited ' + anchorReads + ' lines');
        } finally { delete doc.lineAt; }
        return { queryWork, selectionWork, active, total: editor.countMatches('needle'),
          lastActive: lastMark?.textContent, lastPosition: lastMark ? editor.view.posAtDOM(lastMark) : null, last };
      } finally { editor.destroy(); }
    });
    assert.equal(searchWork.total, 12_000);
    assert.equal(searchWork.active, 'needle');
    assert.equal(searchWork.lastActive, 'needle');
    assert.equal(searchWork.lastPosition, searchWork.last);
    assert.ok(searchWork.queryWork < 500 && searchWork.selectionWork < 500,
      `search decoration work must be bounded by the viewport: ${JSON.stringify(searchWork)}`);
    console.log(`Viewport search: ${searchWork.queryWork} marks on query, ${searchWork.selectionWork} on selection, ${searchWork.total} matches`);

    await page.evaluate(() => {
      const editor = (window as any).__createInputCursorEditor({
        parent: document.getElementById('search')!, text: 'x x\nx\n\nx x', initialMode: 'source', onApplyChanges() {}
      });
      try {
        const check = (line: number, occurrence: number) => {
          const anchor = editor.getSearchAnchor();
          if (anchor?.line !== line || anchor.occurrence !== occurrence) throw new Error('Unexpected hit ' + JSON.stringify(anchor));
        };
        editor.setSearchQuery('x');
        editor.setSearchAnchor({ line: 4, occurrence: 8 });
        check(4, 1);
        for (const line of [0, 3, 1.5, 9]) editor.setSearchAnchor({ line, occurrence: 0 });
        check(4, 1);
        if (editor.findNext('x').current !== 1 || editor.findPrevious('x').current !== 5) throw new Error('Hit wrap');
        const options = { regex: { key: editor.view.state.doc, matches: [
          { start: 0, end: 0 }, { start: 3, end: 3 }, { start: 6, end: 6 }, { start: 10, end: 10 }
        ] } };
        editor.setSearchQuery('^|$', options);
        editor.setSearchAnchor({ line: 1, occurrence: 1 });
        check(1, 1);
        if (editor.findNext('^|$', options).current !== 3) throw new Error('Empty hit did not advance');
        check(3, 0);
        editor.setSearchAnchor({ line: 4, occurrence: 0 });
        check(4, 0);
        if (editor.findNext('^|$', options).current !== 1) throw new Error('Empty hit did not wrap');
      } finally { editor.destroy(); }
    });

    const navigationText = Array.from({ length: 80 }, (_, index) => {
      if (index === 3 || index === 5 || index === 59) return `line ${index + 1} needle`;
      if (index === 69) return `line ${index + 1} solo`;
      return `line ${index + 1} ordinary`;
    }).join('\n');
    await page.evaluate((text) => {
      (window as any).__searchContractEditor = (window as any).__createInputCursorEditor({
        parent: document.getElementById('search')!,
        text,
        initialMode: 'source',
        onApplyChanges() {}
      });
    }, navigationText);
    await waitForFrames(page);

    const visibleNavigation = await page.evaluate(async () => {
      const editor = (window as any).__searchContractEditor;
      const scroller = editor.getScrollElement();
      const first = editor.findNext('needle', { focusEditor: false });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const afterFirst = scroller.scrollTop;
      const second = editor.findNext('needle', { focusEditor: false });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      return { first, second, afterFirst, afterSecond: scroller.scrollTop };
    });
    if (
      !visibleNavigation.first.found || !visibleNavigation.second.found ||
      Math.abs(visibleNavigation.afterSecond - visibleNavigation.afterFirst) > 1
    ) {
      throw new Error(`Visible search navigation moved the viewport: ${JSON.stringify(visibleNavigation)}`);
    }

    const outsideNavigation = await page.evaluate(async () => {
      const editor = (window as any).__searchContractEditor;
      const result = editor.findNext('needle', { focusEditor: false });
      for (let frame = 0; frame < 8; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const selection = editor.view.state.selection.main;
      const activeRect = editor.view.coordsAtPos(selection.from);
      if (!activeRect) throw new Error('Outside search result has no public editor coordinates');
      const viewport = editor.getScrollElement().getBoundingClientRect();
      return {
        result,
        centerDelta: Math.abs(
          (activeRect.top + activeRect.bottom) / 2 - (viewport.top + viewport.bottom) / 2
        )
      };
    });
    if (!outsideNavigation.result.found || outsideNavigation.centerDelta > 24) {
      throw new Error(`Outside search result was not contextually centered: ${JSON.stringify(outsideNavigation)}`);
    }

    const replacementNavigation = await page.evaluate(async () => {
      const editor = (window as any).__searchContractEditor;
      const wrapped = editor.replaceCurrent('needle', 'changed');
      editor.findNext('solo', { focusEditor: false });
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const selfContaining = editor.replaceCurrent('solo', 'solo-next');
      const selection = editor.view.state.selection.main;
      return {
        wrapped,
        selfContaining,
        selectionEmpty: selection.empty,
        precedingText: editor.getText().slice(selection.from - 'solo-next'.length, selection.from)
      };
    });
    if (
      !replacementNavigation.wrapped.replaced || !replacementNavigation.wrapped.found ||
      !replacementNavigation.selfContaining.replaced || replacementNavigation.selfContaining.found ||
      !replacementNavigation.selectionEmpty || replacementNavigation.precedingText !== 'solo-next'
    ) {
      throw new Error(`Single replacement continuation drifted: ${JSON.stringify(replacementNavigation)}`);
    }

    await page.evaluate(() => {
      (window as any).__searchContractEditor.destroy();
      document.getElementById('search')!.replaceChildren();
      const lines = Array.from({ length: 55 }, (_, index) => {
        if (index === 4 || index === 39) return `line ${index + 1} bulk`;
        if (index === 19) return '| A | B |';
        if (index === 20) return '| --- | --- |';
        if (index === 21) return '| bulk | value |';
        if (index === 22) return '| stable | row |';
        return `line ${index + 1} ordinary`;
      });
      const text = lines.join('\n');
      (window as any).__replaceAllOriginalText = text;
      (window as any).__replaceAllEditor = (window as any).__createInputCursorEditor({
        parent: document.getElementById('search')!,
        text,
        initialMode: 'live',
        onApplyChanges() {}
      });
    });
    await waitForFrames(page, 10);
    await page.waitForSelector('tbody td:first-child > [data-table-resize-column="0"]');
    const bodyHandleCount = await page.$$eval(
      '.meo-md-html-table:not(.meo-md-html-table-sticky-table) tbody td > [data-table-resize-column]',
      (handles) => handles.length
    );
    const widthBefore = await page.$eval(
      '.meo-md-html-table:not(.meo-md-html-table-sticky-table) thead th:first-child',
      (cell) => cell.getBoundingClientRect().width
    );
    await page.$eval(
      '.meo-md-html-table:not(.meo-md-html-table-sticky-table) tbody td:first-child > [data-table-resize-column="0"]',
      (handle) => {
        const rect = handle.getBoundingClientRect();
        const clientX = rect.left + rect.width / 2;
        const clientY = rect.top + rect.height / 2;
        handle.dispatchEvent(new PointerEvent('pointerdown', {
          bubbles: true, button: 0, buttons: 1, pointerId: 731, pointerType: 'mouse', clientX, clientY
        }));
        window.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, buttons: 1, pointerId: 731, pointerType: 'mouse', clientX: clientX + 48, clientY
        }));
        window.dispatchEvent(new PointerEvent('pointerup', {
          bubbles: true, button: 0, buttons: 0, pointerId: 731, pointerType: 'mouse', clientX: clientX + 48, clientY
        }));
      }
    );
    await waitForFrames(page);
    const resizedWidth = await page.$eval(
      '.meo-md-html-table:not(.meo-md-html-table-sticky-table) thead th:first-child',
      (cell) => cell.getBoundingClientRect().width
    );

    const replaceAllState = await page.evaluate(async () => {
      const editor = (window as any).__replaceAllEditor;
      const selectionPosition = editor.view.state.doc.line(35).from + 4;
      editor.revealSelection(selectionPosition, selectionPosition, { focusEditor: false, align: 'center' });
      for (let frame = 0; frame < 6; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const beforeTopLine = editor.getTopVisiblePosition().line;
      const beforeHistory = editor.getHistoryDepth();
      const result = editor.replaceAll('bulk', 'done');
      for (let frame = 0; frame < 10; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const selectionLine = editor.view.state.doc.lineAt(editor.view.state.selection.main.anchor).number;
      const afterTopLine = editor.getTopVisiblePosition().line;
      const afterHistory = editor.getHistoryDepth();
      const width = document.querySelector<HTMLElement>(
        '.meo-md-html-table:not(.meo-md-html-table-sticky-table) thead th:first-child'
      )!.getBoundingClientRect().width;
      const undoApplied = await editor.undo();
      for (let frame = 0; frame < 10; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      const restored = editor.getText() === (window as any).__replaceAllOriginalText;
      const redoApplied = await editor.redo();
      for (let frame = 0; frame < 10; frame += 1) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      }
      return {
        result,
        beforeTopLine,
        afterTopLine,
        selectionLine,
        beforeHistory,
        afterHistory,
        width,
        undoApplied,
        restored,
        redoApplied,
        redone: !editor.getText().includes('bulk') && editor.getText().split('done').length - 1 === 3
      };
    });
    if (
      bodyHandleCount !== 4 || resizedWidth < widthBefore + 30 ||
      replaceAllState.result.replaced !== 3 || replaceAllState.selectionLine !== 35 ||
      Math.abs(replaceAllState.afterTopLine - replaceAllState.beforeTopLine) > 1 ||
      replaceAllState.afterHistory.undo !== replaceAllState.beforeHistory.undo + 1 ||
      Math.abs(replaceAllState.width - resizedWidth) > 2 ||
      !replaceAllState.undoApplied || !replaceAllState.restored ||
      !replaceAllState.redoApplied || !replaceAllState.redone
    ) {
      throw new Error(`Replace-all or table-width contract failed: ${JSON.stringify({
        bodyHandleCount,
        widthBefore,
        resizedWidth,
        replaceAllState
      })}`);
    }

    const repeatedText = Array.from({ length: 130 }, (_, index) =>
      [9, 100, 120].includes(index) ? 'bulk' : 'repeated unchanged line'
    ).join('\n');
    for (const mode of ['source', 'live']) {
      for (const replacement of ['done', 'first row\nsecond row']) {
        await page.evaluate(({text, mode}) => {
          (window as any).__replaceAllEditor.destroy();
          document.getElementById('search')!.replaceChildren();
          (window as any).__replaceAllEditor = (window as any).__createInputCursorEditor({
            parent: document.getElementById('search')!, text, initialMode: mode, onApplyChanges() {}
          });
        }, {text: repeatedText, mode});
        await waitForFrames(page, 8);
        const result = await page.evaluate(async replacement => {
          const editor = (window as any).__replaceAllEditor;
          const position = editor.view.state.doc.line(60).from;
          editor.revealSelection(position, position, {focusEditor: false, align: 'center'});
          await editor.whenVisiblePresentationReady(1_200);
          const before = editor.getTopVisiblePosition().line;
          const replaced = editor.replaceAll('bulk', replacement);
          await editor.whenVisiblePresentationReady(1_200);
          return {before, after: editor.getTopVisiblePosition().line, replaced,
            selectionLine: editor.view.state.doc.lineAt(editor.view.state.selection.main.head).number};
        }, replacement);
        const upstreamLines = replacement.includes('\n') ? 1 : 0;
        if (result.replaced.replaced !== 3 || result.selectionLine !== 60 + upstreamLines
          || Math.abs(result.after - result.before - upstreamLines) > 1) {
          throw new Error('Disjoint replace-all moved a repeated reading anchor (' + mode + '): ' + JSON.stringify(result));
        }
      }
    }

    const richText = Array.from({ length: 80 }, (_, index) => [
      `# Section ${index}`, '', `paragraph bulk ${index}`, '',
      '| A | B |', '| --- | --- |', '| bulk | value |', '',
      '```mermaid', `flowchart LR; A[bulk ${index}] --> B[Finish]`, '```', '',
      '$$', `x_{${index}} = ${index}^2 + 1`, '$$', ''
    ].join('\n')).join('\n');
    for (const { mode, replacement } of ['source', 'live'].flatMap(mode => (
      ['done', 'a much longer label'].map(replacement => ({ mode, replacement }))
    ))) {
      await page.evaluate(({ text, mode }) => {
        (window as any).__replaceAllEditor.destroy();
        document.getElementById('search')!.replaceChildren();
        (window as any).__replaceAllEditor = (window as any).__createInputCursorEditor({
          parent: document.getElementById('search')!, text, initialMode: mode, onApplyChanges() {}
        });
      }, { text: richText, mode });
      await waitForFrames(page, 10);
      const result = await page.evaluate(async (replacement) => {
        const editor = (window as any).__replaceAllEditor;
        const position = editor.view.state.doc.line(643).from;
        editor.revealSelection(position, position, { focusEditor: false, align: 'center' });
        await editor.whenVisiblePresentationReady(1_200);
        const before = editor.getTopVisiblePosition().line;
        const replaced = editor.replaceAll('bulk', replacement);
        await editor.whenVisiblePresentationReady(1_200);
        const after = editor.getTopVisiblePosition().line;
        const selectionLine = editor.view.state.doc.lineAt(editor.view.state.selection.main.head).number;
        return { before, after, replaced, selectionLine };
      }, replacement);
      if (result.replaced.replaced !== 240 || result.selectionLine !== 643 ||
        Math.abs(result.after - result.before) > 1) {
        throw new Error(`Rich-document replace-all lost reading position (${mode}): ${JSON.stringify(result)}`);
      }
    }

    // Lower-casing U+0130 adds a code unit, so folded offsets must stay in source coordinates.
    const filler = Array.from({ length: 9_000 }, (_, index) => `Paragraph ${index} with İ text.\n`).join('\n');
    for (const mode of ['source', 'live']) for (const large of [false, true]) {
      const suffix = large ? '\n' + filler : '';
      for (const { source, query, matches, replaced } of [
        { source: 'I\u0307stanbul has a cat here.', query: 'istanbul', matches: ['I\u0307stanbul'], replaced: 'dog has a cat here.' },
        { source: 'İstanbul has a cat here.', query: 'cat', matches: ['cat'], replaced: 'İstanbul has a dog here.' },
        { source: 'CAT İİ Cat and cat', query: 'cat', matches: ['CAT', 'Cat', 'cat'], replaced: 'dog İİ dog and dog' },
        { source: 'x İstanbul, İSTANBUL', query: 'İstanbul', matches: ['İstanbul', 'İSTANBUL'], replaced: 'x dog, dog' },
        { source: 'İ ΟΔΟΣ end', query: 'οδος', matches: ['ΟΔΟΣ'], replaced: 'İ dog end' },
        { source: 'İ 𐐀 Cat', query: '𐐨 cat', matches: ['𐐀 Cat'], replaced: 'İ dog' }
      ]) {
        const result = await page.evaluate(({ text, mode, query }) => {
          (window as any).__replaceAllEditor.destroy();
          document.getElementById('search')!.replaceChildren();
          const editor = (window as any).__replaceAllEditor = (window as any).__createInputCursorEditor({
            parent: document.getElementById('search')!, text, initialMode: mode, onApplyChanges() {}
          });
          editor.setSearchQuery(query);
          const highlighted = [...editor.view.dom.querySelectorAll('.meo-search-match')].map(match => match.textContent);
          const total = editor.countMatches(query);
          const selected = Array.from({ length: total }, () => {
            editor.findNext(query, { focusEditor: false });
            const { from, to } = editor.view.state.selection.main;
            return editor.view.state.sliceDoc(from, to);
          });
          let error = '';
          try { editor.replaceAll(query, 'dog'); } catch (reason) { error = String(reason); }
          return { highlighted, selected: selected.sort(), error, text: editor.getText() };
        }, { text: source + suffix, mode, query });
        const label = JSON.stringify({ mode, large, source, query, ...result, text: result.text.slice(0, 80) });
        if (result.error || result.text !== replaced + suffix
          || JSON.stringify(result.highlighted) !== JSON.stringify(matches)
          || JSON.stringify(result.selected) !== JSON.stringify([...matches].sort())) {
          throw new Error(`Case-insensitive search left source coordinates: ${label}`);
        }
      }
    }
    await page.evaluate(() => {
      (window as any).__replaceAllEditor.destroy();
      document.getElementById('search')!.replaceChildren();
      (window as any).__replaceAllEditor = (window as any).__createInputCursorEditor({
        parent: document.getElementById('search')!, initialMode: 'live', onApplyChanges() {},
        text: 'intro\n\n| A | B |\n| --- | --- |\n| İ Cat end | x |\n'
      });
    });
    await waitForFrames(page);
    const tableMatches = await page.evaluate(() => {
      const editor = (window as any).__replaceAllEditor;
      editor.setSearchQuery('cat');
      return [...editor.view.dom.querySelectorAll('tbody td .meo-search-match')].map(match => match.textContent);
    });
    if (JSON.stringify(tableMatches) !== '["Cat"]') {
      throw new Error(`Table cell highlight left source coordinates: ${JSON.stringify(tableMatches)}`);
    }

    console.log('search and replace production contracts passed');
  } finally {
    await browser.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

await main();
