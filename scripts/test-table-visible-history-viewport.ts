import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeTestBrowser, launchTestBrowser } from './browser-test-helpers';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-table-visible-history-viewport-'));

async function waitForFrames(page: import('puppeteer-core').Page, count = 8): Promise<void> {
  await page.evaluate(async (frameCount) => {
    for (let index = 0; index < frameCount; index += 1) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    }
  }, count);
}

async function checkEdgeHistory(page: import('puppeteer-core').Page, large: boolean, height: number) {
  await page.setViewport({ width: 1000, height, deviceScaleFactor: 1 });
  const text = '| First | Header |\n| --- | --- |\n| A | Start |\n\n'
    + 'Reading paragraph.\n'.repeat(large ? 12_000 : 120)
    + '\n| Last | Column |\n| --- | --- |\n| B | Finish |';
  const last = text.split('\n').length;
  const jump = async (line: number) => {
    await page.evaluate(line => (window as any).__tableHistoryEditor.scrollToLine(line, 'center'), line);
    await waitForFrames(page);
    await page.evaluate(() => (window as any).__tableHistoryEditor.whenVisiblePresentationReady(1200));
  };
  for (const [line, value] of [[1, 'Header'], [3, 'Start'], [last, 'Finish']] as const) {
    const label = `${large ? 'large' : 'ordinary'} ${height}px ${value}`;
    await page.evaluate(text => {
      const w = window as any;
      w.__tableHistoryEditor.destroy();
      w.__tableHistoryEditor = w.EmbeddedInputViewportHarness.createEditor({
        parent: document.getElementById('app')!, text, initialMode: 'live', onApplyChanges() {}
      });
      w.__tableHistoryEditor.setScrollBeyondLastLine(false);
    }, text);
    await jump(line);
    const selector = `.meo-md-html-table:not(.meo-md-html-table-sticky-table) tr[data-source-line-number="${line}"] textarea`;
    await page.waitForSelector(selector, { visible: true });
    await page.evaluate(({ selector, value }) => {
      const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>(selector)).find(i => i.value === value)!;
      input.focus({ preventScroll: true });
      input.setSelectionRange(value.length, value.length);
    }, { selector, value });
    await page.keyboard.type('X');
    await page.evaluate(() => (window as any).__tableHistoryEditor.commitTransientEdits());
    for (const command of ['undo', 'redo'] as const) {
      await jump(line === last ? 1 : last);
      const before = await page.$eval('.cm-scroller', el => el.scrollTop);
      assert.ok(line === last ? before === 0 : before > height, label + ': start away from edited cell');
      assert.ok(await page.evaluate(cmd => (window as any).__tableHistoryEditor[cmd](), command));
      await waitForFrames(page);
      const info = await page.evaluate(() => {
        const editor = (window as any).__tableHistoryEditor;
        const input = document.activeElement, rect = input?.getBoundingClientRect();
        const viewport = editor.view.scrollDOM.getBoundingClientRect();
        return { line: input?.closest('tr')?.getAttribute('data-source-line-number'),
          value: input instanceof HTMLTextAreaElement ? input.value : null,
          caret: input instanceof HTMLTextAreaElement ? input.selectionStart : null,
          visible: !!rect && rect.top >= viewport.top - 1 && rect.bottom <= viewport.bottom + 1 };
      });
      const expected = command === 'undo' ? value : value + 'X';
      assert.deepEqual(info, { line: String(line), value: expected, caret: expected.length, visible: true },
        label + ': ' + command + ' must keep the cell focused at the scroll limit');
    }
    await page.keyboard.type('Y');
    const saved = await page.evaluate(() => (window as any).__tableHistoryEditor.getTextForSave());
    assert.ok(saved === text.replace(value, value + 'XY'), label + ': first subsequent key reached the restored cell');
  }
}

