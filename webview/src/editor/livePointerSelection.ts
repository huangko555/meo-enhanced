import { StateEffect, StateField, type EditorSelection, type EditorState } from '@codemirror/state';

type LivePointerSelection = {
  active: boolean;
  preservedLine: number | null;
  awaitingSelection?: true;
  margin?: { edge: number; caret: number };
};

export function movedBeyondMarginClick(start: MouseEvent, current: MouseEvent): boolean {
  return Math.hypot(current.clientX - start.clientX, current.clientY - start.clientY) > 3;
}

export const setLivePointerSelectionActiveEffect = StateEffect.define<LivePointerSelection>();

// The document selection remains native. Only presentation waits for release,
// so a shrinking source/preview cannot move text underneath a held pointer.
export const livePointerSelectionActiveField = StateField.define<LivePointerSelection & {
  presentationSelection: EditorSelection | null;
}>({
  create: () => ({ active: false, preservedLine: null, presentationSelection: null }),
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setLivePointerSelectionActiveEffect)) {
        return { ...effect.value, presentationSelection: effect.value.active ? transaction.startState.selection : null };
      }
    }
    if (value.awaitingSelection && transaction.selection) return {
      active: value.active, preservedLine: value.preservedLine,
      presentationSelection: value.presentationSelection && transaction.docChanged
        ? value.presentationSelection.map(transaction.changes) : value.presentationSelection
    };
    if (!value.presentationSelection || !transaction.docChanged) return value;
    const { changes } = transaction;
    return { ...value, presentationSelection: value.presentationSelection.map(changes),
      margin: value.margin && { edge: changes.mapPos(value.margin.edge), caret: changes.mapPos(value.margin.caret) } };
  }
});

export function sourcePresentationSelection(state: EditorState): EditorSelection {
  return state.field(livePointerSelectionActiveField, false)?.presentationSelection ?? state.selection;
}

export function isLivePointerSelectionActive(state: EditorState): boolean {
  return state.field(livePointerSelectionActiveField, false)?.active ?? false;
}
