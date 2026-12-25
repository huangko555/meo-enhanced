import type {
  EditorHistoryContext,
  EditorHistoryDirection,
  EditorHistoryEffect,
  EditorHistoryEffectExecutor,
  EditorHistoryInput,
  EditorHistorySelection
} from '../application/editorHistory';

export type EditorHistoryNativeResult = {
  readonly applied: boolean;
  readonly changedRange: { readonly from: number; readonly to: number } | null;
  readonly targetPosition?: number | null;
  readonly targetSelection?: EditorHistorySelection;
};

export type EditorHistoryRestoreRequest = Extract<
  EditorHistoryEffect,
  { readonly type: 'restoreHistoryInteraction' }
>;

export type EditorHistoryRestoreAttempt = 'not-rendered' | 'restored' | 'retry' | 'pending-presentation';

export type EditorHistoryEffectCapabilities = {
  captureContext(): EditorHistoryContext;
  commitTransientEdits(): void;
  runNativeHistory(
    direction: EditorHistoryDirection
  ): EditorHistoryNativeResult | Promise<EditorHistoryNativeResult>;
  attemptBoundaryRestore(
    request: EditorHistoryRestoreRequest,
    isCurrent: () => boolean
  ): EditorHistoryRestoreAttempt;
  /** Move keyboard ownership without retiring the visible origin mid-replay. */
  beginPendingPresentation?(request: EditorHistoryRestoreRequest): (() => void) | undefined;
  /** A visible destination may precede publication of its accepted syntax. */
  isRestoredPresentationPublished?(): boolean;
  restoreEditorInteraction(request: EditorHistoryRestoreRequest, isCurrent: () => boolean): void;
  scheduleFocusRetry(run: () => void): () => void;
  reportError(operation: 'native-history' | 'restore-history-interaction', error: unknown): void;
  dispose(): void;
};

/**
 * Executes Editor History effects while keeping concrete editor, widget,
 * focus retry, and viewport mechanics behind injected capabilities.
 */
export function createEditorHistoryEffectAdapter(
  capabilities: EditorHistoryEffectCapabilities
): EditorHistoryEffectExecutor {
  const maxRestoreAttempts = 32;
  let restoreGeneration = 0;
  let cancelFocusRetry: (() => void) | null = null;
  let settleRestore: ((completion: EditorHistoryInput | null) => void) | null = null;
  let flushRestore: (() => void) | null = null;

  const cancelPendingRestore = (): void => {
    restoreGeneration += 1;
    settleRestore?.(null);
  };

  const restoreInteraction = (request: EditorHistoryRestoreRequest): Promise<EditorHistoryInput | null> => {
    cancelPendingRestore();
    const generation = restoreGeneration;
    const isCurrent = (): boolean => generation === restoreGeneration;

    return new Promise<EditorHistoryInput | null>((resolve) => {
      let attempts = 0;
      let pendingStarted = false;
      let restored = false;
      let releasePresentation: (() => void) | undefined;

      const release = (): void => {
        const end = releasePresentation;
        releasePresentation = undefined;
        try { end?.(); }
        catch (error) { capabilities.reportError('restore-history-interaction', error); }
      };

      const finish = (completion: EditorHistoryInput | null): void => {
        if (settleRestore !== finish) return;
        cancelFocusRetry?.();
        cancelFocusRetry = null;
        settleRestore = null;
        flushRestore = null;
        resolve(completion);
        release();
      };

      const attempt = (): void => {
        if (!isCurrent() || settleRestore !== finish) return;
        try {
          // Once the destination is visible only poll publication. Repeating
          // a focus or reveal here would steal the user's next interaction.
          const result = restored ? 'restored' : capabilities.attemptBoundaryRestore(request, isCurrent);
          if (!isCurrent() || settleRestore !== finish) return;
          if (result === 'not-rendered' || result === 'retry' && ++attempts >= maxRestoreAttempts) {
            capabilities.restoreEditorInteraction(request, isCurrent);
            restored = true;
          } else if (result === 'restored') {
            restored = true;
          }
          if (restored) {
            release();
            if (!isCurrent() || settleRestore !== finish) return;
            if (capabilities.isRestoredPresentationPublished?.() !== false) {
              finish({ type: 'interactionRestored', replayId: request.replayId });
              return;
            }
          }
          // Deferred presentation owns its completion and cancellation. Waiting
          // for it is not a failed focus attempt and must not certify a fallback.
          if (result === 'pending-presentation' && !pendingStarted) {
            pendingStarted = true;
            releasePresentation = capabilities.beginPendingPresentation?.(request);
            // Moving focus can synchronously start another interaction.
            if (!isCurrent() || settleRestore !== finish) {
              release();
              return;
            }
          }
          cancelFocusRetry?.();
          cancelFocusRetry = capabilities.scheduleFocusRetry(attempt);
        } catch (error) {
          capabilities.reportError('restore-history-interaction', error);
          finish({ type: 'interactionRestored', replayId: request.replayId });
        }
      };

      settleRestore = finish;
      flushRestore = attempt;
      attempt();
    });
  };

  return {
    prepareInput(input) {
      // Delayed DOM/layout work can outlive the Application's restoring phase.
      // Every newer public input invalidates that work even when the replay has
      // already reported its immediate interaction restore as complete.
      cancelPendingRestore();
      if (input.type !== 'requestReplay') return input;
      return {
        type: 'requestReplay',
        direction: input.direction,
        context: capabilities.captureContext()
      };
    },

    execute(effect) {
      switch (effect.type) {
        case 'cancelPendingRestore':
          cancelPendingRestore();
          return {};

        case 'commitTransientEdits':
          capabilities.commitTransientEdits();
          return {};

        case 'runNativeHistory':
          return {
            completionMode: 'inline',
            completion: Promise.resolve()
              .then(() => capabilities.runNativeHistory(effect.direction))
              .then<EditorHistoryInput>((result) => ({
                type: 'nativeHistoryCompleted',
                replayId: effect.replayId,
                applied: result.applied,
                changedRange: result.changedRange,
                targetPosition: result.targetPosition,
                targetSelection: result.targetSelection
              }))
              .catch((error): EditorHistoryInput => {
                capabilities.reportError('native-history', error);
                return {
                  type: 'nativeHistoryCompleted',
                  replayId: effect.replayId,
                  applied: false,
                  changedRange: null
                };
              })
          };

        case 'restoreHistoryInteraction':
          return {
            completionMode: 'deferred',
            completion: restoreInteraction(effect)
          };

        case 'disposeHistory':
          cancelPendingRestore();
          capabilities.dispose();
          return {};
      }
    },

    flushPendingRestore() {
      flushRestore?.();
    }
  };
}
