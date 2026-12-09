import assert from "node:assert/strict";
import { test } from "node:test";

import { codeCell, markdownCell, type Notebook } from "@molcrafts/playground-runtime";

import type { Command } from "../src/commands.ts";
import { freePath } from "../src/files/transfer.ts";
import { formatClock, formatSize } from "../src/format.ts";
import { currentItem, outlineOf } from "../src/panels/outline.ts";
import { paletteList, remember } from "../src/workbench/palette.ts";

const command = (id: string, category: Command["category"], label: string): Command => ({ id, category, label, run: () => {} });
const COMMANDS = [
  command("a", "Kernel", "Restart"),
  command("b", "Cell", "Run all"),
  command("c", "Cell", "Change to Markdown"),
  command("d", "File", "New notebook"),
];

test("palette: every word must match category or label; recent first, then sorted", () => {
  assert.deepEqual(paletteList(COMMANDS, "", ["d"]).recent.map((c) => c.id), ["d"]);
  assert.deepEqual(paletteList(COMMANDS, "", ["d"]).rest.map((c) => c.id), ["c", "b", "a"]);
  assert.deepEqual(paletteList(COMMANDS, "cell run", []).rest.map((c) => c.id), ["b"]);
  assert.deepEqual(paletteList(COMMANDS, "kernel", ["b"]).recent, [], "a recent command that does not match is not shown");
  assert.deepEqual(paletteList(COMMANDS, "zzz", []).rest, []);
});

test("palette: remembering moves a command to the front without duplicates", () => {
  assert.deepEqual(remember(["a", "b", "c"], "c"), ["c", "a", "b"]);
});

function notebook(cells: Notebook["cells"]): Notebook {
  return { cells, metadata: {}, nbformat: 4, nbformat_minor: 5 };
}

test("outline: headings of Markdown cells, not inside code fences or code cells", () => {
  const nb = notebook([
    markdownCell("# Water widgets\nintro\n## Build the box", "m1"),
    codeCell("# not a heading", "c1"),
    markdownCell("```\n# fenced\n```\n### Interactive *g(r)* ##", "m2"),
  ]);
  assert.deepEqual(outlineOf(nb), [
    { cellId: "m1", level: 1, text: "Water widgets" },
    { cellId: "m1", level: 2, text: "Build the box" },
    { cellId: "m2", level: 3, text: "Interactive g(r)" },
  ]);
});

test("outline: the current item is the last heading at or before the cell", () => {
  const nb = notebook([markdownCell("# A", "m1"), codeCell("", "c1"), markdownCell("# B", "m2"), codeCell("", "c2")]);
  const items = outlineOf(nb);
  assert.equal(currentItem(nb, items, "c1"), 0);
  assert.equal(currentItem(nb, items, "m2"), 1);
  assert.equal(currentItem(nb, items, "c2"), 1);
  assert.equal(currentItem(nb, items, null), -1);
  assert.equal(currentItem(notebook([codeCell("", "x"), ...nb.cells]), items, "x"), -1);
});

test("sizes and clock", () => {
  assert.equal(formatSize(0), "0 B");
  assert.equal(formatSize(2048), "2.0 KB");
  assert.equal(formatSize(31 * 1024 + 100), "31 KB");
  assert.equal(formatSize(5 * 1024 * 1024), "5.0 MB");
  assert.match(formatClock(Date.UTC(2026, 0, 1, 10, 42, 1, 18)), /^\d\d:42:01\.018$/);
});

test("an upload never replaces a file: a taken name gets the next free number", () => {
  const taken = new Set(["molvis.ipynb", "molvis (1).ipynb", "data/a.csv", "README"]);
  const store = { stat: (path: string) => (taken.has(path) ? ({} as never) : null) };
  assert.equal(freePath(store, "", "new.ipynb"), "new.ipynb");
  assert.equal(freePath(store, "", "molvis.ipynb"), "molvis (2).ipynb");
  assert.equal(freePath(store, "data", "a.csv"), "data/a (1).csv");
  assert.equal(freePath(store, "", "README"), "README (1)");
});
