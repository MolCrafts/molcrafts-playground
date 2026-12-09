import assert from "node:assert/strict";
import { test } from "node:test";

import type { KernelSnapshot, PackageState } from "@molcrafts/playground-runtime";

import { nest, type OutlineItem } from "../src/panels/outline.ts";
import { failureText, startingText } from "../src/workbench/kernelText.ts";

function starting(progress: KernelSnapshot["progress"], packages: PackageState[] = []): KernelSnapshot {
  return { status: "starting", progress, packages, versions: null, failure: null, log: [] };
}

const pkg = (requirement: string, status: PackageState["status"]): PackageState =>
  ({ requirement, status, installed: null, error: null }) as PackageState;

test("starting text names the step, and the package being installed with its place", () => {
  assert.equal(startingText(starting(null)), "Starting");
  assert.equal(startingText(starting({ step: "pyodide", fraction: 0.1 })), "Loading Pyodide");
  assert.equal(startingText(starting({ step: "startup", fraction: 0.9 })), "Running start-up scripts");
  const packages = [pkg("numpy", "installed"), pkg("molcrafts-molpy", "installing"), pkg("ipywidgets", "queued")];
  assert.equal(startingText(starting({ step: "packages", fraction: 0.5 }, packages)), "Installing molcrafts-molpy (2 of 3)");
  assert.equal(startingText(starting({ step: "packages", fraction: 0.5 }, [pkg("numpy", "queued")])), "Installing packages");
});

test("failure text: start failures say could not start; a crash says stopped; tracebacks lose ANSI", () => {
  const pkgFail = failureText({ kind: "package", requirement: "nope", detail: "404" });
  assert.equal(pkgFail.sentence, "The kernel could not start.");
  assert.match(pkgFail.explanation, /^nope could not be installed/);
  assert.equal(pkgFail.detail, "404");

  const script = failureText({ kind: "startup", label: "setup.py", ename: "ValueError", evalue: "bad", traceback: ["\u001b[31mValueError\u001b[0m: bad"] });
  assert.equal(script.detail, "ValueError: bad");
  const bare = failureText({ kind: "startup", label: "setup.py", ename: "ValueError", evalue: "bad", traceback: [] });
  assert.equal(bare.detail, "ValueError: bad");

  assert.equal(failureText({ kind: "kernel", detail: "x" }).sentence, "The kernel could not start.");
  assert.equal(failureText({ kind: "worker", detail: "x" }).sentence, "The kernel stopped.");
  assert.equal(failureText({ kind: "isolation" }).detail, undefined);
});

test("outline nesting: a heading holds the deeper ones after it, up to the next of its level", () => {
  const item = (level: number, text: string): OutlineItem => ({ cellId: text, level, text });
  const tree = nest([item(1, "A"), item(2, "A.1"), item(3, "A.1.a"), item(2, "A.2"), item(1, "B"), item(3, "B.x")]);
  const shape = (nodes: ReturnType<typeof nest>): unknown => nodes.map((node) => [node.item.text, shape(node.children)]);
  assert.deepEqual(shape(tree), [
    ["A", [["A.1", [["A.1.a", []]]], ["A.2", []]]],
    ["B", [["B.x", []]]],
  ]);
  assert.deepEqual(
    nest([item(1, "A"), item(2, "A.1"), item(1, "B")]).map((node) => node.index),
    [0, 2],
  );
});
