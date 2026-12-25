import assert from 'node:assert/strict';
import { assessLargeDocument } from '../src/foundation/largeDocument';
import { browser, frames, open } from './input-presentation-test-helpers';
import { expectHost, holdMarkdownWorker } from './history-table-paint';

const address = 'https://example.org/old';
const definitions = '[ref]: ' + address + '\n\n[^first]: Original\n\n[^second]: Other';
const intro = '# Reading\n\n' + 'Some extra text.\n'.repeat(170)
  + '\n## Read here\n\nDistant [site][ref] plus [^first] and [^second].\n\n';
const target = intro.slice(0, intro.indexOf('## Read here')).split('\n').length;

type ReferenceFrame = { links: string[]; numbers: string[] } | null;
type Change = { name: string; before: string; after: string; links: string[]; numbers: string[] };
const changes: Change[] = [
  { name: 'remove', before: definitions, after: '', links: [], numbers: [] },
  { name: 'rename', before: definitions, after: definitions.replace('[ref]', '[new]').replace('[^first]', '[^new]'),
    links: [], numbers: ['1'] },
  { name: 'add', before: 'Placeholder', after: definitions, links: [address], numbers: ['1', '2'] },
  { name: 'destination', before: definitions, after: definitions.replace('/old', '/new'),
    links: ['https://example.org/new'], numbers: ['1', '2'] },
  { name: 'prose', before: 'Later', after: 'Updated', links: [address], numbers: ['1', '2'] }
];

/** Both the retained band and a newly mounted band can contain controls
 * resolved from a later definition. A held Worker must never expose an old
 * href or superscript number. A plain edit still permits immediate reading. */
export async function checkPendingReadingReferences() {
  for (const scale of ['ordinary', 'near', 'distant'] as const) {
    for (const gesture of ['jump', 'wheel'] as const) {
      for (const change of changes) await checkChange(scale, gesture, change);
    }
  }
  for (const rows of [7, 740]) {
    for (const edit of ['destination', 'note', 'remove'] as const) await checkMountedReferences(rows, edit);
  }
  for (const kind of ['text', 'table'] as const) {
    for (const action of ['link', 'replace', 'fail', 'undo', 'redo'] as const) {
      await checkPendingImage(kind, true, action, false);
      await checkPendingImage(kind, true, action);
      await checkPendingImage(kind, false, action);
    }
    await checkPendingImage(kind, true, 'shift');
  }
  await checkPendingImage('group', true, 'replace');
  await checkPendingImage('group', true, 'shift');
}

