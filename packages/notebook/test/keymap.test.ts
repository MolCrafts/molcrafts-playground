import assert from "node:assert/strict";
import { test } from "node:test";

import { CHORD_TIMEOUT_MS, resolveKey, type KeyInput } from "../src/notebook/keymap.ts";

const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput => ({ key: k, shift: false, ctrl: false, meta: false, alt: false, ...mods });

test("run keys work in both modes", () => {
  for (const mode of ["command", "edit"] as const) {
    assert.equal(resolveKey(key("Enter", { shift: true }), mode, null, 0).command, "run-advance");
    assert.equal(resolveKey(key("Enter", { ctrl: true }), mode, null, 0).command, "run");
    assert.equal(resolveKey(key("Enter", { meta: true }), mode, null, 0).command, "run");
    assert.equal(resolveKey(key("Enter", { alt: true }), mode, null, 0).command, "run-insert-below");
  }
});

test("command mode single keys", () => {
  const table: [KeyInput, string][] = [
    [key("Enter"), "edit"],
    [key("a"), "insert-above"],
    [key("b"), "insert-below"],
    [key("x"), "cut"],
    [key("c"), "copy"],
    [key("v"), "paste-below"],
    [key("V", { shift: true }), "paste-above"],
    [key("z"), "undo-delete"],
    [key("y"), "to-code"],
    [key("m"), "to-markdown"],
    [key("r"), "to-raw"],
    [key("3"), "heading-3"],
    [key("ArrowUp"), "select-up"],
    [key("k"), "select-up"],
    [key("j"), "select-down"],
    [key("ArrowDown", { shift: true }), "extend-down"],
    [key("K", { shift: true }), "extend-up"],
    [key("a", { ctrl: true }), "select-all"],
    [key("M", { shift: true }), "merge"],
    [key("o"), "toggle-output"],
    [key("l"), "toggle-line-numbers"],
    [key("h"), "help"],
    [key("s", { meta: true }), "save"],
    [key("C", { ctrl: true, shift: true }), "palette"],
  ];
  for (const [input, command] of table) {
    assert.equal(resolveKey(input, "command", null, 0).command, command, `${input.key} → ${command}`);
  }
});

test("chords: D D deletes, I I interrupts, 0 0 restarts", () => {
  for (const [first, command] of [["d", "delete"], ["i", "interrupt"], ["0", "restart"]] as const) {
    const start = resolveKey(key(first), "command", null, 100);
    assert.equal(start.command, undefined);
    assert.deepEqual(start.pending, { key: first, at: 100 });
    assert.equal(resolveKey(key(first), "command", start.pending, 200).command, command);
  }
});

test("a chord expires and another key breaks it", () => {
  const pending = { key: "d", at: 0 };
  assert.equal(resolveKey(key("d"), "command", pending, CHORD_TIMEOUT_MS + 1).command, undefined);
  const broken = resolveKey(key("j"), "command", pending, 10);
  assert.equal(broken.command, "select-down");
  assert.equal(broken.pending, null);
});

test("edit mode only handles escape, run keys, save, split and palette", () => {
  assert.equal(resolveKey(key("Escape"), "edit", null, 0).command, "command-mode");
  assert.equal(resolveKey(key("-", { ctrl: true, shift: true }), "edit", null, 0).command, "split");
  assert.equal(resolveKey(key("a"), "edit", null, 0).command, undefined);
  assert.equal(resolveKey(key("s", { ctrl: true }), "edit", null, 0).command, "save");
});
