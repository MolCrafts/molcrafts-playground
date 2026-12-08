import assert from "node:assert/strict";
import { test } from "node:test";

import { DocumentStore } from "../src/files/store.ts";
import type { ExecuteOptions, ExecuteReply } from "../src/kernel/types.ts";
import { codeCell, emptyNotebook, markdownCell, type CodeCell } from "../src/notebook/nbformat.ts";
import { NotebookRunner, type ExecutionKernel } from "../src/notebook/runner.ts";

type Script = (options: ExecuteOptions) => Promise<ExecuteReply> | ExecuteReply;

/** Runs each submitted cell with the script registered for its source. */
class FakeKernel implements ExecutionKernel {
  count = 0;
  interrupted = 0;
  readonly scripts = new Map<string, Script>();
  readonly ran: string[] = [];
  private tail: Promise<unknown> = Promise.resolve();

  execute(code: string, options: ExecuteOptions = {}): Promise<ExecuteReply> {
    const turn = this.tail.then(async (): Promise<ExecuteReply> => {
      if (options.signal?.aborted) return { status: "aborted", executionCount: null };
      this.ran.push(code);
      const script = this.scripts.get(code);
      const reply = script ? await script(options) : { status: "ok" as const, executionCount: null };
      return reply.status === "aborted" ? reply : { ...reply, executionCount: ++this.count };
    });
    this.tail = turn.catch(() => undefined);
    return turn;
  }

  interrupt(): void {
    this.interrupted += 1;
  }
}

function setup(...cells: Parameters<typeof codeCell>[0][]) {
  const store = new DocumentStore(() => 0);
  store.writeNotebook("n.ipynb", {
    ...emptyNotebook(),
    cells: cells.map((source, index) => codeCell(source, `c${index}`)),
  });
  const kernel = new FakeKernel();
  const runner = new NotebookRunner(store, kernel);
  const cell = (id: string) => store.readNotebook("n.ipynb").cells.find((item) => item.id === id) as CodeCell;
  return { store, kernel, runner, cell };
}

test("outputs stream into the cell and the reply sets its count", async () => {
  const { kernel, runner, cell } = setup("print('hi')");
  kernel.scripts.set("print('hi')", ({ onEvent }) => {
    onEvent?.({ type: "stream", name: "stdout", text: "h" });
    onEvent?.({ type: "stream", name: "stdout", text: "i\n" });
    return { status: "ok", executionCount: null };
  });
  await runner.run("n.ipynb", ["c0"]);
  assert.deepEqual(cell("c0").outputs, [{ output_type: "stream", name: "stdout", text: "hi\n" }]);
  assert.equal(cell("c0").execution_count, 1);
  assert.equal(runner.stateOf("n.ipynb", "c0"), "idle");
});

test("a rerun clears the old outputs first", async () => {
  const { kernel, runner, cell } = setup("x");
  let calls = 0;
  kernel.scripts.set("x", ({ onEvent }) => {
    calls += 1;
    onEvent?.({ type: "stream", name: "stdout", text: `run ${calls}\n` });
    return { status: "ok", executionCount: null };
  });
  await runner.run("n.ipynb", ["c0"]);
  await runner.run("n.ipynb", ["c0"]);
  assert.deepEqual(cell("c0").outputs, [{ output_type: "stream", name: "stdout", text: "run 2\n" }]);
});