async function checkChange(scale: 'ordinary' | 'near' | 'distant', gesture: 'jump' | 'wheel', change: Change) {
  const large = scale !== 'ordinary';
  const label = [scale, gesture, change.name].join('/');
  const prefix = intro + 'More paragraphs.\n'.repeat(scale === 'near' ? 60 : 620)
    + '\n' + (change.name === 'prose' ? definitions + '\n\n' : '');
  const tail = '\n\n' + 'Long rest of this document.\n'.repeat(large ? 8500 : 80);
  const text = prefix + change.before + tail;
  assert.equal(assessLargeDocument(text).boundedEditorWork, large);
  const page = await browser.newPage(), host = await open(page, text, false, 'live', { outlineVisible: true });
  try {
    await page.setViewport({ width: 1030, height: 655 });
    await frames(page, 18);
    await page.evaluate(({ from, to }) => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      view.focus();
      view.dispatch({ selection: { anchor: from, head: to }, effects: view.constructor.scrollIntoView(from, { y: 'center' }) });
    }, { from: prefix.length, to: prefix.length + change.before.length });
    await frames(page, 18);
    const release = large ? await holdMarkdownWorker(page) : undefined;
    if (change.after) await page.keyboard.sendCharacter(change.after);
    else await page.keyboard.press('Backspace');
    const probe = await page.evaluateHandle(() => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      const trace: ReferenceFrame[] = [];
      let frame = 0;
      const sample = () => {
        const box = view.scrollDOM.getBoundingClientRect();
        const paragraph = [...(view.contentDOM as HTMLElement).querySelectorAll('.cm-line')].find(node => {
          const rect = node.getBoundingClientRect();
          return rect.top >= box.top && rect.bottom <= box.bottom && node.textContent?.includes('Distant ');
        });
        trace.push(paragraph ? {
          links: [...paragraph.querySelectorAll<HTMLElement>('[data-meo-link-href]')].map(node => node.dataset.meoLinkHref!),
          numbers: [...paragraph.querySelectorAll('.meo-md-footnote-ref')].map(node => node.textContent!)
        } : null);
        frame = requestAnimationFrame(sample);
      };
      sample();
      return (stop = false) => { if (stop) cancelAnimationFrame(frame); return trace; };
    });
    if (gesture === 'jump') {
      await page.focus('.line-jump-input');
      await page.keyboard.type(String(target));
      await page.keyboard.press('Enter');
    } else {
      const deltaY = await page.evaluate(line => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        return Math.round(view.documentTop + view.lineBlockAt(view.state.doc.line(line).from).top - 210);
      }, target);
      await page.mouse.move(260, 280);
      await page.mouse.wheel({ deltaY });
    }
    await frames(page, 14);
    const before = await probe.evaluate(read => read());
    const expected = { links: change.links, numbers: change.numbers };
    if (large && change.name !== 'prose' && gesture === 'jump') {
      assert.ok(before.every(frame => !frame), label + ': wait for the correct definition before jumping');
    } else {
      assert.ok(before.at(-1), label + ': wheel scrolling and proven local jumps remain immediate');
    }
    await release?.();
    await expectHost(page, host.readHost, prefix + change.after + tail, label);
    await frames(page, 30);
    const trace = await probe.evaluate(read => read(true));
    await probe.dispose();
    assert.deepEqual(trace.at(-1), expected, label + ': final reference targets');
    const visible = trace.filter(frame => frame !== null);
    assert.ok(visible.length >= 2, label + ': must measure a visible landing');
    for (const frame of visible) {
      // A wheel is never blocked. While the definition is unknown, plain
      // source may be visible but must not expose old interactive controls.
      if (gesture === 'jump' || change.name === 'prose' || frame.links.length)
        assert.deepEqual(frame.links, expected.links, label + ': stale link');
      if (gesture === 'jump' || change.name === 'prose' || frame.numbers.length)
        assert.deepEqual(frame.numbers, expected.numbers, label + ': stale footnote numbering');
    }
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

/** Keep a visible table, its sticky clone and a real native input under
 * observation from before the edit until the authoritative parse arrives.
 * A URL-only edit must never expand a label into multiline Markdown. */
