import type { MarkdownTreeTransfer } from './markdownTreeTransfer';
import type { OpeningTextBytes } from '../../../src/foundation/repeatedText';
import type { ParsedFootnotes, MarkdownPresentationContext, MarkdownCodeFence } from '../../../src/foundation/markdownDocumentContext';

export type MarkdownParseRequest = { readonly id: number; readonly base: number; readonly tabSize: number; readonly blocks: boolean; readonly latexDelimiters?: boolean } & (
  | { readonly text: string; readonly changes?: never; readonly binary?: never }
  | { readonly binary: OpeningTextBytes; readonly textLength: number; readonly changes?: never; readonly text?: never }
  | { readonly changes: unknown; readonly text?: never; readonly binary?: never }
);
type SourceContextReceipt =
  | { readonly footnotes: ParsedFootnotes; readonly code: FencePayload; readonly projectedFrom?: never }
  | { readonly projectedFrom: number; readonly footnotes?: never; readonly code?: never };
type BlockPayload = Omit<MarkdownPresentationContext, 'literals' | 'blocks'> & {
  readonly blocks: MarkdownPresentationContext['blocks'] | Uint32Array;
  readonly literals: MarkdownPresentationContext['literals'] | Uint32Array;
};
type PresentationContextReceipt =
  | { readonly value: BlockPayload; readonly projectedFrom?: never }
  | { readonly projectedFrom: number; readonly value?: never };

export type MarkdownParseResponse = { readonly id: number } & (
  | { readonly kind: 'syntax'; readonly grammar: string; readonly length: number; readonly tree: MarkdownTreeTransfer;
      readonly languageHosts: Float64Array;
      readonly tabSize: number; readonly error?: never } & SourceContextReceipt
  | { readonly kind: 'blocks'; readonly tabSize: number; readonly error?: never } & PresentationContextReceipt
  | { readonly error: string; readonly tree?: never }
);

type FencePayload = readonly MarkdownCodeFence[] | { rows: Uint32Array; languages: string[] };
const fenceStride = 10;

// Transfer the numeric geometry in one buffer. Nested fences with list,
// footnote or quote metadata keep their original structured representation.
export function encodeCodeFences(code: readonly MarkdownCodeFence[]): FencePayload {
  if (code.length < 4096) return code;
  const rows = new Uint32Array(code.length * fenceStride), languages = new Map<string, number>();
  let i = 0;
  for (const fence of code) {
    const indent = fence.indentColumns;
    if (typeof indent === 'number' || indent.footnoteNumber !== null || indent.quoteColumns
      || indent.taskIndent || indent.quoteTaskIndents || fence.end > 0xffffffff || (indent.columns >>> 0) !== indent.columns) return code;
    let language = languages.get(fence.language);
    if (language === undefined) {
      language = languages.size;
      languages.set(fence.language, language);
    }
    rows[i++] = fence.anchor;
    rows[i++] = fence.start;
    rows[i++] = fence.end;
    rows[i++] = fence.endLineFrom;
    rows[i++] = fence.contentFrom;
    rows[i++] = fence.contentTo;
    rows[i++] = fence.contentStartLine;
    rows[i++] = fence.lineCount;
    rows[i++] = indent.columns;
    rows[i++] = language;
  }
  return { rows, languages: [...languages.keys()] };
}

export function decodeCodeFences(payload: FencePayload, length: number): readonly MarkdownCodeFence[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object' || !('rows' in payload) || !(payload.rows instanceof Uint32Array)
    || payload.rows.length % fenceStride || !Array.isArray(payload.languages)) throw new Error('Invalid Markdown fence packet');
  const { rows, languages } = payload;
  const code = new Array<MarkdownCodeFence>(rows.length / fenceStride);
  let previous = 0;
  for (let i = 0; i < rows.length; i += fenceStride) {
    const anchor = rows[i]!, start = rows[i + 1]!, end = rows[i + 2]!, endLineFrom = rows[i + 3]!;
    const contentFrom = rows[i + 4]!, contentTo = rows[i + 5]!, contentStartLine = rows[i + 6]!, lineCount = rows[i + 7]!;
    const language = languages[rows[i + 9]!];
    if (start < previous || anchor < start || anchor >= contentFrom || contentTo < contentFrom
      || contentTo > end || end > length || endLineFrom < contentFrom || endLineFrom > end
      || !contentStartLine || !lineCount || contentStartLine + lineCount > length + 2
      || typeof language !== 'string') throw new Error('Invalid Markdown fence range');
    code[i / fenceStride] = { anchor, start, end, endLineFrom, contentFrom, contentTo, contentStartLine,
      lineCount, language, indentColumns: { columns: rows[i + 8]!, footnoteNumber: null } };
    previous = end;
  }
  return code;
}

