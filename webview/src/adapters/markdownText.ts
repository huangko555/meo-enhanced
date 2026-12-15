import { Text } from '@codemirror/state';
import { repeatedTextRun } from '../../../src/foundation/repeatedText';

/** Large snapshots go straight into CodeMirror's 32-line leaves. Avoid
 * materializing a second array of all lines or rebalancing chunk joins. */
function split(source: string): Text {
  return source.length < 1_048_576 ? Text.of(source.split('\n')) : Text.fromLF(source);
}

/** Build the complete editable document from canonical LF text. Immutable
 * subtrees can be shared even when the repeated span starts halfway down
 * a line. Text.append joins the two boundary lines without adding an LF. */
export function markdownText(source: string): Text {
  const run = repeatedTextRun(source);
  if (!run || run.count > 128) return split(source);
  const { start, period, count } = run;
  const section = split(source.slice(start, start + period));
  if (section.lines === 1) return split(source);
  let doc = split(source.slice(0, start));
  for (let i = 0; i < count; i++) doc = doc.append(section);
  return doc.append(split(source.slice(start + count * period)));
}
