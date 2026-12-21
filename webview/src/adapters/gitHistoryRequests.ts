import type { GitHistoryRequest, GitHistoryResult } from '../../../src/protocol/git';

// The Host operates on one Git cursor at a time. A new request supersedes
// the previous one synchronously, even before a late reply is delivered.
export function createGitHistoryRequests(onTimeout: (request: GitHistoryRequest) => void) {
  let pending: GitHistoryRequest | undefined;
  let timer: number | undefined;

  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  }

  return {
    get pending() { return pending; },
    start(request: GitHistoryRequest) {
      cancel();
      pending = request;
      timer = window.setTimeout(() => {
        if (pending !== request) return;
        cancel();
        onTimeout(request);
      }, 15000);
    },
    accept(result: GitHistoryResult) {
      const request = pending;
      if (!request || request.requestId !== result.requestId) return;
      if (result.kind !== 'error' && result.kind !== (
        request.action === 'list' ? 'page' : request.action === 'read' ? 'text' : 'selected'
      )) return;
      cancel();
      return request;
    },
    cancel
  };
}
