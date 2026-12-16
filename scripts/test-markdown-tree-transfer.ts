import assert from 'node:assert/strict';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { ChangeSet, Text } from '@codemirror/state';
import { DocInput } from '@codemirror/language';
import { NodeProp, NodeType, Tree, TreeBuffer, TreeFragment } from '@lezer/common';
import { inlineMarkdownExtensions } from '../webview/src/helpers/inlineMarkdownParser';
import { createMarkdownTreeEncoder, createMarkdownTreeReceiver, reuseMarkdownTreeGroups } from '../webview/src/editor/markdownTreeTransfer';
import { decodeBlockPayload, decodeCodeFences, encodeBlockPayload, encodeCodeFences } from '../webview/src/editor/markdownParseProtocol';
import type { MarkdownCodeFence, MarkdownPresentationContext } from '../src/foundation/markdownDocumentContext';

{
  const code: MarkdownCodeFence[] = Array.from({ length: 4096 }, (_, i) => {
    const start = i * 80;
    return { anchor: start + i % 3, start, end: start + 72, endLineFrom: start + 69,
      contentFrom: start + 20, contentTo: start + 68, contentStartLine: 2 + 5 * i, lineCount: 2,
      language: ['', 'typescript', 'C++', '语言'][i % 4]!, indentColumns: { columns: i % 3, footnoteNumber: null } };
  });
  const length = code.length * 80;
  const payload = encodeCodeFences(code);
  assert.ok('rows' in payload);
  const copy = structuredClone(payload, { transfer: [payload.rows.buffer] });
  assert.equal(payload.rows.byteLength, 0);
  assert.deepEqual(decodeCodeFences(copy, length), code);
  assert.deepEqual(copy.languages, ['', 'typescript', 'C++', '语言']);
  assert.throws(() => decodeCodeFences({ ...copy, rows: copy.rows.subarray(1) }, length), /Invalid Markdown fence/);
  for (const [field, invalid] of [[0, 30], [2, length + 1], [4, 69], [6, 0], [7, 0], [9, 4]] as const) {
    const rows = copy.rows.slice();
    rows[field] = invalid;
    assert.throws(() => decodeCodeFences({ ...copy, rows }, length), /Invalid Markdown fence/);
  }
  const short = code.slice(0, 2);
  assert.equal(encodeCodeFences(short), short);
  for (const indentColumns of [2, { columns: 1, footnoteNumber: 3 },
    { columns: 2, footnoteNumber: null, quoteColumns: [1] },
    { columns: 4, footnoteNumber: null, taskIndent: { checkboxes: 1, sourceColumns: 3 } }]) {
    const nested = code.slice();
    nested[50] = { ...nested[50]!, indentColumns };
    assert.equal(encodeCodeFences(nested), nested);
    assert.deepEqual(decodeCodeFences(structuredClone(nested), length), nested);
  }
}

{
  const length = 50_000;
  const source: MarkdownPresentationContext = { blocks: [], math: [], details: [],
    literals: Array.from({ length: 10_000 }, (_, i) => ({ from: i * 5, to: i * 5 + 4 })) };
  const payload = encodeBlockPayload(source);
  assert.ok(payload.literals instanceof Uint32Array);
  const copy = structuredClone(payload, { transfer: [payload.literals.buffer] });
  assert.equal(payload.literals.byteLength, 0);
  assert.deepEqual(decodeBlockPayload(copy, length), source);
  for (const row of [[1], [8, 7], [2, length + 1], [10, 12, 5, 6]]) {
    assert.throws(() => decodeBlockPayload({ ...copy, literals: Uint32Array.from(row) }, length), /Invalid Markdown literal/);
  }
  for (const special of [{ script: true }, { htmlCode: { from: 1, to: 3 } }]) {
    source.literals[0] = { from: 0, to: 4, ...special };
    assert.equal(encodeBlockPayload(source), source);
    assert.deepEqual(decodeBlockPayload(structuredClone(source), length), source);
  }
}