const blockKinds = ['table', 'mermaid', 'math', 'html'] as const;
const blockStride = 7;

function packBlocks(blocks: MarkdownPresentationContext['blocks']) {
  if (blocks.length < 4096) return blocks;
  const rows = new Uint32Array(blocks.length * blockStride);
  let i = 0;
  for (const { block, htmlFrom } of blocks) {
    const { kind, startLine, endLine, delimiterLine, lineNumberHiddenFrom, lineNumberHiddenTo } = block;
    // Line numbers are one-based. Offset zero is valid, so bias that field.
    if (endLine > 0xffffffff || htmlFrom !== undefined && htmlFrom >= 0xffffffff) return blocks;
    rows[i++] = blockKinds.indexOf(kind);
    rows[i++] = startLine;
    rows[i++] = endLine;
    rows[i++] = delimiterLine ?? 0;
    rows[i++] = lineNumberHiddenFrom;
    rows[i++] = lineNumberHiddenTo;
    rows[i++] = htmlFrom === undefined ? 0 : htmlFrom + 1;
  }
  return rows;
}

function unpackBlocks(rows: BlockPayload['blocks'], length: number): MarkdownPresentationContext['blocks'] {
  if (Array.isArray(rows)) return rows;
  if (!(rows instanceof Uint32Array) || rows.length % blockStride) throw new Error('Invalid Markdown block packet');
  const blocks: MarkdownPresentationContext['blocks'] = new Array(rows.length / blockStride);
  for (let i = 0; i < rows.length; i += blockStride) {
    const kind = blockKinds[rows[i]!]!, startLine = rows[i + 1]!, endLine = rows[i + 2]!;
    const delimiterLine = rows[i + 3]! || null, lineNumberHiddenFrom = rows[i + 4]!, lineNumberHiddenTo = rows[i + 5]!;
    const html = rows[i + 6]!;
    if (!kind || !startLine || endLine < startLine || endLine > length + 1 || html > length + 1
      || delimiterLine !== null && (delimiterLine < startLine || delimiterLine > endLine)
      || !lineNumberHiddenFrom || lineNumberHiddenFrom > endLine + 1 || lineNumberHiddenTo > endLine) {
      throw new Error('Invalid Markdown block range');
    }
    blocks[i / blockStride] = { block: { kind, startLine, endLine, delimiterLine, lineNumberHiddenFrom, lineNumberHiddenTo },
      htmlFrom: html ? html - 1 : undefined };
  }
  return blocks;
}

function packLiterals(literals: MarkdownPresentationContext['literals']) {
  if (literals.length < 4096 || literals.some(range => range.htmlCode !== undefined || range.script !== undefined)) return literals;
  const pairs = new Uint32Array(literals.length * 2);
  for (let i = 0; i < literals.length; ++i) {
    const { from, to } = literals[i]!;
    if ((from >>> 0) !== from || (to >>> 0) !== to) return literals;
    pairs[2 * i] = from;
    pairs[2 * i + 1] = to;
  }
  return pairs;
}

/** Keep full facts in the worker for subsequent projections. Only new
 * packed arrays may be detached when sending the initial presentation. */
export function encodeBlockPayload(context: MarkdownPresentationContext): BlockPayload {
  const blocks = packBlocks(context.blocks), literals = packLiterals(context.literals);
  return blocks === context.blocks && literals === context.literals ? context : { ...context, blocks, literals };
}

export function decodeBlockPayload(value: BlockPayload, length: number): MarkdownPresentationContext {
  const blocks = unpackBlocks(value.blocks, length), pairs = value.literals;
  if (Array.isArray(pairs)) return { ...value, blocks, literals: pairs };
  if (!(pairs instanceof Uint32Array) || pairs.length % 2) throw new Error('Invalid Markdown literal packet');
  const literals: MarkdownPresentationContext['literals'] = new Array(pairs.length / 2);
  let previous = 0;
  for (let i = 0; i < pairs.length; i += 2) {
    const from = pairs[i]!, to = pairs[i + 1]!;
    if (from < previous || to < from || to > length) throw new Error('Invalid Markdown literal range');
    literals[i / 2] = { from, to };
    previous = from;
  }
  return { ...value, blocks, literals };
}
