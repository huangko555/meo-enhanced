import assert from 'node:assert/strict';
import fs from 'node:fs';
import { closeTestBrowser, launchTestBrowser, serveBrowserFixture } from './browser-test-helpers';
import { checkBlockMenuOverflow, checkShortBlockMenu } from './block-menu-checks';
import exportRuntime from '../src/export/runtime';
import { createPreviewDocument } from '../src/export/previewDocument';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { wikiImageSrc } from '../src/foundation/wikiReference';
import { imageCounterGeometry, imageViewerIcons } from './image-viewer-checks';

const build = await Bun.build({ entrypoints: ['scripts/test-preview-code-update-entry.ts'], target: 'browser', format: 'iife' });
assert.ok(build.success, build.logs.map(String).join('\n'));
let release = () => {}, hold = false, fail = false, failJump = false, recovered = false, tall = false;
let lateImage = Promise.resolve(), releaseLateImage = () => {};
const server = serveBrowserFixture(async request => {
  const url = new URL(request.url);
  if (url.pathname === '/late.svg') await lateImage;
  if (url.searchParams.has('meoReload') && hold) await new Promise<void>(resolve => { release = resolve; });
  if ((url.searchParams.has('meoReload') && (fail || failJump && url.pathname === '/jump.svg')) || (url.pathname === '/broken.svg' && !recovered)) return new Response('', { status: 404 });
  return new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${tall ? 420 : 240}"><rect width="640" height="100%" fill="#4579ad"/><text x="32" y="80" fill="white" font-size="36">Image detail</text></svg>`,
    { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' } });
});
const browser = await launchTestBrowser();
const output = '.local/probes/preview-image-actions';
fs.mkdirSync(output, { recursive: true });
let primaryError: unknown;
try {
  for (const [large, layout, language, appearance] of [
    [false, 'full', 'en', 'light'], [false, 'side', 'zh-CN', 'dark'],
    [true, 'full', 'zh-CN', 'dark'], [true, 'side', 'en', 'light']
  ] as const) {
    hold = fail = recovered = tall = false;
    const page = await browser.newPage();
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setViewport({ width: layout === 'side' ? 620 : 1000, height: 800 });
    await page.setContent('<!doctype html><style>html,body{height:100%;margin:0}</style><body></body>');
    await page.addStyleTag({ path: 'webview/src/styles.css' });
    await page.addStyleTag({ content: '.preview-host:not([hidden]){height:100%;display:flex;flex-direction:column}.preview-frame{width:100%;height:100%;flex:1}' });
    await page.addScriptTag({ content: await build.outputs[0]!.text() });
    const messages: any[] = [], documents = new Map<string, ReturnType<typeof createPreviewDocument>>();
    let heldSource: string | undefined, releaseLocal = () => {}, slowCandidates = false;
    await page.exposeFunction('__imageHost', async (message: any) => {
      messages.push(message);
      if (slowCandidates && message.type === 'resolveImageSrc' && ['actual.svg', 'base.svg', 'chosen.svg', 'retina.svg'].includes(message.url)) {
        await Bun.sleep(500);
      }
      if (message.type === 'resolveImageSrc' && message.url === heldSource) {
        heldSource = undefined;
        await new Promise<void>(resolve => { releaseLocal = resolve; });
        const resolvedUrl = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300"/>');
        return { type: 'resolvedImageSrc', requestId: message.requestId, result: { ok: true, value: { resolvedUrl } } };
      }
      if (message.type === 'resolveImageSrc' && message.url === 'unavailable.svg') {
        return { type: 'resolvedImageSrc', requestId: message.requestId, result: { ok: false,
          error: { code: 'operation-failed', message: 'Missing fallback' } } };
      }
      if (message.type === 'resolveImageSrc' && message.url === 'embedded.svg') {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="${tall ? 420 : 240}"/>`;
        const resolvedUrl = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
        return { type: 'resolvedImageSrc', requestId: message.requestId, result: { ok: true, value: { resolvedUrl } } };
      }
      if (message.type === 'resolveImageSrc') return { type: 'resolvedImageSrc', requestId: message.requestId,
        result: { ok: true, value: { resolvedUrl: new URL(message.url === wikiImageSrc('assets/wiki.svg') ? 'wiki.svg' : message.url, server.url).href } } };
      if (message.type === 'requestPreviewDocument') return { type: 'previewDocumentResult', requestId: message.requestId,
        documentId: message.documentId, result: { ok: true, value: await documents.get(message.documentId)!.run(message.operation) } };
      if (message.type !== 'requestPreviewRender') return null;
      const options = { markdownText: message.text, sourceDocumentPath: 'C:/fixture/images.md', uiLanguage: message.uiLanguage, preset: message.preset,
        layout: message.layout, styleEnvironment: message.environment };
      const parsed = message.window ? createPreviewDocument(message.requestId, options) : undefined;
      if (parsed) documents.set(message.requestId, parsed);
      return { type: 'previewRenderResult', requestId: message.requestId,
        result: { ok: true, value: parsed ? parsed.open(message.window.anchorLine) : exportRuntime.renderPreviewDocument(options) } };
    });
    await page.evaluate(() => {
      const scope = window as any;
      const send = (message: any) => scope.__imageHost(message).then((response: any) => {
        if (!response) return;
        if (response.type === 'resolvedImageSrc') scope.__settleImageSrcRequest(response);
        else if (response.type === 'previewDocumentResult') scope.__previewController.acceptDocumentResponse(response);
        else scope.__previewController.acceptRenderResponse(response);
      });
      scope.__previewHostMessage = send; scope.__initializeImageHandling({ postMessage: send });
    });
    const text = ['# Image actions', 'Before the image.', '![local](local.svg)', 'Reading anchor below image. ' + 'Visible reading content remains in place while the image changes. '.repeat(24),
      '文字 [![linked](linked.svg "title")](https://example.com/image-link) 文字',
      `<img src="${new URL('/remote.svg?v=2#icon', server.url)}" width="160" alt="html">`,
      `<picture><source media="(min-width: 1px)" srcset="${new URL('/picture.svg', server.url)} 1x, ${new URL('/picture-2x.svg', server.url)} 2x"><img src="fallback.svg" width="160" alt="picture"></picture>`,
      '[![jump](jump.svg)](#image-actions)',
      '<img src="small.svg" width="18" alt="small">',
      '![broken](broken.svg)',
      ...Array.from({ length: large ? 2800 : 30 }, (_, index) => `Paragraph ${index}: ` + 'reading content '.repeat(28)),
      '![same](local.svg)<br>![same](local.svg)<br>![last](local.svg)'].join('\n\n');
    assert.equal(assessLargeDocument(text).windowedPreview, large);
    await page.evaluate(({ text, layout, language, appearance, large }) => {
      (window as any).__applyUiTheme(large ? (appearance === 'dark' ? 'light' : 'dark') : appearance, false);
      document.body.style.backgroundColor = 'var(--meo-background)';
      const controller = (window as any).__previewController;
      controller.setUiLanguage(language); controller.setAppearance(appearance); controller.setVisible(true);
      void controller.requestRender(text, { layout });
    }, { text, layout, language, appearance, large });
    const frame = await (await page.waitForSelector('.preview-frame'))!.contentFrame();
    assert.ok(frame);
    const waitImage = (alt: string, height?: number) => page.waitForFunction((alt, height) => {
      const image = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector<HTMLImageElement>(`img[alt="${alt}"]`);
      return image?.dataset.meoPreviewImageReady === 'true' && (height === undefined || image.naturalHeight === height);
    }, {}, alt, height).catch(async error => {
      const state = await frame.$$eval(`img[alt="${alt}"]`, images => images.map(node => {
        const image = node as HTMLImageElement;
        return { ready: image.dataset.meoPreviewImageReady, refreshing: image.dataset.meoPreviewImageRefreshing,
          complete: image.complete, height: image.naturalHeight, src: image.currentSrc.slice(0, 120) };
      }));
      console.error('Waiting for preview image', { large, layout, alt, height, state, errors });
      throw error;
    });
    await waitImage('local');
    assert.equal(await frame.$eval('html', element => element.getAttribute('data-meo-preview-large-document')), String(large));
    assert.equal(messages.filter(message => message.type === 'requestPreviewRender').at(-1).window !== undefined, large);
    console.log(`Image actions ${large}/${layout}: loaded`);
    const buttons = 'img[alt="local"] + .meo-preview-image-actions > [role="button"]:not([hidden])';
    assert.deepEqual(await frame.$$eval(buttons, nodes => nodes.map(node => node.getAttribute('aria-label'))), language === 'en'
      ? ['Fullscreen image', 'More actions'] : ['全屏查看图片', '更多操作']);
    if (process.platform === 'win32') {
      await frame.hover('img[alt="local"]');
      const primary = await frame.waitForSelector(buttons, { visible: true });
      const bounds = await primary?.boundingBox();
      assert.ok(bounds);
      assert.ok(await primary!.evaluate(button => {
        const rect = button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      }), 'Middle click must hit the Preview image action');
      const start = await frame.evaluate(() => document.scrollingElement!.scrollTop);
      const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
      await page.mouse.click(x, y, { button: 'middle' });
      await page.mouse.move(x, y + 72);
      await page.waitForFunction(top => document.querySelector<HTMLIFrameElement>('.preview-frame')!
        .contentDocument!.scrollingElement!.scrollTop > top + 40, { timeout: 2000 }, start);
      assert.equal(await page.$('.meo-md-image-fullscreen'), null);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !(window as any).__previewController.isViewportInteracting());
      await frame.evaluate(top => { document.scrollingElement!.scrollTop = top; }, start);
    }
    const clickAction = async (alt: string, index: 'refresh' | 'all' | 'external' | 'fullscreen' | 'markdown' | 'address') => {
      const image = await frame.$(`img[alt="${alt}"]`); assert.ok(image);
      let box = await image.boundingBox(); assert.ok(box);
      const viewport = await (await page.$('.preview-frame'))!.boundingBox(); assert.ok(viewport);
      if (box.y + box.height <= viewport.y || box.y >= viewport.y + viewport.height) {
        await image.scrollIntoView(); box = await image.boundingBox(); assert.ok(box);
      }
      const visibleTop = Math.max(box.y, viewport.y);
      const visibleBottom = Math.min(box.y + box.height, viewport.y + viewport.height);
      await page.mouse.move(box.x + box.width / 2, (visibleTop + visibleBottom) / 2);
      const bar = `:is(img[alt="${alt}"], picture:has(img[alt="${alt}"]), a:has(img[alt="${alt}"])) + .meo-preview-image-actions`;
      const primary = index === 'fullscreen' || alt === 'broken' && index === 'refresh';
      if (!primary) await frame.click(bar + ' .meo-block-more');
      if (index === 'markdown') {
        await checkBlockMenuOverflow(frame, false);
        assert.equal(await frame.$eval(bar + ' .meo-block-menu:popover-open', menu => {
          const ctx = document.createElement('canvas').getContext('2d')!;
          ctx.fillStyle = getComputedStyle(menu).backgroundColor;
          ctx.fillRect(0, 0, 1, 1);
          return ctx.getImageData(0, 0, 1, 1).data[3];
        }), 255, 'Preview menus must cover underlying images');
        if (!large && alt === 'local') await page.screenshot({ path: output + '/menu-' + appearance + '.png' });
      }
      const action = await frame.$(bar + (primary ? ' > [role=button]:not([hidden],[data-tooltip-link-href])'
        : index === 'markdown' ? ' .meo-block-menu:popover-open .meo-copy-markdown-btn'
        : index === 'address' ? ' .meo-block-menu:popover-open .meo-copy-image-address-btn'
        : ' .meo-block-menu:popover-open > [role=menuitem]:nth-child(' + (index === 'refresh' ? 1 : index === 'all' ? 2 : 3) + ')'));
      assert.ok(action, `${alt}: the ${index} action should be available`);
      const point = await action.boundingBox(); assert.ok(point);
      const hit = await action!.evaluate(button => {
        const rect = button.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return { match: button.contains(hit), hit: hit?.outerHTML.slice(0, 140), opacity: getComputedStyle(button.parentElement!).opacity };
      });
      assert.ok(hit.match, `${alt} action ${index} could not be hit: ${JSON.stringify(hit)}`);
      await page.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
    };
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true,
      value: { writeText(text: string) { (window as any).__markdown = text; } }
    }));
    assert.equal(await frame.$('.meo-preview-image-actions [role=menuitem]'), null,
      'Preview should not build unopened menus for all mounted images');
    await clickAction('local', 'address');
    assert.deepEqual(await frame.$$eval('img[alt="local"] + .meo-preview-image-actions [role=menuitem]',
      items => items.slice(0, 2).map(item => item.getAttribute('aria-label'))), language === 'en'
      ? ['Refresh this image', 'Refresh all images'] : ['刷新当前图片', '刷新全部图片']);
    assert.equal(await frame.$eval('img[alt="local"] + .meo-preview-image-actions .meo-copy-image-address-btn',
      node => node.getAttribute('aria-label')), language === 'en' ? 'Copy absolute path' : '复制绝对路径');
    await page.waitForFunction(() => (window as any).__previewMessages.some((message: any) => message.type === 'copyImageAbsolutePath'));
    assert.equal(messages.filter(message => message.type === 'copyImageAbsolutePath').at(-1).url, 'local.svg');
    assert.equal(await page.evaluate(() => (window as any).__markdown), undefined);
    await clickAction('local', 'markdown');
    assert.equal(await page.evaluate(() => (window as any).__markdown), '![local](local.svg)');
    await clickAction('linked', 'markdown');
    assert.equal(await page.evaluate(() => (window as any).__markdown), '[![linked](linked.svg "title")](https://example.com/image-link)');
    await clickAction('local', 'external');
    await page.waitForFunction(() => (window as any).__previewMessages.some((message: any) => message.type === 'openImageExternally'));
    assert.equal(messages.filter(message => message.type === 'openImageExternally').at(-1).url, 'local.svg');
    const linkedActions = (alt: string) => 'a:has(img[alt="' + alt + '"]) + .meo-preview-image-actions';
    assert.deepEqual(await frame.$$eval(linkedActions('linked') + ' > [role=button]:not([hidden])',
      nodes => nodes.map(node => node.getAttribute('aria-label'))), language === 'en'
      ? ['Open link', 'Fullscreen image', 'More actions'] : ['打开链接', '全屏查看图片', '更多操作']);
    await clickAction('linked', 'fullscreen');
    assert.equal(await frame.$eval('img[alt="linked"]', image => image.closest('a')!.children.length), 1,
      'Image controls retain the authored link contents');
    assert.equal(messages.some(message => message.type === 'openLink'), false, 'Image actions must not activate the enclosing link');
    await page.waitForSelector('.meo-image-counter');
    assert.ok(await page.$eval('.meo-md-image-fullscreen', viewer => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
      const root = doc.defaultView!.getComputedStyle(doc.documentElement);
      const expected = document.createElement('div');
      expected.style.backgroundColor = root.getPropertyValue('--meo-bg');
      return expected.style.backgroundColor && getComputedStyle(viewer).backgroundColor === expected.style.backgroundColor;
    }), 'Fullscreen image canvas matches the reading theme even when the UI theme differs');
    assert.deepEqual(await page.$$eval('.meo-md-image-fullscreen-controls button:not([hidden])', nodes => nodes.map(node => node.getAttribute('aria-label'))), language === 'en'
      ? ['Previous image', 'Next image', 'Zoom out', 'Zoom in', 'Reset zoom', 'Exit fullscreen']
      : ['上一张', '下一张', '缩小', '放大', '重置缩放', '退出全屏']);
    const viewerSize = await page.$eval('.meo-md-image-fullscreen', node => ({ width: node.clientWidth, height: node.clientHeight }));
    assert.ok(viewerSize.width >= (layout === 'side' ? 610 : 990) && viewerSize.height >= 790);
    await page.waitForSelector('.meo-md-image-fullscreen-img:not([hidden])');
    assert.ok(await page.$eval('.meo-md-image-fullscreen-controls', imageViewerIcons));
    await page.click('.meo-md-image-fullscreen-controls [data-action="zoom-in"]');
    assert.match(await page.$eval('.meo-md-image-fullscreen-img', node => (node as HTMLElement).style.transform), /scale\(1.25\)/);
    await page.keyboard.press('ArrowLeft');
    await page.waitForSelector('.meo-md-image-fullscreen-img[alt="local"]:not([hidden])');
    assert.equal(await page.$eval('.meo-image-locate', button => getComputedStyle(button).userSelect), 'none');
    const [toolbar, locate] = await page.$$eval('.meo-fullscreen-controls, .meo-image-locate', nodes => nodes.map(node => {
      const style = getComputedStyle(node);
      return [style.backgroundColor, style.color, style.borderRadius, style.boxShadow, node.getBoundingClientRect().height];
    }));
    assert.deepEqual(locate, toolbar, 'Show in document matches the fullscreen toolbar surface and height');
    assert.match(await page.$eval('.meo-md-image-fullscreen-img', node => (node as HTMLElement).style.transform), /scale\(1\)/);
    await page.screenshot({ path: `${output}/${large}-${layout}-${appearance}-fullscreen.png` });
    const center = await page.$eval('.meo-md-image-fullscreen-img', image => {
      const rect = image.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    });
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x, 760, { steps: 4 });
    await page.mouse.up();
    assert.deepEqual(await page.$$eval('.meo-fullscreen-controls, .meo-image-locate', nodes => nodes.map(node => {
      const style = getComputedStyle(node), rect = node.getBoundingClientRect();
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      const behind = document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
      return [behind.some(el => el.matches('.meo-md-image-fullscreen-img')), ctx.getImageData(0, 0, 1, 1).data[3],
        style.opacity, style.backdropFilter];
    })), [[true, 255, '1', 'none'], [true, 255, '1', 'none']], 'Both floating surfaces fully cover the panned image');
    await page.screenshot({ path: `${output}/${large}-${layout}-${appearance}-panned.png` });
    await page.keyboard.press('Escape');
    await frame.hover('img[alt="linked"]');
    await frame.click(linkedActions('linked') + ' > [data-tooltip-link-href]');
    await page.waitForFunction(() => (window as any).__previewMessages.filter((message: any) => message.type === 'openLink').length === 1);
    await frame.click('img[alt="linked"]');
    await page.waitForFunction(() => (window as any).__previewMessages.filter((message: any) => message.type === 'openLink').length === 2);
    assert.equal(messages.filter(message => message.type === 'openLink').at(-1).href, 'https://example.com/image-link');
    console.log(`Image actions ${large}/${layout}: pointer fullscreen and links`);
    // Focused controls remain reachable without a pointer and fullscreen traps Tab.
    await frame.focus(`${buttons}:first-child`);
    await page.keyboard.press('Enter');
    await page.waitForSelector('.meo-md-image-fullscreen');
    for (let index = 0; index < 6; index++) {
      await page.keyboard.press('Tab');
      assert.ok(await page.$eval('.meo-md-image-fullscreen-scrim', node => node.contains(document.activeElement)));
    }
    await page.keyboard.press('Escape');
    assert.ok(await frame.evaluate(() => document.activeElement?.matches('.meo-preview-image-actions > [role="button"]:first-child')));
    console.log(`Image actions ${large}/${layout}: keyboard and mode cleanup`);
    // Keep the preceding image partly visible while the reading anchor is below it.
    const delta = await frame.evaluate(() => document.querySelector<HTMLImageElement>('img[alt="local"]')!.getBoundingClientRect().bottom - 70);
    const frameBounds = await (await page.$('.preview-frame'))!.boundingBox(); assert.ok(frameBounds);
    await page.mouse.move(frameBounds.x + 50, frameBounds.y + 50);
    await page.mouse.wheel({ deltaY: delta });
    await page.evaluate(async () => { for (let index = 0; index < 12; index++) await new Promise(requestAnimationFrame); });
    await frame.evaluate(() => {
      const image = document.querySelector<HTMLImageElement>('img[alt="local"]')!;
      (window as any).__oldImage = image;
      (window as any).__anchor = Array.from(document.querySelectorAll('p')).find(node => node.textContent?.startsWith('Reading anchor below image.'))!;
      (window as any).__anchorTop = (window as any).__anchor.getBoundingClientRect().top;
    });
    const renders = messages.filter(message => message.type === 'requestPreviewRender').length;
    hold = true; tall = true;
    const reloadRequest = page.waitForRequest(request => request.url().includes('meoReload='));
    await clickAction('local', 'refresh');
    await reloadRequest;
    await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector('img[alt="local"] + .meo-preview-image-actions [role=menuitem][aria-disabled="true"]'));
    assert.ok(await frame.evaluate(() => (window as any).__oldImage === document.querySelector('img[alt="local"]')),
      'Refresh retains the accepted image while its replacement is pending');
    await page.evaluate(() => {
      const scope = window as any, content = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentWindow as any;
      scope.__frames = []; scope.__sampling = true;
      const sample = () => { if (!scope.__sampling) return; scope.__frames.push(content.__anchor.getBoundingClientRect().top); requestAnimationFrame(sample); }; sample();
    });
    hold = false; release();
    console.log(`Image actions ${large}/${layout}: refresh released`);
    try { await waitImage('local', 420); }
    catch (error) {
      console.error(await frame.evaluate(() => Array.from(document.querySelectorAll('img')).map(image => ({ html: image.outerHTML, width: image.naturalWidth, height: image.naturalHeight }))));
      console.error(errors); throw error;
    }
    const samples = await page.evaluate(async () => {
      for (let index = 0; index < 6; index++) await new Promise(requestAnimationFrame);
      const scope = window as any; scope.__sampling = false;
      return { before: (document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentWindow as any).__anchorTop, frames: scope.__frames };
    });
    assert.ok(samples.frames.every((top: number) => Math.abs(top - samples.before) <= 1), JSON.stringify(samples));
    assert.equal(messages.filter(message => message.type === 'requestPreviewRender').length, renders, 'Refresh must not rerender Markdown');
    console.log(`Image actions ${large}/${layout}: refresh anchor`);
    fail = true;
    const failedRequest = page.waitForRequest(request => request.url().includes('meoReload='));
    await clickAction('local', 'refresh');
    await failedRequest;
    try { await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector('.meo-preview-image-actions [role="status"]')); }
    catch (error) {
      console.error('Failed refresh state', await frame.evaluate(() => ({ images: Array.from(document.querySelectorAll('img')).map(image => image.outerHTML),
        controls: Array.from(document.querySelectorAll('.meo-preview-image-actions')).map(node => ({ label: node.textContent, buttons: Array.from(node.children).map(button => button.getAttribute('aria-disabled')) })) })));
      console.error(errors); throw error;
    }
    assert.equal(await frame.$eval('img[alt="local"]', node => (node as HTMLImageElement).naturalHeight), 420, 'Failed refresh preserves the accepted image');
    fail = false; recovered = true;
    await clickAction('broken', 'refresh');
    await waitImage('broken');
    console.log(`Image actions ${large}/${layout}: failed refresh and retry`);
    assert.equal(await frame.$eval('img[alt="html"]', node => node.getAttribute('width')), '160');
    await clickAction('picture', 'refresh');
    try { await waitImage('picture', 420); }
    catch (error) {
      console.error('Picture refresh', await frame.$eval('picture', node => ({ html: node.outerHTML,
        current: node.querySelector('img')!.currentSrc, height: node.querySelector('img')!.naturalHeight })));
      console.error(errors); throw error;
    }
    const picture = await frame.$eval('picture', node => ({ source: node.querySelector('source')!.getAttribute('srcset'),
      current: node.querySelector('img')!.currentSrc, width: node.querySelector('img')!.getAttribute('width') }));
    assert.match(picture.source!, /meoReload=\d+ 1x, .*meoReload=\d+ 2x/);
    assert.match(picture.current, /picture(?:-2x)?\.svg\?meoReload=/);
    assert.equal(picture.width, '160');
    await waitImage('jump');
    tall = false; failJump = true;
    const originalJump = await frame.$eval('img[alt="jump"]', image => image.src);
    const beforeAll = await frame.$eval('img[alt="local"]', image => image.src);
    await clickAction('local', 'all');
    await waitImage('local', 240);
    await waitImage('picture', 240);
    await waitImage('broken', 240);
    await frame.waitForSelector(linkedActions('jump') + ' [role=status]', { timeout: 4000 });
    assert.equal(await frame.$eval('img[alt="jump"]', image => image.src), originalJump,
      'A failed image retains its original while the rest of the batch completes');
    failJump = false;
    assert.notEqual(await frame.$eval('img[alt="local"]', image => image.src), beforeAll);
    assert.match(await frame.$eval('img[alt="linked"]', image => image.src), /meoReload=/);
    assert.equal(messages.filter(message => message.type === 'requestPreviewRender').length, renders);
    assert.equal(await frame.$eval('img[alt="html"]', image => image.getAttribute('width')), '160');
    assert.equal(await frame.$eval(linkedActions('jump') + ' > [data-tooltip-link-href="#image-actions"]',
      button => button.getAttribute('aria-label')), language === 'en' ? 'Jump within document' : '在文档内跳转');
    await clickAction('html', 'address');
    assert.equal(await frame.$eval('img[alt="html"] + .meo-preview-image-actions .meo-copy-image-address-btn',
      node => node.getAttribute('aria-label')), language === 'en' ? 'Copy image address' : '复制图片地址');
    assert.equal(await page.evaluate(() => (window as any).__markdown), new URL('/remote.svg?v=2#icon', server.url).href);
    await clickAction('html', 'external');
    assert.equal(await frame.$('.meo-export-html-block .meo-preview-code-actions:not(.meo-preview-image-actions)'), null,
      'Embedded image controls remain independent of the HTML block');
    assert.equal(await frame.$eval('img[alt="html"] + .meo-preview-image-actions [role="menuitem"]:nth-child(3)', node => node.getAttribute('aria-label')),
      language === 'en' ? 'Open in browser' : '用浏览器打开');
    await page.screenshot({ path: `${output}/${large}-${layout}-${appearance}-controls.png` });
    await waitImage('small');
    const small = await frame.$('img[alt="small"]');
    assert.ok(small);
    await small.scrollIntoView();
    await small.hover();
    const smallToolbar = await small.evaluate(image => {
      const toolbar = image.nextElementSibling!;
      const picture = image.getBoundingClientRect(), actions = toolbar.getBoundingClientRect();
      return {
        outside: actions.bottom <= picture.top + 1 || actions.top >= picture.bottom - 1,
        reachable: Array.from(toolbar.querySelectorAll(':scope > [role=button]:not([hidden])'), button => {
          const rect = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
        })
      };
    });
    assert.deepEqual(smallToolbar, { outside: true, reachable: [true, true] },
      'small Preview images expose their complete toolbar outside the image');
    const smallImageBox = await small.boundingBox();
    const smallAction = await frame.$('img[alt="small"] + .meo-preview-image-actions > [role="button"]:first-child');
    const smallActionBox = await smallAction?.boundingBox();
    assert.ok(smallImageBox && smallActionBox);
    const target = { x: smallActionBox.x + smallActionBox.width / 2, y: smallActionBox.y + smallActionBox.height / 2 };
    await page.mouse.move(smallImageBox.x + smallImageBox.width / 2, target.y, { steps: 5 });
    await page.mouse.move(target.x, target.y, { steps: 5 });
    assert.equal(await smallAction!.evaluate(button => getComputedStyle(button.parentElement!).opacity), '1');
    await page.screenshot({ path: `${output}/${large}-${layout}-${appearance}-small-controls.png` });
    await clickAction('small', 'fullscreen');
    await page.waitForSelector('.meo-image-counter');
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.$('.meo-md-image-fullscreen-img[alt="broken"]'), 'Include the recovered image in order');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.waitForSelector('.meo-md-image-fullscreen-img[alt="last"]:not([hidden])', { timeout: 5000 });
    await page.click('.meo-image-locate');
    await page.waitForFunction(() => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
      const rect = doc.querySelector('img[alt="last"][data-meo-preview-image-ready="true"]')?.getBoundingClientRect();
      return rect && rect.top < doc.documentElement.clientHeight && rect.bottom > 0;
    }, { timeout: 5000 });
    await waitImage('last');
    assert.match(await frame.$eval('img[alt="last"]', image => image.src), /meoReload=/,
      'Later mounts use the refreshed resource generation');
    // Use a second user navigation, including the reverse windowed jump.
    await clickAction('last', 'fullscreen');
    await page.waitForSelector('.meo-image-counter');
    const last = await page.$eval('.meo-image-counter', el => el.textContent);
    assert.equal(last, '10 / 10');
    const atTen = await page.$eval('.meo-image-counter', imageCounterGeometry);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.$eval('.meo-image-counter', el => el.textContent), '9 / 10');
    assert.deepEqual(await page.$eval('.meo-image-counter', imageCounterGeometry), atTen);
    for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowLeft');
    await page.waitForSelector('.meo-md-image-fullscreen-img[alt="local"]:not([hidden])', { timeout: 5000 });
    await page.click('.meo-image-locate');
    await waitImage('local');
    if (large) {
      await page.evaluate(() => (window as any).__previewController.restoreTopLine(4000));
      await page.waitForFunction(() => !document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector('img[alt="local"]'));
      assert.ok(messages.some(message => message.type === 'requestPreviewDocument'), 'Windowed resource requests must actually run');
      assert.equal(await frame.$$eval('.meo-preview-image-actions', nodes => nodes.length), 0, 'Evicted images release their controls');
      await page.evaluate(() => (window as any).__previewController.restoreTopLine(1));
      await waitImage('local');
      assert.equal(await frame.$$eval('img[alt="local"] + .meo-preview-image-actions', nodes => nodes.length), 1);
    }
    await clickAction('local', 'fullscreen');
    await page.evaluate(() => (window as any).__previewController.setVisible(false));
    assert.equal(await page.$('.meo-md-image-fullscreen'), null);
    // Live can refresh the shared document while Preview retains a hidden frame.
    tall = true;
    await page.evaluate(() => {
      (window as any).__imageReload.refreshAll();
      (window as any).__previewController.setVisible(true);
    });
    await waitImage('local', 420);
    await waitImage('jump', 420);
    tall = false;
    const remoteBefore = await frame.$eval('img[alt="html"]', image => image.src);
    const remoteRequests = () => messages.filter(message => message.type === 'resolveImageSrc' && message.url.includes('/remote.svg')).length;
    const beforeDisk = remoteRequests();
    const reloadDisk = () => page.evaluate(() => {
      const scope = window as any;
      scope.__previewController.setVisible(false);
      scope.__imageReload.diskReloaded();
      scope.__previewController.setVisible(true);
    });
    await reloadDisk();
    await waitImage('local', 240);
    await waitImage('jump', 240);
    assert.equal(await frame.$eval('img[alt="html"]', image => image.src), remoteBefore);
    assert.equal(remoteRequests(), beforeDisk, 'revealing a retained preview only reloads local images');
    // A slow disk read from the previous revision must never win, even if the
    // same image is still busy when the retained document is revealed again.
    heldSource = 'local.svg';
    await reloadDisk();
    await frame.waitForSelector('img[alt="local"][data-meo-preview-image-refreshing]');
    assert.equal(heldSource, undefined);
    assert.equal(await frame.$eval('img[alt="local"]', image => image.naturalHeight), 240);
    tall = true;
    await reloadDisk();
    releaseLocal();
    await frame.waitForSelector('img[alt="local"]:not([data-meo-preview-image-refreshing])');
    assert.equal(await frame.$eval('img[alt="local"]', image => image.naturalHeight), 420,
      'a newer disk reload supersedes an in-flight request and keeps the old image until ready');
    assert.equal(remoteRequests(), beforeDisk);
    tall = false;
    await reloadDisk();
    await waitImage('local', 240);
    if (large && layout === 'full') {
      // A decoded image can be awaiting the shared reading budget when Preview
      // is hidden. Cancellation must retain that result for the next reveal.
      lateImage = new Promise<void>(resolve => { releaseLateImage = resolve; });
      await page.evaluate(text => {
        void (window as any).__previewController.requestRender('![late](late.svg)\n\n' + text, { layout: 'full' });
      }, text);
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!
        .querySelector('img[alt="late"]'));
      await page.waitForFunction(() => !document.querySelector('.preview-loading:not([hidden])'));
      await frame.$eval('img[alt="late"]', image => image.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!
        .querySelector('img[alt="late"][data-meo-preview-image-source="late.svg"]'));
      await frame.evaluate(lateUrl => {
        const scope = window as any, decode = HTMLImageElement.prototype.decode;
        scope.__restoreImageDecode = () => { HTMLImageElement.prototype.decode = decode; };
        HTMLImageElement.prototype.decode = function() {
          // The window can predecode a detached image before copying its alt.
          // Track the actual decoded node and verify that same node is committed.
          return decode.call(this).then(() => {
            if ((this.currentSrc || this.src).split('?')[0] === lateUrl) scope.__lateImageDecoded = this;
          });
        };
      }, new URL('/late.svg', server.url).href);
      // Observe the scriptless Preview frame from the parent's realm, as its
      // production input callbacks do.
      await page.evaluate(() => {
        const scope = window as any;
        const content = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
        content.addEventListener('pointerdown', event => {
          scope.__lateImagePointer = { trusted: event.isTrusted, button: event.button };
        }, { once: true, capture: true });
        content.addEventListener('pointermove', event => { scope.__lateImageMove = event.isTrusted; }, { once: true, capture: true });
      });
      const heldTarget = await frame.$('h1'); assert.ok(heldTarget);
      const heldBounds = await heldTarget.boundingBox(); assert.ok(heldBounds);
      await heldTarget.dispose();
      const heldPoint = { x: heldBounds.x + 20, y: heldBounds.y + heldBounds.height / 2 };
      await page.bringToFront();
      await page.mouse.move(heldPoint.x, heldPoint.y);
      await page.waitForFunction(() => (window as any).__lateImageMove === true, { timeout: 2000 });
      await page.mouse.down();
      try {
        await page.waitForFunction(() => (window as any).__lateImagePointer?.trusted === true, { timeout: 2000 });
        assert.equal(await page.evaluate(() => (window as any).__lateImagePointer.button), 0);
        releaseLateImage();
        await page.waitForFunction(() => (document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentWindow as any).__lateImageDecoded,
          { polling: 10 });
        assert.equal(await frame.$eval('img[alt="late"]', image => (image as HTMLElement).dataset.meoPreviewImageReady), undefined,
          'A held reading gesture must defer the decoded image commit');
        await page.evaluate(() => (window as any).__previewController.setVisible(false));
        await waitImage('late');
        assert.ok(await frame.$eval('img[alt="late"]', image => image === (window as any).__lateImageDecoded),
          'Hiding the reading surface must commit the decoded node without another load');
      } finally { await page.mouse.up(); }
      await page.evaluate(() => (window as any).__previewController.setVisible(true));
      await waitImage('late');
      await frame.evaluate(() => (window as any).__restoreImageDecode());
      console.log('Pending decoded image survives reading cancellation and reveal');
    }
    if (!large) {
      const signedUrl = new URL('/remote.svg?signature=keep', server.url).href;
      const wikiText = `![[assets/wiki.svg]]\n\n![signed](${signedUrl})\n\n<img alt="native" srcset="native.svg 1x" src="fallback.svg">`;
      await page.evaluate((text, layout) => (window as any).__previewController.requestRender(text, { layout }), wikiText, layout);
      await waitImage('wiki.svg');
      await waitImage('signed');
      // Poll from the owning page just like waitImage. A refresh can suspend
      // iframe animation-frame polling even after the new image has decoded.
      const waitNativeHeight = (height: number) => page.waitForFunction(expected =>
        document.querySelector<HTMLIFrameElement>('.preview-frame')?.contentDocument
          ?.querySelector<HTMLImageElement>('img[alt=native]')?.naturalHeight === expected, {}, height);
      await waitNativeHeight(240);
      const remoteCount = remoteRequests();
      const signed = await frame.$eval('img[alt="signed"]', image => image.src);
      assert.equal(signed, signedUrl, 'a previous manual batch must not modify newly mounted signed URLs after disk reload');
      tall = true;
      await page.evaluate((text, layout) => {
        const scope = window as any;
        scope.__imageReload.diskReloaded();
        return scope.__previewController.requestRender(text, { layout, force: true, preserveViewport: true });
      }, wikiText, layout);
      await waitImage('wiki.svg', 420);
      await waitNativeHeight(420);
      assert.equal(await frame.$eval('img[alt="signed"]', image => image.src), signed);
      assert.equal(remoteRequests(), remoteCount, 'same-text disk reload preserves the signed network image');
      await clickAction('wiki.svg', 'address');
      await page.waitForFunction(() => (window as any).__previewMessages.filter((message: any) => message.type === 'copyImageAbsolutePath').length === 2);
      assert.equal(messages.filter(message => message.type === 'copyImageAbsolutePath').at(-1).url, wikiImageSrc('assets/wiki.svg'));
      assert.equal(await page.evaluate(() => (window as any).__markdown), new URL('/remote.svg?v=2#icon', server.url).href);
    }
    // Exercise browser-selected sources after a refresh, a media change and a
    // disk reload. The resolved local URL is also HTTP in this fixture.
    const cloud = new URL('/cloud.svg?signature=signed&part=6#ref', server.url).href;
    const mixed = ['# Authored image sources',
      '<picture><source media="(min-width: 450px)" srcset="chosen.svg 1x, retina.svg 2x">' +
        '<source srcset="' + cloud + ' 1x"><img src="spare.svg" width="180" alt="choice"></picture>',
      '<img src="base.svg" srcset="actual.svg 1x" alt="set" width="170">',
      '<picture><source srcset="valid.svg 1x"><img alt="valid" src="unavailable.svg" width="150"></picture>',
      '![logo][asset] <img src="chosen.svg" alt="neighbor" width="100"> [![linked-ref][asset]](#target)',
      '[asset]: chosen.svg "title"', '## Target', large ? text : 'End'].join('\n\n');
    tall = false;
    await page.evaluate((text, layout) => (window as any).__previewController.requestRender(text, { layout }), mixed, layout);
    await waitImage('choice');
    await waitImage('logo');
    await waitImage('linked-ref');
    const selected = (alt: string) => frame.$eval('img[alt="' + alt + '"]', image => (image as HTMLImageElement).currentSrc);
    const waitSelected = (alt: string, file: string) => page.waitForFunction((alt, file) => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
      const image = doc.querySelector<HTMLImageElement>('img[alt="' + alt + '"]');
      return image?.complete && image.naturalWidth > 0 && image.currentSrc.includes(file) && !image.dataset.meoPreviewImageRefreshing;
    }, {}, alt, file);
    const copied = () => page.evaluate(() => (window as any).__markdown);
    const lastPath = () => page.evaluate(() => (window as any).__previewMessages
      .filter((message: any) => message.type === 'copyImageAbsolutePath').at(-1).url);
    const lastOpened = () => page.evaluate(() => (window as any).__previewMessages
      .filter((message: any) => message.type === 'openImageExternally').at(-1).url);
    await waitSelected('set', 'actual.svg');
    await waitSelected('choice', 'chosen.svg');
    const edited = mixed.replace('Authored image sources', 'Edited heading');
    const beforeEdit = messages.length;
    slowCandidates = true;
    const editFrames = await page.evaluate(async (text, layout) => {
      const doc = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!;
      const images = () => ['choice', 'set'].map(alt => doc.querySelector<HTMLImageElement>('img[alt="' + alt + '"]')!);
      const original = images();
      const sample = () => images().map((image, index) => [original[index] === image, image.currentSrc, image.getBoundingClientRect().height]);
      const before = sample(), changed = [];
      void (window as any).__previewController.requestRender(text, { layout, preserveViewport: true });
      let presented = 0;
      for (let i = 0; i < 180 && presented < 6; i++) {
        await new Promise(requestAnimationFrame);
        const state = sample();
        if (JSON.stringify(state) !== JSON.stringify(before)) changed.push(state);
        if (doc.querySelector('h1')?.textContent?.includes('Edited heading')) presented++;
      }
      return { presented, changed };
    }, edited, layout);
    slowCandidates = false;
    assert.equal(editFrames.presented, 6);
    assert.deepEqual(editFrames.changed, [], 'unrelated edits preserve the selected picture, decoded image and row height in every frame');
    assert.deepEqual(messages.slice(beforeEdit).filter(message => message.type === 'resolveImageSrc'
      && ['actual.svg', 'base.svg', 'retina.svg'].includes(message.url)), [], 'unchanged native inputs need no repeat lookup');
    assert.match(await selected('choice'), /\/chosen\.svg/);
    await clickAction('choice', 'address');
    assert.equal(await lastPath(), 'chosen.svg', 'picture actions use the selected local candidate, not the fallback');
    await clickAction('choice', 'external');
    assert.equal(await lastOpened(), 'chosen.svg');
    await clickAction('choice', 'markdown');
    assert.equal(await copied(), '![choice](chosen.svg)');
    await clickAction('choice', 'refresh');
    await frame.waitForSelector('img[alt="choice"]:not([data-meo-preview-image-refreshing])');
    assert.equal(new URL(await selected('choice')).searchParams.getAll('meoReload').length, 1);
    await clickAction('choice', 'address');
    assert.equal(await lastPath(), 'chosen.svg');
    await page.setViewport({ width: 390, height: 800 });
    await waitSelected('choice', 'cloud.svg');
    await clickAction('choice', 'address');
    assert.equal(await copied(), cloud, 'changing the selected source preserves the authored query string and fragment');
    await clickAction('choice', 'external');
    assert.equal(await lastOpened(), cloud);
    const network = await selected('choice');
    await reloadDisk();
    await frame.waitForSelector('img[alt="choice"]:not([data-meo-preview-image-refreshing])');
    assert.equal(await selected('choice'), network, 'a local fallback does not invalidate a displayed network image');
    await page.setViewport({ width: layout === 'side' ? 620 : 1000, height: 800 });
    await waitSelected('choice', 'chosen.svg');
    await waitSelected('set', 'actual.svg');
    await clickAction('set', 'address');
    assert.equal(await lastPath(), 'actual.svg');
    await clickAction('set', 'refresh');
    await frame.waitForSelector('img[alt="set"]:not([data-meo-preview-image-refreshing])');
    await clickAction('set', 'markdown');
    assert.equal(await copied(), '![set](actual.svg)');
    // The disk reload uses native attributes, while an explicit refresh was
    // decoding a replacement. Both candidate and fallback must keep the newer revision.
    const sources = () => frame.$eval('img[alt=set]', image => [image.src, image.currentSrc]);
    const beforeReload = await sources();
    heldSource = 'base.svg';
    await clickAction('set', 'refresh');
    await frame.waitForSelector('img[alt=set][data-meo-preview-image-refreshing]');
    assert.equal(heldSource, undefined);
    await reloadDisk();
    await page.waitForFunction(before => {
      const img = document.querySelector<HTMLIFrameElement>('.preview-frame')!.contentDocument!.querySelector<HTMLImageElement>('img[alt=set]')!;
      return img.complete && img.src.includes('base.svg') && img.currentSrc.includes('actual.svg')
        && img.src !== before[0] && img.currentSrc !== before[1];
    }, { timeout: 5000 }, beforeReload);
    const acceptedSources = await sources();
    releaseLocal();
    await waitSelected('set', 'actual.svg');
    assert.deepEqual(await sources(), acceptedSources, 'a late manual response cannot replace reloaded native sources');
    await waitSelected('valid', 'valid.svg');
    assert.equal(await frame.$eval('picture:has(img[alt=valid]) + .meo-preview-image-actions > [role=button]:not([hidden])',
      button => button.getAttribute('aria-label')), language === 'en' ? 'Fullscreen image' : '全屏查看图片',
      'a failed fallback must not hide the actions of a working picture candidate');
    await clickAction('valid', 'address');
    assert.equal(await lastPath(), 'valid.svg');
    await clickAction('valid', 'fullscreen');
    await page.waitForSelector('.meo-md-image-fullscreen-img[alt="valid"]:not([hidden])', { timeout: 5000 });
    await page.keyboard.press('Escape');
    const previousCandidate = await selected('valid');
    await clickAction('valid', 'refresh');
    await waitSelected('valid', 'valid.svg');
    assert.notEqual(await selected('valid'), previousCandidate, 'refresh works even if the fallback is missing');
    assert.equal(await frame.$('picture:has(img[alt=valid]) + .meo-preview-image-actions [role=status]'), null);
    for (const [alt, expected] of [['logo', '![logo][asset]'], ['neighbor', '![neighbor](chosen.svg)'],
      ['linked-ref', '[![linked-ref][asset]](#target)']] as const) {
      await clickAction(alt, 'markdown');
      assert.equal(await copied(), expected, 'HTML and Markdown with the same destination keep their own source');
    }
    await page.evaluate((text, layout) => (window as any).__previewController.requestRender(text, { layout }),
      edited.replace('actual.svg 1x', 'embedded.svg 1x'), layout);
    await waitSelected('set', 'data:image/svg+xml');
    await clickAction('set', 'address');
    assert.equal(await lastPath(), 'embedded.svg', 'an actual source change replaces the old candidate and its actions');
    assert.equal(await frame.$eval('img[alt=set]', image => image.naturalHeight), 240);
    tall = true;
    await clickAction('set', 'refresh');
    await waitSelected('set', 'data:image/svg+xml');
    assert.equal(await frame.$eval('img[alt=set]', image => image.naturalHeight), 420,
      'manual refresh rereads a local candidate delivered as embedded data');
    // GitHub's constrained single-URL picture source is deferred separately by
    // the exporter, but must obey the same loading and revision rules.
    tall = false;
    heldSource = 'github.svg';
    const readme = ['# Deferred picture',
      '<picture><source srcset="github.svg"><img src="fallback.svg" width="180" alt="readme"></picture>',
      large ? text : 'End'].join('\n\n');
    await page.evaluate((text, layout) => {
      const controller = (window as any).__previewController;
      controller.setPreset('github-readme', { persist: false, render: false });
      void controller.requestRender(text, { layout });
    }, readme, layout);
    await waitImage('readme');
    assert.equal(heldSource, undefined);
    assert.equal(await frame.$eval('html', root => root.dataset.meoPreviewPreset), 'github-readme');
    assert.equal(await frame.$eval('html', root => root.dataset.meoPreviewLargeDocument), String(large));
    assert.match(await selected('readme'), /fallback\.svg/, 'do not mask a working fallback with the deferred placeholder');
    tall = true;
    await reloadDisk();
    releaseLocal();
    await waitSelected('readme', 'github.svg');
    assert.equal(await frame.$eval('img[alt=readme]', image => image.naturalHeight), 420);
    await clickAction('readme', 'address');
    assert.equal(await lastPath(), 'github.svg');
    await page.setViewport({ width: layout === 'side' ? 620 : 1000, height: 160 });
    await frame.$eval('img[alt=readme]', image => image.scrollIntoView({ block: 'center' }));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await checkShortBlockMenu(page, frame, 'picture:has(img[alt=readme]) + .meo-preview-image-actions .meo-block-more');
    await page.evaluate(() => (window as any).__previewController.dispose());
    assert.equal(await page.$('.meo-md-image-fullscreen'), null);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`PASS image actions: ${large ? 'windowed' : 'ordinary'} ${layout} ${language} ${appearance}`);
  }
} catch (error) { primaryError = error; }
finally {
  release(); releaseLateImage(); server.stop(true);
  if (primaryError === undefined) await closeTestBrowser(browser); else await closeTestBrowser(browser, primaryError);
}