async function checkNativeCellHistory(page: import('puppeteer-core').Page, large: boolean) {
  await page.setViewport({ width: 1000, height: 500, deviceScaleFactor: 1 });
  const prefix = 'Reading paragraph.\n'.repeat(large ? 12_000 : 80) + '\n';
  const first = prefix.split('\n').length + 2;
  const body = Array.from({ length: 55 }, (_, i) => `Item ${i}`).join('<br>');
  const text = prefix + `| Name | Notes |\n| --- | --- |\n| A | ${body} |\n| B | Other |\n\n` + 'After.\n'.repeat(40);
  await page.evaluate(({ text, first }) => {
    const w = window as any;
    w.__tableHistoryEditor.destroy();
    w.__tableHistoryEditor = w.EmbeddedInputViewportHarness.createEditor({
      parent: document.getElementById('app')!, text, initialMode: 'live', onApplyChanges() {}
    });
    w.__tableHistoryEditor.scrollToLine(first, 'center');
  }, { text, first });
  const cell = (line: number) => `.meo-md-html-table:not(.meo-md-html-table-sticky-table) tr[data-source-line-number="${line}"] textarea[data-table-col="1"]`;
  await page.waitForSelector(cell(first), { visible: true });
  await waitForFrames(page);
  await page.evaluate(() => (window as any).__tableHistoryEditor.whenVisiblePresentationReady(1200));
  const offset = await page.$eval(cell(first), el => {
    const input = el as HTMLTextAreaElement;
    const offset = input.value.indexOf('Item 9') + 4;
    input.focus({ preventScroll: true });
    input.setSelectionRange(offset, offset);
    return offset;
  });
  await page.keyboard.type('X');
  await page.evaluate(() => (window as any).__tableHistoryEditor.commitTransientEdits());
  await waitForFrames(page);
  const selectOther = async (label: string, held: boolean) => {
    const other = `tr[data-source-line-number="${first + 1}"] td[data-table-col="1"]`;
    const deltaY = await page.$eval(other, el => {
      const scroller = (window as any).__tableHistoryEditor.view.scrollDOM;
      return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 350;
    });
    await page.mouse.move(740, 230);
    await page.mouse.wheel({ deltaY });
    await page.waitForSelector('.meo-md-html-table-sticky-chrome.is-visible', { visible: true });
    await page.waitForFunction(selector => {
      const rect = document.querySelector(selector)?.getBoundingClientRect();
      return rect && rect.top > 100 && rect.bottom < window.innerHeight;
    }, { timeout: 4000 }, other);
    await waitForFrames(page);
    if (held) {
      const { x, y } = await page.$eval(other, el => el.getBoundingClientRect().toJSON());
      await page.mouse.move(x + 18, y + 12);
      await page.mouse.down();
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      assert.ok(await page.evaluate(() => document.activeElement instanceof HTMLTableElement), label + ': pending text hit');
      return;
    }
    await page.click(other, { offset: { x: 18, y: 12 } });
    await waitForFrames(page);
    assert.deepEqual(await page.$eval(cell(first + 1), el => {
      const { state } = (window as any).__tableHistoryEditor.view;
      return { active: document.activeElement === el, head: state.doc.lineAt(state.selection.main.head).number,
        sticky: !!document.querySelector('.meo-md-html-table-sticky-chrome.is-visible') };
    }), { active: true, head: first + 1, sticky: true }, label + ' must start in another cell below a sticky header');
  };
  for (const route of ['native', 'browser', 'beforeinput', 'held']) for (const command of ['undo', 'redo'] as const) {
    const label = `${large ? 'large' : 'ordinary'} ${route} ${command}`;
    await selectOther(label, route === 'held');
    const caretOffset = offset + (command === 'undo' ? 0 : 1);
    await page.evaluate(({ first, caretOffset }) => {
      const w = window as any, view = w.__tableHistoryEditor.view, before = view.state.doc;
      const observation = w.__cellReplay = { frames: 0, invalid: [] as unknown[], frame: 0 };
      const sample = () => {
        observation.frame = requestAnimationFrame(sample);
        if (view.state.doc === before) return;
        const input = document.activeElement as HTMLTextAreaElement;
        const caret = input.parentElement?.querySelector('.meo-md-table-source-caret')?.getBoundingClientRect();
        const header = document.querySelector('.meo-md-html-table-sticky-chrome.is-visible')?.getBoundingClientRect();
        const viewport = view.scrollDOM.getBoundingClientRect();
        const line = view.state.doc.lineAt(view.state.selection.main.head).number;
        const row = Number(input.closest('tr')?.dataset.sourceLineNumber);
        observation.frames++;
        if (line !== first || row !== first || input.dataset.tableCol !== '1' || input.selectionStart !== caretOffset
          || input.selectionEnd !== caretOffset || !caret || caret.top < (header?.bottom ?? viewport.top) - 1
          || caret.bottom > viewport.bottom + 1) {
          observation.invalid.push({ line, row, offset: input.selectionStart, top: caret?.top, header: header?.bottom });
        }
      };
      sample();
    }, { first, caretOffset });
    if (route === 'held') {
      assert.ok(await page.evaluate(cmd => (window as any).__tableHistoryEditor[cmd](), command));
      await waitForFrames(page, 3);
      await page.mouse.up();
    } else if (route === 'browser') {
      // Dispatch the browser editing command itself, without the editor's Ctrl+Z/Y binding.
      await page.keyboard.press(command === 'undo' ? 'z' : 'y', { commands: [command === 'undo' ? 'Undo' : 'Redo'] });
    } else assert.ok(await page.evaluate(({ route, command }) => route === 'native' ? document.execCommand(command)
      : !document.activeElement!.dispatchEvent(new InputEvent('beforeinput', {
        bubbles: true, cancelable: true, inputType: command === 'undo' ? 'historyUndo' : 'historyRedo'
      })), { route, command }), label + ' must be handled');
    await waitForFrames(page);
    const expected = command === 'undo' ? text : text.replace('Item 9', 'ItemX 9');
    const info = await page.evaluate(expected => {
      const observation = (window as any).__cellReplay;
      cancelAnimationFrame(observation.frame);
      const { state, scrollDOM } = (window as any).__tableHistoryEditor.view;
      const active = document.activeElement as HTMLTextAreaElement;
      const viewport = scrollDOM.getBoundingClientRect();
      const header = document.querySelector('.meo-md-html-table-sticky-chrome.is-visible')?.getBoundingClientRect();
      const caret = active.parentElement?.querySelector('.meo-md-table-source-caret')?.getBoundingClientRect();
      return {
        observed: observation.frames > 0, invalid: observation.invalid,
        content: state.doc.toString() === expected, head: state.doc.lineAt(state.selection.main.head).number,
        row: Number(active.closest('tr')?.dataset.sourceLineNumber), col: active.dataset.tableCol,
        editing: document.querySelectorAll('.meo-md-html-table-cell-content.is-editing').length,
        offset: active.selectionStart, visible: !!caret && caret.top >= (header?.bottom ?? viewport.top) - 1
          && caret.bottom <= viewport.bottom + 1
      };
    }, expected);
    assert.deepEqual(info, { observed: true, invalid: [], content: true, head: first, row: first, col: '1', editing: 1,
      offset: caretOffset, visible: true }, label);
  }
  await page.keyboard.type('Y');
  assert.ok(await page.evaluate(() => (window as any).__tableHistoryEditor.getTextForSave()) === text.replace('Item 9', 'ItemXY 9'));
}

