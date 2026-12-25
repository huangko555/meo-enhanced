import { Annotation, type Extension, type StateEffect, type Transaction } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

const navigationEffects = new WeakMap<StateEffect<unknown>, 'native' | (() => void)>();

/** Keep the native scroll target while identifying our geometry-only requests
 * to presentation consumers. No dependence on CodeMirror's private effect type. */
export function editorScrollIntoView(...args: Parameters<typeof EditorView.scrollIntoView>) {
  const effect = EditorView.scrollIntoView(...args);
  navigationEffects.set(effect, 'native');
  return effect;
}

/** Mount the containing block for a layout pass. The viewport controller
 * already knows which row or wrapped character to retain. Apply its geometry
 * while that block is still mounted. The next measurement in the same pass
 * can otherwise evict it using the scroll offset from the old font size. */
export function editorMountPosition(position: number, onMounted: () => void) {
  const effect = EditorView.scrollIntoView(position, { y: 'nearest' });
  navigationEffects.set(effect, onMounted);
  return effect;
}

/** Pin the measured reading line during CodeMirror's reconfiguration pass.
 * The viewport controller still owns the final semantic restoration. */
export function editorScrollSnapshot(view: EditorView) {
  const effect = view.scrollSnapshot();
  navigationEffects.set(effect, 'native');
  return effect;
}

/** A native scroll handler runs after CodeMirror has already swapped its
 * virtual window. Keep the reading window mounted until the history owner
 * can place the actual cell or text, including delayed Markdown results. */
export function historyReadingSnapshot(view: EditorView, transaction: Transaction) {
  const { changes, newSelection } = transaction, { from, to } = view.viewport;
  const head = newSelection.main.head;
  if (!transaction.scrollIntoView || head >= changes.mapPos(from, -1) && head <= changes.mapPos(to, 1)) return;
  const effect = view.scrollSnapshot().map(changes);
  if (effect) navigationEffects.set(effect, 'native');
  return effect;
}

export function isEditorScrollEffect(effect: StateEffect<unknown>): boolean {
  return navigationEffects.has(effect);
}

/** The native caret request is delegated to the editor's semantic reveal. */
export const editorManagedScroll = Annotation.define<boolean>();

/** Follow the lifetime of CodeMirror's pending scroll request, rather than a
 * microtask or frame timeout. A newer native or explicit request replaces it. */
export function createEditorScrollOwnership(): Extension {
  let delegated: boolean | (() => void) = false;
  return [
    EditorView.updateListener.of(update => {
      for (const transaction of update.transactions) {
        if (transaction.scrollIntoView) delegated = transaction.isUserEvent('undo') || transaction.isUserEvent('redo')
          || transaction.annotation(editorManagedScroll) === true;
        for (const effect of transaction.effects) {
          const owner = navigationEffects.get(effect);
          if (owner) delegated = owner === 'native' ? false : owner;
        }
      }
    }),
    EditorView.scrollHandler.of(() => {
      const handled = delegated;
      delegated = false;
      if (typeof handled === 'function') {
        handled();
        return true;
      }
      return handled;
    })
  ];
}
