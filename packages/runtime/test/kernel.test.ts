import assert from "node:assert/strict";
import { test } from "node:test";

import { Kernel, type WorkerLike } from "../src/kernel/kernel.ts";
import { answerInput, INPUT_OK, waitForInput } from "../src/kernel/input_channel.ts";
import type { BootRequest, FromWorker, ToWorker } from "../src/kernel/protocol.ts";

/** A worker the test drives by hand. */
class FakeWorker implements WorkerLike {
  readonly sent: ToWorker[] = [];
  terminated = false;
  private onMessage: ((event: { data: FromWorker }) => void) | null = null;

  postMessage(message: ToWorker): void {
    this.sent.push(message);
  }

  addEventListener(type: "message" | "error", listener: (event: never) => void): void {
    if (type === "message") this.onMessage = listener as (event: { data: FromWorker }) => void;
  }

  terminate(): void {
    this.terminated = true;
  }

  emit(message: FromWorker): void {
    this.onMessage?.({ data: message });
  }

  boot(): BootRequest {
    const request = this.sent.find((message) => message.kind === "boot");
    assert.ok(request?.kind === "boot");
    return request;
  }
}

function fakeKernel() {
  const workers: FakeWorker[] = [];
  const kernel = new Kernel({
    createWorker: () => {
      const worker = new FakeWorker();
      workers.push(worker);
      return worker;
    },
  });
  return { kernel, workers };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a failed start fails the runs queued behind it without booting again", async () => {
  const { kernel, workers } = fakeKernel();
  const runs = [kernel.execute("1"), kernel.execute("2"), kernel.execute("3")];
  await tick();
  assert.equal(workers.length, 1);
  workers[0]!.emit({ kind: "boot_failed", failure: { kind: "package", requirement: "x", detail: "no wheel" } });
  const replies = await Promise.all(runs);
  assert.equal(workers.length, 1, "one boot, not one per queued run");
  assert.equal(replies[0]?.status, "error");
  assert.deepEqual(replies.slice(1).map((reply) => reply.status), ["aborted", "aborted"]);
  assert.equal(kernel.status, "dead");
  const later = await kernel.execute("4");
  assert.equal(later.status === "error" && later.evalue, "x could not be installed: no wheel");
  assert.equal(workers.length, 1, "a dead kernel restarts only when asked");
});

test("a worker that cannot be created fails the start without an unhandled rejection", async () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown) => unhandled.push(reason);
  process.on("unhandledRejection", onUnhandled);
  try {
    const kernel = new Kernel({
      createWorker: () => {
        throw new Error("no worker");
      },
    });
    await assert.rejects(kernel.start(), /no worker/);
    await tick();
    assert.deepEqual(unhandled, []);
    assert.deepEqual(kernel.getSnapshot().failure, { kind: "worker", detail: "no worker" });
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
});

test("an input answer that arrives after an interrupt does not answer the next input()", async () => {
  const { kernel, workers } = fakeKernel();
  const started = kernel.start();
  await tick();
  const worker = workers[0]!;
  worker.emit({ kind: "ready", python: "3.14.2", pyodide: "314.0.6" });
  await started;
  const prompts: ((value: string) => void)[] = [];
  const running = kernel.execute("input(); input()", {
    onInput: () => new Promise<string>((resolve) => prompts.push(resolve)),
  });
  await tick();
  const execute = worker.sent.find((message) => message.kind === "execute");
  assert.ok(execute?.kind === "execute");
  const input = worker.boot().input;

  worker.emit({ kind: "input_request", parent: execute.id, prompt: "first", password: false });
  await tick();
  kernel.interrupt();
  // Python raised KeyboardInterrupt, caught it, and asks again.
  const control = new Int32Array(input.control);
  assert.equal(Atomics.load(control, 0), 2, "the first prompt was answered as interrupted");
  Atomics.store(control, 0, 0);
  worker.emit({ kind: "input_request", parent: execute.id, prompt: "second", password: false });
  await tick();
  prompts[0]!("stale answer to the first prompt");
  await tick();
  assert.equal(Atomics.load(control, 0), 0, "the stale answer must not reach the second prompt");
  prompts[1]!("real answer");
  await tick();
  assert.equal(Atomics.load(control, 0), INPUT_OK);
  assert.equal(new TextDecoder().decode(new Uint8Array(input.data).slice(0, Atomics.load(control, 1))), "real answer");

  worker.emit({ kind: "reply", id: execute.id, json: JSON.stringify({ status: "ok", execution_count: 1 }) });
  assert.deepEqual(await running, { status: "ok", executionCount: 1 });
});

test("the input channel carries text both ways through shared memory", () => {
  const buffers = { control: new SharedArrayBuffer(8), data: new SharedArrayBuffer(64) };
  const [status, text] = waitForInput(buffers, () => answerInput(buffers, INPUT_OK, "héllo"));
  assert.equal(status, INPUT_OK);
  assert.equal(text, "héllo");
  assert.throws(() => answerInput(buffers, INPUT_OK, "x".repeat(65)), RangeError);
});
