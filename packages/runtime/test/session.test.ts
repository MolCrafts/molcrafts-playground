import assert from "node:assert/strict";
import { test } from "node:test";

import { DocumentStore } from "../src/documents.ts";
import { closeSession, openSession, PlaygroundSession, subscribeSession } from "../src/session.ts";

test("slot subscribers hear the page session open and close", () => {
  closeSession();
  let ticks = 0;
  const stop = subscribeSession(() => {
    ticks += 1;
  });
  openSession();
  closeSession();
  stop();
  assert.equal(ticks, 2, "open, close");
});

test("layout subscribers get a new snapshot per change", () => {
  const session = new PlaygroundSession(new DocumentStore());
  const seen: unknown[] = [];
  session.subscribe(() => seen.push(session.layout));
  session.createNotebook("a.ipynb");
  session.createNotebook("b.ipynb");
  assert.equal(seen.length, 2);
  assert.notEqual(seen[0], seen[1]);
  assert.equal(session.activePath, "b.ipynb");
});

test("text files open; folders do not", () => {
  const session = new PlaygroundSession(new DocumentStore());
  session.store.writeText("src/a.py", "x = 1\n");
  session.open("src/a.py");
  assert.deepEqual(session.panes[0]?.order, ["src/a.py"]);
  assert.throws(() => session.open("src"), /folder/);
  assert.throws(() => session.open("missing.txt"), /not found/);
});

test("a file deleted outside the session closes its tab", () => {
  const session = new PlaygroundSession(new DocumentStore());
  session.store.writeText("out.txt", "1");
  session.open("out.txt");
  session.store.delete("out.txt");
  assert.deepEqual(session.panes[0]?.order, []);
});

test("renaming a folder moves its open tabs", () => {
  const session = new PlaygroundSession(new DocumentStore());
  session.store.writeText("old/a.txt", "a");
  session.store.createNotebook("old/n.ipynb");
  session.open("old/a.txt");
  session.open("old/n.ipynb");
  session.rename("old", "new");
  assert.deepEqual(session.panes[0]?.order, ["new/a.txt", "new/n.ipynb"]);
  assert.equal(session.activePath, "new/n.ipynb");
});

test("one page has one session until it is closed", () => {
  closeSession();
  const first = openSession();
  const path = first.createNotebook();
  assert.equal(openSession(), first);
  assert.deepEqual(openSession().store.walk().map((entry) => entry.path), [path]);
  closeSession();
  const next = openSession();
  assert.notEqual(next, first);
  assert.equal(next.store.walk().length, 0);
  closeSession();
});

test("drag moves a notebook between panes and reorders it", () => {
  closeSession();
  const session = openSession();
  const alpha = session.createNotebook("alpha.ipynb");
  const beta = session.createNotebook("beta.ipynb");
  const gamma = session.createNotebook("gamma.ipynb");
  assert.deepEqual(session.panes[0]?.order, [alpha, beta, gamma]);

  session.move(alpha, { paneId: "pane-1", index: 2 });
  assert.deepEqual(session.panes[0]?.order, [beta, gamma, alpha]);

  session.move(beta, { newPane: true });
  assert.equal(session.panes.length, 2);
  assert.deepEqual(session.panes[0]?.order, [gamma, alpha]);
  assert.deepEqual(session.panes[1]?.order, [beta]);
  assert.equal(session.focusedPaneId, session.panes[1]?.id);

  session.move(alpha, { paneId: session.panes[1]!.id, index: 0 });
  assert.deepEqual(session.panes[0]?.order, [gamma]);
  assert.deepEqual(session.panes[1]?.order, [alpha, beta]);

  session.move(gamma, { paneId: session.panes[1]!.id, index: 1 });
  assert.equal(session.panes.length, 1);
  assert.deepEqual(session.panes[0]?.order, [alpha, gamma, beta]);

  session.move(alpha, { newPane: true });
  session.move(alpha, { newPane: true });
  assert.deepEqual(session.panes.at(-1)?.order, [alpha]);
  closeSession();
});

test("closing the last notebook keeps an empty pane", () => {
  closeSession();
  const session = openSession();
  const path = session.createNotebook("only.ipynb");
  session.close(path);
  assert.equal(session.panes.length, 1);
  assert.deepEqual(session.panes[0]?.order, []);
  assert.equal(session.store.has(path), true);
  closeSession();
});

test("rename and delete follow open tabs", () => {
  closeSession();
  const session = openSession();
  const path = session.createNotebook("old.ipynb");
  const renamed = session.rename(path, "new.ipynb");
  assert.deepEqual(session.panes[0]?.order, [renamed]);
  session.delete(renamed);
  assert.equal(session.store.has(renamed), false);
  assert.deepEqual(session.panes[0]?.order, []);
  closeSession();
});