{
  const source: MarkdownPresentationContext = { literals: [], math: [], details: [],
    blocks: Array.from({ length: 5000 }, (_, i) => {
      const startLine = i * 5 + 1, kind = (['table', 'mermaid', 'math', 'html'] as const)[i % 4]!;
      return { block: { kind, startLine, endLine: startLine + 3,
        delimiterLine: kind === 'table' ? startLine + 1 : null,
        lineNumberHiddenFrom: kind === 'table' ? 1 : startLine + 1,
        lineNumberHiddenTo: kind === 'table' ? 0 : startLine + 2 },
        htmlFrom: kind === 'html' ? i * 10 : undefined };
    }) };
  const packet = encodeBlockPayload(source);
  assert.ok(packet.blocks instanceof Uint32Array);
  const copy = structuredClone(packet, { transfer: [packet.blocks.buffer] });
  assert.deepEqual(decodeBlockPayload(copy, 50_000), source);
  for (const fields of [[1], [4, 1, 2, 0, 1, 0, 0], [1, 4, 2, 0, 1, 0, 0], [3, 1, 2, 0, 1, 0, 50002]]) {
    assert.throws(() => decodeBlockPayload({ ...copy, blocks: Uint32Array.from(fields) }, 50_000), /Invalid Markdown block/);
  }
}

const parser = markdownLanguage.parser.configure([...inlineMarkdownExtensions, { remove: ['Emoji'] }]);
{
  const prose = Array.from({ length: 3000 }, (_, i) => '记录' + String.fromCharCode(0x4e00 + i) + '结束。').join('\n\n');
  const actual = parser.parse(prose);
  const packet = createMarkdownTreeEncoder().encode(actual).value;
  assert.ok(packet.count < 1000, 'unrelated plain paragraphs should not each require a syntax record');
  const received = createMarkdownTreeReceiver(parser.nodeSet).receive(packet);
  assert.deepEqual(received, actual);
  assert.notEqual(received.topNode.firstChild!.tree, received.topNode.lastChild!.tree);
}
const encoder = createMarkdownTreeEncoder(), receiver = createMarkdownTreeReceiver(parser.nodeSet);
let doc = Text.of(('# Heading\n\nParagraph **bold** and [a link](https://example.test).\n\n'
  + '> - quoted item[^note]\n\n| A | B |\n| --- | --- |\n| one | two |\n\n'
  + '```javascript\nconst value = 1;\n```\n\n').repeat(1_000).split('\n'));
