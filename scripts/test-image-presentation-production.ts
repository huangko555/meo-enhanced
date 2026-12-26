import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeTestBrowser, launchTestBrowser } from './browser-test-helpers';
import { checkBlockMenuOverflow, checkShortBlockMenu } from './block-menu-checks';
import { assessLargeDocument } from '../src/foundation/largeDocument';

const repoRoot = path.resolve(import.meta.dir, '..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meo-image-presentation-production-'));

async function checkFractionalImageMenus() {
  // A viewport scale alone only scales the screenshot. Use fractional layout
  // pixels and real scrollbars, including at the height where only the rows fit.
  const browser = await launchTestBrowser(undefined, 1.8, true);
  try {
    for (const large of [false, true]) {
      const page = await browser.newPage();
      const viewport = { width: 480, height: 224, deviceScaleFactor: 1.8 };
      await page.setViewport(viewport);
      await page.setContent('<!doctype html><style>:root {--vscode-font-family:"Segoe UI",sans-serif}</style><div id="app"></div>');
      await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
      await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });
      const text = (large ? '| A | B |\n|---|---|\n| ![sample](sample.svg) | Item |' : '![sample](sample.svg)')
        + '\n\n' + 'More text\n'.repeat(large ? 8100 : 32);
      assert.equal(assessLargeDocument(text).boundedEditorWork, large);
      const bounded = await page.evaluate(text => {
        const harness = (window as any).TableStabilityHarness;
        harness.applyUiTheme('dark', false);
        harness.setImageSrcResolver(() => 'data:image/svg+xml,' + encodeURIComponent(
          '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="teal"/></svg>'));
        const editor = harness.createEditor({ parent: document.getElementById('app'), text, initialMode: 'live',
          uiLanguage: 'zh-CN', onApplyChanges() {} });
        return harness.usesLargeDocumentDerivedWorkBudget(editor.view.state);
      }, text);
      assert.equal(bounded, large);
      const trigger = '.meo-md-image .meo-block-more';
      await page.waitForSelector('.meo-md-image-img', { visible: true });
      await page.hover('.meo-md-image-img');
      assert.equal(await page.$('.meo-md-image-controls [role=menuitem]'), null,
        'Reading or hovering an image must not build its unopened action menu');
      await page.click(trigger);
      const firstItems = await page.$$eval('.meo-md-image-controls [role=menuitem]', items => items.length);
      assert.ok(firstItems > 0);
      await checkBlockMenuOverflow(page.mainFrame(), false);
      await page.keyboard.press('Escape');
      await page.setViewport({ ...viewport, height: 165 });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await checkShortBlockMenu(page, page.mainFrame(), trigger);
      assert.equal(await page.$$eval('.meo-md-image-controls [role=menuitem]', items => items.length), firstItems,
        'Reopening the same image menu must not duplicate commands');
      if (!large) {
        const session = await page.createCDPSession();
        await session.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
        assert.ok(await page.evaluate(() => matchMedia('(forced-colors: active)').matches));
        await checkShortBlockMenu(page, page.mainFrame(), trigger);
      }
      await page.close();
    }
  } finally { await closeTestBrowser(browser); }
}

