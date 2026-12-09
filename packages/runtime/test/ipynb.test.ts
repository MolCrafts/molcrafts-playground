import assert from "node:assert/strict";
import { test } from "node:test";

import { IpynbError, parseIpynb, serializeIpynb, toIpynbDocument } from "../src/notebook/ipynb.ts";
import { codeCell, emptyNotebook, markdownCell, rawCell, type Notebook } from "../src/notebook/nbformat.ts";

function notebook(cells: Notebook["cells"], metadata: Notebook["metadata"] = emptyNotebook().metadata): Notebook {
  return { ...emptyNotebook(), cells, metadata };
}

const PNG = "iVBORw0KGgo=";

test("round-trips every cell type, metadata, attachments and outputs", () => {
  const original = notebook(
    [
      { ...markdownCell("# Title\n\n![x](attachment:x.png)\n"), metadata: { tags: ["intro"] }, attachments: { "x.png": { "image/png": PNG } } },
      {
        ...codeCell("print('a')\nx\n"),
        execution_count: 3,
        metadata: { collapsed: false },
        outputs: [
          { output_type: "stream", name: "stdout", text: "a\nb\n" },
          { output_type: "display_data", data: { "image/png": PNG, "text/plain": "<Figure>" }, metadata: { "image/png": { width: 10 } } },
          { output_type: "execute_result", execution_count: 3, data: { "application/json": { a: [1, 2] }, "text/plain": "{'a': [1, 2]}" }, metadata: {} },
          { output_type: "error", ename: "ValueError", evalue: "bad", traceback: ["\u001b[31mValueError\u001b[0m", "line 2"] },
        ],
      },
      rawCell("raw text"),
    ],
    { kernelspec: { name: "python", display_name: "Py" }, custom: { keep: true } },
  );
  const back = parseIpynb(serializeIpynb(original));
  assert.deepEqual(back, original);
});

test("writes multi-line strings as nbformat line lists", () => {
  const doc = toIpynbDocument(
    notebook([{ ...codeCell("a\nb"), outputs: [{ output_type: "stream", name: "stdout", text: "x\ny\n" }] }]),
  );
  const cell = doc.cells[0]!;
  assert.deepEqual(cell.source, ["a\n", "b"]);
  assert.equal(cell.cell_type, "code");
  assert.deepEqual(cell.cell_type === "code" && cell.outputs[0]!.text, ["x\n", "y\n"]);
});

test("drops transient display ids on write", () => {
  const text = serializeIpynb(
    notebook([
      {
        ...codeCell("display(x, display_id=True)"),
        outputs: [{ output_type: "display_data", data: { "text/plain": "x" }, metadata: {}, transient: { display_id: "d1" } }],
      },
    ]),
  );
  // Cell ids are random, so check the written output, not the whole text.
  const written = JSON.parse(text).cells[0].outputs[0];
  assert.deepEqual(written, { output_type: "display_data", data: { "text/plain": ["x"] }, metadata: {} });
});

test("stripOutputs keeps sources and drops results and counts", () => {
  const doc = toIpynbDocument(
    notebook([{ ...codeCell("1"), execution_count: 1, outputs: [{ output_type: "stream", name: "stdout", text: "1" }] }]),
    { stripOutputs: true },
  );
  const cell = doc.cells[0]!;
  assert.equal(cell.cell_type === "code" && cell.execution_count, null);
  assert.deepEqual(cell.cell_type === "code" && cell.outputs, []);
});

test("an nbformat 4.4 notebook without ids gets unique ids", () => {
  const back = parseIpynb({
    nbformat: 4,
    nbformat_minor: 4,
    metadata: {},
    cells: [
      { cell_type: "markdown", metadata: {}, source: "hi" },
      { cell_type: "code", metadata: {}, source: ["1 +", " 1"], execution_count: null, outputs: [] },
      { cell_type: "code", id: "dup", metadata: {}, source: "", execution_count: null, outputs: [] },
      { cell_type: "code", id: "dup", metadata: {}, source: "", execution_count: null, outputs: [] },
    ],
  });
  const ids = back.cells.map((cell) => cell.id);
  assert.equal(new Set(ids).size, 4);
  assert.equal(ids[2], "dup");
  assert.equal(back.cells[1]?.source, "1 + 1");
  assert.equal(back.nbformat_minor, 5, "the in-memory notebook is 4.5 once it has ids");
});

test("an empty notebook stays empty and gets the Python kernelspec", () => {
  const back = parseIpynb({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [] });
  assert.deepEqual(back.cells, []);
  assert.deepEqual(back.metadata, emptyNotebook().metadata);
});

test("rejects other formats and broken JSON with IpynbError", () => {
  assert.throws(() => parseIpynb("{nope"), IpynbError);
  assert.throws(() => parseIpynb({ nbformat: 3, worksheets: [] }), /nbformat 3/);
  assert.throws(() => parseIpynb({ nbformat: 4, metadata: {} }), /cells/);
  assert.throws(
    () => parseIpynb({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: "heading", source: "" }] }),
    /cell 0/,
  );
});
