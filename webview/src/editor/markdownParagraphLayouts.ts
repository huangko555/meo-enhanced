import { DocInput } from '@codemirror/language';
import type { Text } from '@codemirror/state';
import { NodeProp, NodeType, Tree, TreeBuffer, type PartialParse } from '@lezer/common';
import type { MarkdownParser } from '@lezer/markdown';
import { cachedDocumentTextProjection } from '../application/documentTextProjection';
import { copyMarkdownLayout } from './markdownTreeLayout';

type Sample = { text: string; block?: Tree | null };
type Layouts = { source?: string; samples: Sample[] };

// Equal-length decimal substitutions preserve the character classes used by
// emphasis, code spans and ordinary links. Require every other code unit to
// match, and exclude extensions and constructs with value-dependent syntax.
function matches(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a.charCodeAt(i), y = b.charCodeAt(i);
    if (x !== y && (x < 48 || x > 57 || y < 48 || y > 57)) return false;
  }
  return true;
}

// Blank lines separate these root blocks unambiguously. Reject containers,
// unfinished fences, reference definitions and anything with cross-block
// syntax. Marked-up blocks only share layouts across decimal substitutions.
function independentBlock(text: string): boolean {
  if (text.startsWith('|')) return /^\|[\p{L}\p{N} .:|-]+(?:\n\|[\p{L}\p{N} .:|-]+)+$/u.test(text);
  if (text.startsWith('```')) return /^```[a-zA-Z_-]*\n[^`]+\n```$/.test(text);
  if (text.startsWith('$$')) return /^\$\$\n[\w \\{}_^=+*-]+\n\$\$$/.test(text);
  return /^(?:\p{L}|#{1,6} |\*\*\p{L})/u.test(text)
    && !/[\n\r\\<&@$:^|!~=]|\[\[|www\./.test(text);
}

// Restrict the cheap layout proof to unmarked Latin and CJK prose. Other
// scripts and punctuation retain the ordinary grammar and markup checks.
const plainBlock = /^(?:#{1,6} )?[A-Za-z\u3400-\u9fff][A-Za-z0-9\u3400-\u9fff ,，。、；：！？]*$/;

/** For a dense report, let the grammar parse one representative of each
 * layout. Build the same balanced Document as Lezer, with fresh Tree
 * identities for all text-dependent consumers. On any ambiguous boundary
 * discard the attempt and let the ordinary parser read the whole input. */
export function parseIndependentBlocks(parser: MarkdownParser, source: string,
  visit?: (sample: Tree, text: string, offset: number) => void): Tree | undefined {
  const samples: Sample[] = [], children: Tree[] = [], positions: number[] = [];
  const prose = new Map<number, Tree>();
  let misses = 0;
  for (let from = 0; from < source.length;) {
    // EOF also closes the final block. An optional newline belongs to the
    // document, outside the block, just as it does before a blank line.
    const separator = source.indexOf('\n\n', from);
    const end = separator >= 0 ? separator : source.length - Number(source.endsWith('\n'));
    if (end <= from || end - from > 1024) return;
    const text = source.slice(from, end);
    const slot = (text.length * 31 + text.charCodeAt(0) + text.indexOf('*') * 11) & 1023;
    const prior = samples[slot];
    let block = prior?.block && matches(text, prior.text) ? prior.block : undefined;
    // With no inline delimiters, escapes, links or trailing spaces, only
    // the ATX level and UTF-16 width determine the shape. Keep this separate
    // from markup so unrelated prose cannot evict a table or code sample.
    let key = -1;
    if (!block && !text.endsWith(' ') && plainBlock.test(text)) {
      const level = text[0] === '#' ? text.indexOf(' ') : 0;
      key = text.length * 8 + level;
      block = prose.get(key);
    }
    if (!block) {
      if (key < 0 && (++misses > 128 + children.length / 32 || !independentBlock(text))) return;
      const root = parser.parse(text), node = root.children[0];
      if (root.children.length !== 1 || root.positions[0] !== 0 || !(node instanceof Tree)
        || node.length !== text.length || node.children.length > 1
        || node.children[0] instanceof Tree && node.children[0].children.length
        || !/^(?:Paragraph|Table|ATXHeading[1-6]|FencedCode)$/.test(node.type.name)) return;
      if (key >= 0) prose.set(key, node);
      else samples[slot] = { text, block: node };
      block = node;
    }
    children.push(block);
    positions.push(from);
    from = end + 2;
  }
  if (!children.length) return;
  // All verified children are named blocks of weight one. Lezer's balance()
  // groups strictly below ceil(1.5 * weight / 8). Compute those boundaries
  // directly so each leaf is visited once, after all fallback checks pass.
  const top = parser.nodeSet.types.find(type => type.isTop)!;
  const group = new Tree(NodeType.none, [], [], 0, children[0]!.propValues);
  function build(first: number, end: number, root: boolean): Tree {
    const start = positions[first]!, last = end - 1;
    const step = Math.max(1, Math.ceil((end - first) * 1.5 / 8) - 1);
    const count = Math.ceil((end - first) / step);
    const nodes = new Array<Tree>(count), offsets = new Array<number>(count);
    for (let i = first, slot = 0; i < end; i += step, slot++) {
      const from = positions[i]!, next = Math.min(i + step, end);
      offsets[slot] = from - start;
      if (next > i + 1) nodes[slot] = build(i, next, false);
      else {
        const sample = children[i]!, child = sample.children[0];
        visit?.(sample, source.slice(from, from + sample.length), from);
        nodes[slot] = copyMarkdownLayout(sample, child instanceof Tree ? [copyMarkdownLayout(child)] : sample.children);
      }
    }
    return root ? new Tree(top, nodes, offsets, source.length)
      : copyMarkdownLayout(group, nodes, offsets, positions[last]! + children[last]!.length - start);
  }
  return build(0, children.length, true);
}

/** Only a complete root block followed by a blank line can borrow a packed
 * inline layout. The parser still decides when we are at a block boundary.
 * Never look ahead in a partial input or across a fragment boundary. */
export function withParagraphLayouts(parser: MarkdownParser): MarkdownParser {
  const layouts = new WeakMap<PartialParse, Layouts>();
  return parser.configure({
    wrap(inner, input, fragments, ranges) {
      if (ranges.length === 1 && !ranges[0]!.from && ranges[0]!.to === input.length) {
        const source = !fragments.length && input instanceof DocInput
          ? cachedDocumentTextProjection(input.doc) : undefined;
        layouts.set(inner, { source, samples: [] });
      }
      return inner;
    },
    parseBlock: [{
      name: 'ParagraphLayouts', after: 'SetextHeading',
      parse(context, line) {
        if (context.depth !== 1 || line.pos || line.text.length > 512) return false;
        const layoutsForInput = layouts.get(context);
        if (!layoutsForInput) return false;
        const { source, samples } = layoutsForInput;
        const start = context.lineStart;
        let text = line.text;
        const table = text[0] === '|';
        if (table) {
          if (!source || context.stoppedAt !== null) return false;
          // Bound the search even when the document has no blank lines.
          const chunk = source.slice(start, start + 1026);
          const end = chunk.indexOf('\n\n');
          if (end <= text.length) return false;
          text = chunk.slice(0, end);
        } else if (text.length < 16 || text[0] === '[' || !/[*`\[]/.test(text)
          || (source ? source[start + text.length + 1] !== '\n' : context.peekLine() !== '')) return false;
        const slot = (text.length * 31 + text.charCodeAt(0) + text.indexOf('*') * 11) & 1023;
        const prior = samples[slot];
        if (!prior || !matches(text, prior.text)) {
          if (table ? /^\|[\p{L}\p{N} .:|-]+(?:\n\|[\p{L}\p{N} .:|-]+)+$/u.test(text)
            : !/[\n\r\\<&@$:^|!~=]|\[\[|www\./.test(text)) samples[slot] = { text };
          return false;
        }
        if (prior.block === null) return false;
        if (!prior.block) {
          const root = parser.parse(text), block = root.children[0];
          if (root.children.length !== 1 || root.positions[0] !== 0 || !(block instanceof Tree)
            || block.type.name !== (table ? 'Table' : 'Paragraph') || block.length !== text.length
            || block.children.length !== 1 || !(block.children[0] instanceof TreeBuffer)) {
            prior.block = null;
            return false;
          }
          prior.block = block;
        }
        // A distinct Tree keeps text-dependent caches independent of the sample.
        context.addElement(context.elt(copyMarkdownLayout(prior.block), start));
        do { context.nextLine(); } while (context.lineStart < start + text.length);
        return true;
      }
    }]
  });
}

