import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { launchTestBrowser } from './browser-test-helpers';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-html-math-'));

// Formulas inside authored inline HTML (a coloured span or font) must render
// as KaTeX in Live mode when the cursor is elsewhere, and stay literal in code.
const source = [
  '# Title',
  '',
  '<span style="color:#C0392B">Cross $90^\\circ$ here</span>',
  '',
  '<font color="red">Font $x^2$ here</font>',
  '',
  '<span>Price $5 and $6</span>',
  '',
  '<span style="color:red">$z$</span>',
  '',
  '<code>$y$</code>',
  '',
  'Cursor line'
].join('\n');

async function main() {
  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-html-math-entry.ts')],
    outdir: tempDir, target: 'browser', format: 'iife', naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 640, deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><style>html,body,#app{height:100%;margin:0}</style><div id="app"></div>');
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });
    await page.evaluate(text => {
      const harness = (window as any).HtmlMathHarness;
      const editor = harness.createEditor({ parent: document.getElementById('app')!, text, initialMode: 'live', onApplyChanges() {} });
      editor.view.dispatch({ selection: { anchor: editor.view.state.doc.length } });
    }, source);
    await page.evaluate(async () => { for (let i = 0; i < 8; i++) await new Promise(r => requestAnimationFrame(() => r(null))); });
    const result = await page.evaluate(() => {
      const content = document.querySelector('.cm-content')!;
      const widgets = Array.from(content.querySelectorAll('.meo-md-html-inline, .meo-md-html-block'));
      return {
        katex: content.querySelectorAll('.meo-md-html-content .katex').length,
        text: widgets.map(widget => widget.textContent ?? ''),
        html: widgets.map(widget => widget.innerHTML.includes('$')),
        spanColor: (() => {
          const span = content.querySelector<HTMLElement>('.meo-md-html-content span[style*="color"]');
          return span ? getComputedStyle(span).color : null;
        })()
      };
    });
    console.log(JSON.stringify(result));
    assert.ok(result.katex >= 3, 'Formulas inside span and font, including a formula-only span, render as KaTeX');
    assert.ok(!result.text.some(text => /\$90|\$x\^2/.test(text)), 'No raw dollar formula remains in rendered HTML');
    assert.ok(result.text.some(text => text.includes('$5 and $6')), 'Currency amounts stay literal');
    console.log('HTML math rendering passed');
  } finally {
    await browser.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
await main();
