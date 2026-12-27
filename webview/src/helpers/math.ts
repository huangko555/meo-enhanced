import {
  scanLatexMath,
  scanLatexMathAt,
  type LatexMathMode,
  type LatexMathRange
} from '../../../src/shared/latexMathScanner';
import { renderMathToHtml } from '../../../src/shared/mathRenderer';
import { parseDocument } from 'htmlparser2';
import type { ChildNode } from 'domhandler';
import { hasVisibleInlineText } from './inlineSourceEditing';

export type { LatexMathMode, LatexMathRange } from '../../../src/shared/latexMathScanner';
export { findFencedDisplayMathEnd, mathDelimiterLength, scanMathInInlineContext } from '../../../src/shared/latexMathScanner';

export interface ParseLatexMathAtOptions {
  latexDelimiters?: boolean;
  excludedRanges?: ReadonlyArray<Readonly<{ from: number; to: number }>>;
  allowInline?: boolean;
  allowDisplay?: boolean;
  includeEmptyDisplay?: boolean;
}

export interface FencedDisplayMathInnerLineRange {
  innerStartLine: number;
  innerEndLine: number;
}

type SimpleRange = {
  from: number;
  to: number;
};

export function resolveFencedDisplayMathInnerLineRange(
  startLine: number,
  endLine: number
): FencedDisplayMathInnerLineRange | null {
  if (!Number.isFinite(startLine) || !Number.isFinite(endLine)) {
    return null;
  }

  const innerStartLine = Math.max(1, Math.floor(startLine) + 1);
  const innerEndLine = Math.floor(endLine) - 1;
  if (innerEndLine < innerStartLine) {
    return null;
  }

  return {
    innerStartLine,
    innerEndLine
  };
}

export function parseLatexMathAt(
  text: string,
  index: number,
  options: ParseLatexMathAtOptions = {}
): LatexMathRange | null {
  if (!text || index < 0 || index >= text.length) {
    return null;
  }
  const range = scanLatexMathAt(text, index, options);
  if (!range) {
    return null;
  }
  if (range.mode === 'inline' && options.allowInline === false) {
    return null;
  }
  if (range.mode === 'display' && options.allowDisplay === false) {
    return null;
  }
  return range;
}

export function collectLatexMathRanges(
  text: string,
  options: {
    baseOffset?: number;
    excludedRanges?: readonly SimpleRange[];
    includeEmptyDisplay?: boolean;
    latexDelimiters?: boolean;
  } = {}
): LatexMathRange[] {
  const { baseOffset = 0, excludedRanges = [] } = options;
  const ranges = scanLatexMath(text, { excludedRanges, includeEmptyDisplay: options.includeEmptyDisplay, latexDelimiters: options.latexDelimiters });
  if (baseOffset === 0) {
    return ranges;
  }
  return ranges.map((range) => ({
    ...range,
    from: range.from + baseOffset,
    to: range.to + baseOffset
  }));
}

export function renderLatexMathToHtml(content: string, mode: LatexMathMode): string | null {
  return renderMathToHtml(content, mode);
}

function hasMathInk(node: ChildNode): boolean {
  if (node.type === 'text') return hasVisibleInlineText(node.data);
  if (node.type !== 'tag') return false;
  const style = node.attribs.style ?? '';
  if (/(?:^|;)color:transparent(?:;|$)/.test(style)) return false;
  return node.name === 'svg' || node.name === 'img' || /(?:border[\w-]*|background-color):/.test(style)
    || node.children.some(hasMathInk);
}

/** KaTeX can produce only empty spans or transparent placeholders. Check
 * ambiguous results off-DOM, preserving graphic-only math such as fractions. */
export function visibleLiveMathHtml(html: string | null): string | null {
  if (!html) return null;
  if (!html.includes('transparent') && />[^<\s\p{Default_Ignorable_Code_Point}]/u.test(html)) return html;
  return parseDocument(html).children.some(hasMathInk) ? html : null;
}

export function createLatexMathElement(content: string, mode: LatexMathMode): HTMLElement | null {
  const html = visibleLiveMathHtml(renderLatexMathToHtml(content, mode));
  if (!html) {
    return null;
  }

  const wrapper = document.createElement('span');
  wrapper.className = `meo-md-math meo-md-math-${mode}`;
  wrapper.innerHTML = html;
  return wrapper;
}
