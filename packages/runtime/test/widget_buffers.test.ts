import assert from "node:assert/strict";
import { test } from "node:test";

import { putBuffers, readBufferPaths, removeBuffers } from "../src/widgets/buffers.ts";

const bytes = (...values: number[]) => new DataView(Uint8Array.from(values).buffer);

test("putBuffers places each buffer at its path without touching the input", () => {
  const state = { value: null, nested: { list: [1, null] } };
  const a = bytes(1);
  const b = bytes(2);
  const next = putBuffers(state, [["value"], ["nested", "list", 1]], [a, b]);
  assert.equal(next.value, a);
  assert.deepEqual((next.nested as { list: unknown[] }).list, [1, b]);
  assert.equal(state.value, null);
  assert.deepEqual(state.nested.list, [1, null]);
});

test("removeBuffers pulls binary values out with their paths", () => {
  const image = new Uint8Array([9, 9]);
  const split = removeBuffers({ value: image, format: "png", frames: [1, new ArrayBuffer(3)] });
  assert.deepEqual(split.state, { format: "png", frames: [1, null] });
  assert.deepEqual(split.bufferPaths, [["value"], ["frames", 1]]);
  assert.deepEqual(
    split.buffers.map((buffer) => buffer.byteLength),
    [2, 3],
  );
});

test("removeBuffers then putBuffers round-trips", () => {
  const original = { a: { b: bytes(5, 6) }, c: "text" };
  const split = removeBuffers(original);
  const restored = putBuffers(split.state, split.bufferPaths, split.buffers);
  assert.equal((restored.a as { b: DataView }).b.getUint8(1), 6);
  assert.equal(restored.c, "text");
});

test("readBufferPaths drops malformed entries", () => {
  assert.deepEqual(readBufferPaths([["value"], [], "x", [1, "a"], [{}]]), [["value"], [1, "a"]]);
  assert.deepEqual(readBufferPaths(undefined), []);
});