test("cells wait as queued, then run in order", async () => {
  const { kernel, runner } = setup("a", "b");
  let release!: () => void;
  kernel.scripts.set("a", () => new Promise((resolve) => (release = () => resolve({ status: "ok", executionCount: null }))));
  const done = runner.run("n.ipynb", ["c0", "c1"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(runner.stateOf("n.ipynb", "c0"), "running");
  assert.equal(runner.stateOf("n.ipynb", "c1"), "queued");
  release();
  await done;
  assert.deepEqual(kernel.ran, ["a", "b"]);
  assert.equal(runner.stateOf("n.ipynb", "c1"), "idle");
});

test("an error stops the cells queued after it", async () => {
  const { kernel, runner, cell } = setup("ok", "boom", "never");
  kernel.scripts.set("boom", ({ onEvent }) => {
    onEvent?.({ type: "error", ename: "ValueError", evalue: "bad", traceback: ["tb"] });
    return { status: "error", executionCount: null, ename: "ValueError", evalue: "bad", traceback: ["tb"] };
  });
  const result = await runner.run("n.ipynb", ["c0", "c1", "c2"]);
  assert.deepEqual(kernel.ran, ["ok", "boom"]);
  assert.deepEqual(result, { ran: 2, status: "error" });
  assert.equal(cell("c1").outputs[0]?.output_type, "error");
  assert.equal(cell("c2").execution_count, null);
  assert.equal(runner.stateOf("n.ipynb", "c2"), "idle");
});

test("markdown cells are skipped and empty code cells do not reach the kernel", async () => {
  const { store, kernel, runner } = setup("", "x");
  store.updateNotebook("n.ipynb", (notebook) => ({ ...notebook, cells: [markdownCell("# hi", "m"), ...notebook.cells] }));
  await runner.run("n.ipynb", ["m", "c0", "c1"]);
  assert.deepEqual(kernel.ran, ["x"]);
});

test("update_display_data reaches a display in an earlier cell", async () => {
  const { kernel, runner, cell } = setup("show", "update");
  kernel.scripts.set("show", ({ onEvent }) => {
    onEvent?.({ type: "display_data", data: { "text/plain": "0%" }, metadata: {}, transient: { display_id: "bar" } });
    return { status: "ok", executionCount: null };
  });
  kernel.scripts.set("update", ({ onEvent }) => {
    onEvent?.({ type: "update_display_data", data: { "text/plain": "100%" }, metadata: {}, transient: { display_id: "bar" } });
    return { status: "ok", executionCount: null };
  });
  await runner.run("n.ipynb", ["c0", "c1"]);
  const shown = cell("c0").outputs[0];
  assert.deepEqual(shown?.output_type === "display_data" && shown.data, { "text/plain": "100%" });
  assert.deepEqual(cell("c1").outputs, []);
});

test("input() waits for an answer from the page", async () => {
  const { kernel, runner, cell } = setup("name = input('Name? ')");
  kernel.scripts.set("name = input('Name? ')", async ({ onInput, onEvent }) => {
    const value = await onInput!({ prompt: "Name? ", password: false });
    onEvent?.({ type: "stream", name: "stdout", text: `got ${value}\n` });
    return { status: "ok", executionCount: null };
  });
  const done = runner.run("n.ipynb", ["c0"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const pending = runner.inputFor("n.ipynb", "c0");
  assert.equal(pending?.prompt, "Name? ");
  runner.answerInput("n.ipynb", "c0", "Ada");
  await done;
  assert.equal(runner.inputFor("n.ipynb", "c0"), null);
  const out = cell("c0").outputs;
  assert.deepEqual(out, [{ output_type: "stream", name: "stdout", text: "Name? Ada\ngot Ada\n" }], "the answer is echoed");
});

test("interrupt drops the queue and forwards to the kernel", async () => {
  const { kernel, runner } = setup("slow", "after");
  let release!: () => void;
  kernel.scripts.set("slow", () => new Promise((resolve) => (release = () => resolve({ status: "ok", executionCount: null }))));
  const done = runner.run("n.ipynb", ["c0", "c1"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  runner.interrupt();
  release();
  await done;
  assert.equal(kernel.interrupted, 1);
  assert.deepEqual(kernel.ran, ["slow"]);
  assert.equal(runner.stateOf("n.ipynb", "c1"), "idle");
});

test("a cell deleted while queued is skipped", async () => {
  const { store, kernel, runner } = setup("a", "b");
  let release!: () => void;
  kernel.scripts.set("a", () => new Promise((resolve) => (release = () => resolve({ status: "ok", executionCount: null }))));
  const done = runner.run("n.ipynb", ["c0", "c1"]);
  await new Promise((resolve) => setTimeout(resolve, 0));
  store.updateNotebook("n.ipynb", (notebook) => ({ ...notebook, cells: notebook.cells.filter((c) => c.id !== "c1") }));
  release();
  await done;
  assert.deepEqual(kernel.ran, ["a"]);
});

test("listeners hear state changes", async () => {
  const { runner } = setup("a");
  let heard = 0;
  runner.subscribe(() => (heard += 1));
  await runner.run("n.ipynb", ["c0"]);
  assert.ok(heard >= 2, "queued/running/idle each notify");
});
