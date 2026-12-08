import assert from "node:assert/strict";
import { test } from "node:test";

import { DocumentStore } from "../src/files/store.ts";
import { base64ToBytes, bytesToBase64, DriveLink } from "../src/kernel/drive_link.ts";
import type { DriveChange } from "../src/kernel/protocol.ts";

const text = (data: Uint8Array) => new TextDecoder().decode(data);
const summary = (changes: readonly DriveChange[]) =>
  changes.map((change) => (change.op === "write" ? `write ${change.path} ${text(change.data)}` : `${change.op} ${change.path}`));

test("the snapshot carries every folder, file and notebook", () => {
  const store = new DocumentStore();
  store.writeText("a/b.txt", "hi");
  store.createNotebook("n.ipynb");
  const link = new DriveLink(store);
  const changes = link.snapshot();
  assert.deepEqual(changes.map((change) => `${change.op} ${change.path}`), ["mkdir a", "write a/b.txt", "write n.ipynb"]);
  const notebook = changes.find((change) => change.path === "n.ipynb");
  assert.equal(notebook?.op === "write" && JSON.parse(text(notebook.data)).nbformat, 4);
  assert.deepEqual(link.takeChanges(), [], "the snapshot clears pending changes");
});

test("page changes are batched until taken; deletes and renamed folders included", () => {
  const store = new DocumentStore();
  store.writeText("old/x.txt", "x");
  const link = new DriveLink(store);
  link.snapshot();
  store.writeText("notes.md", "v1");
  store.writeText("notes.md", "v2");
  store.rename("old", "new");
  assert.deepEqual(summary(link.takeChanges()), ["mkdir new", "write new/x.txt x", "write notes.md v2", "delete old"]);
  assert.deepEqual(link.takeChanges(), []);
});

test("Python's changes land in the store and are not sent back", () => {
  const store = new DocumentStore();
  store.writeText("gone.txt", "bye");
  const link = new DriveLink(store);
  link.snapshot();
  const refused = link.apply([
    { op: "mkdir", path: "results" },
    { op: "write", path: "results/out.csv", data: new TextEncoder().encode("a,b\n") },
    { op: "write", path: "results/blob.bin", data: new Uint8Array([0, 255, 7]) },
    { op: "write", path: "results/latin.txt", data: new Uint8Array([0xe9]) },
    { op: "delete", path: "gone.txt" },
  ]);
  assert.deepEqual(refused, []);
  assert.equal(store.readText("results/out.csv"), "a,b\n");
  assert.deepEqual([...base64ToBytes(store.readFile("results/blob.bin").content)], [0, 255, 7]);
  // Not valid UTF-8: kept as bytes even though .txt is a text type.
  assert.equal(store.readFile("results/latin.txt").format, "base64");
  assert.equal(store.has("gone.txt"), false);
  assert.deepEqual(link.takeChanges(), [], "Python's own writes do not echo back");
});

test("a change the store refuses is reported, and the rest still apply", () => {
  const store = new DocumentStore();
  const link = new DriveLink(store);
  const refused = link.apply([
    { op: "write", path: "bad.ipynb", data: new TextEncoder().encode("{not json") },
    { op: "write", path: "ok.txt", data: new TextEncoder().encode("ok") },
  ]);
  assert.equal(refused.length, 1);
  assert.match(refused[0]!, /^bad\.ipynb: /);
  assert.equal(store.readText("ok.txt"), "ok");
});

test("base64 round-trips bytes longer than one conversion chunk", () => {
  const bytes = Uint8Array.from({ length: 70_000 }, (_, index) => (index * 31) % 256);
  assert.deepEqual(base64ToBytes(bytesToBase64(bytes)), bytes);
});

test("Python replacing a folder with a file, or a file with a folder, is applied", () => {
  const store = new DocumentStore();
  store.writeText("dd/x.txt", "x");
  store.writeText("ff", "file");
  const link = new DriveLink(store);
  link.snapshot();
  const refused = link.apply([
    { op: "delete", path: "dd" },
    { op: "delete", path: "ff" },
    { op: "write", path: "dd", data: new TextEncoder().encode("now a file") },
    { op: "mkdir", path: "ff" },
  ]);
  assert.deepEqual(refused, []);
  assert.equal(store.readText("dd"), "now a file");
  assert.equal(store.stat("ff")?.kind, "directory");
  // Without the deletes (an older worker): the kind change still applies.
  link.apply([{ op: "write", path: "ff", data: new TextEncoder().encode("file again") }]);
  assert.equal(store.readText("ff"), "file again");
});

test("a file the page edited while Python ran keeps the page's version", () => {
  const store = new DocumentStore();
  store.writeText("params.txt", "v0");
  store.writeText("dir/a.txt", "a");
  const link = new DriveLink(store);
  link.snapshot();
  store.writeText("params.txt", "edited on the page");
  store.delete("dir");
  const refused = link.apply([
    { op: "write", path: "params.txt", data: new TextEncoder().encode("written by an older run") },
    { op: "write", path: "dir/a.txt", data: new TextEncoder().encode("python") },
    { op: "write", path: "other.txt", data: new TextEncoder().encode("python") },
  ]);
  assert.equal(refused.length, 2);
  assert.equal(store.readText("params.txt"), "edited on the page");
  assert.equal(store.has("dir"), false);
  assert.equal(store.readText("other.txt"), "python");
  assert.deepEqual(summary(link.takeChanges()), ["delete dir", "write params.txt edited on the page"]);
});

test("a UTF-8 byte-order mark survives the round trip", () => {
  const store = new DocumentStore();
  const link = new DriveLink(store);
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, 0x61, 0x2c, 0x62]);
  link.apply([{ op: "write", path: "table.csv", data: bom }]);
  assert.equal(store.readFile("table.csv").format, "text");
  const [change] = link.snapshot();
  assert.deepEqual(change?.op === "write" ? [...change.data] : null, [...bom]);
});
