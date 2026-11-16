import assert from "node:assert/strict";
import { mock, test } from "node:test";

import { DocumentStore } from "../src/documents.ts";
import { Autosave, MemorySessionStorage, restoreSession } from "../src/persistence.ts";
import { PlaygroundSession } from "../src/session.ts";

test("changes are written once after a quiet period", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const session = new PlaygroundSession(new DocumentStore());
    const storage = new MemorySessionStorage();
    const autosave = new Autosave(session, storage, { delay: 500, now: () => 7 });
    session.createNotebook("a.ipynb");
    session.store.writeText("b.txt", "b");
    mock.timers.tick(499);
    assert.equal(storage.saves, 0);
    mock.timers.tick(1);
    await autosave.flush();
    assert.equal(storage.saves, 1);
    assert.equal(storage.record?.savedAt, 7);
    assert.deepEqual(storage.record?.layout.panes[0]?.order, ["a.ipynb"]);
  } finally {
    mock.timers.reset();
  }
});

test("flush writes a waiting change at once; dispose flushes and stops", async () => {
  const session = new PlaygroundSession(new DocumentStore());
  const storage = new MemorySessionStorage();
  const autosave = new Autosave(session, storage, { delay: 60_000 });
  session.store.writeText("x.txt", "1");
  await autosave.flush();
  assert.equal(storage.saves, 1);
  await autosave.flush();
  assert.equal(storage.saves, 1, "nothing waiting, nothing written");
  session.store.writeText("x.txt", "2");
  await autosave.dispose();
  assert.equal(storage.saves, 2);
  session.store.writeText("x.txt", "3");
  await autosave.flush();
  assert.equal(storage.saves, 2, "disposed autosave ignores changes");
});

test("a failed write is reported", async () => {
  const session = new PlaygroundSession(new DocumentStore());
  const errors: unknown[] = [];
  const storage = new MemorySessionStorage();
  storage.save = async () => {
    throw new Error("quota");
  };
  const autosave = new Autosave(session, storage, { onError: (error) => errors.push(error) });
  session.store.writeText("x.txt", "1");
  await autosave.flush();
  assert.match(String(errors[0]), /quota/);
});

test("restore brings back files and tabs, skipping missing ones", async () => {
  const session = new PlaygroundSession(new DocumentStore());
  const storage = new MemorySessionStorage();
  const autosave = new Autosave(session, storage);
  session.createNotebook("a.ipynb");
  session.store.writeText("notes/b.md", "# b");
  session.open("notes/b.md");
  session.open("a.ipynb");
  await autosave.flush();
  const record = (await storage.load())!;
  const broken = { ...record, layout: { ...record.layout, panes: [{ ...record.layout.panes[0]!, order: [...record.layout.panes[0]!.order, "gone.txt"] }] } };
  const restored = restoreSession(broken);
  assert.deepEqual(restored.panes[0]?.order, ["a.ipynb", "notes/b.md"]);
  assert.equal(restored.activePath, "a.ipynb");
  assert.equal(restored.store.readText("notes/b.md"), "# b");
});

test("restore keeps a split layout", async () => {
  const session = new PlaygroundSession(new DocumentStore());
  const storage = new MemorySessionStorage();
  const autosave = new Autosave(session, storage);
  session.createNotebook("a.ipynb");
  session.createNotebook("b.ipynb");
  session.move("b.ipynb", { newPane: true });
  await autosave.dispose();
  session.store.writeText("c.txt", "");
  const restored = restoreSession((await storage.load())!);
  assert.deepEqual(restored.panes.map((pane) => pane.order), [["a.ipynb"], ["b.ipynb"]]);
  assert.equal(restored.focusedPaneId, session.focusedPaneId);
  restored.move("a.ipynb", { paneId: restored.panes[1]!.id, index: 0 });
  restored.createNotebook("d.ipynb");
  restored.move("d.ipynb", { newPane: true });
  assert.equal(new Set(restored.panes.map((pane) => pane.id)).size, restored.panes.length, "new pane ids do not collide");
});
