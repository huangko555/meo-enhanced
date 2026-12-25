import type { EditorState, Text } from '@codemirror/state';
import { EditorView, ViewPlugin } from '@codemirror/view';
import { IterMode, type Tree } from '@lezer/common';
import { inspectHtmlStylesheets } from '../../../src/shared/htmlStylesheet';
import { isCompleteMarkdownStructure, markdownStructureIdentity } from '../editor/markdownStructure';
import { htmlStyleHasResources } from '../../../src/shared/htmlStyleResources';
import { getViewportController } from './viewportController';
import { htmlStyleHasLocalResources, resolveHtmlStylesElement, setHtmlStylesheet } from './htmlResources';

const cache = new WeakMap<Text, { tree: Tree; css: string }>();

/** Runs in the existing complete-context worker for optimized documents. */
export function collectHtmlDocumentStyles(doc: Text, tree: Tree): string {
  tree = markdownStructureIdentity(tree);
  const previous = cache.get(doc);
  if (previous?.tree === tree) return previous.css;
  const sheets: string[] = [];
  tree.iterate({ mode: IterMode.IgnoreMounts, enter(node) {
    if (node.name !== 'HTMLBlock' && node.name !== 'HTMLTag') return;
    const source = doc.sliceString(node.from, node.to);
    if (/<(?:style|link)\b/i.test(source)) sheets.push(inspectHtmlStylesheets(source).css);
    return false;
  } });
  const css = sheets.filter(Boolean).join('\n');
  cache.set(doc, { tree, css });
  return css;
}

export function adoptHtmlDocumentStyles(doc: Text, tree: Tree, css: string): void {
  cache.set(doc, { tree: markdownStructureIdentity(tree), css });
}

export function readHtmlDocumentStyles(doc: Text, tree: Tree): string | undefined {
  const known = cache.get(doc);
  return known?.tree === markdownStructureIdentity(tree) ? known.css : undefined;
}

/** One stylesheet per Live surface; offscreen/unmounted source blocks do not
 * remove document CSS. The main document remains the only editable source. */
export function createHtmlDocumentStyles(readTree: (state: EditorState) => Tree, usesWorker: (state: EditorState) => boolean) {
  return ViewPlugin.fromClass(class {
    readonly element: HTMLStyleElement;
    source: string | undefined;
    pending: AbortController | undefined;
    readonly resourceChanged = () => {
      if (!this.source || !htmlStyleHasResources(this.source)) return;
      this.pending?.abort();
      this.source = undefined;
      this.refresh();
    };
    reloadLocal(): void {
      if (this.source && htmlStyleHasLocalResources(this.source)) this.resourceChanged();
    }
    constructor(readonly view: EditorView) {
      this.element = view.dom.ownerDocument.createElement('style');
      view.dom.append(this.element);
      view.dom.ownerDocument.defaultView?.addEventListener('meo-html-styles-changed', this.resourceChanged);
      this.refresh();
    }
    update(): void { this.refresh(); }
    refresh(): void {
      const doc = this.view.state.doc;
      const tree = readTree(this.view.state);
      const known = cache.get(doc);
      const identity = markdownStructureIdentity(tree);
      const css = known?.tree === identity ? known.css : !usesWorker(this.view.state) && isCompleteMarkdownStructure(tree, doc.length)
        ? collectHtmlDocumentStyles(doc, tree) : undefined;
      if (css === undefined || css === this.source) return;
      this.source = css;
      this.pending?.abort();
      if (!htmlStyleHasResources(css)) { setHtmlStylesheet(this.element, css); return; }
      const pending = this.pending = new AbortController();
      resolveHtmlStylesElement(this.element, { authored: css, signal: pending.signal, force: true, commit: update => {
        const apply = () => { update(); this.view.requestMeasure(); };
        const viewport = getViewportController(this.view);
        if (viewport) viewport.preserveDocumentAnchorWhileMutation(apply, true);
        else apply();
      }});
    }
    destroy(): void {
      this.view.dom.ownerDocument.defaultView?.removeEventListener('meo-html-styles-changed', this.resourceChanged);
      this.pending?.abort(); this.element.remove();
    }
  });
}
