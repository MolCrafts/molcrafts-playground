import assert from "node:assert/strict";
import { test } from "node:test";

import { initialSelection, moveActive, selectAll, selectedIds, selectRange, settle, type SelectionState } from "../src/notebook/selection.ts";

const ids = ["a", "b", "c", "d"];

test("starts on the first cell in command mode", () => {
  assert.deepEqual(initialSelection(ids), { activeId: "a", anchorId: "a", mode: "command" });
  assert.deepEqual(initialSelection([]), { activeId: null, anchorId: null, mode: "command" });
});

test("moving clamps at the edges and collapses the range", () => {
  let state = initialSelection(ids);
  state = moveActive(state, ids, 1);
  assert.deepEqual(selectedIds(state, ids), ["b"]);
  state = moveActive(state, ids, -5);
  assert.equal(state.activeId, "a");
});

test("shift-moving extends from the anchor in either direction", () => {
  let state: SelectionState = { activeId: "b", anchorId: "b", mode: "command" };
  state = moveActive(state, ids, 1, true);
  state = moveActive(state, ids, 1, true);
  assert.deepEqual(selectedIds(state, ids), ["b", "c", "d"]);
  state = moveActive(state, ids, -1, true);
  state = moveActive(state, ids, -1, true);
  state = moveActive(state, ids, -1, true);
  assert.deepEqual(selectedIds(state, ids), ["a", "b"]);
});

test("click-shift selects a range; select all covers every cell", () => {
  const state = selectRange({ activeId: "b", anchorId: "b", mode: "command" }, "d");
  assert.deepEqual(selectedIds(state, ids), ["b", "c", "d"]);
  assert.deepEqual(selectedIds(selectAll(state, ids), ids), ids);
});

test("settle keeps a valid selection after cells change", () => {
  const gone = settle({ activeId: "c", anchorId: "a", mode: "edit" }, ["a", "b", "d"], ["a", "b", "c", "d"]);
  assert.deepEqual(gone, { activeId: "d", anchorId: "d", mode: "command" }, "the next cell takes over");
  const last = settle({ activeId: "d", anchorId: "d", mode: "command" }, ["a", "b"], ids);
  assert.equal(last.activeId, "b");
  const kept = settle({ activeId: "b", anchorId: "a", mode: "edit" }, ids, ids);
  assert.deepEqual(kept, { activeId: "b", anchorId: "a", mode: "edit" });
});
