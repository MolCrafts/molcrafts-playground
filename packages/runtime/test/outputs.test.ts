import assert from "node:assert/strict";
import { test } from "node:test";

import { collapseStreamText, emptyOutputArea, reduceOutputs, updateDisplay } from "../src/notebook/outputs.ts";
import type { IopubEvent } from "../src/notebook/outputs.ts";

function fold(events: IopubEvent[]) {
  return events.reduce(reduceOutputs, emptyOutputArea()).outputs;
}

test("consecutive stream chunks of one name merge", () => {
  const outputs = fold([
    { type: "stream", name: "stdout", text: "a\n" },
    { type: "stream", name: "stdout", text: "b\n" },
    { type: "stream", name: "stderr", text: "warn\n" },
    { type: "stream", name: "stdout", text: "c\n" },
  ]);
  assert.deepEqual(
    outputs.map((output) => (output.output_type === "stream" ? [output.name, output.text] : null)),
    [
      ["stdout", "a\nb\n"],
      ["stderr", "warn\n"],
      ["stdout", "c\n"],
    ],
  );
});

test("carriage return overwrites the current line, across chunks", () => {
  assert.equal(collapseStreamText("10%\r20%\r30%"), "30%");
  assert.equal(collapseStreamText("abc\rxy"), "xyc");
  assert.equal(collapseStreamText("done\r\nnext"), "done\nnext");
  const outputs = fold([
    { type: "stream", name: "stdout", text: "line\n 10%\r" },
    { type: "stream", name: "stdout", text: " 99%\r" },
    { type: "stream", name: "stdout", text: "100%\n" },
  ]);
  assert.equal(outputs[0]?.output_type === "stream" && outputs[0].text, "line\n100%\n");
});

test("a carriage return at the start of a chunk overwrites the previous chunk", () => {
  const outputs = fold([
    { type: "stream", name: "stdout", text: "hello\n" },
    { type: "stream", name: "stdout", text: "\r0%" },
    { type: "stream", name: "stdout", text: "\r1%" },
    { type: "stream", name: "stdout", text: "\r2%" },
  ]);
  assert.equal(outputs[0]?.output_type === "stream" && outputs[0].text, "hello\n2%");
});

test("backspace removes the previous character on its line", () => {
  assert.equal(collapseStreamText("ab\bc"), "ac");
  assert.equal(collapseStreamText("a\n\bb"), "a\nb");
});

test("clear_output empties now, or on the next output with wait", () => {
  const now = fold([
    { type: "stream", name: "stdout", text: "x" },
    { type: "clear_output", wait: false },
  ]);
  assert.deepEqual(now, []);

  const waiting = [
    { type: "stream", name: "stdout", text: "frame 1" },
    { type: "clear_output", wait: true },
  ] satisfies IopubEvent[];
  assert.equal(fold(waiting).length, 1, "the old frame stays until a new one arrives");
  const replaced = fold([...waiting, { type: "stream", name: "stdout", text: "frame 2" }]);
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0]?.output_type === "stream" && replaced[0].text, "frame 2");
});

test("display, result and error outputs append in order", () => {
  const outputs = fold([
    { type: "display_data", data: { "text/plain": "d" }, metadata: {} },
    { type: "execute_result", execution_count: 3, data: { "text/plain": "2" }, metadata: {} },
    { type: "error", ename: "ValueError", evalue: "bad", traceback: ["tb"] },
  ]);
  assert.deepEqual(
    outputs.map((output) => output.output_type),
    ["display_data", "execute_result", "error"],
  );
});

test("update_display_data replaces every output with that display id", () => {
  const outputs = fold([
    { type: "display_data", data: { "text/plain": "old" }, metadata: {}, transient: { display_id: "p" } },
    { type: "display_data", data: { "text/plain": "other" }, metadata: {} },
    { type: "update_display_data", data: { "text/plain": "new" }, metadata: {}, transient: { display_id: "p" } },
  ]);
  assert.equal(outputs.length, 2);
  assert.deepEqual(outputs[0]?.output_type === "display_data" && outputs[0].data, { "text/plain": "new" });

  const untouched = [outputs[1]!];
  assert.equal(updateDisplay(untouched, "p", { "text/plain": "x" }, {}), untouched, "no match keeps identity");
});
