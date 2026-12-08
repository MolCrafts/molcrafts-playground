import assert from "node:assert/strict";
import { test } from "node:test";

import { parseRequirements, readSettings, SettingsStore, type Settings } from "../src/settings.ts";

const DEFAULTS: Settings = {
  theme: "system",
  codeFontSize: 14,
  lineNumbers: false,
  wrapLines: true,
  requirements: ["molcrafts-molpy"],
  restartOnPackageChange: true,
};

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  return { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), items };
}

test("requirements: one per line, comments and blank lines dropped", () => {
  assert.deepEqual(parseRequirements("molcrafts-molpy==0.20.0\n\n  # pinned for the course\nipywidgets  # widgets\n"), [
    "molcrafts-molpy==0.20.0",
    "ipywidgets",
  ]);
});

test("saved settings are taken field by field; invalid fields fall back", () => {
  const saved = { theme: "dark", codeFontSize: 99, lineNumbers: "yes", wrapLines: false, requirements: ["a", 3], extra: 1 };
  assert.deepEqual(readSettings(saved, DEFAULTS), { ...DEFAULTS, theme: "dark", wrapLines: false });
  assert.deepEqual(readSettings("not an object", DEFAULTS), DEFAULTS);
});

test("the store loads what was saved and saves each change", () => {
  const storage = memory({ key: JSON.stringify({ theme: "light", codeFontSize: 16 }) });
  const store = new SettingsStore(DEFAULTS, storage, "key");
  assert.equal(store.get().theme, "light");
  assert.equal(store.get().codeFontSize, 16);
  let calls = 0;
  store.subscribe(() => (calls += 1));
  store.update({ requirements: ["molcrafts-molpy", "ipywidgets"] });
  assert.equal(calls, 1);
  assert.deepEqual(JSON.parse(storage.items.get("key")!).requirements, ["molcrafts-molpy", "ipywidgets"]);
  store.update({ requirements: ["molcrafts-molpy", "ipywidgets"] });
  assert.equal(calls, 1, "an equal list is not a change");
});

test("an invalid update is refused and a corrupt entry gives the defaults", () => {
  const store = new SettingsStore(DEFAULTS, memory({ key: "{not json" }), "key");
  assert.deepEqual(store.get(), DEFAULTS);
  store.update({ codeFontSize: 3 });
  assert.equal(store.get().codeFontSize, 14);
});