let tree = parser.parse(new DocInput(doc)), fragments = TreeFragment.addTree(tree);
const initial = encoder.encode(tree), copy = structuredClone(initial.value, { transfer: initial.transfers });
assert.ok(initial.transfers.length <= 2, 'initial syntax must use bounded binary transfers rather than one handle per packed node');
const receivedInitial = receiver.receive(copy);
assert.equal(receivedInitial.toString(), tree.toString());
const cooperative = createMarkdownTreeReceiver(parser.nodeSet);
const cooperativeEncoder = createMarkdownTreeEncoder();
let opportunities = 0;
const cooperativelyReceived = await cooperative.receiveAsync(cooperativeEncoder.encode(tree).value, async () => {
  opportunities++;
  await new Promise<void>(resolve => setTimeout(resolve, 0));
});
assert.equal(cooperativelyReceived.toString(), tree.toString(), 'cooperative reception preserves every node and position');
assert.ok(opportunities > 1, 'a large response must give input/paint multiple task opportunities before publication');
assert.equal(cooperative.retainedNodes, receiver.retainedNodes);
const tinyPacket = cooperativeEncoder.encode(parser.parse('tiny'));
opportunities = 0;
await cooperative.receiveAsync(tinyPacket.value, async () => { opportunities++; });
assert.ok(opportunities > 1, 'retiring a large previous revision must also yield');
assert.ok(cooperative.retainedNodes < 10);
const cancelled = createMarkdownTreeReceiver(parser.nodeSet);
await assert.rejects(cancelled.receiveAsync(copy, async () => { cancelled.clear(); }), /cancelled/);
assert.equal(cancelled.retainedNodes, 0, 'disposal during reception must not recreate retired graph entries');
const afterCancel = createMarkdownTreeEncoder().encode(parser.parse('after cancellation'));
assert.equal((await cancelled.receiveAsync(afterCancel.value, async () => {})).toString(), parser.parse('after cancellation').toString());
cooperative.clear(); cancelled.clear();
copy.buffers.fill(0);
assert.equal(receivedInitial.toString(), tree.toString(), 'retained branches own their bytes independently of the aggregate wire buffer');
const count = encoder.retainedNodes;
assert.equal(count, receiver.retainedNodes);
assert.equal(encoder.encode(tree).value.count, 0, 'identical revisions send no syntax objects');
// The parser rebalances its anonymous groups even when just one paragraph
// changed. The receiver must not need a document-sized structural patch.
for (const [size, paragraph] of [
  [128, 'A small paragraph for editing.'],
  [9_000, 'A small paragraph for editing.'],
  [9_000, 'An **emphasis** with `inline code` and [a link](url).']
] as const) {
  const encode = createMarkdownTreeEncoder(), decode = createMarkdownTreeReceiver(parser.nodeSet);
  let source = Text.of((paragraph + '\n\n').repeat(size).split('\n'));
  let previous = parser.parse(new DocInput(source));
  decode.receive(encode.encode(previous).value);
  for (const row of [1, size - 1, 2 * size - 1]) {
    const from = source.line(row).from + 3;
    const edit = ChangeSet.of({ from, insert: '字' }, source.length);
    const parts = TreeFragment.applyChanges(TreeFragment.addTree(previous), [{ fromA: from, toA: from, fromB: from, toB: from + 1 }]);
    source = edit.apply(source);
    const parsed = parser.parse(new DocInput(source), parts);
    const current = reuseMarkdownTreeGroups(parsed, previous);
    const patch = encode.encode(current);
    assert.ok(patch.value.count < 32, `one paragraph should only replace its balancing path, got ${patch.value.count} nodes for ${size} paragraphs`);
    const received = decode.receive(structuredClone(patch.value, { transfer: patch.transfers }));
    const offsets = (root: Tree) => {
      const result: number[] = [];
      root.iterate({ enter(node) { result.push(node.type.id, node.from, node.to); } });
      return result;
    };
    assert.deepEqual(offsets(received), offsets(parsed), 'all mapped node offsets match the actual parser result');
    assert.equal(encode.retainedNodes, decode.retainedNodes);
    previous = current;
  }
}
{
  const child = parser.parse('child');
  const group = (at: number, hash: number, ahead: number) => new Tree(NodeType.none, [child], [at], child.length + 1,
    [[NodeProp.contextHash, hash], [NodeProp.lookAhead, ahead]]);
  const original = group(0, 3, 5);
  assert.equal(reuseMarkdownTreeGroups(group(0, 3, 5), original), original);
  for (const distinct of [group(1, 3, 5), group(0, 4, 5), group(0, 3, 6)]) {
    assert.equal(reuseMarkdownTreeGroups(distinct, original), distinct, 'changed child placement or parser metadata forbids reuse');
  }
}
// Receiving every revision includes stale presentations; graph ownership stays
// synchronized even when a caller only presents the last one.
let maxPatch = 0;
for (let index = 0; index < 40; index++) {
  const changes = ChangeSet.of({ from: 20, insert: index % 3 ? 'x' : '\n' }, doc.length);
  const ranges: Array<{ fromA: number; toA: number; fromB: number; toB: number }> = [];
  changes.iterChangedRanges((fromA, toA, fromB, toB) => ranges.push({ fromA, toA, fromB, toB }));
  fragments = TreeFragment.applyChanges(fragments, ranges);
  doc = changes.apply(doc); tree = reuseMarkdownTreeGroups(parser.parse(new DocInput(doc), fragments), tree);
  fragments = TreeFragment.addTree(tree, fragments);
  const patch = encoder.encode(tree); maxPatch = Math.max(maxPatch, patch.value.count);
  const received = receiver.receive(structuredClone(patch.value, { transfer: patch.transfers }));
  assert.equal(received.toString(), tree.toString(), `incremental transfer ${index} preserves every node and offset`);
  assert.equal(encoder.retainedNodes, receiver.retainedNodes);
  assert.ok(receiver.retainedNodes < count * 1.2, 'obsolete revisions must retire instead of accumulating');
}
assert.ok(maxPatch < count / 4, `local edits must retain shared branches: ${maxPatch} / ${count}`);

