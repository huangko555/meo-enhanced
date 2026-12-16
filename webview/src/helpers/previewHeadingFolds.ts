import { collectChapters, coveringFold, visibleFolds, type ChapterBlock, type HeadingFolds } from '../application/headingFolds';
import type { UiStrings } from '../application/uiLanguage';
import { bindHeadingFoldHover } from '../editor/headingFoldHover';
import { previewCopyContent, type createPreviewViewport } from './previewViewport';

export const previewHeadingStyles = `
.meo-export-doc [data-meo-fold-hidden] { display:none!important }
.meo-export-doc [data-meo-fold-heading] { position:relative; overflow:visible }
.meo-export-doc button.meo-section-arrow {
  all:unset; position:absolute; inset-inline-start:-16px; top:0; height:1lh; width:12px;
  cursor:pointer; display:grid; place-items:center; opacity:0; color:currentColor;
  user-select:none; z-index:2;
}
.meo-export-doc button.meo-section-arrow.is-hovered,
.meo-export-doc button.meo-section-arrow[aria-expanded=false] { opacity:.7 }
.meo-export-doc button.meo-section-arrow:is(:hover,:focus-visible) { opacity:1 }
.meo-export-doc button.meo-section-arrow:focus-visible { outline:1px solid currentColor }
.meo-export-doc button.meo-section-arrow::before {
  content:''; width:5px; height:5px; border:solid currentColor; border-width:0 1.5px 1.5px 0;
  transform:translateY(-1px) rotate(45deg);
}
.meo-export-doc button.meo-section-arrow[aria-expanded=false]::before { transform:translateX(-1px) rotate(-45deg) }
.meo-export-doc [data-meo-fold-heading]:has(> .meo-section-end) {
  --meo-fold-tint:color-mix(in srgb, var(--meo-link, var(--meo-fg)) 8%, transparent);
  background-image:linear-gradient(var(--meo-fold-tint), var(--meo-fold-tint));
}
.meo-export-doc .meo-section-end::after {
  content:'…'; padding-inline:.35em; color:var(--meo-muted, var(--meo-preview-foreground)); cursor:pointer;
  -webkit-text-fill-color:currentColor;
}
.meo-export-doc .meo-section-end.is-selected {
  background-color:color-mix(in srgb, var(--meo-link, var(--meo-fg)) 25%, transparent);
}
`;

