/**
 * Markdown cells and `text/markdown` outputs, with TeX math.
 *
 * Math is taken out before the Markdown parser sees it (so `_` and `*`
 * inside `$…$` are not emphasis), replaced by `@@n@@` placeholders, and put
 * back as MathML from KaTeX afterwards — the same order JupyterLab uses. The
 * result is sanitized by the caller-provided function (DOMPurify in the
 * browser).
 */

import katex from "katex";
import { Marked } from "marked";

import type { MimeBundle } from "@molcrafts/playground-runtime";

export interface MathChunk {
  readonly tex: string;
  readonly display: boolean;
}

// Order matters: code first (kept verbatim), then escaped dollars, then math.
const TOKENS =
  /(```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`+[^`]*`+)|(\\\$)|\$\$([\s\S]+?)\$\$|\$((?:\\.|[^$\\])+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(\\begin\{([a-zA-Z*]+)\}[\s\S]+?\\end\{\8\})/g;

export function extractMath(source: string): { text: string; math: MathChunk[] } {
  const math: MathChunk[] = [];
  const text = source.replace(TOKENS, (whole, code, escaped, block, inline, bracket, paren, env) => {
    if (code !== undefined || escaped !== undefined) return whole;
    let chunk: MathChunk;
    if (block !== undefined) chunk = { tex: block, display: true };
    else if (inline !== undefined) chunk = { tex: inline, display: false };
    else if (bracket !== undefined) chunk = { tex: bracket, display: true };
    else if (paren !== undefined) chunk = { tex: paren, display: false };
    else chunk = { tex: env as string, display: true };
    math.push(chunk);
    return `@@${math.length - 1}@@`;
  });
  return { text, math };
}

function renderTex(chunk: MathChunk): string {
  return katex.renderToString(chunk.tex, {
    displayMode: chunk.display,
    throwOnError: false,
    // MathML only: browsers typeset it natively, so no KaTeX stylesheet is
    // needed, which keeps the notebook free of global CSS (and usable in a
    // shadow root).
    output: "mathml",
    trust: false,
  });
}

/** `@@n@@` placeholders from {@link extractMath} → KaTeX HTML. */
function restoreMath(html: string, math: readonly MathChunk[]): string {
  return html.replace(/@@(\d+)@@/g, (whole, index: string) => {
    const chunk = math[Number(index)];
    return chunk ? renderTex(chunk) : whole;
  });
}

const marked = new Marked({ gfm: true, breaks: false, async: false });

export interface MarkdownOptions {
  readonly sanitize: (html: string) => string;
  readonly attachments?: Readonly<Record<string, MimeBundle>>;
}

export function renderMarkdown(source: string, options: MarkdownOptions): string {
  const { text, math } = extractMath(source);
  const withMath = restoreMath(marked.parse(text) as string, math);
  const withAttachments = options.attachments ? resolveAttachments(withMath, options.attachments) : withMath;
  return options.sanitize(withAttachments);
}

/** HTML with TeX in it (the `HTMLMath` widget): math typeset, then sanitized. */
export function renderHtmlMath(source: string, sanitize: (html: string) => string): string {
  const { text, math } = extractMath(source);
  return sanitize(restoreMath(text, math));
}

/** `text/latex` outputs: a single TeX expression, displayed. */
export function renderLatex(source: string): string {
  const trimmed = source.trim().replace(/^\$\$?|\$\$?$/g, "");
  return renderTex({ tex: trimmed, display: true });
}

/** `attachment:name` sources → data URLs from the cell's attachments. */
export function resolveAttachments(html: string, attachments: Readonly<Record<string, MimeBundle>>): string {
  return html.replace(/(src|href)="attachment:([^"]+)"/g, (whole, attribute: string, name: string) => {
    const bundle = attachments[decodeURIComponent(name)];
    if (!bundle) return whole;
    const mime = Object.keys(bundle).find((key) => key.startsWith("image/"));
    const data = mime ? bundle[mime] : undefined;
    if (!mime || typeof data !== "string") return whole;
    const url = mime === "image/svg+xml" ? `data:${mime};charset=utf-8,${encodeURIComponent(data)}` : `data:${mime};base64,${data}`;
    return `${attribute}="${url}"`;
  });
}
