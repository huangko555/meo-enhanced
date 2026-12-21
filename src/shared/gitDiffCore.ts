import { LcsDiff, type IDiffChange } from 'vscode-diff';
import type { DocumentDiff } from '../foundation/documentDiff';
export type { DocumentDiff, DocumentLineChange, DeletedGap } from '../foundation/documentDiff';

export type DiffComputeOptions = {
  maxComputationTimeMs?: number;
};

const DEFAULT_MAX_COMPUTATION_TIME_MS = 1000;

export function normalizeDiffLine(lineText: string): string {
  return lineText.endsWith('\r') ? lineText.slice(0, -1) : lineText;
}

export function splitDiffLines(text: string): string[] {
  return `${text ?? ''}`.split('\n').map(normalizeDiffLine);
}

function splitDocumentContentLines(text: string, logicalLines = splitDiffLines(text)): string[] {
  if (text === '') {
    return [];
  }
  if (text.endsWith('\n')) {
    return logicalLines.slice(0, -1);
  }
  return logicalLines;
}

function splitComparableDocumentLines(baseText: string, currentText: string): {
  baseLines: string[];
  currentLines: string[];
} {
  const logicalBaseLines = splitDiffLines(baseText);
  const logicalCurrentLines = splitDiffLines(currentText);
  let baseLines = splitDocumentContentLines(baseText, logicalBaseLines);
  let currentLines = splitDocumentContentLines(currentText, logicalCurrentLines);

  // CodeMirror always has one visual line. Keep that line when its content was
  // cleared, while still ignoring a terminal-newline-only difference.
  if (
    baseText !== '' &&
    (currentText === '' || logicalBaseLines.length === logicalCurrentLines.length)
  ) {
    baseLines = logicalBaseLines;
    currentLines = logicalCurrentLines;
  }

  return { baseLines, currentLines };
}

function emptyDocumentDiff(currentLineCount: number, hitTimeout = false, failed = false): DocumentDiff {
  return {
    lineChanges: [],
    deletedGaps: [],
    currentToBaselineLine: new Int32Array(currentLineCount + 1),
    hitTimeout,
    failed
  };
}

function buildDocumentDiffFromChanges(
  baseLines: string[],
  currentLines: string[],
  changes: IDiffChange[]
): DocumentDiff {
  const result = emptyDocumentDiff(currentLines.length);
  let baselineCursor = 1;
  let currentCursor = 1;

  for (const change of changes) {
    // LcsDiff reports zero-based offsets. Editor lines and mappings start at one.
    const { originalStart, originalLength, modifiedStart, modifiedLength } = change;
    const unchangedCount = originalStart + 1 - baselineCursor;
    for (let offset = 0; offset < unchangedCount; offset += 1) {
      result.currentToBaselineLine[currentCursor + offset] = baselineCursor + offset;
    }

    if (!originalLength) {
      for (let line = modifiedStart + 1; line <= modifiedStart + modifiedLength; line += 1) {
        result.lineChanges.push({ line, kind: 'added' });
      }
    } else if (!modifiedLength) {
      result.deletedGaps.push({
        boundary: modifiedStart,
        baselineFromLine: originalStart + 1,
        baselineToLine: originalStart + originalLength
      });
    } else {
      const baselineFromLine = originalStart + 1;
      const baselineToLine = originalStart + originalLength;
      for (let offset = 0; offset < modifiedLength; offset += 1) {
        const line = modifiedStart + 1 + offset;
        result.lineChanges.push({
          line,
          kind: 'modified',
          baselineFromLine,
          baselineToLine
        });
        if (offset < originalLength) {
          result.currentToBaselineLine[line] = baselineFromLine + offset;
        }
      }
    }

    baselineCursor = originalStart + originalLength + 1;
    currentCursor = modifiedStart + modifiedLength + 1;
  }

  const trailingUnchangedCount = Math.min(
    baseLines.length - baselineCursor + 1,
    currentLines.length - currentCursor + 1
  );
  for (let offset = 0; offset < trailingUnchangedCount; offset += 1) {
    result.currentToBaselineLine[currentCursor + offset] = baselineCursor + offset;
  }

  return result;
}

export function compareDocuments(
  baseText: string,
  currentText: string,
  options: DiffComputeOptions = {}
): DocumentDiff {
  const { baseLines, currentLines } = splitComparableDocumentLines(baseText, currentText);
  if (baseLines.length === 0) {
    const result = emptyDocumentDiff(currentLines.length);
    for (let line = 1; line <= currentLines.length; line += 1) {
      result.lineChanges.push({ line, kind: 'added' });
    }
    return result;
  }
  if (currentLines.length === 0) {
    const result = emptyDocumentDiff(0);
    result.deletedGaps.push({
      boundary: 0,
      baselineFromLine: 1,
      baselineToLine: baseLines.length
    });
    return result;
  }
  try {
    // Both the gutter and history panes consume whole lines. Character refinement
    // can exhaust the entire budget on a single rewritten paragraph.
    const budget = options.maxComputationTimeMs ?? DEFAULT_MAX_COMPUTATION_TIME_MS;
    const deadline = budget === 0 ? Infinity : Date.now() + budget;
    const withinBudget = () => Date.now() < deadline;
    const diff = new LcsDiff({ getElements: () => baseLines }, { getElements: () => currentLines }, withinBudget);
    const { changes, quitEarly } = diff.ComputeDiff(true);
    if (quitEarly || !withinBudget()) return emptyDocumentDiff(currentLines.length, true);
    return buildDocumentDiffFromChanges(baseLines, currentLines, changes);
  } catch {
    // A diff failure must not destabilize the editor transaction that requested it.
    return emptyDocumentDiff(currentLines.length, false, true);
  }
}
