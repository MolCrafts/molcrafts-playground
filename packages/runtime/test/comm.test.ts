import assert from "node:assert/strict";
import { test } from "node:test";

import { CommHub, toCommMessage, toDataView } from "../src/kernel/comm.ts";

const iopub = (msgType: string, content: unknown, extra: Record<string, unknown> = {}) => ({
  channel: "iopub",
  header: { msg_type: msgType },
  parent_header: { msg_id: "parent-1" },
  content,
  ...extra,
});

test("comm_open is read with its target, data, metadata and parent", () => {
  const message = toCommMessage(
    iopub("comm_open", { comm_id: "c1", target_name: "jupyter.widget", data: { state: { value: 1 } } }, {
      metadata: { version: "2.1.0" },
    }),
  );
  assert.deepEqual(message && { ...message, buffers: message.buffers.length }, {
    type: "comm_open",
    commId: "c1",
    targetName: "jupyter.widget",
    data: { state: { value: 1 } },
    metadata: { version: "2.1.0" },
    buffers: 0,
    parentId: "parent-1",
  });
});

test("non-comm, shell and malformed messages are not comm messages", () => {
  assert.equal(toCommMessage(iopub("stream", { name: "stdout", text: "x" })), null);
  assert.equal(toCommMessage({ ...iopub("comm_msg", { comm_id: "c1", data: {} }), channel: "shell" }), null);
  assert.equal(toCommMessage(iopub("comm_msg", { data: {} })), null);
  assert.equal(toCommMessage(iopub("comm_msg", { comm_id: "c1" }, { buffers: ["nope"] })), null);
});

test("buffers arrive as DataViews whatever the worker handed over", () => {
  const bytes = new Uint8Array([1, 2, 3, 4]).subarray(1, 3);
  const view = toDataView(bytes);
  assert.ok(view);
  assert.deepEqual([view.getUint8(0), view.getUint8(1)], [2, 3]);
  assert.equal(toDataView([7, 8])?.byteLength, 2);
  assert.equal(toDataView(new ArrayBuffer(5))?.byteLength, 5);
  assert.equal(toDataView([300]), null);
  assert.equal(toDataView("x"), null);
});

test("the hub hands comm messages to listeners and reports them delivered", () => {
  const hub = new CommHub();
  const seen: string[] = [];
  const stop = hub.subscribe({ onMessage: (message) => seen.push(`${message.type}:${message.commId}`) });
  assert.equal(hub.deliver(iopub("comm_msg", { comm_id: "c1", data: {} })), true);
  assert.equal(hub.deliver(iopub("stream", { name: "stdout", text: "x" })), false);
  stop();
  hub.deliver(iopub("comm_close", { comm_id: "c1", data: {} }));
  assert.deepEqual(seen, ["comm_msg:c1"]);
});

test("an output hook can claim output by parent before the cell sees it", () => {
  const hub = new CommHub();
  const claimed: string[] = [];
  hub.captureOutput((parent, event) => {
    if (parent !== "parent-1") return false;
    claimed.push(event.type);
    return true;
  });
  assert.equal(hub.deliver(iopub("stream", { name: "stdout", text: "x" })), true);
  assert.equal(
    hub.deliver({ ...iopub("stream", { name: "stdout", text: "y" }), parent_header: { msg_id: "other" } }),
    false,
  );
  assert.equal(hub.deliver(iopub("status", { execution_state: "idle" })), false);
  assert.deepEqual(claimed, ["stream"]);
});

test("a throwing listener does not stop delivery; reset reaches every listener", () => {
  const hub = new CommHub();
  const original = console.error;
  console.error = () => {};
  try {
    let resets = 0;
    hub.subscribe({
      onMessage: () => {
        throw new Error("boom");
      },
      onReset: () => resets++,
    });
    hub.subscribe({ onMessage: () => {}, onReset: () => resets++ });
    assert.equal(hub.deliver(iopub("comm_msg", { comm_id: "c1", data: {} })), true);
    hub.reset();
    assert.equal(resets, 2);
  } finally {
    console.error = original;
  }
});
