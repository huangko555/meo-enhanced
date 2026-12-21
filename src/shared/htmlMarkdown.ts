import { createMarkdownContentParser } from './markdownContentParser';
import { installMathTransform } from '../export/mathTransform';
import { isMathFenceLanguage, mathFenceContent } from './mathFence';

// HTML blocks keep CommonMark's raw boundaries; inline HTML participates in the
// same text styles as ordinary prose. The caller sanitizes the generated HTML.
export type HtmlMathRenderer = (content: string, mode: 'inline' | 'display', raw: string) => string;

function htmlParser(latexDelimiters: boolean) {
  const md = createMarkdownContentParser();
  installMathTransform(md, {
    latexDelimiters,
    renderMath: (content, mode, raw, env) => env.renderMath(content, mode, raw)
  });
  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, index, options, env, self) => {
    const fenceToken = tokens[index]!;
    if (!isMathFenceLanguage(fenceToken.info)) return fence(tokens, index, options, env, self);
    return env.renderMath(mathFenceContent(fenceToken.content, latexDelimiters), 'display', fenceToken.content) + '\n';
  };
  return md;
}

const markdown = createMarkdownContentParser();
const mathParsers = [htmlParser(false), htmlParser(true)];

export function renderHtmlMarkdown(source: string, inline = false, latexDelimiters = false, renderMath?: HtmlMathRenderer): string {
  // Visibility probes only need text. Keep them independent of the DOM and KaTeX.
  const parser = renderMath ? mathParsers[Number(latexDelimiters)]! : markdown;
  const env = { renderMath };
  return inline ? parser.renderInline(source, env) : parser.render(source, env);
}
