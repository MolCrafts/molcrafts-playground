import assert from "node:assert/strict";
import { test } from "node:test";

import { extractMath, renderMarkdown, resolveAttachments } from "../src/render/markdown.ts";
import { preferredMimeType } from "../src/render/mime.ts";

const identity = (html: string) => html;

test("math is pulled out before markdown and survives emphasis characters", () => {
  const { text, math } = extractMath("a $x_1 * y_2$ b $$\\sum_i a_i$$ c");
  assert.equal(text, "a @@0@@ b @@1@@ c");
  assert.deepEqual(math, [
    { tex: "x_1 * y_2", display: false },
    { tex: "\\sum_i a_i", display: true },
  ]);
});

test("code spans, fences and escaped dollars keep their dollars", () => {
  assert.deepEqual(extractMath("`$x$` and \\$5").math, []);
  assert.deepEqual(extractMath("```\n$x$\n```\n").math, []);
  assert.deepEqual(extractMath("costs $5 and $6").math, [{ tex: "5 and ", display: false }], "pairs like Jupyter");
});

test("\\( \\), \\[ \\] and environments are math too", () => {
  const { math } = extractMath("\\(a\\) \\[b\\]\n\\begin{align}c\\end{align}");
  assert.deepEqual(math, [
    { tex: "a", display: false },
    { tex: "b", display: true },
    { tex: "\\begin{align}c\\end{align}", display: true },
  ]);
});

test("rendered markdown carries KaTeX output and headings", () => {
  const html = renderMarkdown("# Title\n\nEnergy $E = mc^2$.", { sanitize: identity });
  assert.match(html, /<h1[^>]*>Title<\/h1>/);
  assert.match(html, /class="katex"><math/);
  assert.doesNotMatch(html, /@@0@@/);
});

test("bad TeX shows the source instead of throwing", () => {
  const html = renderMarkdown("$\\frac{$", { sanitize: identity });
  assert.match(html, /katex-error|\\frac/);
});

test("attachment links become data URLs", () => {
  const out = resolveAttachments('<img src="attachment:a.png" alt="x"><img src="b.png">', {
    "a.png": { "image/png": "AAAA" },
  });
  assert.equal(out, '<img src="data:image/png;base64,AAAA" alt="x"><img src="b.png">');
});

test("the richest renderable MIME type wins", () => {
  assert.equal(preferredMimeType({ "text/plain": "x", "text/html": "<b>x</b>" }), "text/html");
  assert.equal(preferredMimeType({ "text/plain": "x", "image/png": "A" }), "image/png");
  assert.equal(preferredMimeType({ "text/plain": "x", "application/vnd.unknown": 1 }), "text/plain");
  assert.equal(preferredMimeType({ "application/vnd.unknown": 1 }), null);
  assert.equal(preferredMimeType({ "application/vnd.plotly.v1+json": {}, "text/html": "<div>" }), "text/html");
});