/** Lezer normally rebuilds the balancing groups of every top-level block.
 * For one isolated, unindented prose line, parse that entire line with the
 * same grammar and replace just its path. Blank separators and a leading
 * letter on both revisions keep the paragraph independent of its neighbors.
 * Global facts (notes, math, etc.) still require their normal separate proof. */
export function reparseIsolatedParagraph(parser: MarkdownParser, tree: Tree, before: Text, after: Text,
  change: { fromA: number; toA: number; fromB: number; toB: number }): Tree | undefined {
  if (tree.length !== before.length || tree.type.name !== 'Document' || change.fromA !== change.fromB
    || before.lines !== after.lines) return;
  const line = before.lineAt(change.fromA), next = after.lineAt(change.fromB);
  if (line.length > 8192 || next.length > 8192 || line.from !== next.from
    || change.toA > line.to || change.toB > next.to
    || line.number > 1 && before.line(line.number - 1).length
    || line.number < before.lines && before.line(line.number + 1).length
    || !/^\p{L}/u.test(line.text) || !/^\p{L}/u.test(next.text)) return;
  const delta = next.length - line.length;
  function replace(parent: Tree, offset: number): Tree | undefined {
    let index = parent.positions.length - 1;
    while (index >= 0 && offset + parent.positions[index]! > line.from) index--;
    if (index < 0) return;
    const child = parent.children[index], start = offset + parent.positions[index]!;
    if (!(child instanceof Tree) || start + child.length < line.to) return;
    let replacement: Tree | undefined;
    if (child.type.isAnonymous) replacement = replace(child, start);
    else if (child.type.name === 'Paragraph' && start === line.from && child.length === line.length) {
      const parsed = parser.parse(next.text), block = parsed.children[0];
      if (parsed.children.length === 1 && parsed.positions[0] === 0 && block instanceof Tree
        && block.type === child.type && block.length === next.length
        && block.prop(NodeProp.contextHash) === child.prop(NodeProp.contextHash)) replacement = block;
    }
    if (!replacement) return;
    const children = parent.children.slice();
    children[index] = replacement;
    const positions = parent.positions.map((position, i) => i > index ? position + delta : position);
    return new Tree(parent.type, children, positions, parent.length + delta, parent.propValues);
  }
  return replace(tree, 0);
}
