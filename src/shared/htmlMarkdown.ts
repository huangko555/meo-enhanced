import { createMarkdownContentParser } from './markdownContentParser';
import { installMathTransform } from '../export/mathTransform';

// HTML blocks keep CommonMark's raw boundaries; inline HTML participates in the
// same text styles as ordinary prose. The caller sanitizes the generated HTML.
const markdown = createMarkdownContentParser();
// Formulas inside authored HTML (for example a coloured <span>) are never reached
// by the editor's own math decorations, so the HTML reading path renders them.
// The generated KaTeX markup is not authored HTML, so only a marker passes the
// sanitizer; the Webview replaces it with rendered math afterwards.
installMathTransform(markdown, { placeholder: true });

export function renderHtmlMarkdown(source: string, inline = false): string {
  return inline ? markdown.renderInline(source) : markdown.render(source);
}
