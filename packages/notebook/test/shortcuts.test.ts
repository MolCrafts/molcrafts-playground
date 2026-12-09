import assert from "node:assert/strict";
import { test } from "node:test";

import { isApplePlatform, shortcutKeys, shortcutText } from "../src/shortcuts.ts";

test("Mod is Cmd on Apple platforms and Ctrl elsewhere", () => {
  assert.deepEqual(shortcutKeys("Mod+Shift+C", true), ["⌘", "⇧", "C"]);
  assert.deepEqual(shortcutKeys("Mod+Shift+C", false), ["Ctrl", "Shift", "C"]);
  assert.equal(shortcutText("Mod+Shift+C", true), "⌘⇧C");
  assert.equal(shortcutText("Mod+Shift+C", false), "Ctrl+Shift+C");
});

test("keys pressed in turn stay separate steps", () => {
  assert.deepEqual(shortcutKeys("D D", false), ["D", "D"]);
  assert.equal(shortcutText("0 0", false), "0, 0");
  assert.equal(shortcutText("Shift+Enter", true), "⇧↩");
});

test("platform detection", () => {
  assert.equal(isApplePlatform("MacIntel"), true);
  assert.equal(isApplePlatform("iPhone"), true);
  assert.equal(isApplePlatform("Win32"), false);
  assert.equal(isApplePlatform("Linux x86_64"), false);
});