async function checkMountedReferences(rows: number, edit: 'destination' | 'note' | 'remove') {
  const largeTable = rows > 100;
  const label = `${rows} rows/${edit}`;
  const prefix = '# Reading\n\n' + 'Some extra text.\n'.repeat(170)
    + '\n## Read here\n\n| Header [site][ref] plus [^first] and [^second] | Other |\n| --- | --- |\n'
    + '| sample | other |\n'.repeat(rows)
    + '| Distant [site][ref] plus [^first] and [^second]. | [direct](https://example.org/local) |\n\n'
    + 'More paragraphs.\n'.repeat(2) + '\n';
  const text = prefix + definitions + '\n\n' + 'Long rest of this document.\n'.repeat(8500);
  const oldText = edit === 'note' ? 'Original' : edit === 'remove' ? definitions : 'old';
  const nextText = edit === 'note' ? 'Changed' : edit === 'remove' ? '' : 'new';
  const from = text.indexOf(oldText, prefix.length), to = from + oldText.length;
  const page = await browser.newPage(), host = await open(page, text, false, 'live', { outlineVisible: true });
  try {
    await page.setViewport({ width: 1030, height: 655 });
    await frames(page, 18);
    if (largeTable) {
      await page.focus('.line-jump-input');
      await page.keyboard.type(String(prefix.slice(0, prefix.indexOf('| Distant')).split('\n').length));
      await page.keyboard.press('Enter');
      await frames(page, 24);
      await page.mouse.move(670, 400);
      await page.mouse.wheel({ deltaY: 280 });
      await frames(page, 24);
    }
    await page.evaluate(({ from, to, largeTable }) => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      view.focus();
      view.dispatch({ selection: { anchor: from, head: to },
        effects: largeTable ? [] : view.constructor.scrollIntoView(from, { y: 'center' }) });
    }, { from, to, largeTable });
    await frames(page, 18);
    const release = await holdMarkdownWorker(page);
    const probe = await page.evaluateHandle(() => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      const original = view.state.doc;
      const getCell = () => [...document.querySelectorAll('td')].find(cell => cell.textContent?.includes('Distant '));
      const input = getCell()?.querySelector('textarea');
      const read = () => {
        const cell = getCell(), bounds = cell?.getBoundingClientRect(), clip = view.scrollDOM.getBoundingClientRect();
        const hrefs = (selector: string) =>
          [...document.querySelectorAll<HTMLElement>(selector + ' [data-meo-link-href]')].map(node => node.dataset.meoLinkHref!);
        return {
          top: bounds?.top, height: bounds?.height, scroll: view.scrollDOM.scrollTop,
          visible: !!bounds && bounds.top >= clip.top && bounds.bottom <= clip.bottom,
          windowed: !!cell?.closest('table[data-meo-table-windowed]'),
          same: !!input && cell?.querySelector('textarea') === input,
          text: cell?.textContent,
          noteLeft: cell?.querySelector('.meo-md-footnote-ref')?.getBoundingClientRect().left,
          links: hrefs('td'), header: hrefs('th'), sticky: hrefs('.meo-md-html-table-sticky-table'),
          numbers: [...(cell?.querySelectorAll('.meo-md-footnote-ref') ?? [])].map(node => node.textContent!)
        };
      };
      const initial = read(), trace: ReturnType<typeof read>[] = [];
      let frame = 0;
      const sample = () => {
        if (original !== view.state.doc) trace.push(read());
        frame = requestAnimationFrame(sample);
      };
      sample();
      return (stop = false) => { if (stop) cancelAnimationFrame(frame); return { initial, trace }; };
    });
    if (nextText) await page.keyboard.sendCharacter(nextText);
    else await page.keyboard.press('Backspace');
    await frames(page, 14);
    const { initial, trace: held } = await probe.evaluate(read => read());
    const direct = 'https://example.org/local';
    assert.equal(initial.windowed, largeTable, label);
    assert.ok(initial.visible && initial.same, label);
    assert.deepEqual(initial.links, [address, direct], label);
    assert.deepEqual(initial.sticky, [address], label);
    assert.deepEqual(initial.header, [address, address], label);
    assert.deepEqual(initial.numbers, ['1', '2'], label);
    assert.ok(held.length >= 2, label + ': must inspect pending presentation');
    await release();
    await expectHost(page, host.readHost, text.slice(0, from) + nextText + text.slice(to), label);
    await frames(page, 30);
    const { trace } = await probe.evaluate(read => read(true));
    await probe.dispose();
    const expected = edit === 'note' ? [address] : edit === 'remove' ? [] : ['https://example.org/new'];
    const last = trace.at(-1)!;
    assert.deepEqual(last.links, [...expected, direct], label);
    assert.deepEqual(last.header, [...expected, ...expected], label);
    assert.deepEqual(last.sticky, expected, label);
    for (const [index, frame] of trace.entries()) {
      const at = label + ' frame ' + index;
      assert.ok(frame.visible && frame.same, at + ': preserve mounted input');
      const available = edit === 'destination' && index >= held.length && frame.links.length > 1 || edit === 'note';
      const links = available ? expected : [];
      assert.deepEqual(frame.links, [...links, direct], at);
      assert.deepEqual(frame.header, [...links, ...links], at);
      assert.deepEqual(frame.sticky, links, at);
      assert.deepEqual(frame.numbers, edit === 'remove' ? [] : ['1', '2'], at);
      if (edit === 'remove') continue;
      assert.equal(frame.text, initial.text, at);
      for (const key of ['scroll', 'top', 'height', 'noteLeft'] as const)
        assert.ok(Math.abs(frame[key]! - initial[key]!) <= 1, at + ': ' + key + ' moved');
    }
    assert.deepEqual(host.errors, []);
  } finally { host.dispose(); await page.close(); }
}

/** A reference image can outlive both its Markdown revision and its async
 * resource request. Observe those two handoffs separately, including failure. */
