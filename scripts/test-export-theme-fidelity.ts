import lightPlus from '@shikijs/themes/light-plus';
import assert from 'node:assert/strict';
import { codeToTokens } from 'shiki';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Page } from 'puppeteer-core';
import exportRuntime from '../src/export/runtime';
import type { CodeThemeDto } from '../src/protocol/hostConfigurationEvents';
import { getBuiltInVisuals } from '../src/shared/builtInVisualBaseline';
import { resolveFinalCodePalette, type RawCodeTheme } from '../webview/src/application/finalCodePalette';
import { launchTestBrowser } from './browser-test-helpers';
import { imageCounterGeometry, imageViewerIcons } from './image-viewer-checks';

const code = [
  'type User = {',
  '  id: string;',
  '};',
  'function hello(user: User) {',
  '  return `Hello, ${user.id}`;',
  '}'
].join('\n');
const codeTheme = lightPlus as CodeThemeDto;
const palette = resolveFinalCodePalette(
  codeTheme as RawCodeTheme,
  codeTheme as RawCodeTheme,
  'light'
).preview;
const capturedFrontmatterColors = {
  key: '#e5c07b',
  value: '#d4d4d4',
  pillBackground: '#474b50'
};
const rendered = await exportRuntime.renderExportHtmlDocument({
  readingSnapshot: {
    snapshotId: 'export-theme-fidelity',
    text: [
      '---',
      'title: Demo',
      'tags: [one, two]',
      '---',
      '',
      '```ts',
      code,
      '```'
    ].join('\n'),
    appearance: 'light',
    uiLanguage: 'en',
    codeTheme,
    environment: {
      previewFontFamily: '',
      editorBackgroundColor: '#1e1e1e',
      editorForegroundColor: '#d4d4d4',
      codeBlockBackgroundColor: '#1e1e1e',
      sideBarBackgroundColor: '#252526',
      panelBorderColor: '#454545',
      previewSourceColoring: true,
      previewCodePalettes: { light: palette, dark: palette },
      frontmatterKeyColor: capturedFrontmatterColors.key,
      frontmatterValueColor: capturedFrontmatterColors.value,
      frontmatterPillBackgroundColor: capturedFrontmatterColors.pillBackground
    }
  },
  sourceDocumentPath: 'C:/tmp/source.md',
  outputFilePath: 'C:/tmp/export.html',
  target: 'html',
  mermaidRuntimeSrc: '',
  baseHref: 'file:///C:/tmp/',
  title: 'Export theme fidelity'
});
const lightRenderedSnapshot = {
  snapshotId: 'export-theme-fidelity-light',
  text: [
    '---',
    'title: Demo',
    'tags: [one, two]',
    '---',
    '',
    '```ts',
    code,
    '```'
  ].join('\n'),
  appearance: 'light' as const,
  uiLanguage: 'en' as const,
  codeTheme,
  environment: {
    previewFontFamily: '',
    editorBackgroundColor: '#1e1e1e',
    editorForegroundColor: '#d4d4d4',
    codeBlockBackgroundColor: '#1e1e1e',
    sideBarBackgroundColor: '#252526',
    panelBorderColor: '#454545',
    meoThemeColors: getBuiltInVisuals('dark').colors,
    previewSourceColoring: true,
    previewCodePalettes: { light: palette, dark: palette },
    frontmatterKeyColor: capturedFrontmatterColors.key,
    frontmatterValueColor: capturedFrontmatterColors.value,
    frontmatterPillBackgroundColor: capturedFrontmatterColors.pillBackground
  }
};
const lightRendered = await exportRuntime.renderExportHtmlDocument({
  readingSnapshot: lightRenderedSnapshot,
  sourceDocumentPath: 'C:/tmp/source.md',
  outputFilePath: 'C:/tmp/export-light.html',
  target: 'html',
  mermaidRuntimeSrc: '',
  baseHref: 'file:///C:/tmp/',
  title: 'Light export theme fidelity'
});

const toRgb = (value: string | undefined): string => {
  if (!value) return '';
  const match = /^#([0-9a-f]{6})(?:ff)?$/i.exec(value);
  if (!match) return value.toLowerCase();
  const hex = match[1]!;
  return `rgb(${Number.parseInt(hex.slice(0, 2), 16)}, ${Number.parseInt(hex.slice(2, 4), 16)}, ${Number.parseInt(hex.slice(4, 6), 16)})`;
};

async function checkContentsContrast(page: Page, appearance: 'light' | 'dark'): Promise<void> {
  await page.waitForSelector('.meo-export-toc-link[aria-current="location"]');
  const palette = await page.evaluate(() => {
    const context = document.createElement('canvas').getContext('2d')!;
    const luminance = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data, value => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return r! * 0.2126 + g! * 0.7152 + b! * 0.0722;
    };
    const nav = document.querySelector('.meo-export-toc')!;
    const surface = luminance(getComputedStyle(nav).backgroundColor);
    const ratio = (selector: string, background = surface) => {
      const foreground = luminance(getComputedStyle(document.querySelector(selector)!).color);
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    };
    const button = '.meo-export-contents-toggle';
    return {
      surface,
      normal: ratio('.meo-export-toc-link:not([aria-current])'),
      current: ratio('.meo-export-toc-link[aria-current]'),
      toggle: ratio(button, luminance(getComputedStyle(document.querySelector(button)!).backgroundColor))
    };
  });
  assert.equal(palette.surface < 0.5, appearance === 'dark');
  for (const ratio of [palette.normal, palette.current, palette.toggle]) assert.ok(ratio >= 4.5, JSON.stringify(palette));
  console.log(`HTML contents ${appearance} contrast (normal, current, button): ${[palette.normal, palette.current, palette.toggle].map(ratio => ratio.toFixed(2)).join(', ')}`);
}

async function assertNativeDocumentScrollbar(page: Page): Promise<void> {
  const scrollbars = await page.evaluate(() => [document.documentElement, document.body].map(element => {
    const style = getComputedStyle(element);
    return [style.scrollbarColor, style.scrollbarWidth, getComputedStyle(element, '::-webkit-scrollbar-track').backgroundColor];
  }));
  for (const style of scrollbars) assert.deepEqual(style, ['auto', 'auto', 'rgba(0, 0, 0, 0)']);
}

const expectedTokens = await codeToTokens(code, { lang: 'ts', theme: lightPlus });
const expectedLines = expectedTokens.tokens.map((line) => line.flatMap((token) => (
  [...token.content].map((char) => ({ char, color: toRgb(token.color) }))
)));