const first = parser.parse('one **bold**'), second = parser.parse('two *emphasis*');
for (const root of [first, second, first]) {
  const patch = encoder.encode(root);
  assert.equal(receiver.receive(structuredClone(patch.value, { transfer: patch.transfers })).toString(), root.toString(),
    'an externally retained old tree can return after its wire nodes were retired');
}
assert.ok(receiver.retainedNodes < 20, 'changing to a tiny document retires the prior large graph');
const marked = new Tree(first.type, first.children, first.positions, first.length,
  [[NodeProp.contextHash, 123], [NodeProp.lookAhead, 5]]);
const markedPatch = encoder.encode(marked);
const markedCopy = receiver.receive(structuredClone(markedPatch.value, { transfer: markedPatch.transfers }));
assert.equal(markedCopy.prop(NodeProp.contextHash), 123);
assert.equal(markedCopy.prop(NodeProp.lookAhead), 5);
{
  const group = (position: number, hash: number, ahead: number) => new Tree(NodeType.none,
    [new Tree(first.type, [], [], 1)], [position], position + 1,
    [[NodeProp.contextHash, hash], [NodeProp.lookAhead, ahead]]);
  const groups = [group(0, 1, 3), group(2, 1, 3), group(4, 2, 3), group(1, 2, 4), group(1, 2, 4)];
  const root = new Tree(first.type, groups, [0, 1, 4, 9, 11], 13);
  const packet = createMarkdownTreeEncoder().encode(root).value;
  const result = createMarkdownTreeReceiver(parser.nodeSet).receive(packet);
  assert.deepEqual(result, root, 'group placement and both parser properties survive transfer');
  assert.notEqual(result.children[3], result.children[4], 'same parser properties do not merge independent groups');
}
const sparseRoot = 2 ** 40;
const sparse = createMarkdownTreeEncoder().encode(new Tree(first.type, [], [], 4,
  [[NodeProp.contextHash, -123], [NodeProp.lookAhead, 5]])).value;
sparse.records[0] = sparseRoot;
const sparseReceiver = createMarkdownTreeReceiver(parser.nodeSet);
const sparseTree = sparseReceiver.receive({ ...sparse, root: sparseRoot });
assert.equal(sparseTree.length, 4);
assert.equal(sparseTree.prop(NodeProp.contextHash), -123, 'binary metadata preserves signed context hashes and safe IDs above 32 bits');
sparseReceiver.clear();

// Retire the middle of a consecutive run, keep both of its neighbours,
// then reuse the hole while an unrelated high ID is still live.
{
  const receiver = createMarkdownTreeReceiver(parser.nodeSet);
  const record = (id: number, ...children: number[]) => [
    id, 1, first.type.id, children.length, NaN, NaN, ...children.flatMap(child => [child, 0])
  ];
  const packet = (root: number, ...rows: number[][]) => ({
    root, count: rows.length, records: new Float64Array(rows.flat()), buffers: new Uint16Array()
  });
  const original = receiver.receive(packet(43, record(40), record(41), record(42), record(43, 40, 41, 42)));
  const kept = receiver.receive(packet(sparseRoot, record(sparseRoot, 40, 42)));
  assert.equal(receiver.retainedNodes, 3);
  assert.equal(kept.children[0], original.children[0]);
  assert.equal(kept.children[1], original.children[2]);
  const next = receiver.receive(packet(44, record(41), record(44, sparseRoot, 41)));
  assert.equal(next.children[0], kept);
  assert.notEqual(next.children[1], original.children[1]);
  assert.equal(receiver.retainedNodes, 5);
  assert.equal(receiver.receive(packet(41)), next.children[1]);
  assert.equal(receiver.retainedNodes, 1);
  assert.throws(() => receiver.receive(packet(41, record(41))), /Duplicate Markdown syntax node/);
  assert.equal(receiver.retainedNodes, 0);
  receiver.receive(packet(sparseRoot, record(1), record(sparseRoot, 1)));
  assert.throws(() => receiver.receive(packet(sparseRoot, record(sparseRoot))), /Duplicate Markdown syntax node/);
  assert.equal(receiver.retainedNodes, 0);
}

