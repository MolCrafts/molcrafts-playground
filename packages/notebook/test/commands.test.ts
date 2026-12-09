import assert from "node:assert/strict";
import { test } from "node:test";

import { CommandRegistry, type Command } from "../src/commands.ts";

const command = (id: string, run = () => {}): Command => ({ id, label: id, category: "Cell", run });

test("registered commands run by id and leave on dispose", () => {
  const registry = new CommandRegistry();
  let ran = 0;
  const dispose = registry.register([command("a", () => (ran += 1)), command("b")]);
  assert.equal(registry.execute("a"), true);
  assert.equal(ran, 1);
  assert.deepEqual(registry.list().map((c) => c.id), ["a", "b"]);
  dispose();
  assert.equal(registry.execute("a"), false);
  assert.deepEqual(registry.list(), []);
});

test("a later registration of the same id wins, and the earlier dispose leaves it", () => {
  const registry = new CommandRegistry();
  const first = registry.register([command("run-all", () => {})]);
  let second = 0;
  registry.register([command("run-all", () => (second += 1))]);
  first();
  registry.execute("run-all");
  assert.equal(second, 1, "disposing the old notebook does not remove the new one's command");
});

test("the list snapshot is stable between changes", () => {
  const registry = new CommandRegistry();
  registry.register([command("a")]);
  assert.equal(registry.list(), registry.list());
  let heard = 0;
  registry.subscribe(() => (heard += 1));
  registry.register([command("b")]);
  assert.equal(heard, 1);
});