export function bindPreviewHeadingFolds(root: HTMLElement, session: HeadingFolds,
  viewport: ReturnType<typeof createPreviewViewport> | null, signal: AbortSignal,
  labels: () => UiStrings, current: () => boolean, changed: () => void) {
  const manifest = viewport?.manifest;
  const headings = new Map(manifest?.headings.map(h => [h.line, h]));
  const children = () => Array.from(root.children) as HTMLElement[];
  const sourceOf = (el: HTMLElement) => el.dataset.sourceLine ? el : el.querySelector<HTMLElement>('[data-source-line]') ?? el;
  const lineOf = (el: HTMLElement) => Number(sourceOf(el).dataset.sourceLine);
  const footer = (el: HTMLElement) => el.matches('section.footnotes:not(.meo-preview-source-footnote), [data-meo-preview-footnotes]');
  function* blocks(): Iterable<ChapterBlock> {
    if (manifest) {
      for (const block of manifest.blocks) if (block.kind !== 'footnotes') yield {
        line: block.sourceLine, last: block.sourceEndLine,
        level: block.kind === 'heading_open' ? headings.get(block.sourceLine)?.level ?? 0 : 0,
        title: block.kind === 'heading_open' ? headings.get(block.sourceLine)?.text : undefined
      };
    } else {
      for (const el of children()) {
        const line = lineOf(el);
        if (!line || footer(el)) continue;
        const level = /^H[1-6]$/.test(el.tagName) ? Number(el.tagName[1]) : 0;
        yield { line, last: Number(sourceOf(el).dataset.sourceEndLine) || line, level, title: level ? el.textContent ?? '' : undefined };
      }
    }
  }
  const chapters = collectChapters(blocks());
  if (current()) session.restore(chapters);
  const byLine = new Map(chapters.map(c => [c.line, c]));
  let closed = new Set<number>();
  const doc = root.ownerDocument;
  const markSelection = () => {
    if (!closed.size) return;
    const selection = doc.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    for (const end of root.querySelectorAll('.meo-section-end')) {
      end.classList.toggle('is-selected', !!range?.intersectsNode(end));
    }
  };
  doc.addEventListener('selectionchange', markSelection, { signal });
  // Native Select All stops at the last visible text node when the final
  // section is folded. Select the complete reading root, as the viewport does.
  if (!viewport) doc.addEventListener('keydown', event => {
    if (!closed.size || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
      || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'a'
      || (event.target as Element | null)?.closest?.('input,textarea,[contenteditable="true"]')) return;
    event.preventDefault();
    doc.getSelection()?.selectAllChildren(root);
  }, { signal });
  // Windowed copies already fetch the intervening blocks from the document.
  // Native copying skips display:none, so include those blocks in a detached
  // fragment without ever expanding or relaying out the reading surface.
  if (!viewport) doc.addEventListener('copy', event => {
    if (!closed.size || !event.clipboardData || event.defaultPrevented || !current()
      || (event.target as Element | null)?.closest?.('input,textarea,[contenteditable="true"]')) return;
    const selection = doc.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    if (!range.intersectsNode(root)) return;
    const fragment = range.cloneContents();
    if (!fragment.querySelector('[data-meo-fold-hidden]')) return;
    const wrapper = previewCopyContent(fragment);
    event.clipboardData.setData('text/html', wrapper.innerHTML);
    for (const br of wrapper.querySelectorAll('br')) br.replaceWith('\n');
    for (const node of wrapper.querySelectorAll('li + li,tr + tr')) node.before('\n');
    for (const cell of wrapper.querySelectorAll('td + td,th + th')) cell.before('\t');
    const blocks = Array.from(wrapper.childNodes).filter(node => node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    event.clipboardData.setData('text/plain', blocks.map(node => node.textContent).join('\n'));
    event.preventDefault();
  }, { signal });
  const renderControls = () => {
    for (const el of root.querySelectorAll<HTMLElement>(':scope > :is(h1,h2,h3,h4,h5,h6)[data-source-line]')) {
      const line = lineOf(el);
      if (!byLine.has(line)) {
        if (el.hasAttribute('data-meo-fold-heading')) {
          el.removeAttribute('data-meo-fold-heading');
          for (const child of el.querySelectorAll(':scope > .meo-section-arrow,:scope > .meo-section-end')) child.remove();
        }
        continue;
      }
      const folded = closed.has(line);
      const label = folded ? labels().outlineExpand : labels().outlineCollapse;
      let arrow = el.querySelector<HTMLButtonElement>(':scope > button.meo-section-arrow');
      if (arrow?.getAttribute('aria-expanded') === String(!folded) && arrow.getAttribute('aria-label') === label) continue;
      if (!arrow) {
        el.dataset.meoFoldHeading = '';
        arrow = root.ownerDocument.createElement('button');
        arrow.type = 'button';
        arrow.className = 'meo-section-arrow';
        el.append(arrow);
      }
      arrow.title = label;
      arrow.setAttribute('aria-label', label);
      arrow.setAttribute('aria-expanded', String(!folded));
      let end = el.querySelector<HTMLElement>(':scope > .meo-section-end');
      if (folded && !end) {
        end = root.ownerDocument.createElement('span');
        end.className = 'meo-section-end';
        end.setAttribute('aria-hidden', 'true');
        el.append(end);
      } else if (!folded) end?.remove();
    }
    markSelection();
  };
  const update = () => {
    const folds = session.folds.flatMap(item => byLine.get(item.line) ?? []);
    closed = new Set(folds.map(item => item.line));
    const ranges = visibleFolds(folds);
    if (manifest && viewport) {
      const mask = ranges.length ? new Uint8Array(manifest.blocks.length) : undefined;
      if (mask) for (const block of manifest.blocks) {
        if (block.kind !== 'footnotes' && coveringFold(ranges, block.sourceLine)) mask[block.index] = 1;
      }
      viewport.setFoldedBlocks(mask);
    } else if (ranges.length || root.querySelector('[data-meo-fold-hidden]')) {
      for (const el of children()) {
        const line = lineOf(el);
        if (line) el.toggleAttribute('data-meo-fold-hidden', !footer(el) && !!coveringFold(ranges, line));
      }
    }
    renderControls();
  };
  const unsubscribe = session.subscribe(({ touched, anchor: intent }) => {
    if (!current()) return;
    const line = intent === 'heading' && touched !== 'all' ? touched[0] : undefined;
    const anchor = line ? root.querySelector<HTMLElement>('[data-meo-fold-heading][data-source-line="' + line + '"]') : null;
    const top = anchor?.getBoundingClientRect().top;
    update();
    if (anchor?.isConnected && top !== undefined && anchor.getClientRects().length) {
      const scroll = root.ownerDocument.scrollingElement;
      if (scroll) scroll.scrollTop += anchor.getBoundingClientRect().top - top;
    }
    changed();
  });
  signal.addEventListener('abort', unsubscribe, { once: true });
  bindHeadingFoldHover(root, signal, target =>
    target.closest('[data-meo-fold-heading]')?.querySelector<HTMLElement>(':scope > .meo-section-arrow') ?? null);
  root.addEventListener('mousedown', event => {
    if ((event.target as Element).closest('.meo-section-arrow,.meo-section-end')) event.preventDefault();
  }, { signal });
  root.addEventListener('click', event => {
    const heading = (event.target as Element).closest('.meo-section-arrow,.meo-section-end')?.parentElement;
    if (!heading || !current()) return;
    const item = byLine.get(lineOf(heading));
    if (!item) return;
    event.preventDefault(); event.stopPropagation();
    session.toggle(item);
  }, { signal });
  update();
  return { chapters, renderControls };
}
