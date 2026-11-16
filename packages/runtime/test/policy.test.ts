import assert from "node:assert/strict";
import { test } from "node:test";

import { molvisPluginPolicy, PYODIDE_INDEX_URL, standalonePolicy } from "../src/policy.ts";

test("the site installs the latest science packages on Pyodide 314.0.6", () => {
  const policy = standalonePolicy();
  assert.equal(policy.pyodideIndexUrl, "https://cdn.jsdelivr.net/pyodide/v314.0.6/full/");
  assert.equal(policy.pyodideIndexUrl, PYODIDE_INDEX_URL);
  assert.deepEqual(policy.pyodidePackages, ["micropip", "numpy", "pyyaml", "rich"]);
  assert.deepEqual(policy.micropipRequirements, [
    "molcrafts-molrs",
    "molcrafts-molpy",
    "molcrafts-molvis",
  ]);
  assert.equal(policy.bootstrap.length, 0);
  assert.equal(policy.micropipRequirements.some((name) => name.includes("==")), false);
});

test("the MolVis plugin pins molvis and keeps the stage bootstrap", () => {
  const policy = molvisPluginPolicy("0.2.0", [{ label: "RPC bridge", source: "print(1)\n" }]);
  assert.equal(policy.micropipRequirements[2], "molcrafts-molvis==0.2.0");
  assert.equal(policy.micropipRequirements[0], "molcrafts-molrs");
  assert.equal(policy.bootstrap[0]?.label, "RPC bridge");
  assert.throws(() => molvisPluginPolicy("==0.2.0"), Error);
});