// Packed inline children stay in source order alongside shared named blocks.
// The parent owns their bytes, without separate graph IDs for every buffer.
{
  const leaf = new Tree(first.type, [], [], 2);
  const inline = new TreeBuffer(new Uint16Array([first.type.id, 0, 1, 4]), 1, parser.nodeSet);
  const mixed = new Tree(first.type, [inline, leaf, inline, leaf], [0, 2, 5, 7], 9);
  const owner = createMarkdownTreeEncoder(), consumer = createMarkdownTreeReceiver(parser.nodeSet);
  const packet = owner.encode(mixed).value;
  assert.equal(packet.count, 2);
  const copy = consumer.receive(packet);
  assert.deepEqual(copy.positions, mixed.positions);
  assert.equal(copy.children[1], copy.children[3]);
  assert.equal(copy.toString(), mixed.toString());
  assert.equal(consumer.receive(owner.encode(leaf).value), copy.children[1]);
  assert.equal(consumer.retainedNodes, 1);
  assert.equal(owner.retainedNodes, 1);
  for (const [field, bad] of [[14, -1], [14, 12], [15, 3], [15, 16]] as const) {
    const records = packet.records.slice();
    records[field] = bad;
    assert.throws(() => createMarkdownTreeReceiver(parser.nodeSet).receive({ ...packet, records }), /Markdown syntax/);
  }
}

// Heading markers and math leaves frequently have identical geometry but
// belong to different text. Neither tree identity may be shared.
{
  const make = (at = 1, length = 2, hash = 10, ahead = 1) => new Tree(first.type, [
    new Tree(first.type, [], [], length, [[NodeProp.contextHash, hash], [NodeProp.lookAhead, ahead]])
  ], [at], 6);
  const children = [make(), make(), make(2), make(2, 3), make(2, 3, 11), make(2, 3, 11, 2)];
  const root = new Tree(first.type, children, children.map((_, i) => i * 6), children.length * 6);
  const owner = createMarkdownTreeEncoder(), consumer = createMarkdownTreeReceiver(parser.nodeSet);
  const packet = owner.encode(root).value;
  assert.equal(packet.count, 1 + (children.length - 1) * 2);
  const copy = consumer.receive(packet);
  assert.deepEqual(copy, root);
  const [a, b] = copy.children as readonly Tree[];
  assert.notEqual(a, b);
  assert.notEqual(a!.children[0], b!.children[0]);
  for (const next of [children[1]!, root, children[0]!]) {
    assert.deepEqual(consumer.receive(owner.encode(next).value), next);
    assert.equal(owner.retainedNodes, consumer.retainedNodes);
  }
}

// Different prose can have byte-identical syntax. Only share the layout,
// never the Tree identity used for text-dependent caches.
{
  const leaf = (end = 2, at = 0, hash = -5, ahead = 1) => new Tree(first.type, [
    new TreeBuffer(new Uint16Array([first.type.id, 0, end, 4]), 3, parser.nodeSet)
  ], [at], 4, [[NodeProp.contextHash, hash], [NodeProp.lookAhead, ahead]]);
  const leaves = [leaf(), leaf(), leaf(1), leaf(1, 1), leaf(1, 1, 7), leaf(1, 1, 7, 2)];
  const root = new Tree(first.type, leaves, leaves.map((_, i) => i * 4), leaves.length * 4);
  const owner = createMarkdownTreeEncoder(), consumer = createMarkdownTreeReceiver(parser.nodeSet);
  const packet = owner.encode(root).value;
  assert.equal(packet.count, leaves.length, 'one layout is duplicated, all near matches remain distinct');
  const result = consumer.receive(packet);
  assert.notEqual(result.children[0], result.children[1]);
  assert.equal((result.children[0] as Tree).children[0], (result.children[1] as Tree).children[0]);
  assert.deepEqual(result, root);
  const invalid = packet.records.slice();
  invalid[invalid.length - 2 * (leaves.length - 1)] = -999;
  assert.throws(() => createMarkdownTreeReceiver(parser.nodeSet).receive({ ...packet, records: invalid }), /syntax layout/);
  for (const next of [leaves[1]!, root, leaves[0]!]) {
    assert.deepEqual(consumer.receive(owner.encode(next).value), next);
    assert.equal(owner.retainedNodes, consumer.retainedNodes);
  }
  assert.equal(consumer.retainedNodes, 1);
}

