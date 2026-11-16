import assert from "node:assert/strict";
import { test } from "node:test";

import { RpcError, RpcRouter } from "../src/rpc/router.ts";

test("calls a registered method with its params", async () => {
  const router = new RpcRouter();
  router.register("math.add", ({ a, b }) => Number(a) + Number(b));
  assert.equal(await router.call("math.add", { a: 2, b: 3 }), 5);
});

test("an unknown method is a method_not_found error", async () => {
  const router = new RpcRouter();
  await assert.rejects(router.call("nope", {}), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "method_not_found");
    assert.match(err.message, /nope/);
    return true;
  });
});

test("a throwing handler surfaces as handler_error with its message", async () => {
  const router = new RpcRouter();
  router.register("boom", () => {
    throw new TypeError("bad input");
  });
  await assert.rejects(router.call("boom", {}), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "handler_error");
    assert.equal(err.message, "bad input");
    return true;
  });
});

test("a mounted router answers under its prefix", async () => {
  const camera = new RpcRouter();
  camera.register("get_pose", () => ({ x: 1 }));
  const root = new RpcRouter();
  root.mount("molvis.camera", camera);
  assert.deepEqual(await root.call("molvis.camera.get_pose", {}), { x: 1 });
  assert.equal(root.has("molvis.camera.get_pose"), true);
  assert.equal(root.has("molvis.camera"), false);
});

test("a mounted function receives the rest of the method name", async () => {
  const seen: [string, Record<string, unknown>][] = [];
  const root = new RpcRouter();
  root.mount("molvis", async (method, params) => {
    seen.push([method, params]);
    return "ok";
  });
  assert.equal(await root.call("molvis.scene.draw_frame", { n: 1 }), "ok");
  assert.deepEqual(seen, [["scene.draw_frame", { n: 1 }]]);
});

test("the longest prefix wins and an exact method beats a mount", async () => {
  const root = new RpcRouter();
  root.mount("a", () => "a");
  root.mount("a.b", () => "a.b");
  root.register("a.b.exact", () => "exact");
  assert.equal(await root.call("a.b.c", {}), "a.b");
  assert.equal(await root.call("a.c", {}), "a");
  assert.equal(await root.call("a.b.exact", {}), "exact");
});

test("register and mount return an unregister, and refuse duplicates", async () => {
  const root = new RpcRouter();
  const off = root.register("x", () => 1);
  assert.throws(() => root.register("x", () => 2), /already registered/);
  off();
  await assert.rejects(root.call("x", {}), /x/);
  const unmount = root.mount("m", () => 1);
  assert.throws(() => root.mount("m", () => 2), /already mounted/);
  unmount();
  assert.equal(root.has("m.y"), false);
});

test("methods() lists methods and mounts", () => {
  const root = new RpcRouter();
  root.register("b", () => 0);
  root.register("a", () => 0);
  const sub = new RpcRouter();
  sub.register("x", () => 0);
  root.mount("sub", sub);
  root.mount("fn", () => 0);
  assert.deepEqual(root.methods(), ["a", "b", "fn.*", "sub.x"]);
});

test("rejects bad method names and non-object params", async () => {
  const root = new RpcRouter();
  assert.throws(() => root.register("", () => 0), /method name/);
  assert.throws(() => root.register("a..b", () => 0), /method name/);
  root.register("ok", () => 0);
  await assert.rejects(root.call("ok", [] as unknown as Record<string, unknown>), (err: unknown) => {
    assert.ok(err instanceof RpcError);
    assert.equal(err.code, "invalid_params");
    return true;
  });
});
