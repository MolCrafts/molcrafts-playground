import assert from "node:assert/strict";
import { test } from "node:test";

import { ReplyRouter } from "../src/kernel/reply_router.ts";

const msg = (channel: string, parent: string, content: unknown = {}) => ({
  channel,
  header: { msg_type: "x" },
  parent_header: { msg_id: parent },
  content,
});

test("iopub and stdin go to the request's handlers; the shell reply ends it", async () => {
  const router = new ReplyRouter();
  const seen: string[] = [];
  const done = router.expect("a", {
    onIopub: (message) => seen.push(`iopub:${String(message.content)}`),
    onStdin: () => seen.push("stdin"),
  });
  assert.equal(router.dispatch(msg("iopub", "a", "1")), true);
  assert.equal(router.dispatch(msg("stdin", "a")), true);
  assert.equal(router.dispatch(msg("shell", "a", "reply")), true);
  assert.equal((await done).content, "reply");
  assert.deepEqual(seen, ["iopub:1", "stdin"]);
  assert.equal(router.size, 0);
  assert.equal(router.dispatch(msg("iopub", "a")), false, "late messages are unclaimed");
});

test("messages for another request do not leak", () => {
  const router = new ReplyRouter();
  let calls = 0;
  void router.expect("a", { onIopub: () => (calls += 1) });
  assert.equal(router.dispatch(msg("iopub", "b")), false);
  assert.equal(router.dispatch({ channel: "iopub" }), false);
  assert.equal(calls, 0);
});

test("failAll rejects open requests", async () => {
  const router = new ReplyRouter();
  const a = router.expect("a");
  const b = router.expect("b");
  router.failAll(new Error("restarted"));
  await assert.rejects(a, /restarted/);
  await assert.rejects(b, /restarted/);
  assert.equal(router.size, 0);
});

test("drop forgets a request without settling it", () => {
  const router = new ReplyRouter();
  void router.expect("a");
  router.drop("a");
  assert.equal(router.size, 0);
  assert.equal(router.dispatch(msg("shell", "a")), false);
});
