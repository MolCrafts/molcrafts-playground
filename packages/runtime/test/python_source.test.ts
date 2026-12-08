import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { PLAYGROUND_KERNEL_SOURCES } from "../src/worker/python_source.ts";

test("the worker ships the Python in py/playground_kernel (run npm run gen:py)", () => {
  const dir = new URL("../py/playground_kernel/", import.meta.url);
  const onDisk = Object.fromEntries(
    readdirSync(dir)
      .filter((name) => name.endsWith(".py"))
      .map((name) => [`playground_kernel/${name}`, readFileSync(new URL(name, dir), "utf8")]),
  );
  assert.deepEqual(PLAYGROUND_KERNEL_SOURCES, onDisk);
});
