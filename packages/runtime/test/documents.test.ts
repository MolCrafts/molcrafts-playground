import assert from "node:assert/strict";
import { test } from "node:test";

import { DocumentError, DocumentStore } from "../src/files/store.ts";
import { codeCell, emptyNotebook } from "../src/notebook/nbformat.ts";
import { DocumentPathError } from "../src/files/paths.ts";

let clock = 1_000;
const tick = () => (clock += 1);

test("lists one directory at a time, folders first", () => {
  const store = new DocumentStore(tick);
  store.writeText("b.txt", "b");
  store.createDirectory("data/raw");
  store.writeText("data/raw/x.csv", "1,2\n");
  store.createNotebook("a.ipynb");
  assert.deepEqual(
    store.list().map((entry) => [entry.name, entry.kind]),
    [
      ["data", "directory"],
      ["a.ipynb", "notebook"],
      ["b.txt", "file"],
    ],
  );
  assert.deepEqual(store.list("data/raw").map((entry) => entry.path), ["data/raw/x.csv"]);
  assert.equal(store.stat("data/raw/x.csv")?.size, 4);
  assert.equal(store.stat("data/raw/x.csv")?.mimetype, "text/csv");
});

test("writing a file creates its parent folders", () => {
  const store = new DocumentStore(tick);
  store.writeText("a/b/c.py", "print(1)\n");
  assert.equal(store.stat("a")?.kind, "directory");
  assert.equal(store.stat("a/b")?.kind, "directory");
  assert.throws(() => store.writeText("a/b/c.py/d", ""), DocumentError);
});

test("untitled names count up per folder and per kind", () => {
  const store = new DocumentStore(tick);
  assert.equal(store.createNotebook(), "Untitled.ipynb");
  assert.equal(store.createNotebook(), "Untitled1.ipynb");
  assert.equal(store.createUntitled("", "file"), "untitled.txt");
  assert.equal(store.createUntitled("", "directory"), "Untitled Folder");
  assert.equal(store.createUntitled("Untitled Folder", "notebook"), "Untitled Folder/Untitled.ipynb");
});

test("notebooks round-trip as objects and as ipynb text", () => {
  const store = new DocumentStore(tick);
  const notebook = { ...emptyNotebook(), cells: [codeCell("x = 1", "c1")] };
  store.writeNotebook("n.ipynb", notebook);
  assert.equal(store.readNotebook("n.ipynb"), notebook, "the store keeps the object it was given");
  const copy = new DocumentStore(tick);
  copy.writeText("n.ipynb", store.readText("n.ipynb"));
  assert.equal(copy.stat("n.ipynb")?.kind, "notebook", "ipynb text becomes a notebook");
  assert.equal(copy.readNotebook("n.ipynb").cells[0]?.source, "x = 1");
});

test("binary files keep base64 and refuse a text read", () => {
  const store = new DocumentStore(tick);
  store.writeBase64("img/logo.png", "iVBORw0KGgo=");
  assert.deepEqual(store.readFile("img/logo.png"), {
    format: "base64",
    content: "iVBORw0KGgo=",
    mimetype: "image/png",
  });
  assert.throws(() => store.readText("img/logo.png"), /binary/);
});

test("rename moves a folder with everything in it", () => {
  const store = new DocumentStore(tick);
  store.writeText("old/a.txt", "a");
  store.createNotebook("old/sub/n.ipynb");
  store.rename("old", "new");
  assert.equal(store.has("old"), false);
  assert.deepEqual(
    store.walk().map((entry) => entry.path),
    ["new", "new/a.txt", "new/sub", "new/sub/n.ipynb"],
  );
  assert.throws(() => store.rename("new", "new/inner"), /inside itself/);
});

test("rename across ipynb converts between notebook and text", () => {
  const store = new DocumentStore(tick);
  store.createNotebook("n.ipynb");
  store.rename("n.ipynb", "n.json");
  assert.equal(store.stat("n.json")?.kind, "file");
  store.rename("n.json", "back.ipynb");
  assert.equal(store.stat("back.ipynb")?.kind, "notebook");
  store.writeText("bad.json", "{");
  assert.throws(() => store.rename("bad.json", "bad.ipynb"), /not valid JSON/);
  assert.equal(store.has("bad.json"), true, "a failed rename leaves the file");
});

test("copy picks a free name next to the original", () => {
  const store = new DocumentStore(tick);
  store.writeText("notes.txt", "n");
  assert.equal(store.copy("notes.txt"), "notes-Copy1.txt");
  assert.equal(store.copy("notes.txt"), "notes-Copy2.txt");
  assert.equal(store.readText("notes-Copy2.txt"), "n");
});

test("delete removes a folder recursively", () => {
  const store = new DocumentStore(tick);
  store.writeText("d/e/f.txt", "f");
  store.delete("d");
  assert.deepEqual(store.walk(), []);
  assert.throws(() => store.delete("d"), DocumentError);
});

test("rejects traversal", () => {
  const store = new DocumentStore(tick);
  assert.throws(() => store.writeText("../x.txt", ""), DocumentPathError);
});

test("listeners hear each change; a no-op write is silent", () => {
  const store = new DocumentStore(tick);
  const heard: string[][] = [];
  store.subscribe((paths) => heard.push([...paths]));
  store.writeText("a.txt", "a");
  const notebook = emptyNotebook();
  store.writeNotebook("n.ipynb", notebook);
  store.writeNotebook("n.ipynb", notebook);
  store.rename("a.txt", "b.txt");
  assert.deepEqual(heard, [["a.txt"], ["n.ipynb"], ["a.txt", "b.txt"]]);
  assert.equal(store.version, 3);
});

test("a snapshot restores contents and times", () => {
  const store = new DocumentStore(tick);
  store.writeText("a/b.txt", "b");
  store.writeBase64("c.png", "AA==");
  store.createNotebook("n.ipynb");
  const again = DocumentStore.fromSnapshot(JSON.parse(JSON.stringify(store.toSnapshot())), tick);
  assert.deepEqual(again.walk(), store.walk());
  assert.equal(again.readText("a/b.txt"), "b");
  assert.throws(() => DocumentStore.fromSnapshot({ version: 99, entries: [] }), /snapshot version/);
});
