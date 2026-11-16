import assert from "node:assert/strict";
import { test } from "node:test";

import { DocumentStore } from "../src/documents.ts";
import { StoreContentsManager } from "../src/kernel/contents.ts";

function setup() {
  const store = new DocumentStore(() => 0);
  return { store, drive: new StoreContentsManager(store) };
}

test("the root lists the store's top level", async () => {
  const { store, drive } = setup();
  store.writeText("data/a.csv", "1\n");
  store.createNotebook("n.ipynb");
  for (const root of ["", "/"]) {
    const model = await drive.get(root, { content: true });
    assert.equal(model.type, "directory");
    assert.deepEqual(
      (model.content as { name: string; type: string }[]).map((child) => [child.name, child.type]),
      [
        ["data", "directory"],
        ["n.ipynb", "notebook"],
      ],
    );
  }
});

test("Python writes land in the store, and store files read back", async () => {
  const { store, drive } = setup();
  await drive.save("/out/result.txt", { type: "file", format: "text", content: "42\n" });
  assert.equal(store.readText("out/result.txt"), "42\n");
  await drive.save("img.png", { type: "file", format: "base64", content: "AA==" });
  assert.equal(store.readFile("img.png").format, "base64");
  const read = await drive.get("out/result.txt", { content: true });
  assert.deepEqual([read.type, read.format, read.content, read.size], ["file", "text", "42\n", 3]);
});

test("mknod then put creates a notebook from its JSON", async () => {
  const { store, drive } = setup();
  await drive.save("made.ipynb", { type: "file" });
  assert.equal(store.stat("made.ipynb")?.kind, "notebook");
  const doc = { nbformat: 4, nbformat_minor: 5, metadata: {}, cells: [{ cell_type: "code", id: "a", source: "1", metadata: {}, outputs: [], execution_count: null }] };
  await drive.save("made.ipynb", { type: "file", format: "text", content: JSON.stringify(doc) });
  assert.equal(store.readNotebook("made.ipynb").cells[0]?.source, "1");
  const model = await drive.get("made.ipynb", { content: true });
  assert.equal(model.format, "json");
  assert.equal((model.content as { cells: unknown[] }).cells.length, 1);
});

test("folders: untitled, rename, delete", async () => {
  const { store, drive } = setup();
  const folder = await drive.newUntitled({ path: "", type: "directory" });
  assert.equal(folder.path, "Untitled Folder");
  await drive.rename(folder.path, "results");
  assert.equal(store.stat("results")?.kind, "directory");
  await drive.delete("results");
  assert.equal(store.has("results"), false);
});

test("a missing path rejects", async () => {
  const { drive } = setup();
  await assert.rejects(drive.get("nope.txt"), /No such file/);
});
