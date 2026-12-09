import assert from "node:assert/strict";
import { test } from "node:test";

import { SerialQueue } from "../src/kernel/serial_queue.ts";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

test("tasks run one at a time in order", async () => {
  const queue = new SerialQueue();
  const order: string[] = [];
  const gate = deferred<void>();
  const first = queue.run(async () => {
    order.push("first:start");
    await gate.promise;
    order.push("first:end");
    return 1;
  }, () => -1);
  const second = queue.run(async () => {
    order.push("second");
    return 2;
  }, () => -1);
  await Promise.resolve();
  assert.deepEqual(order, ["first:start"]);
  gate.resolve();
  assert.deepEqual(await Promise.all([first, second]), [1, 2]);
  assert.deepEqual(order, ["first:start", "first:end", "second"]);
});

test("a failing task does not block the next", async () => {
  const queue = new SerialQueue();
  const failed = queue.run(async () => {
    throw new Error("x");
  }, () => 0);
  const next = queue.run(async () => 7, () => 0);
  await assert.rejects(failed, /x/);
  assert.equal(await next, 7);
});

test("skipPending skips queued tasks but not the running one", async () => {
  const queue = new SerialQueue();
  const gate = deferred<void>();
  const running = queue.run(async () => {
    await gate.promise;
    return "ran";
  }, () => "skipped");
  const queued = queue.run(async () => "ran", () => "skipped");
  await Promise.resolve(); // let the head task start
  queue.skipPending();
  const later = queue.run(async () => "ran", () => "skipped");
  gate.resolve();
  assert.deepEqual(await Promise.all([running, queued, later]), ["ran", "skipped", "ran"]);
});

test("an aborted signal skips the task when its turn comes", async () => {
  const queue = new SerialQueue();
  const controller = new AbortController();
  const gate = deferred<void>();
  const head = queue.run(() => gate.promise.then(() => "head"), () => "skipped");
  const tail = queue.run(async () => "ran", () => "skipped", controller.signal);
  controller.abort();
  gate.resolve();
  assert.deepEqual(await Promise.all([head, tail]), ["head", "skipped"]);
  assert.equal(queue.size, 0);
});