async function main(): Promise<void> {
  const collectTypeScript = (directory: string): string[] => fs.readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) => {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectTypeScript(target);
      return entry.isFile() && entry.name.endsWith('.ts') ? [target] : [];
    });
  const productionTree = collectTypeScript(path.join(repoRoot, 'webview', 'src'))
    .map((file) => fs.readFileSync(file, 'utf8'))
    .join('\n');
  const editorSource = fs.readFileSync(path.join(repoRoot, 'webview', 'src', 'editor.ts'), 'utf8');
  const imageSource = fs.readFileSync(path.join(repoRoot, 'webview', 'src', 'helpers', 'images.ts'), 'utf8');
  const tableSource = fs.readFileSync(path.join(repoRoot, 'webview', 'src', 'helpers', 'tables.ts'), 'utf8');
  assert.equal((editorSource.match(/createImagePresentationResourcePool\(/g) ?? []).length, 1);
  assert.equal((editorSource.match(/createImagePresentationFactory\(/g) ?? []).length, 1);
  assert.equal(
    (productionTree.match(/from ['"].*imagePresentationAdapter['"]/g) ?? []).length,
    1,
    'only Editor Bootstrap may import the concrete image presentation factory/Adapter'
  );
  assert.equal((productionTree.match(/createImagePresentationApplication\(\);/g) ?? []).length, 1);
  assert.equal((productionTree.match(/createImagePresentationRuntime\(\{/g) ?? []).length, 1);
  assert.equal((productionTree.match(/createCodeMirrorDomImagePresentationAdapter\(\{/g) ?? []).length, 1);
  assert.equal(editorSource.includes('imagePresentationFactoryFacet.of(imagePresentationFactory)'), true);
  assert.equal(editorSource.includes('imagePresentationFactory.externalDocumentPresented()'), true);
  assert.equal(editorSource.includes('imagePresentationResourcePool.dispose()'), true);
  const release = editorSource.match(/const releasePresentationResources = \(\) => \{([^{}]*)\};/)?.[1] ?? '';
  assert.match(release, /imagePresentationFactory\.dispose\(\);\s*imagePresentationResourcePool\.dispose\(\);/,
    'close the factory handles before disposing the shared Pool');
  assert.match(editorSource, /yield \(\) => \{\s*releasePresentationResources\(\);/,
    'discarding the unmounted editor must close its resources');
  assert.match(editorSource, /view\.destroy\(\);\s*releasePresentationResources\(\);/,
    'destroy mounted Widgets before closing their resources');
  assert.equal(editorSource.split('releasePresentationResources();').length - 1, 2);
  assert.equal(
    tableSource.includes('disposeImagePresentations(previewEl)'),
    true,
    'nested table images must dispose their presentation handles before DOM replacement'
  );
  assert.equal(imageSource.includes("from '../adapters/imagePresentationRuntime'"), false);
  assert.equal(imageSource.includes("from '../editor/imagePresentationAdapter'"), false);
  for (const legacyOwner of [
    'preloadImage',
    'setImageSource',
    'showLoadedImage',
    'pendingImageResolvers',
    'pendingImageLoads',
    'activeImageLoads',
    'queuedImageLoads',
    'imageSrcCache',
    'loadedImages',
    'failedImages'
  ]) {
    assert.equal(imageSource.includes(legacyOwner), false, `${legacyOwner} must not return to production`);
  }

  const build = await Bun.build({
    entrypoints: [path.join(repoRoot, 'scripts', 'test-table-stability-entry.ts')],
    outdir: tempDir,
    target: 'browser',
    format: 'iife',
    naming: 'bundle.js'
  });
  if (!build.success) throw new Error(build.logs.map(String).join('\n'));

  await checkFractionalImageMenus();
  const browser = await launchTestBrowser();
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1000, height: 700, deviceScaleFactor: 1 });
    await page.setContent('<!doctype html><div id="app"></div><button id="keyboard-end">Keyboard end</button>');
    await page.addStyleTag({ path: path.join(repoRoot, 'webview', 'src', 'styles.css') });
    await page.addScriptTag({ path: path.join(tempDir, 'bundle.js') });

    await page.evaluate(() => {
      const harness = (window as any).TableStabilityHarness;
      const svg = (label: string, color: string) => (
        `data:image/svg+xml,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="${color}"/><text x="8" y="42">${label}</text></svg>`
        )}`
      );
      const resolutions = new Map<string, number>();
      const pendingRefreshes: Array<(value: string | null) => void> = [];
      harness.setImageSrcResolver((url: string) => {
        const count = (resolutions.get(url) ?? 0) + 1;
        resolutions.set(url, count);
        if (url === 'first.png' && count > 1) {
          return new Promise<string | null>((resolve) => pendingRefreshes.push(resolve));
        }
        return svg(`${url}:v1`, '#68a');
      });
      (window as any).__imageRefresh = { resolutions, pendingRefreshes, svg };
      (window as any).__imageHoverEditor = harness.createEditor({
        parent: document.getElementById('app')!,
        text: '![first](first.png) ![second](second.png)',
        initialMode: 'live',
        onApplyChanges() {}
      });
    });
    await page.waitForSelector('.meo-md-image-controls');

    const readHoverState = () => page.$$eval('.meo-md-image', (images) => images.map((image) => {
      const controls = image.querySelector<HTMLElement>('.meo-md-image-controls');
      return {
        hovered: image.matches(':hover'),
        opacity: Number.parseFloat(getComputedStyle(controls!).opacity)
      };
    }));
    const settleControlAnimations = () => page.$$eval('.meo-md-image-controls', async (controls) => {
      const animations = controls.flatMap((control) => control.getAnimations({ subtree: true }));
      await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    });
    const readImagePoint = (index: number) => page.$$eval('.meo-md-image-img', (images, targetIndex) => {
      const rect = images[targetIndex]!.getBoundingClientRect();
      return { x: rect.left + 8, y: rect.bottom - 8 };
    }, index);

    assert.deepEqual(await readHoverState(), [
      { hovered: false, opacity: 0 },
      { hovered: false, opacity: 0 }
    ], 'loaded Live image controls should start hidden');

    const firstImagePoint = await readImagePoint(0);
    await page.mouse.move(firstImagePoint.x, firstImagePoint.y);
    assert.deepEqual((await readHoverState())[0], { hovered: true, opacity: 1 },
      'An image moving under the pointer must expose its controls without a separate opacity animation');
    await settleControlAnimations();
    assert.deepEqual(await readHoverState(), [
      { hovered: true, opacity: 1 },
      { hovered: false, opacity: 0 }
    ], 'only the currently hovered image should expose controls');

    const firstToolbar = await page.$eval('.meo-md-image-controls', controls => {
      const rect = controls.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
    await page.mouse.move(firstToolbar.x, firstToolbar.y);
    await settleControlAnimations();
    assert.deepEqual(await readHoverState(), [
      { hovered: true, opacity: 1 },
      { hovered: false, opacity: 0 }
    ], 'moving from an image into its controls should keep that toolbar visible');

    await page.focus('#keyboard-end');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Tab');
    await page.keyboard.up('Shift');
    const keyboardFocusedControl = await page.evaluate(() => ({
      label: document.activeElement?.getAttribute('aria-label') ?? '',
      isImageControl: document.activeElement?.classList.contains('meo-md-image-control-btn') ?? false
    }));
    assert.deepEqual(keyboardFocusedControl, {
      label: 'More actions',
      isImageControl: true
    }, 'Shift+Tab should reach the last image control through the browser focus order');

    const focusedImagePoint = await readImagePoint(1);
    await page.mouse.move(focusedImagePoint.x, focusedImagePoint.y);
    await settleControlAnimations();
    assert.deepEqual(await readHoverState(), [
      { hovered: false, opacity: 0 },
      { hovered: true, opacity: 1 }
    ], 'keyboard focus should not change the toolbar shown by a real image Hover');

    await page.mouse.move(1, 1);
    await settleControlAnimations();
    assert.deepEqual(await readHoverState(), [
      { hovered: false, opacity: 0 },
      { hovered: false, opacity: 0 }
    ], 'leaving the image and controls should hide the toolbar even while its control retains focus');

    const competingImagePoint = await readImagePoint(0);
    await page.mouse.move(competingImagePoint.x, competingImagePoint.y);
    await settleControlAnimations();
    assert.deepEqual(await readHoverState(), [
      { hovered: true, opacity: 1 },
      { hovered: false, opacity: 0 }
    ], 'keyboard focus on another image must not compete with the current mouse Hover owner');

    const firstSourceBeforeRefresh = await page.$eval(
      '.meo-md-image:first-of-type .meo-md-image-img',
      (image) => image.getAttribute('src') ?? ''
    );
    const refreshFirst = async () => {
      await page.$eval('.meo-md-image:first-of-type .meo-block-more', trigger => (trigger as HTMLButtonElement).click());
      await page.click('.meo-md-image:first-of-type .meo-block-menu:popover-open button[aria-label="Refresh this image"]');
    };
    await refreshFirst();
    await page.waitForFunction(() => (
      (window as any).__imageRefresh.resolutions.get('first.png') === 2
    ));
    assert.equal(
      await page.$eval('.meo-md-image:first-of-type .meo-md-image-img', (image) => image.getAttribute('src') ?? ''),
      firstSourceBeforeRefresh,
      'a pending refresh must keep the current image painted'
    );
    assert.equal(
      await page.evaluate(() => (window as any).__imageRefresh.resolutions.get('second.png')),
      1,
      'refreshing one image must not invalidate unrelated image resources'
    );
    await page.evaluate(() => {
      const state = (window as any).__imageRefresh;
      state.pendingRefreshes.shift()?.(state.svg('first.png:v2', '#6a8'));
    });
    await page.waitForFunction(() => (
      document.querySelector<HTMLImageElement>('.meo-md-image:first-of-type .meo-md-image-img')
        ?.getAttribute('src')?.includes('first.png%3Av2')
    ));
    const refreshedSource = await page.$eval(
      '.meo-md-image:first-of-type .meo-md-image-img',
      (image) => image.getAttribute('src') ?? ''
    );
    assert.notEqual(refreshedSource, firstSourceBeforeRefresh);

    await refreshFirst();
    await page.waitForFunction(() => (
      (window as any).__imageRefresh.resolutions.get('first.png') === 3
    ));
    await page.evaluate(() => (window as any).__imageRefresh.pendingRefreshes.shift()?.(null));
    await page.waitForFunction(() => (
      document.querySelector<HTMLButtonElement>(
        '.meo-md-image:first-of-type button[aria-label="Refresh this image"]'
      )?.getAttribute('aria-disabled') === 'false'
    ));
    assert.ok(await page.$('.meo-md-image:first-of-type [role=status]'), 'Failed refresh offers a nearby retry message');
    assert.equal(
      await page.$eval('.meo-md-image:first-of-type .meo-md-image-img', (image) => image.getAttribute('src') ?? ''),
      refreshedSource,
      'a failed refresh must keep the last successfully loaded image'
    );

    await page.evaluate(() => {
      const scope = window as any;
      // This page uses about:blank. Provide the clipboard boundary while exercising real canvas encoding.
      scope.ClipboardItem ??= class {
        constructor(private readonly payload: Record<string, Promise<Blob>>) {}
        getType(type: string) { return this.payload[type]; }
      };
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
        writeText(text: string) { scope.__imageAddress = text; },
        async write(items: ClipboardItem[]) {
          const blob = await items[0]!.getType('image/png');
          const bitmap = await createImageBitmap(blob);
          scope.__imageSize = [bitmap.width, bitmap.height];
          bitmap.close();
        }
      } });
    });
    const second = '.meo-md-image:has(img[alt=second])';
    await page.hover(second + ' img');
    await page.click(second + ' .meo-block-more');
    await page.click('.meo-block-menu:popover-open .meo-copy-picture-btn');
    await page.waitForFunction(() => (window as any).__imageSize, { timeout: 3000 });
    assert.deepEqual(await page.evaluate(() => (window as any).__imageSize), [160, 80]);

    // Use the real picker and save transport. Only the selected reference may change.
    await page.evaluate(() => {
      const harness = (window as any).TableStabilityHarness;
      harness.initializeImageHandling({ postMessage(message: any) {
        if (message.type === 'copyImageAbsolutePath') (window as any).__copyPath = message;
        if (message.type !== 'saveImageFromClipboard') return;
        (window as any).__replacementData = message.imageData;
        harness.handleSavedImagePath({ type: 'savedImagePath', requestId: message.requestId,
          result: { ok: true, value: { path: 'assets/new image.png', fileName: 'new image.png' } } });
      } });
    });
    const selectedFile = path.join(tempDir, 'replacement.png');
    fs.writeFileSync(selectedFile, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'));
    for (const [alt, original] of [
      ['second', '![first](first.png) ![second](second.png)'],
      ['linked', 'Before\n\n[![linked](second.png "title")](https://example.com/)'],
      ['jump', 'Before\n\n[![jump](second.png)](#before)'],
      ['embedded', 'Before\n\n<div><img alt="embedded" src="second.png" width="160"></div>'],
      ['cell', 'Before\n\n| Image |\n| --- |\n| ![cell](second.png) |']
    ] as const) {
      if (alt !== 'second') await page.evaluate(text => (window as any).__imageHoverEditor.setText(text), original);
      const selector = '.meo-md-image:has(img[alt="' + alt + '"])';
      await page.waitForSelector(selector, { visible: true, timeout: 4000 });
      await page.hover(selector + ' img');
      if (alt === 'jump' || alt === 'linked') {
        assert.equal(await page.$eval(selector + ' .meo-md-image-controls > [data-tooltip-link-href]',
          button => button.getAttribute('aria-label')), alt === 'jump' ? 'Jump within document' : 'Open link');
      }
      await page.click(selector + ' .meo-block-more');
      if (process.env.MEO_TEST_SCREENSHOTS && alt === 'second') {
        await page.screenshot({ path: process.env.MEO_TEST_SCREENSHOTS + '/image-actions.png' });
      }
      await page.evaluate(() => { (window as any).__copyPath = undefined; (window as any).__imageAddress = undefined; });
      await page.click('.meo-block-menu:popover-open .meo-copy-image-address-btn[aria-label="Copy absolute path"]');
      assert.deepEqual(await page.evaluate(() => (window as any).__copyPath), { type: 'copyImageAbsolutePath', url: 'second.png' });
      assert.equal(await page.evaluate(() => (window as any).__imageAddress), undefined, 'never copy the relative source directly');
      await page.hover(selector + ' img');
      await page.click(selector + ' .meo-block-more');
      await page.click('.meo-block-menu:popover-open .meo-copy-markdown-btn');
      assert.equal(await page.evaluate(() => (window as any).__imageAddress),
        alt === 'linked' || alt === 'jump' ? original.slice('Before\n\n'.length) : '![' + alt + '](second.png)');
      await page.hover(selector + ' img');
      await page.click(selector + ' .meo-block-more');
      const chooser = page.waitForFileChooser({ timeout: 4000 });
      await page.click('.meo-block-menu:popover-open [aria-label="Replace…"]');
      await (await chooser).accept([selectedFile]);
      await page.waitForFunction(() => (window as any).__imageHoverEditor.getText().includes('assets/'), { timeout: 3000 });
      assert.equal(await page.evaluate(() => (window as any).__imageHoverEditor.getText()), original.replace('second.png', 'assets/new%20image.png'));
      assert.match(await page.evaluate(() => (window as any).__replacementData), /^data:image\/png;base64,/);
    }
    await page.evaluate(() => {
      (window as any).__imageHoverEditor.destroy();
      document.getElementById('app')!.replaceChildren();
    });

    for (const large of [false, true]) {
      await page.evaluate((large) => {
        const harness = (window as any).TableStabilityHarness;
        const counts = (window as any).__liveImageCounts = new Map<string, number>();
        harness.setImageSrcResolver((url: string) => {
          counts.set(url, (counts.get(url) ?? 0) + 1);
          const width = url === 'narrow.svg' ? 24 : 160;
          const height = url === 'short.svg' ? 12 : 90;
          return 'data:image/svg+xml,' + encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" data-version="${counts.get(url)}"><rect width="100%" height="100%" fill="teal"/></svg>`
          );
        });
        const editor = harness.createEditor({
          parent: document.getElementById('app')!,
          text: [
            '![Short](short.svg)',
            '',
            '![Regular](regular.svg)',
            '![Narrow](narrow.svg)',
            '',
            '| [![Linked table image](narrow.svg)](#target) | Text |',
            '| --- | --- |',
            '| Other cell | Next column |',
            '',
            '| [![Header only](short.svg)](#target) | Text |',
            '| --- | --- |',
            '',
            '# target',
            '', 'padding text\n'.repeat(large ? 8100 : 80)
          ].join('\n'),
          initialMode: 'live',
          onApplyChanges() {}
        });
        if (harness.usesLargeDocumentDerivedWorkBudget(editor.view.state) !== large) throw new Error('Unexpected document budget');
        (window as any).__imageHoverEditor = editor;
      }, large);
      await page.waitForFunction(() => new Set(Array.from(document.querySelectorAll<HTMLImageElement>('.meo-md-image-img'), image => image.alt)).size === 5);
      const beforeAll = await page.evaluate(() => (window as any).__imageHoverEditor.getText());
      await page.hover('.meo-md-image-img[alt="Regular"]');
      await page.click('.meo-md-image:has([alt="Regular"]) .meo-block-more');
      await page.click('.meo-block-menu:popover-open [aria-label="Refresh all images"]');
      await page.waitForFunction(() => {
        const images = Array.from(document.querySelectorAll<HTMLImageElement>('.meo-md-image-img'));
        return new Set(images.map(image => image.alt)).size === 5 && images.every(image => decodeURIComponent(image.src).includes('data-version="2"'));
      });
      assert.deepEqual(await page.evaluate(() => [...(window as any).__liveImageCounts.values()]), [2, 2, 2],
        'Each distinct source resolves once per refresh, including the repeated table image');
      assert.equal(await page.evaluate(() => (window as any).__imageHoverEditor.getText()), beforeAll);
      for (const alt of ['Regular', 'Linked table image', 'Header only']) {
        const picture = `.meo-md-image-img[alt="${alt}"]`;
        await page.hover(picture);
        const target = `.meo-md-image:has(> ${picture}) .meo-block-more`;
        await page.hover(target);
        const start = await page.$eval(target, button => {
          const rect = button.getBoundingClientRect();
          const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
          return { x, y, hit: button.contains(document.elementFromPoint(x, y)), top: button.closest('.cm-scroller')!.scrollTop };
        });
        assert.ok(start.hit, `Scrolling must start on ${alt}'s action, without clipping`);
        const middle = alt === 'Header only' && process.platform === 'win32';
        if (middle) {
          await page.mouse.click(start.x, start.y, { button: 'middle' });
          await page.mouse.move(start.x, start.y + 72);
        } else await page.mouse.wheel({ deltaY: 96 });
        await page.waitForFunction(top => (window as any).__imageHoverEditor.view.scrollDOM.scrollTop > top + 40,
          { timeout: 2000 }, start.top);
        if (middle) await page.keyboard.press('Escape');
        assert.equal(await page.$('.meo-block-menu:popover-open'), null);
        await page.mouse.move(1, 1);
        await page.evaluate(() => { (window as any).__imageHoverEditor.view.scrollDOM.scrollTop = 0; });
        await page.waitForFunction(() => (window as any).__imageHoverEditor.view.scrollDOM.scrollTop === 0);
      }
      assert.equal(await page.evaluate(() => (window as any).__imageHoverEditor.getText()), beforeAll);
      for (const [alt, expected, compact = false] of [
        ['Short', 'below'], ['Regular', 'inside'], ['Narrow', 'above'], ['Linked table image', 'below'], ['Narrow', 'above', true]
      ] as const) {
        await page.mouse.move(1, 1);
        if (compact) {
          await page.$eval('#app', async app => {
            (app as HTMLElement).style.width = '140px';
            // Constrain the two-button toolbar independently of the editor's minimum reading width.
            const narrow = document.createElement('style');
            narrow.textContent = '#app[style*="140px"] .meo-md-image-controls { max-width: 42px !important }';
            document.head.append(narrow);
            // Let the document and table settle their resize before measuring hover.
            for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
          });
        }
        const image = await page.waitForSelector(`.meo-md-image-img[alt="${alt}"]`, { visible: true });
        assert.ok(image);
        const before = await image.evaluate(image => ({
          rect: image.getBoundingClientRect().toJSON(),
          scrollHeight: image.closest('.cm-scroller')!.scrollHeight
        }));
        const visibleTop = Math.max(0, before.rect.top);
        await page.mouse.move(before.rect.left + before.rect.width / 2, (visibleTop + before.rect.bottom) / 2);
        await settleControlAnimations();
        const geometry = await image.evaluate(image => {
          const toolbar = image.parentElement!.querySelector('.meo-md-image-controls')!;
          const picture = image.getBoundingClientRect(), actions = toolbar.getBoundingClientRect();
          const placement = actions.bottom <= picture.top + 1 ? 'above' : actions.top >= picture.bottom - 1 ? 'below'
            : actions.left >= picture.left && actions.right <= picture.right && actions.top >= picture.top && actions.bottom <= picture.bottom
              ? 'inside' : 'overlapping';
          const buttons = Array.from(toolbar.querySelectorAll(':scope > button'), button => {
            const rect = button.getBoundingClientRect();
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            const hit = document.elementFromPoint(x, y);
            return { x, y, reachable: button.contains(hit), hit: hit?.getAttribute('class') };
          });
          return { placement, opacity: getComputedStyle(toolbar).opacity, buttons,
            topInset: actions.top - picture.top, rightInset: picture.right - actions.right,
            toolbarLeft: actions.left, toolbarWidth: actions.width,
            gutterRight: image.closest('.cm-scroller')!.querySelector('.cm-gutters')!.getBoundingClientRect().right,
            rect: picture.toJSON(), scrollHeight: image.closest('.cm-scroller')!.scrollHeight };
        });
        assert.equal(geometry.opacity, '1', alt);
        assert.equal(geometry.placement, expected, alt);
        assert.deepEqual({ rect: geometry.rect, scrollHeight: geometry.scrollHeight }, before, 'hover preserves image and scroll geometry');
        assert.equal(geometry.buttons.length, alt === 'Linked table image' ? 3 : 2);
        assert.ok(geometry.buttons.every(button => button.reachable), `${alt} exposes all buttons: ${JSON.stringify(geometry)}`);
        if (expected === 'inside') {
          assert.ok(Math.abs(geometry.topInset - 5) < 0.5, 'the regular toolbar keeps its top inset');
          assert.ok(Math.abs(geometry.rightInset - 5) < 0.5, 'the regular toolbar keeps its right inset');
        }
        if (alt === 'Narrow' && !compact) {
          assert.ok(before.rect.left + (before.rect.width - geometry.toolbarWidth) / 2 < geometry.gutterRight,
            'the centered toolbar would cross the gutter');
          assert.ok(geometry.toolbarLeft >= geometry.gutterRight, 'the toolbar moves horizontally into the editor view');
        }
        if (compact) assert.ok(new Set(geometry.buttons.map(button => button.y)).size > 1, 'the toolbar wraps when the editor is extremely narrow');
        if (expected !== 'inside') {
          const fullscreen = geometry.buttons.at(-2)!;
          await page.mouse.move(geometry.rect.left + geometry.rect.width / 2, fullscreen.y, { steps: 5 });
          await page.mouse.move(fullscreen.x, fullscreen.y, { steps: 5 });
          const toolbarOpacity = () => image.evaluate(image =>
            getComputedStyle(image.parentElement!.querySelector('.meo-md-image-controls')!).opacity
          );
          await settleControlAnimations();
          assert.equal(await toolbarOpacity(), '1', `${alt} keeps the toolbar visible during pointer travel`);
          if (alt === 'Linked table image') {
            assert.ok(await page.$('.meo-edge-column'), 'The header actions remain available alongside the image toolbar');
            assert.equal(await image.evaluate(node => node.closest('th, td')!.querySelectorAll('[data-tooltip-link-href="#target"]').length),
              1, 'The image toolbar is the only jump button in this cell');
            if (process.env.MEO_TEST_SCREENSHOTS && !large) {
              await page.screenshot({ path: path.join(process.env.MEO_TEST_SCREENSHOTS, 'live-small-image-toolbar.png') });
            }
            await page.mouse.click(fullscreen.x, fullscreen.y);
            await page.waitForSelector('.meo-md-image-fullscreen');
            await page.keyboard.press('Escape');
            await page.waitForSelector('.meo-md-image-fullscreen', { hidden: true });
          }
          await page.mouse.move(1, 1);
          await settleControlAnimations();
          assert.equal(await toolbarOpacity(), '0', `${alt} hides the toolbar after the pointer leaves`);
        }
      }
      await page.$eval('#app', (app) => {
        (window as any).__imageHoverEditor.destroy();
        (app as HTMLElement).style.width = '';
      });
    }

    const result = await page.evaluate(async () => {
      const harness = (window as any).TableStabilityHarness;
      const svg = (label: string, color: string) => (
        `data:image/svg+xml,${encodeURIComponent(
          `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="${color}"/><text x="8" y="42">${label}</text></svg>`
        )}`
      );
      const pending = new Map<string, (value: string) => void>();
      const resolutions = new Map<string, number>();
      harness.setImageSrcResolver((url: string) => {
        resolutions.set(url, (resolutions.get(url) ?? 0) + 1);
        if (url.includes('missing')) return '';
        if (url.includes('late')) {
          return new Promise<string>((resolve) => pending.set(url, resolve));
        }
        return svg(url, '#68a');
      });

      const editor = harness.createEditor({
        parent: document.getElementById('app')!,
        text: 'before\n![old](late-old.png)\nafter',
        initialMode: 'live',
        onApplyChanges() {}
      });
      const settle = async () => {
        for (let index = 0; index < 12; index += 1) {
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        }
      };
      await settle();
      const initialFallbacks = document.querySelectorAll('.meo-md-image-fallback').length;

      editor.setText('before\n![new](new.png) ![new again](new.png)\n![missing](missing.png)\nafter');
      pending.get('late-old.png')?.(svg('late-old', '#a66'));
      await settle();
      const afterExternal = {
        text: editor.getText(),
        images: Array.from(document.querySelectorAll<HTMLImageElement>('.meo-md-image-img'))
          .map((image) => image.getAttribute('src') ?? ''),
        fallbacks: Array.from(document.querySelectorAll<HTMLElement>('.meo-md-image-fallback'))
          .map((node) => node.textContent ?? ''),
        controls: document.querySelectorAll('.meo-md-image-controls').length,
        sharedResolutionCount: resolutions.get('new.png') ?? 0
      };

      editor.setText(editor.getText());
      await settle();

      editor.setMode('source');
      const sourceVisibleImages = document.querySelectorAll('.meo-md-image-img').length;
      editor.setMode('live');
      await settle();
      const afterModeRoundTrip = {
        text: editor.getText(),
        imageCount: document.querySelectorAll('.meo-md-image-img').length,
        fallbackCount: document.querySelectorAll('.meo-md-image-fallback').length
      };

      const lateEmbedded = '<div><img src="late-html.png" alt="html"></div>\n\n| Media |\n| --- |\n| ![table](late-table.png) |';
      editor.setText(lateEmbedded);
      editor.view.dispatch({ selection: { anchor: lateEmbedded.indexOf('\n') + 1 } });
      await settle();
      const nextEmbedded = '<div><img src="html.png" alt="html"></div>\n\n| Media |\n| --- |\n| ![table](table.png) |';
      editor.setText(nextEmbedded);
      editor.view.dispatch({ selection: { anchor: nextEmbedded.indexOf('\n') + 1 } });
      pending.get('late-html.png')?.(svg('late-html', '#a66'));
      pending.get('late-table.png')?.(svg('late-table', '#a66'));
      await settle();
      const embedded = {
        htmlImages: document.querySelectorAll('.meo-md-html-image .meo-md-image-img').length,
        tableImages: document.querySelectorAll(
          '.meo-md-html-table-cell-preview .meo-md-image-img'
        ).length,
        sources: Array.from(document.querySelectorAll<HTMLImageElement>('.meo-md-image-img'))
          .map((image) => image.getAttribute('src') ?? '')
      };

      const lateModeTable = '| Media |\n| --- |\n| ![table](late-mode-table.png) |';
      const retainedTable = document.querySelector('.meo-md-html-table-shell');
      editor.setText(lateModeTable);
      editor.view.dispatch({ selection: { anchor: lateModeTable.indexOf('![table]') } });
      await settle();
      const currentTable = document.querySelector<HTMLElement>('.meo-md-html-table');
      if (document.querySelector('.meo-md-html-table-shell') !== retainedTable
        || currentTable?.dataset.tableFrom !== '0' || currentTable.dataset.tableTo !== String(lateModeTable.length)) {
        throw new Error('same-shape table replacement must retain its DOM and publish current source bounds');
      }
      const detachedTableImage = document.querySelector<HTMLElement>(
        '.meo-md-html-table-cell-preview .meo-md-image'
      );
      if (!detachedTableImage?.classList.contains('meo-md-image-fallback')) {
        throw new Error('pending table image fallback was not mounted before Widget destruction');
      }
      const detachedTableHtmlBefore = detachedTableImage?.innerHTML ?? '';
      editor.setMode('source');
      await settle();
      const resolveLateModeTable = pending.get('late-mode-table.png');
      if (!resolveLateModeTable) throw new Error('pending table image resolution was not started');
      resolveLateModeTable(svg('late-mode-table', '#a66'));
      await settle();
      const detachedTableHtmlAfter = detachedTableImage?.innerHTML ?? '';

      editor.setMode('live');
      await settle();
      editor.setText('![destroy](late-destroy.png)');
      await settle();
      const resolveLateDestroy = pending.get('late-destroy.png');
      if (!resolveLateDestroy) throw new Error('pending image resolution was not started before Editor destroy');
      editor.destroy();
      resolveLateDestroy(svg('late-destroy', '#6a6'));
      await settle();

      return {
        initialFallbacks,
        afterExternal,
        sourceVisibleImages,
        afterModeRoundTrip,
        embedded,
        detachedTableImageStable: (
          detachedTableHtmlBefore === detachedTableHtmlAfter
          && !detachedTableHtmlAfter.includes('meo-md-image-img')
        ),
        editorDomAfterDestroy: document.querySelectorAll('.cm-editor').length,
        imageDomAfterDestroy: document.querySelectorAll('.meo-md-image-img').length
      };
    });

    assert.equal(result.initialFallbacks, 1, 'unresolved image should expose the Markdown fallback');
    assert.equal(result.afterExternal.text, 'before\n![new](new.png) ![new again](new.png)\n![missing](missing.png)\nafter');
    assert.equal(result.afterExternal.images.length, 2, 'external presentation should expose only the new images');
    assert.equal(result.afterExternal.images.some((src) => src.includes('late-old')), false);
    assert.deepEqual(result.afterExternal.fallbacks, ['![missing](missing.png)']);
    assert.equal(result.afterExternal.controls, 3, 'loaded images and the retryable fallback each own a toolbar');
    assert.equal(result.afterExternal.sharedResolutionCount, 1, 'same-source widgets should share resource resolution');
    assert.equal(result.sourceVisibleImages, 0, 'Source mode should not expose rendered image widgets');
    assert.deepEqual(result.afterModeRoundTrip, {
      text: 'before\n![new](new.png) ![new again](new.png)\n![missing](missing.png)\nafter',
      imageCount: 2,
      fallbackCount: 1
    });
    assert.equal(result.embedded.htmlImages, 1, 'HTML image should use the production presentation factory');
    assert.equal(result.embedded.tableImages, 1, 'table image should use the production presentation factory');
    assert.equal(result.embedded.sources.some((src) => src.includes('late-')), false);
    assert.equal(
      result.detachedTableImageStable,
      true,
      'destroyed table Widgets must reject late nested image projection'
    );
    assert.equal(result.editorDomAfterDestroy, 0);
    assert.equal(result.imageDomAfterDestroy, 0, 'late image completion must not recreate visible DOM after destroy');
    for (const large of [false, true]) {
      for (const kind of ['image', 'group', 'html', 'inline-html']) {
        await page.evaluate(({ kind, large }) => {
          (window as any).__remountProbe = (window as any).TableStabilityHarness.createWidgetRemountProbe(kind, large);
        }, { kind, large });
        const pending = await page.evaluate(() => (window as any).__remountProbe.snapshot());
        assert.equal(pending.optimized, large, 'image remount fixture must activate the intended document work budget');
        assert.equal(pending.ready, false, `${kind}: image completion is held across the DOM replacement`);
        await page.evaluate(() => (window as any).__remountProbe.release());
        await page.waitForFunction(() => (window as any).__remountProbe.snapshot().ready, { timeout: 4000 });
        const ready = await page.evaluate(() => (window as any).__remountProbe.snapshot());
        assert.ok(ready.retiredStable && ready.textUnchanged && ready.selectionUnchanged,
          `${kind}: retired DOM, source text and selection must survive delayed image completion`);
        await page.evaluate(() => {
          (window as any).__remountProbe.openImageFullscreen();
          (window as any).__remountProbe.retireOldAgain();
        });
        assert.equal(await page.$$eval('.meo-md-image-fullscreen-scrim', elements => elements.length), 1,
          `${kind}: retiring old DOM must leave the replacement's fullscreen viewer alive`);
        await page.evaluate(() => (window as any).__remountProbe.destroy());
        assert.equal(await page.$$eval('.meo-md-image-fullscreen-scrim', elements => elements.length), 0,
          `${kind}: destroying the current mount must close its fullscreen viewer`);
      }
    }
    console.log('image presentation production characterization passed');
  } finally {
    await browser.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
