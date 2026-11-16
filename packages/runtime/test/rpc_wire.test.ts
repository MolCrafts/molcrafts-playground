import assert from "node:assert/strict";
import { test } from "node:test";

import { RpcError } from "../src/rpc/router.ts";
import { readRpcRequest, RPC_REPLY_KEYS, rpcFailure, rpcSuccess } from "../src/rpc/wire.ts";

test("replies always carry every key", () => {
  for (const reply of [rpcSuccess("1", undefined), rpcFailure("2", new Error("no"))]) {
    assert.deepEqual(Object.keys(reply).sort(), [...RPC_REPLY_KEYS].sort());
  }
  assert.equal(rpcSuccess("1", undefined).payload, null);
});

test("a failure keeps the router's error code", () => {
  assert.equal(rpcFailure("1", new RpcError("method_not_found", "no x")).code, "method_not_found");
  assert.equal(rpcFailure("1", "plain").code, "handler_error");
  assert.equal(rpcFailure("1", "plain").error, "plain");
});

test("only well-formed requests are read", () => {
  assert.deepEqual(readRpcRequest({ type: "playground_rpc", id: "a", method: "m", params: { x: 1 } }), {
    type: "playground_rpc",
    id: "a",
    method: "m",
    params: { x: 1 },
  });
  assert.deepEqual(readRpcRequest({ type: "playground_rpc", id: "a", method: "m", params: [1] })?.params, {});
  assert.equal(readRpcRequest({ type: "playground_rpc", id: 1, method: "m" }), null);
  assert.equal(readRpcRequest({ type: "other" }), null);
  assert.equal(readRpcRequest(null), null);
});
