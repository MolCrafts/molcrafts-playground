import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { PLAYGROUND_BRIDGE_PY } from "../src/kernel/bridge_source.ts";

test("the embedded bridge matches py/playground_bridge.py (run npm run gen:py)", () => {
  const source = readFileSync(new URL("../py/playground_bridge.py", import.meta.url), "utf8");
  assert.equal(PLAYGROUND_BRIDGE_PY, source);
});