const browser = await launchTestBrowser();
const tableOfContentsTempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'meo-export-toc-'));
try {
  const page = await browser.newPage();
  await page.setContent(rendered.htmlDocument, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-meo-export-target', 'pdf');
    document.body.setAttribute('data-meo-export-target', 'pdf');
  });
  const actual = await page.evaluate(() => {
    const lines = Array.from(document.querySelectorAll<HTMLElement>('.meo-export-code-line-source')).map((line) => {
      const chars: Array<{ char: string; color: string }> = [];
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const color = getComputedStyle(node.parentElement ?? line).color;
        for (const char of [...(node.textContent ?? '')]) chars.push({ char, color });
      }
      return chars;
    });
    const color = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      return element ? getComputedStyle(element).color : `missing:${selector}`;
    };
    return {
      lines,
      readingColor: color('.meo-export-doc'),
      frontmatter: {
        key: color('.meo-export-frontmatter-key'),
        value: color('.meo-export-frontmatter-value'),
        pillText: color('.meo-export-frontmatter-pill'),
        containerPaddingLeft: getComputedStyle(
          document.querySelector<HTMLElement>('.meo-export-frontmatter')!
        ).paddingLeft,
        rowBorderTopWidth: getComputedStyle(
          document.querySelector<HTMLElement>('.meo-export-frontmatter-line')!
        ).borderTopWidth,
        keyBorderRightWidth: getComputedStyle(
          document.querySelector<HTMLElement>('.meo-export-frontmatter-key-cell')!
        ).borderRightWidth,
        keyColumnWidth: document.querySelector<HTMLElement>('.meo-export-frontmatter-key-cell')!
          .getBoundingClientRect().width
      }
    };
  });

  const mismatches: Array<{ line: number; column: number; char: string; expected: string; actual: string }> = [];
  const ignoredCharacters = new Set([' ', '\t', '(', ')', '[', ']', '{', '}']);
  for (let lineIndex = 0; lineIndex < expectedLines.length; lineIndex += 1) {
    const expectedLine = expectedLines[lineIndex] ?? [];
    const actualLine = actual.lines[lineIndex] ?? [];
    for (let column = 0; column < expectedLine.length; column += 1) {
      const expectedChar = expectedLine[column]!;
      const actualChar = actualLine[column];
      if (ignoredCharacters.has(expectedChar.char)) continue;
      if (actualChar?.char !== expectedChar.char || actualChar.color !== expectedChar.color) {
        mismatches.push({
          line: lineIndex + 1,
          column: column + 1,
          char: expectedChar.char,
          expected: expectedChar.color,
          actual: actualChar?.color ?? '<missing>'
        });
      }
    }
  }

  const { key, value, pillText, ...frontmatterGeometry } = actual.frontmatter;
  assert.equal(value, actual.readingColor, 'Frontmatter values follow the export reading foreground');
  assert.equal(pillText, actual.readingColor, 'Tag text follows the export reading foreground');
  assert.notEqual(key, actual.readingColor, 'Frontmatter keys use a quieter foreground');
  assert.notEqual(key, toRgb(capturedFrontmatterColors.key), 'Frontmatter keys use the reading palette under a dark editor theme');
  assert.deepEqual(frontmatterGeometry, {
    containerPaddingLeft: '0px',
    rowBorderTopWidth: '1px',
    keyBorderRightWidth: '1px',
    keyColumnWidth: 124
  });
  if (mismatches.length > 0) {
    throw new Error(`Light export theme differs from its code and reading palette: ${JSON.stringify({
      mismatchCount: mismatches.length,
      firstMismatches: mismatches.slice(0, 12)
    })}`);
  }

  await page.setContent(lightRendered.htmlDocument, { waitUntil: 'domcontentloaded' });
  const lightFrontmatterContrast = await page.evaluate(() => {
    const rgb = (value: string): [number, number, number] => {
      const components = value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
      const scale = value.startsWith('color(srgb ') ? 255 : 1;
      return [
        (components[0] ?? 0) * scale,
        (components[1] ?? 0) * scale,
        (components[2] ?? 0) * scale
      ];
    };
    const luminance = (value: string): number => {
      const channels = rgb(value).map((channel) => {
        const normalized = channel / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
    };
    const ratio = (foreground: string, background: string): number => {
      const brighter = Math.max(luminance(foreground), luminance(background));
      const darker = Math.min(luminance(foreground), luminance(background));
      return (brighter + 0.05) / (darker + 0.05);
    };
    const background = getComputedStyle(document.body).backgroundColor;
    const key = getComputedStyle(document.querySelector<HTMLElement>('.meo-export-frontmatter-key')!).color;
    const value = getComputedStyle(document.querySelector<HTMLElement>('.meo-export-frontmatter-value')!).color;
    return {
      key,
      value,
      background,
      keyRatio: ratio(key, background),
      valueRatio: ratio(value, background)
    };
  });
  if (lightFrontmatterContrast.keyRatio < 4.5 || lightFrontmatterContrast.valueRatio < 4.5) {
    throw new Error(`Light Front Matter colors are unreadable: ${JSON.stringify(lightFrontmatterContrast)}`);
  }

  const exportDirectory = path.join(tableOfContentsTempDir, 'author');
  const recipientDirectory = path.join(tableOfContentsTempDir, 'recipient');
  await fs.promises.mkdir(exportDirectory);
  await fs.promises.mkdir(recipientDirectory);
  const tableOfContentsPath = path.join(exportDirectory, 'with contents.html');
  const recipientPath = path.join(recipientDirectory, '收到的报告 % #1.html');
  const sections = Array.from({ length: 60 }, (_, index) => [
    `## Section ${index + 1}`,
    ...Array.from({ length: 8 }, () => 'This long paragraph wraps as the reading area changes. '.repeat(6).trim())
  ].join('\n\n'));
  await fs.promises.writeFile(path.join(exportDirectory, 'image.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="32"><rect width="80" height="32" fill="teal"/></svg>');
  const tableOfContentsRendered = await exportRuntime.renderExportHtmlDocument({
    readingSnapshot: {
      ...lightRenderedSnapshot,
      snapshotId: 'export-table-of-contents-navigation',
      uiLanguage: 'zh-CN',
      latexDelimiters: true,
      text: [
        '# Intro', '![Local diagram](image.svg)', '[正文跳转](#目标标题)', 'Footnote[^note]',
        ...sections.slice(0, 40),
        '## 目标标题', '| Header | Content |\n| --- | --- |\n| Wide | `' + 'wide-cell-'.repeat(90) + '` |',
        '```text\n' + 'long-line-'.repeat(150) + '\n```',
        '$$\n\\frac{1}{2}\n$$',
        '```mermaid\nflowchart LR\n  A --> B\n```',
        ...sections.slice(40), '## Closing notes', '## Last section', '[^note]: Note contents.'
      ].join('\n\n')
    },
    sourceDocumentPath: path.join(exportDirectory, 'source.md'),
    outputFilePath: tableOfContentsPath,
    target: 'html',
    mermaidRuntimeSrc: '',
    mermaidRuntimeDirectory: path.resolve('webview/dist/mermaid'),
    embeddedKatexStylesPath: path.resolve('webview/dist/katex/katex-embedded.css'),
    baseHref: pathToFileURL(`${exportDirectory}${path.sep}`).href,
    title: 'Table of contents navigation',
    includeTableOfContents: true
  });
  const runtimeStart = tableOfContentsRendered.htmlDocument.indexOf('<script data-meo-export-contents-runtime>');
  assert.ok(runtimeStart > 0);
  const beforeContentsRuntime = tableOfContentsRendered.htmlDocument.slice(0, runtimeStart);
  const initialReadingLayout = () => page.evaluate(() => {
    const article = document.querySelector('main')!.getBoundingClientRect();
    const heading = document.querySelector('main h1')!.getBoundingClientRect();
    const directory = document.querySelector('.meo-export-toc')!;
    return {
      articleCenter: (article.left + article.right) / 2,
      headingTop: heading.top,
      viewport: document.documentElement.clientWidth,
      directoryPosition: getComputedStyle(directory).position,
      directoryDisplay: getComputedStyle(directory).display
    };
  });
  await page.setViewport({ width: 1500, height: 720 });
  await page.setContent(beforeContentsRuntime);
  const initialWide = await initialReadingLayout();
  assert.equal(initialWide.directoryPosition, 'fixed', 'the first paint puts the directory beside the article before its script arrives');
  assert.ok(Math.abs(initialWide.articleCenter - initialWide.viewport / 2) <= 1);
  assert.ok(initialWide.headingTop < 100, 'the article heading starts in the first viewport');
  await page.setViewport({ width: 414, height: 740 });
  await page.setContent(beforeContentsRuntime);
  const initialCompact = await initialReadingLayout();
  assert.equal(initialCompact.directoryDisplay, 'none', 'on a narrow screen the directory starts collapsed');
  assert.ok(initialCompact.headingTop < 130, 'the narrow article heading starts in the first viewport');
  await fs.promises.writeFile(tableOfContentsPath, tableOfContentsRendered.htmlDocument, 'utf8');
  await fs.promises.rename(tableOfContentsPath, recipientPath);
  assert.deepEqual(await fs.promises.readdir(recipientDirectory), [path.basename(recipientPath)]);
  const recipientUrl = pathToFileURL(recipientPath).href;
  const blocked: string[] = [];
  await page.setRequestInterception(true);
  page.on('request', request => {
    if (request.url() === recipientUrl || /^(?:data|blob):/.test(request.url())) void request.continue();
    else { blocked.push(request.url()); void request.abort(); }
  });
  await page.setViewport({ width: 1500, height: 720 });
  await page.goto(recipientUrl);
  await page.waitForSelector('.meo-export-mermaid.is-rendered svg');
  assert.ok(await page.$eval('img[alt="Local diagram"]', img => (img as HTMLImageElement).naturalWidth));
  assert.ok(await page.$('.meo-export-math-display .katex-html'));
  assert.deepEqual(blocked, [], 'the recipient needs only the exported HTML');

  const toggle = '.meo-export-contents-toggle';
  const toc = '.meo-export-toc';
  const contentsScrollport = `${toc} > .meo-export-toc-list`;
  const grip = '.meo-export-contents-resizer';
  const scrollTop = '.meo-export-scroll-top';
  for (const control of [toggle, grip, scrollTop, '.meo-export-toc-link']) {
    assert.equal(await page.$eval(control, node => getComputedStyle(node).userSelect), 'none', control);
  }
  const contentsPosition = (readingPage: Page, y = 0) => readingPage.evaluate(async top => {
    window.scrollTo({ top, behavior: 'instant' });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const first = document.querySelector('.meo-export-contents-resizer')!.nextElementSibling!;
    const range = document.createRange();
    range.selectNodeContents(first);
    const line = range.getClientRects()[0]!;
    const button = document.querySelector('.meo-export-contents-toggle')!.getBoundingClientRect();
    const list = document.querySelector('.meo-export-toc > .meo-export-toc-list')!.getBoundingClientRect();
    return { y: window.scrollY, line: line.top + line.height / 2, button: button.top, list: list.top, bottom: list.bottom };
  }, y);
  const assertFirstLine = async (readingPage: Page) => {
    const start = await contentsPosition(readingPage);
    assert.ok(Math.abs(start.button + 12 - start.line) <= 1, `directory toggle aligns with the first line: ${JSON.stringify(start)}`);
    assert.equal(start.list - start.button, 37, 'the list follows the toggle with its original spacing');
    return start;
  };
  const assertScrollTopPosition = async (readingPage: Page) => {
    const position = await readingPage.$eval(scrollTop, button => {
      const bounds = button.getBoundingClientRect();
      const icon = button.querySelector('svg')!.getBoundingClientRect();
      return {
        right: document.documentElement.clientWidth - bounds.right,
        size: [bounds.width, bounds.height],
        icon: [icon.width, icon.height],
        bottom: window.innerHeight - bounds.bottom
      };
    });
    assert.deepEqual(position, { right: 16, bottom: 18, size: [40, 40], icon: [20, 20] },
      'the back-to-top button stays at the viewport edge independently of the article and directory widths');
  };
  const targetLink = `.meo-export-toc-link[href="#${encodeURIComponent('目标标题')}"]`;
  const readingLayout = () => page.evaluate(() => {
    const article = document.getElementById('meo-export-root')!.getBoundingClientRect();
    const resizer = document.querySelector('.meo-export-contents-resizer')!.getBoundingClientRect();
    return { left: article.left, width: article.width, right: article.right,
      viewport: document.documentElement.clientWidth, resizerRight: resizer.right };
  });
  const wideLayout = await readingLayout();
  assert.ok(wideLayout.left > wideLayout.resizerRight, 'the wide fixture has room for the directory in the left gutter');
  assert.ok(Math.abs(wideLayout.left + wideLayout.right - wideLayout.viewport) <= 1,
    `the open directory keeps the document centered across the viewport: ${JSON.stringify(wideLayout)}`);
  const assertCurrent = async (selector: string) => {
    await page.waitForSelector(`${selector}[aria-current="location"]`);
    assert.equal(await page.$$eval('[aria-current="location"]', nodes => nodes.length), 1);
  };
  assert.equal(await page.$eval(toggle, node => node.getAttribute('aria-label')), '收起目录');
  assert.equal(await page.$eval(toc, node => getComputedStyle(node).position), 'fixed');
  assert.equal(await page.$eval('.meo-export-toc-title', node => getComputedStyle(node).display), 'none');
  assert.deepEqual(await page.$eval(toggle, node => {
    const button = node.getBoundingClientRect();
    const icon = node.querySelector('.meo-export-contents-close-icon')!.getBoundingClientRect();
    const hiddenIcon = node.querySelector('.meo-export-contents-open-icon')!.getBoundingClientRect();
    return [button.width, button.height, icon.width, icon.height, hiddenIcon.width];
  }), [24, 24, 24, 24, 0]);
  const collapseStroke = await page.$eval(`${toggle} .meo-export-contents-close-icon path`, path => getComputedStyle(path).strokeWidth);
  const start = await assertFirstLine(page);
  const travel = start.button - 15;
  assert.ok(travel > 20);
  for (const y of [Math.floor(travel / 2), Math.ceil(travel), 480, Math.floor(travel / 3), 0]) {
    const position = await contentsPosition(page, y);
    assert.equal(position.y, y);
    assert.ok(Math.abs(position.button - Math.max(15, start.button - y)) <= 1,
      `directory moves with the article until pinned, in both directions: ${JSON.stringify(position)}`);
    assert.equal(position.list - position.button, 37);
    assert.equal(position.bottom, 720, 'the long directory uses the remaining viewport');
  }
  await page.click(toggle);
  assert.equal(await page.$eval(toggle, node => node.getBoundingClientRect().top), start.button);
  await page.click(toggle);
  await assertFirstLine(page);
  await page.mouse.move(900, 200);
  await checkContentsContrast(page, 'light');
  const divider = () => page.$eval(toc, node => {
    const line = getComputedStyle(node, '::after');
    return [line.backgroundColor, line.width];
  });
  const idleDivider = await divider();
  assert.equal(idleDivider[1], '1px');
  assert.notEqual(idleDivider[0], 'rgb(49, 109, 202)');
  const resizeOpacity = () => Promise.all([
    page.$eval(grip, node => getComputedStyle(node).opacity),
    page.$eval(toc, node => getComputedStyle(node, '::after').opacity)
  ]);
  const scrollbarThumb = () => page.$eval(contentsScrollport, node => getComputedStyle(node, '::-webkit-scrollbar-thumb').backgroundColor);
  assert.deepEqual(await resizeOpacity(), ['0', '0'], 'hovering the article hides the grip and divider');
  assert.equal(await scrollbarThumb(), 'rgba(0, 0, 0, 0)');
  await page.hover(toggle);
  assert.deepEqual(await resizeOpacity(), ['1', '1'], 'the close button is also inside the open directory');
  await page.mouse.move(90, 200);
  assert.deepEqual(await resizeOpacity(), ['1', '1'], 'hovering the directory reveals the grip and divider together');
  assert.deepEqual(await divider(), idleDivider, 'the divider stays subdued over the directory rows');
  assert.notEqual(await scrollbarThumb(), 'rgba(0, 0, 0, 0)');
  assert.equal(await page.$eval(contentsScrollport, node => getComputedStyle(node, '::-webkit-scrollbar').width), '5px');
  assert.equal(await page.$eval(contentsScrollport, node => getComputedStyle(node, '::-webkit-scrollbar-button').display), 'none');
  await page.mouse.move(900, 200);
  assert.equal(await scrollbarThumb(), 'rgba(0, 0, 0, 0)');
  const beforeWidth = await page.$eval(toc, node => node.getBoundingClientRect().width);
  const scrollportRight = await page.$eval(contentsScrollport, node => node.getBoundingClientRect().right);
  const handle = (await page.$(grip))!;
  const box = (await handle.boundingBox())!;
  const gripX = box.x + box.width / 2;
  const gripY = box.y + box.height / 2;
  assert.ok(Math.abs(gripY - 360) < 1 && box.height < 48, 'the grip is a small target at the middle of the directory edge');
  assert.ok(box.x >= scrollportRight, 'the entire resize target is outside the directory scrollbar');
  // Drag along the old full-height hitbox, away from the actual grip.
  await page.mouse.move(scrollportRight - 2, gripY - 65);
  assert.deepEqual(await divider(), idleDivider, 'hovering the edge away from the grip keeps the divider subdued');
  await page.mouse.down();
  await page.mouse.move(gripX + 60, gripY - 65, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.$eval(toc, node => node.getBoundingClientRect().width), beforeWidth);
  assert.deepEqual(await resizeOpacity(), ['0', '0'], 'leaving the directory hides the grip and divider');
  await page.click(targetLink);
  await assertCurrent(targetLink);
  assert.equal(page.url(), `${recipientUrl}#${encodeURIComponent('目标标题')}`);
  await page.waitForSelector(scrollTop, { visible: true });
  await assertScrollTopPosition(page);
  const targetTop = () => page.$eval('#目标标题', node => node.getBoundingClientRect().top);
  const beforeResizeTop = await targetTop();
  await page.mouse.move(scrollportRight - 2, gripY);
  assert.deepEqual(await divider(), idleDivider, 'hovering the scrollbar beside the grip keeps the divider subdued');
  await page.mouse.move(gripX, gripY, { steps: 4 });
  assert.deepEqual(await divider(), ['rgb(49, 109, 202)', '4px']);
  await page.mouse.down();
  await page.mouse.move(gripX + 110, gripY - 60, { steps: 5 });
  assert.deepEqual(await divider(), ['rgb(49, 109, 202)', '4px']);
  await page.mouse.up();
  await page.waitForFunction((selector, width) => document.querySelector(selector)!.getBoundingClientRect().width > width, {}, toc, beforeWidth + 100);
  assert.ok(Math.abs(await targetTop() - beforeResizeTop) <= 2, 'resizing keeps the reading position');
  const pushedLayout = await readingLayout();
  assert.equal(pushedLayout.width, wideLayout.width, 'the column retains its preset width when the sidebar and article both fit');
  assert.ok(pushedLayout.resizerRight > wideLayout.left && Math.abs(pushedLayout.left - pushedLayout.resizerRight) <= 1,
    `the wider directory pushes the article just far enough: ${JSON.stringify(pushedLayout)}`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), pushedLayout.viewport, 'wide content fits the reading column');
  await assertScrollTopPosition(page);
  await page.focus(grip);
  await page.keyboard.press('Home');
  assert.equal(await page.$eval(grip, node => node.getAttribute('aria-valuenow')), '192');
  assert.deepEqual(await resizeOpacity(), ['1', '1'], 'keyboard focus reveals the resize controls');
  await page.click(toggle);
  await page.waitForSelector(toc, { hidden: true });
  await page.hover(toggle);
  assert.equal(await page.$eval(grip, node => getComputedStyle(node).display), 'none', 'hovering the collapsed directory toggle cannot show the grip');
  assert.deepEqual(await resizeOpacity(), ['0', '0']);
  assert.equal(await page.$eval(toggle, node => node.getAttribute('aria-expanded')), 'false');
  assert.equal(await page.$eval(toggle, node => node.getAttribute('aria-label')), '展开目录');
  assert.equal(await page.$eval(`${toggle} .meo-export-contents-open-icon`, node => node.getBoundingClientRect().width), 24);
  assert.equal(await page.$eval(`${toggle} .meo-export-contents-open-icon path`, path => getComputedStyle(path).strokeWidth),
    collapseStroke, 'both directory toggle states use the same stroke width');
  assert.equal(await page.$eval(`${toggle} .meo-export-contents-close-icon`, node => node.getBoundingClientRect().width), 0);
  const closedLayout = await readingLayout();
  assert.equal(closedLayout.width, wideLayout.width);
  assert.ok(Math.abs(closedLayout.left + closedLayout.right - closedLayout.viewport) <= 1, 'closing the directory restores page centering');
  await assertScrollTopPosition(page);
  await page.click(toggle);
  assert.deepEqual(await resizeOpacity(), ['1', '1'], 'reopening the directory restores resize controls while hovered');
  await assertCurrent(targetLink);
  await page.evaluate(() => document.querySelector('#section-45')!.scrollIntoView());
  await assertCurrent('.meo-export-toc-link[href="#section-45"]');
  assert.equal(page.url(), `${recipientUrl}#${encodeURIComponent('目标标题')}`, 'reading does not write browser history');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await assertCurrent('.meo-export-toc-link[href="#last-section"]');
  assert.ok(await page.$eval('.meo-export-toc-link[aria-current]', node => {
    const item = node.getBoundingClientRect();
    const scrollport = node.closest('nav')!.querySelector(':scope > .meo-export-toc-list')!.getBoundingClientRect();
    return item.top >= scrollport.top && item.bottom <= scrollport.bottom + 1;
  }), 'the new active item is revealed in the directory scrollport');
  await page.click('.meo-export-toc-link[href="#closing-notes"]');
  await assertCurrent('.meo-export-toc-link[href="#closing-notes"]');
  await page.waitForSelector(scrollTop, { visible: true });
  assert.equal(await page.$eval(scrollTop, node => node.getAttribute('aria-label')), '回到顶部');
  const readingUrl = page.url();
  await page.click(scrollTop);
  await page.waitForSelector(scrollTop, { hidden: true });
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(page.url(), readingUrl, 'returning to the top preserves the URL');
  await assertCurrent('.meo-export-toc-link[href="#intro"]');
  await assertFirstLine(page);

  await page.setViewport({ width: 1200, height: 720 });
  await page.focus(grip);
  await page.keyboard.press('End');
  const constrainedLayout = await readingLayout();
  assert.ok(constrainedLayout.width < wideLayout.width, 'the column narrows when the full article and directory cannot both fit');
  assert.ok(Math.abs(constrainedLayout.left - constrainedLayout.resizerRight) <= 1
    && Math.abs(constrainedLayout.right - constrainedLayout.viewport) <= 1,
    `the constrained article fits beside the directory without overflow: ${JSON.stringify(constrainedLayout)}`);

  await page.setViewport({ width: 414, height: 740 });
  await page.waitForSelector(toc, { hidden: true });
  const compactLayout = await readingLayout();
  assert.equal(await page.$eval(toggle, node => node.getBoundingClientRect().top), 15, 'the compact toggle keeps its own header');
  await page.click(toggle);
  await page.waitForSelector(toc, { visible: true });
  const overlayLayout = await readingLayout();
  assert.deepEqual([overlayLayout.left, overlayLayout.width], [compactLayout.left, compactLayout.width],
    'the narrow directory overlays the reading area without moving it');
  assert.equal(await page.$eval(toc, node => getComputedStyle(node).borderRightWidth), '0px');
  assert.equal(await page.$eval(toc, node => getComputedStyle(node, '::after').display), 'none');
  assert.notEqual(await page.$eval(toc, node => getComputedStyle(node).boxShadow), 'none');
  await page.mouse.click(360, 190);
  await page.waitForSelector(toc, { hidden: true });
  await page.click(toggle);
  await page.click('.meo-export-toc-link[href="#section-2"]');
  await page.waitForSelector(toc, { hidden: true });
  assert.equal(page.url(), `${recipientUrl}#section-2`);
  await assertCurrent('.meo-export-toc-link[href="#section-2"]');
  await page.click(toggle);
  await page.keyboard.press('Escape');
  await page.waitForSelector(toc, { hidden: true });
  await page.waitForSelector(scrollTop, { visible: true });
  await assertScrollTopPosition(page);
  await page.emulateMediaType('print');
  assert.equal(await page.$eval(toc, node => getComputedStyle(node).position), 'static');
  assert.equal(await page.$eval(toggle, node => getComputedStyle(node).display), 'none');
  assert.equal(await page.$eval(scrollTop, node => getComputedStyle(node).display), 'none');
  assert.notEqual(await page.$eval('.meo-export-toc-title', node => getComputedStyle(node).display), 'none');

  const staticPage = await browser.newPage();
  await staticPage.setJavaScriptEnabled(false);
  await staticPage.goto(recipientUrl);
  assert.equal(await staticPage.$eval(toc, node => getComputedStyle(node).position), 'static');
  assert.equal(await staticPage.$(toggle), null);
  assert.equal(await staticPage.$eval(scrollTop, node => getComputedStyle(node).display), 'none');
  for (const [selector, id] of [
    [targetLink, '目标标题'], [`a:not(.meo-export-toc-link)[href="#${encodeURIComponent('目标标题')}"]`, '目标标题'],
    ['a#fnref-1', 'fn-1'], ['.footnote-backref', 'fnref-1']
  ] as const) {
    await staticPage.goto(recipientUrl);
    await Promise.all([staticPage.waitForNavigation(), staticPage.click(selector)]);
    assert.equal(staticPage.url(), `${recipientUrl}#${encodeURIComponent(id)}`);
  }
  await staticPage.close();

  for (const includeTableOfContents of [false, true]) {
    const scrollbarPage = await browser.newPage();
    await scrollbarPage.setViewport({ width: 1000, height: 640 });
    const reading = await exportRuntime.renderExportHtmlDocument({
      readingSnapshot: {
        ...lightRenderedSnapshot,
        preset: 'whitey',
        text: ['# Intro', ...sections.slice(0, 4)].join('\n\n'),
        environment: { ...lightRenderedSnapshot.environment, previewSourceColoring: false }
      },
      sourceDocumentPath: path.join(exportDirectory, 'reading.md'),
      outputFilePath: path.join(exportDirectory, 'reading.html'),
      target: 'html',
      mermaidRuntimeSrc: '',
      baseHref: pathToFileURL(`${exportDirectory}${path.sep}`).href,
      title: 'Native document scrollbar',
      includeTableOfContents
    });
    await scrollbarPage.setContent(reading.htmlDocument);
    await assertNativeDocumentScrollbar(scrollbarPage);
    assert.equal(Boolean(await scrollbarPage.$(toc)), includeTableOfContents);
    if (includeTableOfContents) {
      await assertFirstLine(scrollbarPage);
      assert.equal(await scrollbarPage.$eval(scrollTop, node => getComputedStyle(node).display), 'none');
    } else {
      assert.doesNotMatch(reading.htmlDocument, /meo-export-scroll-top|data-meo-export-contents-runtime/);
    }
    await scrollbarPage.mouse.move(650, 300);
    await scrollbarPage.mouse.wheel({ deltaY: 360 });
    await scrollbarPage.waitForFunction(() => document.scrollingElement === document.documentElement && window.scrollY > 0);
    if (!includeTableOfContents) {
      assert.equal(await scrollbarPage.$(scrollTop), null, 'Plain HTML remains free of reading controls after scrolling');
      await scrollbarPage.close();
      continue;
    }
    await scrollbarPage.waitForSelector(scrollTop, { visible: true });
    assert.equal(await scrollbarPage.$eval(scrollTop, node => node.getAttribute('aria-label')), 'Back to top');
    await assertScrollTopPosition(scrollbarPage);
    await scrollbarPage.focus(scrollTop);
    await scrollbarPage.keyboard.press('Enter');
    await scrollbarPage.waitForSelector(scrollTop, { hidden: true });
    assert.deepEqual(await scrollbarPage.evaluate(() => [window.scrollY, document.activeElement?.id]), [0, 'meo-export-root']);
    await scrollbarPage.close();
  }

  // A reader can resize tables even when there are no headings to form a sidebar.
  const tableText = '| Item | Details |\n|---|---|\n| One | Two |';
  const readingTables = async (enhanced: boolean, preset: 'default' | 'github-readme' = 'default', diagram = false) => {
    const { htmlDocument } = await exportRuntime.renderExportHtmlDocument({
      readingSnapshot: {
        ...lightRenderedSnapshot, preset,
        text: [tableText, tableText, '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td colspan="2">Both</td></tr></tbody></table>',
          ...(diagram ? ['~~~mermaid\ngraph TD\n A-->B\n~~~'] : [])].join('\n\n'),
        tableLayouts: [{ line: 1, columns: [{ share: 40 }, { share: 60 }], widthPercent: 64 }]
      },
      sourceDocumentPath: path.join(exportDirectory, 'tables.md'),
      outputFilePath: path.join(exportDirectory, 'tables.html'),
      target: 'html', mermaidRuntimeSrc: '', title: 'Tables', includeTableOfContents: enhanced,
      mermaidRuntimeDirectory: diagram ? path.resolve('webview/dist/mermaid') : undefined
    });
    return htmlDocument;
  };
  const readingPage = await browser.newPage();
  const tableErrors: string[] = [];
  readingPage.on('pageerror', error => tableErrors.push(String(error)));
  await readingPage.setViewport({ width: 920, height: 650 });
  const tablePath = path.join(exportDirectory, 'tables.html');
  const openTables = async (html: string) => {
    await fs.promises.writeFile(tablePath, html);
    await readingPage.goto(pathToFileURL(tablePath).href);
    assert.equal(await readingPage.$(toc), null);
  };
  const geometry = (index = 0) => readingPage.$$eval('#meo-export-root table', (tables, i) => {
    const table = tables[i] as HTMLTableElement;
    const rect = table.getBoundingClientRect();
    const first = table.rows[0].cells[0].getBoundingClientRect();
    return { first: first.width, end: first.right, y: first.top + first.height / 2, right: rect.right,
      width: rect.width, available: table.parentElement!.clientWidth };
  }, index);
  const drag = async (index: number, distance: number, outer = false) => {
    const before = await geometry(index);
    const x = (outer ? before.right : before.end) - 1;
    await readingPage.mouse.move(x, before.y);
    await readingPage.mouse.down();
    await readingPage.mouse.move(x + distance, before.y, { steps: 5 });
    const during = await geometry(index);
    await readingPage.mouse.up();
    return during;
  };
  // Stop the parser at two reproducible boundaries instead of racing a fast local load.
  for (const enhanced of [false, true]) {
    const html = await readingTables(enhanced, 'default', true);
    const endOfArticle = html.indexOf('</main>');
    const diagramStart = html.indexOf('<script data-meo-export-mermaid-runtime');
    assert.ok(endOfArticle > 0 && diagramStart > endOfArticle);
    await readingPage.setContent(html.slice(0, endOfArticle));
    const initial = await geometry();
    assert.ok(initial.width > 0 && initial.width < initial.available / 2 && initial.first < initial.width / 2,
      'Before scripts run, short tables use content widths instead of equal full-width tracks');
    await readingPage.setContent(html.slice(0, diagramStart));
    const fitted = await geometry();
    assert.ok(Math.abs(fitted.width / fitted.available - 0.64) < 0.01 && Math.abs(fitted.first / fitted.width - 0.4) < 0.01,
      'The exported proportions must be applied before the embedded diagram payload is parsed');
  }
  await openTables(await readingTables(false));
  const original = await geometry();
  assert.ok(Math.abs(original.width / original.available - 0.64) < 0.01);
  assert.ok(Math.abs(original.first / original.width - 0.4) < 0.01);
  assert.deepEqual(await drag(0, 45), original, 'Plain HTML keeps the authored widths');
  assert.deepEqual(await geometry(), original);
  const enhancedTables = await readingTables(true);
  await openTables(enhancedTables);
  assert.ok(await readingPage.$(scrollTop), 'Enhanced reading controls do not require headings');
  assert.deepEqual(await geometry(), original);
  const other = await geometry(1);
  const raw = await geometry(2);
  assert.deepEqual(await drag(2, 25), raw, 'An authored HTML table is not draggable');
  const hoverAt = async (offset: number) => {
    const x = original.end + offset, y = original.y;
    await readingPage.mouse.move(x, y);
    return readingPage.evaluate((x, y) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, x, y);
  };
  assert.notEqual(await hoverAt(-4), 'col-resize');
  assert.equal(await hoverAt(-1), 'col-resize', 'The resize cursor is immediate');
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(await hoverAt(4), 'col-resize', 'The visible guide tolerates small movements across the divider');
  assert.notEqual(await hoverAt(7), 'col-resize');
  assert.notEqual(await hoverAt(4), 'col-resize', 'Returning from outside requires a precise hit again');
  assert.ok(Math.abs((await drag(0, 45)).first - original.first - 45) < 2);
  const inner = await geometry();
  assert.ok(Math.abs(inner.first - original.first - 45) < 2);
  await drag(0, 35, true);
  const wider = await geometry();
  assert.ok(Math.abs(wider.width - inner.width - 35) < 2 && Math.abs(wider.first - inner.first) < 2);
  assert.deepEqual(await geometry(1), other);
  await readingPage.setViewport({ width: 710, height: 650 });
  await readingPage.waitForFunction(ratio => {
    const table = document.querySelector('#meo-export-root table')!;
    return Math.abs(table.getBoundingClientRect().width / table.parentElement!.clientWidth - ratio) < 0.01;
  }, {}, wider.width / wider.available);
  const resized = await geometry();
  assert.ok(Math.abs(resized.first / resized.width - wider.first / wider.width) < 0.01);
  await readingPage.mouse.click(resized.end - 1, resized.y, { count: 2 });
  const restored = await geometry();
  assert.ok(Math.abs(restored.width / restored.available - 0.64) < 0.01 && Math.abs(restored.first / restored.width - 0.4) < 0.01,
    'Double-click restores the exported sizing, not the natural widths');
  await drag(0, 40);
  assert.ok((await geometry()).first > restored.first + 35);
  await readingPage.reload();
  assert.deepEqual(await geometry(), restored);
  assert.equal(await fs.promises.readFile(tablePath, 'utf8'), enhancedTables);
  await openTables(await readingTables(true, 'github-readme'));
  assert.ok(await readingPage.$(scrollTop));
  const native = await geometry();
  assert.deepEqual(await drag(0, 35), native, 'GitHub README preserves native sizing even in enhanced HTML');
  const viewer = 'dialog.meo-viewer[open]';
  const launch = 'button.meo-img-open';
  const imageArticle = async (text: string, enhanced = true, github = false) => (await exportRuntime.renderExportHtmlDocument({
    readingSnapshot: { ...lightRenderedSnapshot, text, preset: github ? 'github-readme' : 'default' },
    sourceDocumentPath: path.resolve('example.md'), outputFilePath: tablePath, target: 'html',
    mermaidRuntimeSrc: '', title: 'Images', includeTableOfContents: enhanced
  })).htmlDocument;
  const firstImage = '![First](docs/readme/en/export-formats.png)';
  const linkedImage = '[![Linked](docs/readme/zh-cn/export-formats.png)](#destination)';
  const spacer = 'Reading position.\n\n'.repeat(45);
  const article = [spacer, firstImage, spacer, linkedImage, spacer, firstImage, spacer].join('\n\n');
  const plainImages = await imageArticle(article, false);
  const gallery = await imageArticle(article);
  for (const html of [plainImages, enhancedTables]) {
    assert.doesNotMatch(html, /meo-viewer|meo-img-open|data-meo-export-image-viewer/);
  }
  assert.equal(gallery.match(/data-meo-export-image-viewer/g)?.length, 1);
  assert.equal(gallery.match(/data:image\/png;base64,/g)?.length, plainImages.match(/data:image\/png;base64,/g)?.length,
    'The viewer must not duplicate image payloads');
  await openTables(gallery);
  await readingPage.click('#meo-export-root p', { count: 3 });
  assert.match(await readingPage.evaluate(() => window.getSelection()?.toString() ?? ''), /Reading position/,
    'Reader controls must not disable selection of article text');
  await readingPage.evaluate(() => window.getSelection()?.removeAllRanges());
  const first = '#meo-export-root img[alt="First"]';
  const linked = '#meo-export-root a img';
  const position = () => readingPage.evaluate(() => scrollY);
  const action = (label: string) => readingPage.click(viewer + ' button[aria-label="' + label + '"]');
  const counter = () => readingPage.$eval(viewer + ' span', el => el.textContent);
  const closed = () => readingPage.waitForFunction(() => !document.querySelector('dialog[open]') && !document.documentElement.style.overflow);
  await readingPage.$eval(first, el => el.scrollIntoView({ block: 'center' }));
  const startY = await position();
  await readingPage.click(first);
  assert.equal(await counter(), '1 / 3');
  assert.ok(await readingPage.$eval(viewer + ' div', imageViewerIcons));
  const toolbarColor = await readingPage.$eval(viewer + ' div', el => getComputedStyle(el).backgroundColor);
  assert.match(toolbarColor, /^rgb\(/, 'The exported toolbar has an opaque surface');
  assert.ok(await readingPage.$$eval(viewer + ' button:not(.locate)', buttons =>
    buttons.every(button => getComputedStyle(button).backgroundColor === 'rgba(0, 0, 0, 0)')),
    'Idle and disabled icons must not paint a second background over the toolbar');
  assert.equal(await readingPage.$eval(viewer + ' .locate', el => (el as HTMLElement).hidden), true);
  const imageRect = () => readingPage.$eval('dialog.meo-viewer img', el => el.getBoundingClientRect().toJSON());
  const fitted = await imageRect();
  const px = Math.round(fitted.x + fitted.width * .3), py = Math.round(fitted.y + fitted.height * .4);
  await readingPage.mouse.move(px, py);
  await readingPage.mouse.wheel({ deltaY: -100 });
  await readingPage.waitForFunction(w => document.querySelector('dialog img')!.getBoundingClientRect().width > w, {}, fitted.width);
  const enlarged = await imageRect();
  assert.ok(Math.abs((px - enlarged.x) / enlarged.width - (px - fitted.x) / fitted.width) < .001);
  assert.ok(Math.abs((py - enlarged.y) / enlarged.height - (py - fitted.y) / fitted.height) < .001);
  await readingPage.mouse.down();
  await readingPage.mouse.move(px + 40, py + 30);
  await readingPage.mouse.up();
  assert.ok(Math.abs((await imageRect()).x - enlarged.x - 40) < 1);
  await action('Fit to window');
  assert.deepEqual(await imageRect(), fitted);
  await action('Zoom in');
  assert.ok((await imageRect()).width > fitted.width);
  await action('Zoom out');
  assert.ok(Math.abs((await imageRect()).width - fitted.width) < 1);
  await readingPage.keyboard.press('ArrowRight');
  assert.equal(await counter(), '2 / 3');
  assert.equal(await readingPage.$eval(viewer + ' img', el => el.getAttribute('alt')), 'Linked');
  await readingPage.mouse.move(0, 0);
  const buttonColor = (selector: string) => readingPage.$eval(viewer + ' ' + selector, el => getComputedStyle(el).backgroundColor);
  assert.equal(await buttonColor('.locate'), toolbarColor);
  await readingPage.hover(viewer + ' button[aria-label="Zoom in"]');
  const hoverColor = await buttonColor('button[aria-label="Zoom in"]');
  assert.notEqual(hoverColor, toolbarColor);
  assert.notEqual(hoverColor, 'rgba(0, 0, 0, 0)');
  await readingPage.hover(viewer + ' .locate');
  assert.equal(await buttonColor('.locate'), hoverColor, 'Show in document shares the icon hover background');
  assert.ok(await readingPage.$eval(viewer + ' .locate', button => {
    const toolbar = getComputedStyle(button.parentElement!);
    return toolbar.boxShadow !== 'none' && getComputedStyle(button).boxShadow === toolbar.boxShadow;
  }), 'Show in document shares the exported toolbar shadow');
  for (const control of ['button[aria-label="Zoom in"]', 'span']) {
    await readingPage.click(viewer + ' ' + control, { count: 3 });
    assert.equal(await readingPage.evaluate(() => window.getSelection()?.toString()), '',
      'Rapid clicks must not select the counter or Show in document');
  }
  assert.ok((await imageRect()).width > fitted.width, 'Zoom controls still respond to repeated clicks');
  await action('Next image');
  assert.equal(await counter(), '3 / 3');
  await readingPage.keyboard.press('ArrowLeft');
  assert.equal(await counter(), '2 / 3');
  await readingPage.keyboard.press('Escape');
  await closed();
  assert.equal(await position(), startY, 'Closing retains the original reading position');
  await readingPage.click(first);
  await readingPage.keyboard.press('ArrowRight');
  await action('Show in document');
  await closed();
  assert.ok(await readingPage.$eval(linked, el => Math.abs(el.getBoundingClientRect().top + el.getBoundingClientRect().height / 2 - innerHeight / 2) < 2));
  await readingPage.click(linked);
  assert.ok(readingPage.url().endsWith('#destination'), 'Linked images keep their original navigation');
  assert.equal(await readingPage.$(viewer), null);
  await readingPage.hover(linked);
  assert.deepEqual(await readingPage.$eval(launch, button => {
    const icon = button.querySelector('svg')!.getBoundingClientRect();
    return [button.offsetWidth, button.offsetHeight, icon.width, icon.height];
  }), [24, 24, 15, 15], 'The compact launcher stays distinct from the fullscreen toolbar');
  await readingPage.click(launch);
  assert.equal(await counter(), '2 / 3');
  await action('Previous image');
  assert.equal(await counter(), '1 / 3');
  await action('Close');
  await closed();
  // Reuse decoded content so the three-digit gallery adds no exported payloads.
  await readingPage.$eval(first, async first => {
    const root = document.getElementById('meo-export-root')!;
    const copies = Array.from({ length: 97 }, () => first.cloneNode() as HTMLImageElement);
    root.append(...copies);
    await Promise.all(copies.map(image => image.decode()));
    copies[95].click();
  });
  assert.equal(await counter(), '99 / 100');
  const atNinetyNine = await readingPage.$eval(viewer + ' span', imageCounterGeometry);
  await action('Next image');
  assert.equal(await counter(), '100 / 100');
  assert.deepEqual(await readingPage.$eval(viewer + ' span', imageCounterGeometry), atNinetyNine);
  await action('Close');
  await closed();
  await openTables(await imageArticle(firstImage, true, true));
  await readingPage.focus(first);
  await readingPage.keyboard.press('Enter');
  assert.equal(await readingPage.$$eval(viewer + ' button', nodes => nodes.filter(el => el.getClientRects().length).length), 4);
  await readingPage.mouse.click(3, 3);
  await closed();
  const small = '<img src="docs/readme/en/export-formats.png" alt="Small" width="32">';
  await openTables(await imageArticle('| Screenshot |\n| --- |\n| ' + small + ' |'));
  const thumbnail = '#meo-export-root td img';
  await readingPage.hover(thumbnail);
  const smallBounds = (await (await readingPage.$(thumbnail))!.boundingBox())!;
  const buttonBounds = (await (await readingPage.$(launch))!.boundingBox())!;
  assert.ok(buttonBounds.x >= smallBounds.x + smallBounds.width - 1, 'The launcher must not cover a tiny thumbnail');
  const centerY = buttonBounds.y + buttonBounds.height / 2;
  assert.ok(Math.abs(centerY - smallBounds.y - smallBounds.height / 2) < 1, 'Center the launcher beside a tiny thumbnail');
  await readingPage.mouse.move(buttonBounds.x + buttonBounds.width / 2, centerY, { steps: 8 });
  await readingPage.click(launch);
  assert.ok((await imageRect()).width > smallBounds.width * 3, 'Fit uses the original image, not the table thumbnail dimensions');
  await action('Close');
  await closed();
  assert.deepEqual(tableErrors, []);
  await readingPage.close();

  const dark = await exportRuntime.renderExportHtmlDocument({
    readingSnapshot: {
      ...lightRenderedSnapshot,
      appearance: 'dark',
      text: 'Opening paragraph before the first heading.\n\n# Intro\n\n## Setup\n\n### Details\n\n## Reference',
      environment: { ...lightRenderedSnapshot.environment, previewSourceColoring: false }
    },
    sourceDocumentPath: path.join(exportDirectory, 'dark.md'),
    outputFilePath: path.join(exportDirectory, 'dark.html'),
    target: 'html',
    mermaidRuntimeSrc: '',
    baseHref: pathToFileURL(`${exportDirectory}${path.sep}`).href,
    title: 'Dark directory',
    includeTableOfContents: true
  });
  const darkPage = await browser.newPage();
  await darkPage.setViewport({ width: 728, height: 720 });
  await darkPage.setContent(dark.htmlDocument);
  await darkPage.waitForSelector(toc, { visible: true });
  const paragraphStart = await assertFirstLine(darkPage);
  await darkPage.addStyleTag({ content: '#meo-export-root { padding-top: 96px; }' });
  assert.ok((await assertFirstLine(darkPage)).button > paragraphStart.button, 'layout changes realign the short directory');
  assert.equal(await darkPage.$eval(toggle, node => node.getAttribute('aria-label')), 'Hide contents');
  await checkContentsContrast(darkPage, 'dark');
  await darkPage.setViewport({ width: 414, height: 720 });
  await darkPage.waitForSelector(toc, { hidden: true });
  await darkPage.click(toggle);
  await checkContentsContrast(darkPage, 'dark');
  assert.ok(await darkPage.$eval(toc, node => {
    const style = getComputedStyle(node);
    return style.backgroundColor !== getComputedStyle(document.body).backgroundColor && style.boxShadow !== 'none';
  }), 'the dark overlay has a raised surface and a shadow');
  await darkPage.close();

  console.log('Export theme fidelity checks passed');
} finally {
  await browser.close();
  await fs.promises.rm(tableOfContentsTempDir, { recursive: true, force: false });
}
