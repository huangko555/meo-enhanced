import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchTestBrowser, closeTestBrowser } from './browser-test-helpers';
import exportRuntime, { preparePreviewDocument } from '../src/export/runtime';
import { getPreviewPreset } from '../src/foundation/previewPresets';
import { checkHtmlTableLiveUpdates } from './html-table-live-updates';

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-preview-table-layout-'));
const entry = path.join(temporary, 'entry.ts');
fs.writeFileSync(entry, `
  import { createPreviewTableLayoutController } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/helpers/previewTableLayout.ts'))};
  import { TableLayouts } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/application/tableLayouts.ts'))};
  (window as any).mountTableLayouts = (text: string) => {
    const layouts = new TableLayouts();
    layouts.sync(text);
    const controller = createPreviewTableLayoutController(document, document, undefined, layouts, text);
    return { layouts, controller };
  };
  import { createEditor } from ${JSON.stringify(path.resolve(import.meta.dir, './test-editor-factory.ts'))};
  import { applyBuiltInVisualBaseline } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/helpers/theme.ts'))};
  import { enterHtmlSource } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/helpers/htmlContent.ts'))};
  import { usesLargeDocumentDerivedWorkBudget } from ${JSON.stringify(path.resolve(import.meta.dir, '../webview/src/editor/liveInputDerivedWork.ts'))};
  import { undo, redo } from ${JSON.stringify(Bun.resolveSync('@codemirror/commands', import.meta.dir))};
  Object.assign(window, { enterHtmlSource, usesTableDerivedBudget: usesLargeDocumentDerivedWorkBudget, undoTableInput: undo, redoTableInput: redo });
  (window as any).createWidthEditor = createEditor;
  (window as any).applyTableTheme = applyBuiltInVisualBaseline;
  (window as any).startTables = () => {
    (window as any).tableController = createPreviewTableLayoutController(document);
  };
`);
const markdown = Array.from({ length: 80 }, (_, index) => (
  `| Metric ${index} | Description | Value |\n|---|---|---|\n| row-${index} | A_long_word_with_中文_and_emoji_😀_that_must_wrap | ${index} |`
)).join('\n\n');
const payload = exportRuntime.renderPreviewDocument({
  markdownText: markdown, sourceDocumentPath: 'C:/table-layout.md', uiLanguage: 'en'
});

