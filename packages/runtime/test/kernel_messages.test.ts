import assert from "node:assert/strict";
import { test } from "node:test";

import { CommHub, type CommMessage } from "../src/kernel/comm.ts";
import { readKernelMessage } from "../src/kernel/messages.ts";

const comm = (fields: Record<string, unknown>) => JSON.stringify({ type: "comm", parent: "run-1", ...fields });
const output = (event: unknown, parent: string | null = "run-1") => JSON.stringify({ type: "output", parent, event });

test("comm_open is read with its target, data, metadata, parent and buffers", () => {
  const bytes = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);
  const message = readKernelMessage(
    comm({
      msg_type: "comm_open",
      content: { comm_id: "c1", target_name: "jupyter.widget", data: { state: { value: 1 } } },
      metadata: { version: "2.1.0" },
    }),
    [bytes],
  );
  assert.equal(message?.type, "comm");
  const read = message?.type === "comm" ? message.comm : null;
  assert.deepEqual(read && { ...read, buffers: read.buffers.map((view) => [...new Uint8Array(view.buffer, view.byteOffset, view.byteLength)]) }, {
    type: "comm_open",
    commId: "c1",
    targetName: "jupyter.widget",
    data: { state: { value: 1 } },
    metadata: { version: "2.1.0" },
    buffers: [[1, 2, 3]],
    parentId: "run-1",
  });
});

test("outputs are read per type; display ids survive", () => {
  assert.deepEqual(readKernelMessage(output({ type: "stream", name: "stderr", text: "x" }), []), {
    type: "output",
    parent: "run-1",
    event: { type: "stream", name: "stderr", text: "x" },
  });
  const display = readKernelMessage(
    output({ type: "update_display_data", data: { "text/plain": "2" }, metadata: {}, transient: { display_id: "d1" } }),
    [],
  );
  assert.deepEqual(display?.type === "output" && display.event, {
    type: "update_display_data",
    data: { "text/plain": "2" },
    metadata: {},
    transient: { display_id: "d1" },
  });
  const result = readKernelMessage(output({ type: "execute_result", execution_count: 3, data: { "text/plain": "3" } }, null), []);
  assert.deepEqual(result, {
    type: "output",
    parent: null,
    event: { type: "execute_result", execution_count: 3, data: { "text/plain": "3" }, metadata: {} },
  });
});

test("malformed kernel messages are null, not exceptions", () => {
  assert.equal(readKernelMessage("{not json", []), null);
  assert.equal(readKernelMessage("[]", []), null);
  assert.equal(readKernelMessage(output({ type: "stream", name: "stdin", text: "x" }), []), null);
  assert.equal(readKernelMessage(output({ type: "display_data", data: "x" }), []), null);
  assert.equal(readKernelMessage(output({ type: "status" }), []), null);
  assert.equal(readKernelMessage(comm({ msg_type: "comm_msg", content: { data: {} } }), []), null);
  assert.equal(readKernelMessage(comm({ msg_type: "execute_request", content: { comm_id: "c1" } }), []), null);
});

const message = (type: CommMessage["type"], commId: string): CommMessage => ({
  type,
  commId,
  targetName: null,
  data: {},
  metadata: {},
  buffers: [],
  parentId: null,
});

test("the hub hands comm messages to current listeners", () => {
  const hub = new CommHub();
  const seen: string[] = [];
  const stop = hub.subscribe({ onMessage: (item) => seen.push(`${item.type}:${item.commId}`) });
  hub.deliver(message("comm_msg", "c1"));
  stop();
  hub.deliver(message("comm_close", "c1"));
  assert.deepEqual(seen, ["comm_msg:c1"]);
});

test("an output hook can claim output by parent before the cell sees it", () => {
  const hub = new CommHub();
  const claimed: string[] = [];
  hub.captureOutput((parent, event) => {
    if (parent !== "run-1") return false;
    claimed.push(event.type);
    return true;
  });
  assert.equal(hub.claim("run-1", { type: "stream", name: "stdout", text: "x" }), true);
  assert.equal(hub.claim("other", { type: "stream", name: "stdout", text: "y" }), false);
  assert.deepEqual(claimed, ["stream"]);
});

test("a throwing listener does not stop delivery; reset reaches every listener", () => {
  const hub = new CommHub();
  const original = console.error;
  console.error = () => {};
  try {
    let resets = 0;
    let delivered = 0;
    hub.subscribe({
      onMessage: () => {
        throw new Error("boom");
      },
      onReset: () => resets++,
    });
    hub.subscribe({ onMessage: () => delivered++, onReset: () => resets++ });
    hub.deliver(message("comm_msg", "c1"));
    hub.reset();
    assert.equal(delivered, 1);
    assert.equal(resets, 2);
  } finally {
    console.error = original;
  }
});