async function main(): Promise<void> {
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-live-embedded-input-viewport-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  const browser = await launchTestBrowser();
  let primaryError: unknown;
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 600, deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><div id="app"></div>');
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addStyleTag({
      content: ':root{--meo-background:#24292e;--meo-foreground:#e6edf3;--meo-code-background:#1b1f23;--meo-surface-background:#24292e;--meo-semantic-mutedForeground:#8b949e;--meo-font-live:Arial;--meo-font-live-weight:400;--meo-font-live-size:16px;--meo-font-source:monospace;--meo-font-source-weight:400;--meo-font-source-size:14px;--vscode-editor-font-family:monospace;--vscode-editor-font-size:14px;--vscode-editor-line-height:20px}'
    });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });
    await page.evaluate(() => {
      const lines = [
        ...Array.from({ length: 80 }, (_, index) => `Before ${index + 1}`),
        '# Table history',
        '',
        '| Row | A | B | C | D |',
        '| ---: | --- | --- | --- | --- |',
        ...Array.from({ length: 12 }, (_, index) => {
          const row = String(index + 1).padStart(2, '0');
          return `| ${row} | A${row} | B${row} | C${row} | D${row} |`;
        }),
        '',
        ...Array.from({ length: 80 }, (_, index) => `After ${index + 1}`)
      ];
      (window as any).__tableHistoryEditor = (window as any).EmbeddedInputViewportHarness.createEditor({
        parent: document.getElementById('app')!,
        text: lines.join('\n'),
        initialMode: 'live',
        onApplyChanges() {}
      });
      (window as any).__tableHistoryEditor.scrollToLine(90, 'center');
    });
    await page.waitForFunction(() => document.querySelectorAll('.meo-md-html-table tbody tr').length === 12);

    await page.evaluate(() => {
      const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
        .find((candidate) => candidate.value === 'D12');
      if (!input) throw new Error('Missing D12 input');
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    });
    await page.keyboard.type('__EARLIER__');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.evaluate(() => (window as any).__tableHistoryEditor.commitTransientEdits());
    await waitForFrames(page, 12);

    await page.evaluate(() => {
      const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
        .find((candidate) => candidate.value === 'C08');
      if (!input) throw new Error('Missing C08 input');
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    });
    await page.keyboard.type('__HISTORY__');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.evaluate(() => (window as any).__tableHistoryEditor.commitTransientEdits());
    await waitForFrames(page, 12);

    const prepareVisibleHistory = async () => {
      await page.evaluate(() => {
        const editor = (window as any).__tableHistoryEditor;
        const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
          .find((candidate) => candidate.value.startsWith('C08'));
        if (!input) throw new Error('Missing C08 history input');
        const viewport = editor.view.scrollDOM.getBoundingClientRect();
        const rect = input.getBoundingClientRect();
        editor.view.scrollDOM.scrollTop += rect.top - viewport.top - 425;
        const afterLine = editor.getText().indexOf('After 1');
        editor.view.dispatch({ selection: { anchor: afterLine } });
        editor.view.focus();
      });
      await waitForFrames(page, 10);
      return page.evaluate(() => {
        const editor = (window as any).__tableHistoryEditor;
        const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
          .find((candidate) => candidate.value.startsWith('C08'));
        const viewport = editor.view.scrollDOM.getBoundingClientRect();
        // The projected source editor repositions its transparent textarea
        // inside the cell. The visible row is the stable reading anchor.
        const rect = input?.closest('tr')?.getBoundingClientRect() ?? null;
        return {
          scrollTop: editor.view.scrollDOM.scrollTop,
          rowTop: rect?.top ?? null,
          visible: Boolean(rect && rect.bottom > viewport.top && rect.top < viewport.bottom)
        };
      });
    };

    const beforeUndo = await prepareVisibleHistory();
    const undoApplied = await page.evaluate(() => (window as any).__tableHistoryEditor.undo());
    if (!undoApplied) throw new Error('Table history undo was not applied');
    await page.waitForFunction(() => (window as any).__tableHistoryEditor.getText().includes('| 08 | A08 | B08 | C08 | D08 |'));
    await waitForFrames(page, 15);
    const afterUndo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const active = document.activeElement;
      return {
        scrollTop: editor.view.scrollDOM.scrollTop,
        rowTop: active instanceof HTMLTextAreaElement ? active.closest('tr')?.getBoundingClientRect().top ?? null : null,
        focusedValue: active instanceof HTMLTextAreaElement ? active.value : null
      };
    });

    const beforeRedo = await prepareVisibleHistory();
    const redoApplied = await page.evaluate(() => (window as any).__tableHistoryEditor.redo());
    if (!redoApplied) throw new Error('Table history redo was not applied');
    await page.waitForFunction(() => (window as any).__tableHistoryEditor.getText().includes('C08__HISTORY__'));
    await waitForFrames(page, 15);
    const afterRedo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const active = document.activeElement;
      return {
        scrollTop: editor.view.scrollDOM.scrollTop,
        rowTop: active instanceof HTMLTextAreaElement ? active.closest('tr')?.getBoundingClientRect().top ?? null : null,
        focusedValue: active instanceof HTMLTextAreaElement ? active.value : null
      };
    });

    const evidence = { beforeUndo, afterUndo, beforeRedo, afterRedo };
    if (
      !beforeUndo.visible || !beforeRedo.visible ||
      afterUndo.focusedValue !== 'C08' || afterRedo.focusedValue !== 'C08__HISTORY__' ||
      Math.abs(afterUndo.scrollTop - beforeUndo.scrollTop) > 2 ||
      Math.abs(afterRedo.scrollTop - beforeRedo.scrollTop) > 2 ||
      afterUndo.rowTop === null || beforeUndo.rowTop === null ||
      afterRedo.rowTop === null || beforeRedo.rowTop === null ||
      Math.abs(afterUndo.rowTop - beforeUndo.rowTop) > 2 ||
      Math.abs(afterRedo.rowTop - beforeRedo.rowTop) > 2
    ) {
      throw new Error(`Visible table history moved the viewport: ${JSON.stringify(evidence)}`);
    }

    await page.evaluate(() => {
      const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
        .find((candidate) => candidate.value === 'C08__HISTORY__');
      if (!input) throw new Error('Missing C08 immediate-history input');
      input.focus({ preventScroll: true });
      input.setSelectionRange(3, 3);
      const editor = (window as any).__tableHistoryEditor;
      (window as any).__tableImmediateHistoryTrace = [];
      const sample = () => {
        const active = document.activeElement;
        (window as any).__tableImmediateHistoryTrace.push({
          scrollTop: editor.view.scrollDOM.scrollTop,
          focusedValue: active instanceof HTMLTextAreaElement ? active.value : null,
          selectionStart: active instanceof HTMLTextAreaElement ? active.selectionStart : null
        });
        if ((window as any).__tableImmediateHistoryTrace.length < 80) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.keyboard.type('X');
    await page.keyboard.down('Control');
    await page.keyboard.press('z');
    await page.keyboard.up('Control');
    await page.waitForFunction(() => (
      (window as any).__tableHistoryEditor.getText().includes('| 08 | A08 | B08 | C08__HISTORY__ | D08 |')
    ));
    await waitForFrames(page, 24);
    const immediateUndo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const active = document.activeElement;
      const trace = (window as any).__tableImmediateHistoryTrace as Array<{
        scrollTop: number;
        focusedValue: string | null;
        selectionStart: number | null;
      }>;
      return {
        activeValue: active instanceof HTMLTextAreaElement ? active.value : null,
        selectionStart: active instanceof HTMLTextAreaElement ? active.selectionStart : null,
        scrollSpan: Math.max(...trace.map((sample) => sample.scrollTop))
          - Math.min(...trace.map((sample) => sample.scrollTop)),
        trace
      };
    });
    if (
      immediateUndo.activeValue !== 'C08__HISTORY__' ||
      immediateUndo.selectionStart !== 3 ||
      immediateUndo.scrollSpan > 2
    ) {
      throw new Error(`Immediate table keyboard undo lost its caret or bounced: ${JSON.stringify(immediateUndo)}`);
    }

    await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      (window as any).__tableImmediateHistoryTrace = [];
      const sample = () => {
        const active = document.activeElement;
        (window as any).__tableImmediateHistoryTrace.push({
          scrollTop: editor.view.scrollDOM.scrollTop,
          focusedValue: active instanceof HTMLTextAreaElement ? active.value : null,
          selectionStart: active instanceof HTMLTextAreaElement ? active.selectionStart : null
        });
        if ((window as any).__tableImmediateHistoryTrace.length < 80) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.keyboard.down('Control');
    await page.keyboard.press('y');
    await page.keyboard.up('Control');
    await page.waitForFunction(() => (
      (window as any).__tableHistoryEditor.getText().includes('| 08 | A08 | B08 | C08X__HISTORY__ | D08 |')
    ));
    await waitForFrames(page, 24);
    const immediateRedo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const active = document.activeElement;
      const trace = (window as any).__tableImmediateHistoryTrace as Array<{
        scrollTop: number;
        focusedValue: string | null;
        selectionStart: number | null;
      }>;
      return {
        activeValue: active instanceof HTMLTextAreaElement ? active.value : null,
        selectionStart: active instanceof HTMLTextAreaElement ? active.selectionStart : null,
        scrollSpan: Math.max(...trace.map((sample) => sample.scrollTop))
          - Math.min(...trace.map((sample) => sample.scrollTop)),
        trace
      };
    });
    if (
      immediateRedo.activeValue !== 'C08X__HISTORY__' ||
      immediateRedo.selectionStart !== 4 ||
      immediateRedo.scrollSpan > 2
    ) {
      throw new Error(`Immediate table keyboard redo lost its caret or bounced: ${JSON.stringify(immediateRedo)}`);
    }

    await page.keyboard.type('Z');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.evaluate(() => (window as any).__tableHistoryEditor.commitTransientEdits());
    await waitForFrames(page, 8);
    const clippedBeforeUndo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const input = Array.from(document.querySelectorAll<HTMLTextAreaElement>('.meo-md-html-table textarea'))
        .find((candidate) => candidate.value === 'C08XZ__HISTORY__');
      if (!input) throw new Error('Missing clipped C08 history input');
      input.focus({ preventScroll: true });
      input.setSelectionRange(5, 5);
      const viewport = editor.view.scrollDOM.getBoundingClientRect();
      const rect = input.getBoundingClientRect();
      editor.view.scrollDOM.scrollTop += rect.top - viewport.bottom + 2;
      const clippedRect = input.getBoundingClientRect();
      return {
        scrollTop: editor.view.scrollDOM.scrollTop,
        inputTop: clippedRect.top,
        inputBottom: clippedRect.bottom,
        viewportTop: viewport.top,
        viewportBottom: viewport.bottom
      };
    });
    const clippedUndoApplied = await page.evaluate(() => (window as any).__tableHistoryEditor.undo());
    if (!clippedUndoApplied) throw new Error('Clipped table history undo was not applied');
    await page.waitForFunction(() => (
      (window as any).__tableHistoryEditor.getText().includes('| 08 | A08 | B08 | C08X__HISTORY__ | D08 |')
    ));
    await waitForFrames(page, 16);
    const clippedAfterUndo = await page.evaluate(() => {
      const editor = (window as any).__tableHistoryEditor;
      const active = document.activeElement;
      const rect = active instanceof HTMLTextAreaElement ? active.getBoundingClientRect() : null;
      const viewport = editor.view.scrollDOM.getBoundingClientRect();
      return {
        activeValue: active instanceof HTMLTextAreaElement ? active.value : null,
        bottomGap: rect ? viewport.bottom - rect.bottom : null,
        contextMargin: Math.min(editor.view.defaultLineHeight * 2.5, viewport.height * 0.2),
        selectionStart: active instanceof HTMLTextAreaElement ? active.selectionStart : null,
        scrollTop: editor.view.scrollDOM.scrollTop,
        inputTop: rect?.top ?? null,
        inputBottom: rect?.bottom ?? null,
        viewportTop: viewport.top,
        viewportBottom: viewport.bottom,
        caretVisible: Boolean(
          rect &&
          rect.top <= viewport.bottom - 20 &&
          rect.bottom >= viewport.top + 20
        )
      };
    });
    if (
      clippedBeforeUndo.inputTop >= clippedBeforeUndo.viewportBottom ||
      clippedBeforeUndo.inputBottom <= clippedBeforeUndo.viewportBottom ||
      clippedAfterUndo.activeValue !== 'C08X__HISTORY__' ||
      clippedAfterUndo.selectionStart !== 4 ||
      !clippedAfterUndo.caretVisible ||
      clippedAfterUndo.bottomGap === null ||
      clippedAfterUndo.bottomGap < clippedAfterUndo.contextMargin - 2
    ) {
      throw new Error(`Clipped table history did not reveal its restored caret: ${JSON.stringify({
        clippedBeforeUndo,
        clippedAfterUndo
      })}`);
    }

    for (const large of [false, true]) {
      await checkNativeCellHistory(page, large);
      for (const height of [600, 152]) await checkEdgeHistory(page, large, height);
    }
    console.log('Visible and distant table history passed at both document edges in ordinary, large and short viewports');
  } catch (error) {
    primaryError = error;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (primaryError === undefined) await closeTestBrowser(browser);
    else await closeTestBrowser(browser, primaryError);
  }
}

await main();