try {
  const build = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'iife' });
  assert.ok(build.success, build.logs.map(String).join('\n'));
  const browser = await launchTestBrowser();
  let primaryError: unknown;
  try {
    const worker = await Bun.build({ entrypoints: ['webview/src/markdownParseWorker.ts'], target: 'browser', format: 'iife' });
    assert.ok(worker.success, worker.logs.map(String).join('\n'));
    await checkHtmlTableLiveUpdates(browser, await build.outputs[0].text(), await worker.outputs[0].text());
    if (!process.argv.includes('--live-update-only')) {
    for (const width of [280, 640, 1100]) {
      for (const theme of ['light', 'dark'] as const) {
        const page = await browser.newPage();
        await page.setViewport({ width, height: 720, deviceScaleFactor: 1.5 });
        await page.setContent(`<!doctype html><style>${payload.styles[theme]}</style><main class="meo-export-doc">${payload.html}</main>`);
        await page.addScriptTag({ content: await build.outputs[0].text() });
        const client = await page.createCDPSession();
        await client.send('Performance.enable');
        for (const stage of ['initial', 'cached', 'content', 'font', 'resize']) {
          if (stage === 'resize') await page.setViewport({ width: width + 95, height: 720, deviceScaleFactor: 1.5 });
          const before = (await client.send('Performance.getMetrics')).metrics;
          await page.evaluate(stage => {
            if (stage === 'initial') (window as any).startTables();
            else {
              if (stage === 'content') document.querySelector('td')!.textContent = 'Changed longer content '.repeat(8);
              if (stage === 'font') document.querySelector<HTMLElement>('main')!.style.fontSize = '22px';
              (window as any).tableController.refresh();
            }
            void document.body.offsetHeight;
          }, stage);
          const after = (await client.send('Performance.getMetrics')).metrics;
          const layouts = after.find(item => item.name === 'LayoutCount')!.value
            - before.find(item => item.name === 'LayoutCount')!.value;
          // Enforce bounded layout work without a machine-dependent time budget.
          // The former per-table read/write loop incurred 320 layouts here.
          assert.ok(layouts <= 16, JSON.stringify({ width, theme, stage, layouts }));
          const geometry = await page.evaluate(() => Array.from(
            document.querySelectorAll<HTMLTableElement>('.meo-table-scroll > table')
          ).map(table => {
            const wrapper = table.parentElement!;
            return {
              rightOverhang: table.getBoundingClientRect().right
                - (wrapper.getBoundingClientRect().left + wrapper.clientLeft + wrapper.clientWidth),
              cellWidths: Array.from(table.rows[0].cells).map(cell => cell.getBoundingClientRect().width)
            };
          }));
          assert.equal(geometry.length, 80);
          assert.ok(geometry.every(table => table.rightOverhang <= 0.1
            && table.cellWidths.every(value => value > 0)), JSON.stringify({ width, theme, stage, geometry }));
        }
        await page.evaluate(() => (window as any).tableController.dispose());
        await page.close();
      }
    }
    // An edit keeps the accepted widths across bands until an explicit reset.
    {
      const page = await browser.newPage();
      const source = (swap: boolean) => '| ID | A | B |\n|---|---|---|\n' +
        ('| 1 | ' + (swap ? 'ok | ' + 'text '.repeat(50) : 'text '.repeat(50) + ' | ok') + ' |\n').repeat(520);
      const bands = (markdownText: string) => {
        const doc = preparePreviewDocument({ markdownText, sourceDocumentPath: 'C:/table.md', uiLanguage: 'en' }, true);
        const tables = doc.blocks.filter(block => block.kind === 'table_open');
        assert.ok(tables.length > 2);
        return [tables[0]!, tables.at(-1)!].map(block => doc.renderBlock(block.index).html).join('');
      };
      await page.setContent(`<!doctype html><style>${payload.styles.light}</style><main class="meo-export-doc">${bands(source(false))}</main>`);
      await page.addScriptTag({ content: await build.outputs[0].text() });
      const result = await page.evaluate(({ text, html }) => {
        const { layouts, controller } = (window as any).mountTableLayouts(text);
        const read = () => Array.from(document.querySelectorAll('table'), table =>
          Array.from(table.querySelectorAll('col'), col => parseFloat(col.style.width)));
        const before = read();
        document.querySelector('main')!.innerHTML = html;
        controller.refresh();
        const edited = read();
        layouts.resetTable(1);
        const reset = read();
        controller.dispose();
        const fresh = (window as any).mountTableLayouts(text);
        const reopened = read();
        fresh.controller.dispose();
        return { before, edited, reset, reopened };
      }, { text: source(true), html: bands(source(true)) });
      assert.equal(result.before.length, 2);
      assert.deepEqual(result.edited, result.before);
      assert.ok(result.before.every(row => row[1]! > row[2]! * 2));
      assert.ok(result.reset.every(row => row[2]! > row[1]! * 2));
      assert.deepEqual(result.reset, result.reopened);
      await page.close();
    }
    for (const target of ['html', 'pdf'] as const) {
      for (const preset of ['default', 'newsprint', 'whitey', 'obsidian-minimal', 'github-readme', 'user:github-paper'] as const) {
        const page = await browser.newPage();
        const text = ['# Document', '', '| ID | 内容 | Notes |', '|---|---|---|',
          '| 01 | English 与中文<br>换行 | note |', '', '| A | B |', '|---|---|', '| a | b |', '',
          '<table style="width:180px"><tr><td>raw</td><td>HTML</td></tr></table>'].join('\n');
        const render = (manual: boolean) => exportRuntime.renderExportHtmlDocument({
          readingSnapshot: { snapshotId: 'table', text, appearance: 'light', uiLanguage: 'en', preset,
            environment: { previewFontFamily: '', previewSourceColoring: false },
            tableLayouts: manual ? [{ line: 3, widthPercent: 70, columns: [{ share: 12 }, { share: 60 }, { share: 28 }] }] : undefined },
          presetDefinition: preset === 'user:github-paper' ? {
            ...getPreviewPreset('default'), id: preset,
            custom: { base: 'github-readme', css: {}, codeThemes: {}, revision: 'width-test' }
          } : undefined,
          sourceDocumentPath: path.join(temporary, 'widths.md'), outputFilePath: path.join(temporary, 'widths.' + target),
          title: 'Table', baseHref: '', mermaidRuntimeSrc: '', shikiLanguageAssetsRoot: '', target
        });
        if (preset === 'user:github-paper') {
          await page.setContent((await render(false)).htmlDocument);
          await page.evaluate(() => (window as any).__MEO_EXPORT_FIT_TABLES__?.());
          assert.equal(await page.$$eval('.meo-table-scroll > table > colgroup[data-meo-preview-columns]', groups => groups.length),
            2, target + ' fits both automatic tables in a GitHub-based custom preset without saved layouts');
        }
        await page.setContent((await render(true)).htmlDocument);
        if (preset === 'github-readme') {
          assert.equal(await page.evaluate(() => typeof (window as any).__MEO_EXPORT_FIT_TABLES__), 'undefined');
          assert.equal(await page.$$eval('table', tables => tables.length), 3);
          assert.equal(await page.$('table[data-meo-column-layout], table[data-meo-table-width], colgroup[data-meo-preview-columns], .meo-table-scroll > table[style*="width"]'), null,
            target + ' must ignore even a snapshot that contains saved widths');
          await page.close();
          continue;
        }
        for (const width of [1100, 360]) {
          await page.setViewport({ width, height: 700 });
          await page.evaluate(() => (window as any).__MEO_EXPORT_FIT_TABLES__());
          const info = await page.evaluate(() => Array.from(document.querySelectorAll('table'), table => ({
            widths: Array.from(table.rows[0].cells, cell => cell.getBoundingClientRect().width),
            fits: table.getBoundingClientRect().width <= table.parentElement!.clientWidth + 1,
            relative: table.getBoundingClientRect().width / table.parentElement!.clientWidth,
            left: table.getBoundingClientRect().left - table.parentElement!.getBoundingClientRect().left,
            right: table.parentElement!.getBoundingClientRect().right - table.getBoundingClientRect().right,
            managed: !!table.querySelector('colgroup[data-meo-preview-columns]')
          })));
          const widths = info[0]!.widths;
          assert.ok(Math.abs(info[0]!.relative - 0.7) < 0.01, JSON.stringify({ target, preset, width, info }));
          assert.ok(info[0]!.fits && Math.abs(widths[1]! / widths.reduce((a, b) => a + b) - 0.6) < 0.005, JSON.stringify(info));
          const centered = preset === 'whitey' || preset === 'obsidian-minimal';
          assert.ok(Math.abs(info[0]!.left - (centered ? info[0]!.right : 0)) < 1, JSON.stringify({ target, preset, info }));
          assert.equal(info[1]!.managed, true, 'Only the built-in GitHub README preset skips automatic column fitting');
          if (width === 1100) {
            assert.ok(info[1]!.widths.every(w => Math.abs(w - 90) < 1), JSON.stringify({ target, preset, info }));
            assert.ok(Math.abs(info[1]!.left - (centered ? info[1]!.right : 0)) < 1);
          }
          assert.equal(info[2]!.managed, false, 'An authored HTML table is never a Markdown layout target');
        }
        await page.close();
      }
    }
    const description = '这段说明包含需要换行的正文，应该使用短列以外的剩余宽度。'.repeat(8);
    const labels = Array.from({ length: 12 }, (_, index) => String(index + 1));
    const denseRow = labels.map((_, index) => index === labels.length - 1
      ? '较长的说明需要比其他列多分到一些宽度。'.repeat(3) : '内容 abc');
    const narrowMarkdown = `| ${labels.join(' | ')} |\n| ${labels.map(() => '---').join(' | ')} |\n| ${denseRow.join(' | ')} |`;
    const narrowHtml = `<table><tr>${labels.map(label => `<th>${label}</th>`).join('')}</tr><tr>${labels.map(() => '<td>内容 abc</td>').join('')}</tr></table>`;
    const fixture = [
      '| ID | 状态 | 说明 |', '| --- | --- | --- |', `| 1 | 完成 | **说明** ${description} |`, '',
      `<table><thead><tr><th>ID</th><th>状态</th><th>说明</th></tr></thead><tbody><tr><td>1</td><td>完成</td><td><strong>说明</strong> ${description}</td></tr></tbody></table>`, '',
      `<table><tbody><tr><td rowspan="2">ID</td><td>状态</td></tr><tr><td>完成</td><td>${description}</td></tr><tr><td colspan="2">合计</td><td>1</td></tr></tbody></table>`, '',
      narrowMarkdown, '', narrowHtml
    ].join('\n');
    const fittedPayload = exportRuntime.renderPreviewDocument({ markdownText: fixture, sourceDocumentPath: 'C:/table-layout.md', uiLanguage: 'en' });
    for (const width of [360, 720]) for (const theme of ['light', 'dark'] as const) {
      for (const surface of ['preview', 'live'] as const) {
        const page = await browser.newPage();
        // Admit all five fitted tables even when narrow, CJK-heavy cells wrap.
        await page.setViewport({ width, height: 2400, deviceScaleFactor: 1.5 });
        await page.setContent(surface === 'preview'
          ? `<!doctype html><style>${fittedPayload.styles[theme]}</style><main class="meo-export-doc">${fittedPayload.html}</main>`
          : `<!doctype html><style>html,body,#app{height:100%;margin:0}</style><body class="vscode-${theme}"><div id="app"></div></body>`);
        if (surface === 'live') await page.addStyleTag({ path: path.resolve('webview/src/styles.css') });
        await page.addScriptTag({ content: await build.outputs[0].text() });
        await page.evaluate(({ surface, text, theme }) => {
          const g = window as any;
          if (surface === 'preview') g.startTables();
          else {
            g.applyTableTheme(theme);
            g.widthEditor = g.createWidthEditor({ parent: document.getElementById('app'), text, initialMode: 'live', onApplyChanges() {} });
          }
        }, { surface, text: fixture, theme });
        const selector = surface === 'preview' ? '.meo-table-scroll > table, .meo-export-html-block table'
          : '.meo-md-html-table:not(.meo-md-html-table-sticky-table), .meo-md-html-content table';
        await page.waitForFunction(selector => {
          const tables = Array.from(document.querySelectorAll<HTMLTableElement>(selector));
          return tables.length === 5 && tables.every(table => table.style.tableLayout === 'fixed');
        }, {}, selector);
        const geometry = await page.$$eval(selector, tables => tables.map(table => {
          const element = table as HTMLTableElement;
          const cells = Array.from(element.rows[0].cells);
          const wrapper = element.closest<HTMLElement>('.meo-table-scroll, .meo-export-html-block, .meo-md-html-content, .meo-md-html-table-wrap')!;
          return {
            widths: cells.map(cell => cell.getBoundingClientRect().width),
            columns: element.querySelectorAll(':scope > colgroup > col').length,
            overhang: element.getBoundingClientRect().right - wrapper.getBoundingClientRect().right,
            scroll: wrapper.scrollWidth - wrapper.clientWidth
          };
        }));
        assert.ok(geometry.every((table, index) => table.columns === (index < 3 ? 3 : 12) && table.overhang <= 1 && table.scroll <= 1),
          JSON.stringify({ surface, width, theme, geometry }));
        for (const table of geometry.slice(0, 2)) {
          assert.ok(table.widths[2] > table.widths[0] * 2 && table.widths[2] > table.widths[1] * 2,
            JSON.stringify({ surface, width, theme, geometry }));
        }
        const dense = geometry[3]!;
        assert.ok(dense.widths.at(-1)! >= dense.widths[0] * 1.8,
          `A narrow twelve-column table must retain width for wrapping content: ${JSON.stringify({ surface, width, theme, dense })}`);
        if (width === 720 && theme === 'dark') {
          fs.mkdirSync(path.resolve('tmp'), { recursive: true });
          await page.screenshot({ path: path.resolve(`tmp/table-width-layout-${surface}.png`) });
        }
        if (surface === 'live') {
          await page.evaluate(() => (window as any).widthEditor.setMode('source'));
          assert.equal(await page.evaluate(() => (window as any).widthEditor.getText()), fixture);
          await page.evaluate(() => (window as any).widthEditor.setMode('live'));
          await page.waitForFunction(() => document.querySelector('.meo-md-html-content table')?.getAttribute('style')?.includes('table-layout: fixed'));
          await page.evaluate(() => (window as any).widthEditor.destroy());
        } else await page.evaluate(() => (window as any).tableController.dispose());
        await page.close();
      }
    }
    }
  } catch (error) {
    primaryError = error;
  } finally {
    if (primaryError === undefined) await closeTestBrowser(browser);
    else await closeTestBrowser(browser, primaryError);
  }
  if (!process.argv.includes('--live-update-only')) {
    console.log('Table layout: batched reads/writes, compact columns, Markdown/HTML, merged cells, Live/Source round trips and theme/container fitting passed');
  }
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
