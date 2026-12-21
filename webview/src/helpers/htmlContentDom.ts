import morphdom from 'morphdom';
import { preserveHtmlStyleResources } from './htmlResources';
import { renderHtmlMarkdown } from '../../../src/shared/htmlMarkdown';
import { createLatexMathElement, type LatexMathMode } from './math';

/** Keep expressions outside authored markup. A per-render text token survives
 * HTML parsing in native controls too, where element markers would be lost. */
export function renderHtmlFragment(source: string, inline: boolean, latexDelimiters: boolean) {
  const formulas: { content: string; mode: LatexMathMode; raw: string }[] = [];
  let prefix = '';
  const html = renderHtmlMarkdown(source, inline, latexDelimiters, (content, mode, raw) => {
    if (!prefix) prefix = 'meo' + crypto.getRandomValues(new Uint32Array(4)).join('-') + ':';
    return prefix + (formulas.push({ content, mode, raw }) - 1) + ';';
  });
  function mountMath(root: DocumentFragment): void {
    if (!formulas.length) return;
    const pattern = new RegExp(prefix + '(\\d+);', 'g');
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.data.includes(prefix)) nodes.push(node);
    }
    for (const node of nodes) {
      const literal = node.parentElement?.closest('code, pre, textarea, select, option, svg, math');
      const parts: (string | Node)[] = [];
      let start = 0;
      for (const match of node.data.matchAll(pattern)) {
        const { content, mode, raw } = formulas[Number(match[1])]!;
        parts.push(node.data.slice(start, match.index), literal ? raw : createLatexMathElement(content, mode) ?? raw);
        start = match.index + match[0].length;
      }
      node.replaceWith(...parts, node.data.slice(start));
    }
  }
  return { html, mountMath };
}

const authoredNativeContent = new WeakMap<Element, string>();
const authoredDetailsOpen = new WeakMap<Element, boolean>();
const nativeContentSelector = 'picture,audio,video,img[srcset],svg image,input,select,textarea';
const boundControlSelector = '.meo-md-image,.meo-md-html-comment,.meo-md-html-link-button,.meo-md-html-inline-link-button';

/** Capture authored identity before URLs, line metadata or controls are projected. */
export function rememberHtmlNativeContent(root: ParentNode): void {
  for (const element of root.querySelectorAll(nativeContentSelector)) {
    if (!element.parentElement?.closest(nativeContentSelector)) authoredNativeContent.set(element, element.outerHTML);
  }
  // Top-level details uses the editor's folding state. Nested disclosures are
  // native reading controls and retain their state across unrelated input.
  for (const details of root.querySelectorAll('details')) {
    if (details.parentElement) authoredDetailsOpen.set(details, details.hasAttribute('open'));
  }
}

function nativeGroups(root: ParentNode): Map<string, Element[]> {
  const groups = new Map<string, Element[]>();
  for (const element of root.querySelectorAll('*')) {
    const identity = authoredNativeContent.get(element);
    if (identity !== undefined) {
      const group = groups.get(identity);
      if (group) group.push(element); else groups.set(identity, [element]);
    }
  }
  return groups;
}

/** Preserve unchanged native state; source-bound controls receive fresh handlers. */
export function updateHtmlContentDom(current: HTMLElement, next: HTMLElement, dispose: (element: Element) => void): void {
  const keys = new WeakMap<Node, string>();
  const retained = new WeakSet<Node>();
  const oldGroups = nativeGroups(current), newGroups = nativeGroups(next);
  let key = 0;
  for (const [identity, elements] of oldGroups) {
    const replacements = newGroups.get(identity);
    if (replacements?.length !== elements.length) continue;
    elements.forEach((element, index) => {
      const value = `native:${key++}`;
      keys.set(element, value); keys.set(replacements[index], value); retained.add(element);
    });
  }
  // A changed/ambiguous resource is a new authored element. Never transfer
  // playback or control state to another identical copy inserted beside it.
  for (const root of [current, next]) {
    for (const elements of nativeGroups(root).values()) for (const element of elements) {
      if (!keys.has(element)) keys.set(element, `resource:${key++}`);
    }
    for (const element of root.querySelectorAll(boundControlSelector)) keys.set(element, `control:${key++}`);
  }
  const oldDetails = current.querySelectorAll('details'), newDetails = next.querySelectorAll('details');
  if (oldDetails.length === newDetails.length) oldDetails.forEach((details, index) => {
    if (!details.id && !newDetails[index].id) {
      keys.set(details, `disclosure:${index}`); keys.set(newDetails[index], `disclosure:${index}`);
    }
  });
  morphdom(current, next, {
    childrenOnly: true,
    getNodeKey: node => keys.get(node) ?? (node.nodeType === Node.ELEMENT_NODE && (node as Element).id ? `authored:${(node as Element).id}` : undefined),
    onBeforeElUpdated(from, to) {
      preserveHtmlStyleResources(from,to);
      const open = authoredDetailsOpen.get(to);
      if (open !== undefined) {
        if (authoredDetailsOpen.get(from) === open) (to as HTMLDetailsElement).open = (from as HTMLDetailsElement).open;
        authoredDetailsOpen.set(from, open);
      }
      if (!retained.has(from)) return true;
      // Source coordinates may move while the native content stays identical.
      const oldNodes = [from, ...from.querySelectorAll('[data-meo-html-source-line]')];
      const newNodes = [to, ...to.querySelectorAll('[data-meo-html-source-line]')];
      oldNodes.forEach((node, index) => {
        const line = newNodes[index]?.getAttribute('data-meo-html-source-line');
        if (line !== null && line !== undefined) node.setAttribute('data-meo-html-source-line', line);
      });
      for (const control of to.querySelectorAll(boundControlSelector)) dispose(control);
      return false;
    },
    onNodeDiscarded(node) { if (node.nodeType === Node.ELEMENT_NODE) dispose(node as Element); }
  });
}
