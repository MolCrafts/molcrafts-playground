import assert from "node:assert/strict";
import { test } from "node:test";

import {
  codeCell,
  DocumentStore,
  emptyNotebook,
  markdownCell,
  NotebookRunner,
  type ExecuteReply,
  type ExecutionKernel,
} from "@molcrafts/playground-runtime";

import { CellClipboard, NotebookActions, type ViewState } from "../src/notebook/actions.ts";

class RecordingKernel implements ExecutionKernel {
  readonly ran: string[] = [];
  interrupted = 0;
  async execute(code: string): Promise<ExecuteReply> {
    this.ran.push(code);
    return { status: "ok", executionCount: this.ran.length };
  }
  interrupt(): void {
    this.interrupted += 1;
  }
}

function setup(...sources: string[]) {
  const store = new DocumentStore(() => 0);
  store.writeNotebook("n.ipynb", { ...emptyNotebook(), cells: sources.map((source, i) => codeCell(source, `c${i}`)) });
  const kernel = new RecordingKernel();
  const runner = new NotebookRunner(store, kernel);
  const clipboard = new CellClipboard();
  const actions = new NotebookActions(store, runner, clipboard, "n.ipynb");
  const view = (activeId: string, anchorId = activeId): ViewState => ({
    selection: { activeId, anchorId, mode: "command" },
    unrendered: new Set(),
    lineNumbers: false,
  });
  const ids = () => store.readNotebook("n.ipynb").cells.map((cell) => cell.id);
  const sourcesNow = () => store.readNotebook("n.ipynb").cells.map((cell) => cell.source);
  return { store, kernel, runner, clipboard, actions, view, ids, sourcesNow };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("shift+enter runs and selects the next cell; on the last cell it adds one in edit mode", async () => {
  const { kernel, actions, view, ids } = setup("a", "b");
  const first = actions.apply("run-advance", view("c0")).view;
  assert.equal(first.selection.activeId, "c1");
  const last = actions.apply("run-advance", first).view;
  await settle();
  assert.deepEqual(kernel.ran, ["a", "b"]);
  assert.equal(ids().length, 3);
  assert.equal(last.selection.activeId, ids()[2]);
  assert.equal(last.selection.mode, "edit");
});

test("insert above and below, then delete and undo", () => {
  const { actions, view, ids } = setup("a", "b");
  let state = actions.apply("insert-below", view("c0")).view;
  const added = state.selection.activeId!;
  assert.deepEqual(ids(), ["c0", added, "c1"]);
  state = actions.apply("delete", state).view;
  assert.deepEqual(ids(), ["c0", "c1"]);
  assert.equal(state.selection.activeId, "c1", "the next cell takes the selection");
  actions.apply("undo-delete", state);
  assert.equal(ids().length, 3);
  assert.equal(ids()[1] !== "c1", true, "restored cell sits where it was");
});

test("cut and paste move cells, with fresh ids", () => {
  const { actions, view, ids, sourcesNow } = setup("a", "b", "c");
  const cut = actions.apply("cut", view("c0", "c1")).view;
  assert.deepEqual(sourcesNow(), ["c"]);
  actions.apply("paste-below", cut);
  assert.deepEqual(sourcesNow(), ["c", "a", "b"]);
  assert.equal(new Set(ids()).size, 3);
});

test("copy in one notebook pastes into another", () => {
  const a = setup("x");
  a.actions.apply("copy", a.view("c0"));
  a.store.writeNotebook("other.ipynb", { ...emptyNotebook(), cells: [codeCell("", "o0")] });
  const other = new NotebookActions(a.store, a.runner, a.clipboard, "other.ipynb");
  other.apply("paste-above", a.view("o0"));
  assert.deepEqual(a.store.readNotebook("other.ipynb").cells.map((cell) => cell.source), ["x", ""]);
});

test("markdown: converting leaves it unrendered until run", () => {
  const { actions, view, store } = setup("# hi");
  const state = actions.apply("to-markdown", view("c0")).view;
  assert.equal(store.readNotebook("n.ipynb").cells[0]?.cell_type, "markdown");
  assert.equal(state.unrendered.has("c0"), true);
  const ran = actions.apply("run", state).view;
  assert.equal(ran.unrendered.has("c0"), false);
});

test("enter on a markdown cell edits its source", () => {
  const { actions, view, store } = setup();
  store.writeNotebook("n.ipynb", { ...emptyNotebook(), cells: [markdownCell("text", "m")] });
  const state = actions.apply("edit", view("m")).view;
  assert.equal(state.selection.mode, "edit");
  assert.equal(state.unrendered.has("m"), true);
});

test("heading keys set the level and replace an existing one", () => {
  const { actions, view, sourcesNow } = setup("Title");
  actions.apply("heading-2", view("c0"));
  assert.deepEqual(sourcesNow(), ["## Title"]);
  actions.apply("heading-4", view("c0"));
  assert.deepEqual(sourcesNow(), ["#### Title"]);
});

test("shift+m merges with the cell below when one is selected", () => {
  const { actions, view, sourcesNow } = setup("a", "b", "c");
  actions.apply("merge", view("c0"));
  assert.deepEqual(sourcesNow(), ["a\n\nb", "c"]);
});

test("o toggles outputs_hidden metadata", () => {
  const { actions, view, store } = setup("a");
  actions.apply("toggle-output", view("c0"));
  assert.deepEqual(store.readNotebook("n.ipynb").cells[0]?.metadata, { jupyter: { outputs_hidden: true } });
  actions.apply("toggle-output", view("c0"));
  assert.deepEqual(store.readNotebook("n.ipynb").cells[0]?.metadata, { jupyter: { outputs_hidden: false } });
});

test("restart asks the view first; interrupt goes to the runner", () => {
  const { actions, view, kernel } = setup("a");
  assert.equal(actions.apply("restart", view("c0")).effect, "confirm-restart");
  actions.apply("interrupt", view("c0"));
  assert.equal(kernel.interrupted, 1);
});

test("split at the cursor selects the second half in edit mode", () => {
  const { actions, view, sourcesNow } = setup("one\ntwo");
  const state = actions.splitAt({ ...view("c0"), selection: { activeId: "c0", anchorId: "c0", mode: "edit" } }, 4);
  assert.deepEqual(sourcesNow(), ["one", "two"]);
  assert.equal(state.selection.mode, "edit");
  assert.notEqual(state.selection.activeId, "c0");
});

test("duplicate inserts a copy below and selects it", () => {
  const { actions, view, ids, sourcesNow } = setup("a", "b");
  const state = actions.duplicate(view("c0"), "c0");
  assert.deepEqual(sourcesNow(), ["a", "a", "b"]);
  assert.equal(state.selection.activeId, ids()[1]);
  assert.notEqual(ids()[1], "c0");
});