// Balancing groups may borrow positions and layouts, but never a paragraph's
// identity. The first group introduces the leaf. The second seeds a template.
{
  const paragraph = () => parser.parse('Words **bold**').children[0] as Tree;
  const group = (offset = 16, hash = 1) => new Tree(NodeType.none,
    [paragraph(), paragraph()], [0, offset], 34, [[NodeProp.contextHash, hash]]);
  const groups = [group(), group(), group(), group(17), group(17, 2)];
  const root = new Tree(first.type, groups, groups.map((_, i) => i * 36), 180);
  const owner = createMarkdownTreeEncoder(), consumer = createMarkdownTreeReceiver(parser.nodeSet);
  const packet = owner.encode(root).value;
  assert.equal(packet.count, 6, 'only identical anonymous groups of copied leaf layouts can share a record');
  const copy = await consumer.receiveAsync(packet, async () => {});
  assert.deepEqual(copy, root);
  assert.equal(new Set(copy.children).size, groups.length);
  assert.equal(new Set((copy.children as readonly Tree[]).flatMap(child => child.children)).size, groups.length * 2);
  // A group containing a positive reference cannot be expanded as a template.
  const invalid = packet.records.slice();
  invalid[invalid.length - groups.length * 2 + 4] = -invalid[invalid.length - groups.length * 2]!;
  const broken = createMarkdownTreeReceiver(parser.nodeSet);
  assert.throws(() => broken.receive({ ...packet, records: invalid }), /syntax layout/);
  assert.equal(broken.retainedNodes, 0);
  // Remove the original paragraph and its group while keeping a group
  // whose two children were copied from it. That group owns its copies.
  const surviving = groups[1]!;
  const standalone = owner.encode(surviving).value;
  assert.equal(standalone.count, 0);
  assert.equal(consumer.receive(standalone), copy.children[1]);
  assert.equal(owner.retainedNodes, 1, 'copied layouts must not pin retired source nodes');
  assert.equal(consumer.retainedNodes, 1);
  assert.deepEqual(consumer.receive(owner.encode(root).value), root,
    'reintroducing the original layout after retirement rebuilds its wire record');
  assert.equal(owner.retainedNodes, consumer.retainedNodes);
  for (const next of [groups[2]!, root, first]) {
    assert.deepEqual(consumer.receive(owner.encode(next).value), next);
    assert.equal(owner.retainedNodes, consumer.retainedNodes);
  }
}

const cleanPacket = () => createMarkdownTreeEncoder().encode(parser.parse('one **bold** and *emphasis*')).value;
for (const corrupt of [
  (value: ReturnType<typeof cleanPacket>) => ({ ...value, count: value.count + 1 }),
  (value: ReturnType<typeof cleanPacket>) => ({ ...value, records: value.records.slice(0, -1) }),
  (value: ReturnType<typeof cleanPacket>) => ({ ...value, buffers: value.buffers.slice(0, -1) }),
  (value: ReturnType<typeof cleanPacket>) => ({ ...value, buffers: new Uint16Array(value.buffers.length + 4) }),
  (value: ReturnType<typeof cleanPacket>) => { value.records[0] = NaN; return value; },
  (value: ReturnType<typeof cleanPacket>) => { value.records[2] = parser.nodeSet.types.length + 1; return value; }
]) {
  const invalid = createMarkdownTreeReceiver(parser.nodeSet);
  assert.throws(() => invalid.receive(corrupt(cleanPacket())), /Markdown syntax/);
  assert.equal(invalid.retainedNodes, 0, 'malformed binary packets retire every partially received branch');
  await assert.rejects(invalid.receiveAsync(corrupt(cleanPacket()), async () => {}), /Markdown syntax/);
  assert.equal(invalid.retainedNodes, 0, 'cooperative reception retains the same malformed-packet validation');
}
const invalidProps = { ...sparse, root: sparseRoot, records: sparse.records.slice() };
invalidProps.records[4] = Infinity;
assert.throws(() => createMarkdownTreeReceiver(parser.nodeSet).receive(invalidProps), /Invalid Markdown syntax properties/);
assert.throws(() => receiver.receive({ root: 999_999, count: 0, records: new Float64Array(), buffers: new Uint16Array() }), /Unknown Markdown syntax root/);
assert.equal(receiver.retainedNodes, 0, 'a corrupt response retires the graph before the worker is reset');
encoder.clear(); receiver.clear();
assert.equal(encoder.retainedNodes, 0);
console.log(`Markdown tree transfer: ${count} initial nodes in two buffers, at most ${maxPatch} per edit; exact structure, byte ownership, malformed packets and revision retirement passed`);
