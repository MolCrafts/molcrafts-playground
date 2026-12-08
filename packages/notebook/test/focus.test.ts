import assert from "node:assert/strict";
import { test } from "node:test";

import { NotebookFocus } from "../src/notebook/focus.ts";

test("focus changes notify once per real change and clear only their own path", () => {
  const focus = new NotebookFocus();
  let calls = 0;
  focus.subscribe(() => (calls += 1));
  const state = { path: "a.ipynb", cellId: "c1", mode: "edit" as const, cursor: { line: 1, column: 3 } };
  focus.set(state);
  focus.set({ ...state, cursor: { line: 1, column: 3 } });
  assert.equal(calls, 1);
  focus.set({ ...state, cursor: { line: 2, column: 1 } });
  assert.equal(calls, 2);
  focus.clear("b.ipynb");
  assert.equal(focus.get()?.path, "a.ipynb");
  focus.clear("a.ipynb");
  assert.equal(focus.get(), null);
});

test("reveal reaches the view of that notebook, and a replaced view's stop leaves the new one", () => {
  const focus = new NotebookFocus();
  const shown: string[] = [];
  const stopOld = focus.onReveal("a.ipynb", (id) => shown.push(`old:${id}`));
  focus.onReveal("a.ipynb", (id) => shown.push(`new:${id}`));
  stopOld();
  assert.equal(focus.reveal("a.ipynb", "c2"), true);
  assert.equal(focus.reveal("b.ipynb", "c2"), false);
  assert.deepEqual(shown, ["new:c2"]);
});