async function checkPendingImage(
  kind: 'text' | 'table' | 'group', definitionFirst: boolean,
  action: 'link' | 'replace' | 'fail' | 'undo' | 'redo' | 'shift', large = true
) {
  const label = (large ? 'worker/' : 'ordinary/') + kind + '/image/' + (definitionFirst ? 'before/' : 'after/') + action;
  const group = kind === 'group';
  const linked = '[![info][pic]][ref]' + (group ? ' [![other][pic]][ref]' : '');
  const block = kind === 'table' ? '| Label | Picture |\n| --- | --- |\n| [site][ref] | ' + linked + ' |' : linked;
  const reading = block + '\n\n[site][ref] and [^first].\n\n';
  const definitionsHere = '[pic]: original.svg\n\n' + definitions + '\n\n[extra]: unrelated\n\n';
  const text = '# Reading\n\n' + 'Initial lines.\n'.repeat(192) + '\n## Image\n\n'
    + (definitionFirst ? definitionsHere + reading : reading + definitionsHere) + 'Long rest of document.\n'.repeat(large ? 8800 : 80);
  assert.equal(assessLargeDocument(text).boundedEditorWork, large, label);
  const key = action === 'link' ? 'old' : action === 'shift' ? 'unrelated' : 'original';
  const from = text.indexOf(key), to = from + key.length;
  const expected = text.slice(0, from) + 'updated' + text.slice(to);
  const svg = (id: string) => 'data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="135" height="90"><rect width="135" height="90" fill="${id}"/></svg>`
  );
  const original = svg('blue'), replacement = svg('green');
  const requests: string[] = [];
  let finish!: (resource: string) => void;
  const pending = new Promise<string>(resolve => { finish = resolve; });
  const page = await browser.newPage(), host = await open(page, text, false, 'live', {
    outlineVisible: true, resolveImageSrc(url) {
      requests.push(url);
      return url === 'updated.svg' ? pending : original;
    }
  });
  try {
    await page.setViewport({ width: 1030, height: 720 });
    await frames(page, 18);
    // A selection whose endpoints edit two image labels creates a single
    // group. A separate transaction can then change their shared resource.
    await page.evaluate(({ anchor, head }) => {
      const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
      view.focus();
      view.dispatch({ selection: { anchor, head }, effects: view.constructor.scrollIntoView(anchor, { y: 'center' }) });
    }, group ? { anchor: text.indexOf('![info]') + 3, head: text.indexOf('![other]') + 4 } : { anchor: from, head: to });
    await page.waitForSelector('.cm-content .meo-md-image-linked img.meo-md-image-img', { visible: true });
    await frames(page, 20);
    const release = large ? await holdMarkdownWorker(page) : undefined;
    const probe = await page.evaluateHandle(({ address, original, replacement, group }) => {
      const body = document.querySelector<HTMLElement>('.editor-host .cm-content')!;
      const view = (body as any).cmTile.root.view;
      const getImage = () => group
        ? body.querySelectorAll<HTMLImageElement>('.meo-md-image-group img.meo-md-image-img')[1]
        : body.querySelector<HTMLImageElement>('img.meo-md-image-img');
      const first = getImage()!;
      const note = () => body.querySelector('.cm-line .meo-md-footnote-ref')?.getBoundingClientRect();
      const read = () => {
        const img = getImage(), holder = img?.closest<HTMLElement>('.meo-md-image');
        const box = img?.getBoundingClientRect(), rect = view.scrollDOM.getBoundingClientRect();
        const active = [...body.querySelectorAll<HTMLElement>('[data-meo-link-href],[data-tooltip-link-href]')]
          .filter(node => !node.closest('[inert]')).map(node => node.dataset.meoLinkHref ?? node.dataset.tooltipLinkHref);
        return {
          same: first === img, inert: !!img?.closest('[inert]'), href: holder?.dataset.meoLinkHref,
          source: img?.src === original ? 'original' : img?.src === replacement ? 'replacement' : 'none',
          visible: !!box && box.height > 30 && box.top > rect.top && box.bottom < rect.bottom,
          top: box?.top, height: box?.height, scroll: view.scrollDOM.scrollTop, noteLeft: note()?.left,
          oldAction: active.includes(address), fallback: !!body.querySelector('.meo-md-image-fallback-text')
        };
      };
      const start = view.state, initial = read(), trace: ReturnType<typeof read>[] = [];
      let frame = 0;
      const sample = () => {
        if (view.state.doc !== start.doc || trace.length) trace.push(read());
        frame = requestAnimationFrame(sample);
      };
      sample();
      return (stop = false) => { if (stop) cancelAnimationFrame(frame); return { initial, trace }; };
    }, { address, original, replacement, group });
    if (group) {
      await page.evaluate(({ from, to }) => {
        const view = (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view;
        view.dispatch({ changes: { from, to, insert: 'updated' }, userEvent: 'input.type' });
      }, { from, to });
    } else await page.keyboard.sendCharacter('updated');
    await frames(page, 14);
    const { initial, trace: held } = await probe.evaluate(read => read());
    assert.equal(initial.href, address, label);
    assert.ok(initial.visible && initial.oldAction && !initial.inert && initial.noteLeft, label);
    assert.ok(held.length > 1, label + ': capture edit frames');
    if (release) {
      assert.deepEqual(requests, ['original.svg'], label + ': no speculative load');
      assert.ok(held.every(sample => sample.same && sample.inert && !sample.oldAction),
        label + ': keep the displayed pixels with no obsolete target');
      await release();
    }
    await expectHost(page, host.readHost, expected, label);
    if (action !== 'link' && action !== 'shift') {
      for (let tries = 0; !requests.includes('updated.svg') && tries < 120; tries++) await frames(page, 2);
      assert.deepEqual(requests, ['original.svg', 'updated.svg'], label + ': one new request');
      await frames(page, 16);
      const waiting = await probe.evaluate(read => read().trace);
      assert.ok(waiting.length > held.length && waiting.every(sample => sample.same && sample.inert), label + ': pending resource');
    }
    if (action === 'undo' || action === 'redo') {
      await page.keyboard.down('Control');
      try { await page.keyboard.press('z'); } finally { await page.keyboard.up('Control'); }
      await expectHost(page, host.readHost, text, label + ' reversal');
      await frames(page, 24);
      const reversed = await probe.evaluate(read => read().trace.at(-1)!);
      assert.ok(reversed.source === 'original' && !reversed.inert && reversed.visible, label + ': restored resource');
      if (action === 'redo') {
        await page.keyboard.down('Control');
        try { await page.keyboard.press('y'); } finally { await page.keyboard.up('Control'); }
        await expectHost(page, host.readHost, expected, label + ' reapply');
        await frames(page, 24);
        const replayed = await probe.evaluate(read => read().trace.at(-1)!);
        assert.ok(replayed.source === 'original' && replayed.inert && replayed.visible, label + ': delayed redo');
      }
    }
    finish(action === 'fail' ? 'data:image/png;base64,AA==' : replacement);
    await frames(page, 40);
    const { trace } = await probe.evaluate(read => read(true));
    await probe.dispose();
    const last = trace.at(-1)!;
    if (action === 'fail') {
      assert.ok(last.fallback && last.source === 'none', label + ': replace the old asset on failure');
    } else {
      assert.equal(last.source, action === 'replace' || action === 'redo' ? 'replacement' : 'original', label);
      assert.equal(last.href, action === 'link' ? 'https://example.org/updated' : address, label);
      assert.ok(!last.inert && !last.fallback, label);
      for (const [i, sample] of trace.entries()) {
        const at = label + '/frame ' + i;
        assert.ok(sample.visible, at + ': missing image');
        if (action === 'link') assert.ok(!sample.oldAction, at + ': stale target');
        if (action === 'shift') assert.ok(sample.same, at + ': moved source remounted the image');
        if (action === 'undo') assert.equal(sample.source, 'original', at + ': stale resource landed after undo');
        for (const key of ['scroll', 'top', 'height', 'noteLeft'] as const) {
          assert.ok(Math.abs(sample[key]! - initial[key]!) <= 1, at + ': ' + key + ' moved');
        }
      }
    }
    if (kind === 'text' && action !== 'fail') {
      await page.click('.cm-content .meo-md-image-linked img.meo-md-image-img');
      await frames(page, 4);
      const head = await page.evaluate(() =>
        (document.querySelector('.editor-host .cm-content') as any).cmTile.root.view.state.selection.main.head);
      const current = action === 'undo' ? text : expected;
      assert.equal(head, current.indexOf('![info]') + 1, label + ': activate the mapped source');
    }
    assert.deepEqual(host.errors, []);
  } finally { finish(replacement); host.dispose(); await page.close(); }
}
