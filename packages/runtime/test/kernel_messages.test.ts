import assert from "node:assert/strict";
import { test } from "node:test";

import { parentId, toIopubEvent } from "../src/kernel/messages.ts";

function message(msgType: string, content: Record<string, unknown>, channel = "iopub", parent = "p1") {
  return {
    channel,
    header: { msg_type: msgType, msg_id: "m", session: "s", username: "", date: "", version: "5.3" },
    parent_header: { msg_id: parent },
    metadata: {},
    content,
    buffers: [],
  };
}

test("stream, display, result, error and clear_output become events", () => {
  assert.deepEqual(toIopubEvent(message("stream", { name: "stderr", text: "w" })), {
    type: "stream",
    name: "stderr",
    text: "w",
  });
  assert.deepEqual(
    toIopubEvent(message("display_data", { data: { "application/json": { a: 1 } }, metadata: {}, transient: { display_id: "d" } })),
    { type: "display_data", data: { "application/json": { a: 1 } }, metadata: {}, transient: { display_id: "d" } },
  );
  assert.deepEqual(toIopubEvent(message("execute_result", { execution_count: 4, data: { "text/plain": "4" }, metadata: {} })), {
    type: "execute_result",
    execution_count: 4,
    data: { "text/plain": "4" },
    metadata: {},
  });
  assert.deepEqual(toIopubEvent(message("error", { ename: "E", evalue: "v", traceback: ["t"] })), {
    type: "error",
    ename: "E",
    evalue: "v",
    traceback: ["t"],
  });
  assert.deepEqual(toIopubEvent(message("clear_output", { wait: true })), { type: "clear_output", wait: true });
});

test("update_display_data needs a display id", () => {
  assert.equal(toIopubEvent(message("update_display_data", { data: {}, metadata: {} })), null);
  assert.equal(
    toIopubEvent(message("update_display_data", { data: {}, metadata: {}, transient: { display_id: "x" } }))?.type,
    "update_display_data",
  );
});

test("status, execute_input, other channels and junk are not output events", () => {
  assert.equal(toIopubEvent(message("status", { execution_state: "busy" })), null);
  assert.equal(toIopubEvent(message("execute_input", { code: "", execution_count: 1 })), null);
  assert.equal(toIopubEvent(message("stream", { name: "stdout", text: "x" }, "shell")), null);
  assert.equal(toIopubEvent(message("display_data", { data: "nope" })), null);
  assert.equal(toIopubEvent(message("stream", { name: "stdout", text: 5 })), null);
});

test("parentId reads the request a message answers", () => {
  assert.equal(parentId(message("stream", {})), "p1");
  assert.equal(parentId({ parent_header: {} }), null);
  assert.equal(parentId({}), null);
});
