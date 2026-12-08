import assert from "node:assert/strict";
import { test } from "node:test";

import type {
  CommListener,
  CommMessage,
  CommMessageType,
  CommSendOptions,
  CommTransport,
  OutputHook,
  SentComm,
} from "../src/kernel/comm.ts";
import type { JsonObject } from "../src/notebook/nbformat.ts";
import type { IopubEvent } from "../src/notebook/outputs.ts";
import { WidgetManager, outputsOf, widgetViewModelId } from "../src/widgets/manager.ts";

interface Sent {
  readonly type: CommMessageType;
  readonly commId: string;
  readonly data: JsonObject;
  readonly options: CommSendOptions;
  readonly msgId: string;
  readonly land: () => void;
}

/** A kernel that records what the page sends; each send lands when the test says so. */
class FakeKernel implements CommTransport {
  readonly sent: Sent[] = [];
  running = true;
  private listener: CommListener | null = null;
  private hook: OutputHook | null = null;
  private seq = 0;

  subscribeComms(listener: CommListener): () => void {
    this.listener = listener;
    return () => {
      this.listener = null;
    };
  }

  captureOutput(hook: OutputHook): () => void {
    this.hook = hook;
    return () => {
      this.hook = null;
    };
  }

  sendComm(type: CommMessageType, commId: string, data: JsonObject, options: CommSendOptions = {}): SentComm | null {
    if (!this.running) return null;
    let land = () => {};
    const done = new Promise<void>((resolve) => {
      land = resolve;
    });
    const msgId = `page-${++this.seq}`;
    this.sent.push({ type, commId, data, options, msgId, land });
    return { msgId, done };
  }

  emit(message: Partial<CommMessage> & Pick<CommMessage, "type" | "commId">): void {
    this.listener?.onMessage({ targetName: null, data: {}, metadata: {}, buffers: [], parentId: null, ...message });
  }

  open(commId: string, state: JsonObject, extra: Partial<CommMessage> = {}): void {
    this.emit({ type: "comm_open", commId, targetName: "jupyter.widget", data: { state, buffer_paths: [] }, ...extra });
  }

  output(parentId: string, event: IopubEvent): boolean {
    return this.hook?.(parentId, event) ?? false;
  }

  reset(): void {
    this.listener?.onReset?.();
  }
}

const slider = { _model_name: "IntSliderModel", _model_module: "@jupyter-widgets/controls", _view_name: "IntSliderView", value: 0 };
const output = { _model_name: "OutputModel", _model_module: "@jupyter-widgets/output", msg_id: "", outputs: [] };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("comm_open on jupyter.widget creates a model; other targets are ignored", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("w1", slider);
  kernel.emit({ type: "comm_open", commId: "x", targetName: "something.else", data: { state: {} } });
  assert.equal(manager.get("w1")?.modelName, "IntSliderModel");
  assert.equal(manager.resolve("IPY_MODEL_w1"), manager.get("w1"));
  assert.equal(manager.get("x"), null);
  assert.equal(manager.version, 1);
});

test("buffers in comm_open land at their paths", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  const png = new DataView(new Uint8Array([137, 80]).buffer);
  kernel.emit({
    type: "comm_open",
    commId: "img",
    targetName: "jupyter.widget",
    data: { state: { _model_name: "ImageModel", format: "png" }, buffer_paths: [["value"]] },
    buffers: [png],
  });
  assert.equal(manager.get("img")?.get("value"), png);
});

test("kernel updates change state and notify subscribers", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("w1", slider);
  const model = manager.get("w1")!;
  const changes: string[][] = [];
  model.subscribe((change) => changes.push([...change.keys]));
  kernel.emit({ type: "comm_msg", commId: "w1", data: { method: "update", state: { value: 5, max: 10 } } });
  assert.equal(model.get("value"), 5);
  assert.deepEqual(changes, [["value", "max"]]);
});

test("one update in flight per model; edits made meanwhile go out together", async () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("w1", slider);
  const model = manager.get("w1")!;
  model.update({ value: 1 });
  model.update({ value: 2 });
  model.update({ value: 3 });
  assert.equal(kernel.sent.length, 1);
  assert.deepEqual(kernel.sent[0]!.data, { method: "update", state: { value: 1 }, buffer_paths: [] });
  assert.deepEqual(kernel.sent[0]!.options.metadata, { version: "2.1.0" });
  kernel.sent[0]!.land();
  await tick();
  assert.equal(kernel.sent.length, 2);
  assert.deepEqual(kernel.sent[1]!.data.state, { value: 3 });
});

