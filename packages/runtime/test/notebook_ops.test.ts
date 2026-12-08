import assert from "node:assert/strict";
import { test } from "node:test";

import { codeCell, emptyNotebook, markdownCell, type Notebook } from "../src/notebook/nbformat.ts";
import {
  cloneCells,
  deleteCells,
  insertCells,
  mergeCells,
  moveCells,
  splitCell,
  updateCell,
} from "../src/notebook/ops.ts";

function nb(...sources: string[]): Notebook {
  return { ...emptyNotebook(), cells: sources.map((source, index) => codeCell(source, `c${index}`)) };
}

const ids = (notebook: Notebook) => notebook.cells.map((cell) => cell.id);

test("insert places cells at an index and leaves the input alone", () => {
  const before = nb("a", "b");
  const after = insertCells(before, 1, [markdownCell("m", "m1")]);
  assert.deepEqual(ids(after), ["c0", "m1", "c1"]);
  assert.deepEqual(ids(before), ["c0", "c1"]);
  assert.deepEqual(ids(insertCells(before, 99, [codeCell("", "z")])), ["c0", "c1", "z"]);
});

test("delete removes the named cells and keeps one cell in the notebook", () => {
  assert.deepEqual(ids(deleteCells(nb("a", "b", "c"), ["c0", "c2"])), ["c1"]);
  const emptied = deleteCells(nb("a"), ["c0"]);
  assert.equal(emptied.cells.length, 1, "Jupyter never leaves a notebook with no cells");
  assert.notEqual(emptied.cells[0]?.id, "c0");
});

test("move shifts a contiguous selection and stops at the edges", () => {
  const notebook = nb("a", "b", "c", "d");
  assert.deepEqual(ids(moveCells(notebook, ["c1", "c2"], -1)), ["c1", "c2", "c0", "c3"]);
  assert.deepEqual(ids(moveCells(notebook, ["c1", "c2"], 1)), ["c0", "c3", "c1", "c2"]);
  assert.equal(moveCells(notebook, ["c0"], -1), notebook, "no-op keeps identity");
});

test("update replaces one cell by id", () => {
  const notebook = nb("a", "b");
  const next = updateCell(notebook, "c1", (cell) => ({ ...cell, source: "B" }));
  assert.equal(next.cells[1]?.source, "B");
  assert.equal(next.cells[0], notebook.cells[0], "other cells keep identity");
  assert.equal(updateCell(notebook, "nope", (cell) => cell), notebook);
});

test("split cuts a cell at the cursor into two of the same type", () => {
  const next = splitCell(nb("line1\nline2"), "c0", 6);
  assert.deepEqual(next.cells.map((cell) => cell.source), ["line1", "line2"]);
  assert.equal(next.cells[0]?.id, "c0");
});

test("merge joins cells into the first, with a blank line between", () => {
  const next = mergeCells(nb("a", "b", "c"), ["c0", "c2"]);
  assert.deepEqual(next.cells.map((cell) => [cell.id, cell.source]), [
    ["c0", "a\n\nc"],
    ["c1", "b"],
  ]);
  const cell = next.cells[0]!;
  assert.equal(cell.cell_type === "code" && cell.outputs.length, 0);
});

test("clone gives pasted cells fresh ids", () => {
  const copies = cloneCells(nb("a", "b").cells);
  assert.deepEqual(copies.map((cell) => cell.source), ["a", "b"]);
  assert.equal(copies.some((cell) => cell.id === "c0" || cell.id === "c1"), false);
});