test("a stale echo does not undo a newer local edit", async () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("w1", slider);
  const model = manager.get("w1")!;
  model.update({ value: 1 });
  const first = kernel.sent[0]!;
  model.update({ value: 2 });
  // Echo of the first send arrives while value=2 waits to go out.
  kernel.emit({ type: "comm_msg", commId: "w1", parentId: first.msgId, data: { method: "echo_update", state: { value: 1 } } });
  assert.equal(model.get("value"), 2);
  first.land();
  await tick();
  const second = kernel.sent[1]!;
  kernel.emit({ type: "comm_msg", commId: "w1", parentId: first.msgId, data: { method: "echo_update", state: { value: 1 } } });
  assert.equal(model.get("value"), 2, "an echo for an older send is dropped");
  kernel.emit({ type: "comm_msg", commId: "w1", parentId: second.msgId, data: { method: "echo_update", state: { value: 2 } } });
  assert.equal(model.get("value"), 2);
  kernel.emit({ type: "comm_msg", commId: "w1", data: { method: "update", state: { value: 7 } } });
  assert.equal(model.get("value"), 7, "a plain update from Python always applies");
});

test("custom messages go both ways", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("b", { _model_name: "ButtonModel" });
  const model = manager.get("b")!;
  const received: unknown[] = [];
  model.onCustom((content) => received.push(content));
  model.sendCustom({ event: "click" });
  kernel.emit({ type: "comm_msg", commId: "b", data: { method: "custom", content: { hello: 1 } } });
  assert.deepEqual(kernel.sent[0]!.data, { method: "custom", content: { event: "click" } });
  assert.deepEqual(received, [{ hello: 1 }]);
});

test("comm_close and a kernel reset close models", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("a", slider);
  kernel.open("b", slider);
  const a = manager.get("a")!;
  kernel.emit({ type: "comm_close", commId: "a" });
  assert.equal(manager.get("a"), null);
  assert.equal(a.closed, true);
  assert.equal(manager.wasClosed("a"), true);
  a.update({ value: 9 });
  assert.equal(kernel.sent.length, 0, "a closed model sends nothing");
  kernel.reset();
  assert.equal(manager.get("b"), null);
  assert.equal(manager.wasClosed("b"), false, "lost in a restart, not closed by Python");
});

test("the Output widget records output for its msg_id and syncs it back", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("out", output);
  const model = manager.get("out")!;
  assert.equal(kernel.output("run-1", { type: "stream", name: "stdout", text: "x" }), false);
  kernel.emit({ type: "comm_msg", commId: "out", data: { method: "update", state: { msg_id: "run-1" } } });
  assert.equal(kernel.output("run-1", { type: "stream", name: "stdout", text: "a\n" }), true);
  assert.equal(kernel.output("run-1", { type: "stream", name: "stdout", text: "b\n" }), true);
  assert.deepEqual(outputsOf(model), [{ output_type: "stream", name: "stdout", text: "a\nb\n" }]);
  assert.equal(kernel.sent[0]!.data.method, "update");
  assert.ok("outputs" in (kernel.sent[0]!.data.state as object));
});

test("clear_output(wait=True) in an Output widget clears on the next output", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("out", { ...output, msg_id: "run-1", outputs: [{ output_type: "stream", name: "stdout", text: "old" }] });
  const model = manager.get("out")!;
  kernel.output("run-1", { type: "clear_output", wait: true });
  assert.equal(outputsOf(model).length, 1);
  kernel.output("run-1", { type: "stream", name: "stdout", text: "new" });
  assert.deepEqual(outputsOf(model), [{ output_type: "stream", name: "stdout", text: "new" }]);
});

test("jslink keeps both values equal; jsdlink copies one way", () => {
  const kernel = new FakeKernel();
  const manager = new WidgetManager(kernel);
  kernel.open("a", { ...slider, value: 1 });
  kernel.open("b", { ...slider, value: 0 });
  kernel.open("c", { ...slider, value: 0 });
  kernel.open("link", { _model_name: "LinkModel", source: ["IPY_MODEL_a", "value"], target: ["IPY_MODEL_b", "value"] });
  kernel.open("dlink", { _model_name: "DirectionalLinkModel", source: ["IPY_MODEL_a", "value"], target: ["IPY_MODEL_c", "value"] });
  const [a, b, c] = ["a", "b", "c"].map((id) => manager.get(id)!);
  assert.deepEqual([b!.get("value"), c!.get("value")], [1, 1]);
  a!.update({ value: 4 });
  assert.deepEqual([b!.get("value"), c!.get("value")], [4, 4]);
  b!.update({ value: 6 });
  assert.equal(a!.get("value"), 6);
  c!.update({ value: 9 });
  assert.equal(a!.get("value"), 6, "jsdlink does not copy back");
  kernel.emit({ type: "comm_close", commId: "link" });
  a!.update({ value: 2 });
  assert.equal(b!.get("value"), 6, "a closed link stops copying");
});

test("widgetViewModelId reads the widget-view bundle", () => {
  assert.equal(
    widgetViewModelId({ "application/vnd.jupyter.widget-view+json": { model_id: "abc", version_major: 2 } }),
    "abc",
  );
  assert.equal(widgetViewModelId({ "text/plain": "x" }), null);
});
