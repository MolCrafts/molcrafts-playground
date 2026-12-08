/**
 * The files of one playground session.
 *
 * A tree of folders, notebooks and files under one root. The file browser,
 * the notebook views and the kernel drive (Python's `open`) all read and
 * write here. Notebooks are kept as objects; every other file is text or
 * base64. Listeners hear the paths each change touched, so a view or the
 * autosave can react without polling.
 */

import { parseIpynb, serializeIpynb, toIpynbDocument, type IpynbDocument } from "../notebook/ipynb.ts";
import { guessMimetype } from "./mimetypes.ts";
import { emptyNotebook, type Notebook } from "../notebook/nbformat.ts";
import { normalizePath } from "./paths.ts";

export class DocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentError";
  }
}

export type EntryKind = "directory" | "notebook" | "file";
export type FileFormat = "text" | "base64";

export interface ContentEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: EntryKind;
  readonly created: number;
  readonly modified: number;
  /** Bytes. Folders are 0. */
  readonly size: number;
  readonly mimetype: string;
}

export interface FileContent {
  readonly format: FileFormat;
  readonly content: string;
  readonly mimetype: string;
}

type Times = { readonly created: number; readonly modified: number };
type Entry =
  | (Times & { readonly kind: "directory" })
  | (Times & { readonly kind: "notebook"; readonly notebook: Notebook })
  | (Times & { readonly kind: "file"; readonly file: FileContent });

export type StoreListener = (paths: readonly string[]) => void;

const SNAPSHOT_VERSION = 1;

type SnapshotEntry =
  | (Times & { path: string; kind: "directory" })
  | (Times & { path: string; kind: "notebook"; ipynb: IpynbDocument })
  | (Times & { path: string; kind: "file"; format: FileFormat; content: string; mimetype: string });

export interface StoreSnapshot {
  readonly version: number;
  readonly entries: readonly SnapshotEntry[];
}

const UNTITLED: Record<EntryKind, (index: number) => string> = {
  notebook: (index) => `Untitled${index === 0 ? "" : index}.ipynb`,
  file: (index) => `untitled${index === 0 ? "" : index}.txt`,
  directory: (index) => `Untitled Folder${index === 0 ? "" : ` ${index}`}`,
};

const encoder = new TextEncoder();

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

function parentOf(path: string): string {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? "" : path.slice(0, cut);
}

function join(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

function isNotebookPath(path: string): boolean {
  return path.endsWith(".ipynb");
}

function base64Size(content: string): number {
  const padding = content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((content.length * 3) / 4) - padding);
}

function compareEntries(a: ContentEntry, b: ContentEntry): number {
  if ((a.kind === "directory") !== (b.kind === "directory")) return a.kind === "directory" ? -1 : 1;
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
}

export class DocumentStore {
  private entries = new Map<string, Entry>();
  private readonly listeners = new Set<StoreListener>();
  private changes = 0;
  private readonly notebookSizes = new WeakMap<Notebook, number>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** Bumps on every change. Views can key a re-render on it. */
  get version(): number {
    return this.changes;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  // ── read ───────────────────────────────────────────────────────────────

  has(path: string): boolean {
    return this.entries.has(normalizePath(path));
  }

  stat(path: string): ContentEntry | null {
    const key = normalizePath(path);
    const entry = this.entries.get(key);
    return entry ? this.describe(key, entry) : null;
  }

  /** Direct children of a folder (`""` is the root), folders first. */
  list(dir = ""): ContentEntry[] {
    const key = dir === "" ? "" : normalizePath(dir);
    if (key !== "" && this.entries.get(key)?.kind !== "directory") {
      throw new DocumentError(`not a folder: ${key}`);
    }
    return [...this.entries]
      .filter(([path]) => parentOf(path) === key)
      .map(([path, entry]) => this.describe(path, entry))
      .sort(compareEntries);
  }

  /** Every entry, sorted by path. */
  walk(): ContentEntry[] {
    return [...this.entries.keys()].sort().map((path) => this.describe(path, this.entries.get(path)!));
  }

  readNotebook(path: string): Notebook {
    const key = normalizePath(path);
    const entry = this.require(key);
    if (entry.kind !== "notebook") throw new DocumentError(`not a notebook: ${key}`);
    return entry.notebook;
  }

  readFile(path: string): FileContent {
    const key = normalizePath(path);
    const entry = this.require(key);
    if (entry.kind === "notebook") {
      return { format: "text", content: serializeIpynb(entry.notebook), mimetype: guessMimetype(key) };
    }
    if (entry.kind === "directory") throw new DocumentError(`is a folder: ${key}`);
    return entry.file;
  }

  /** Text of a file, or the ipynb JSON of a notebook. */
  readText(path: string): string {
    const file = this.readFile(path);
    if (file.format !== "text") throw new DocumentError(`binary file, not text: ${normalizePath(path)}`);
    return file.content;
  }

  // ── write ──────────────────────────────────────────────────────────────

  createDirectory(path: string): string {
    const key = normalizePath(path);
    const existing = this.entries.get(key);
    if (existing?.kind === "directory") return key;
    if (existing) throw new DocumentError(`already exists: ${key}`);
    const touched = this.ensureParents(key);
    this.put(key, { kind: "directory", ...this.times(key) });
    this.emit([...touched, key]);
    return key;
  }

  /** A blank notebook at `path`, or `UntitledN.ipynb` at the root. */
  createNotebook(path?: string): string {
    if (path === undefined) return this.createUntitled("", "notebook");
    const key = normalizePath(path);
    if (!isNotebookPath(key)) throw new DocumentError(`not a notebook name: ${key}`);
    if (this.entries.has(key)) throw new DocumentError(`already exists: ${key}`);
    this.writeNotebook(key, emptyNotebook());
    return key;
  }

  /** JupyterLab's New: `Untitled.ipynb`, `untitled.txt`, `Untitled Folder`. */
  createUntitled(dir: string, kind: EntryKind): string {
    const parent = dir === "" ? "" : normalizePath(dir);
    let index = 0;
    while (this.entries.has(join(parent, UNTITLED[kind](index)))) index += 1;
    const path = join(parent, UNTITLED[kind](index));
    if (kind === "directory") this.createDirectory(path);
    else if (kind === "notebook") this.writeNotebook(path, emptyNotebook());
    else this.writeText(path, "");
    return path;
  }

  writeNotebook(path: string, notebook: Notebook): void {
    const key = normalizePath(path);
    if (!isNotebookPath(key)) throw new DocumentError(`not a notebook name: ${key}`);
    const existing = this.entries.get(key);
    if (existing?.kind === "notebook" && existing.notebook === notebook) return;
    if (existing && existing.kind !== "notebook") throw new DocumentError(`not a notebook: ${key}`);
    const touched = this.ensureParents(key);
    this.put(key, { kind: "notebook", notebook, ...this.times(key) });
    this.emit([...touched, key]);
  }

  /** Read, transform, write. A transform that returns its input writes nothing. */
  updateNotebook(path: string, update: (notebook: Notebook) => Notebook): Notebook {
    const next = update(this.readNotebook(path));
    this.writeNotebook(path, next);
    return next;
  }

  /** Text into `path`. ipynb text becomes a notebook; bad JSON throws. */
  writeText(path: string, text: string): void {
    const key = normalizePath(path);
    if (isNotebookPath(key)) {
      this.writeNotebook(key, parseIpynb(text));
      return;
    }
    this.writeFile(key, { format: "text", content: text, mimetype: guessMimetype(key) });
  }

  writeBase64(path: string, content: string, mimetype?: string): void {
    const key = normalizePath(path);
    this.writeFile(key, { format: "base64", content, mimetype: mimetype ?? guessMimetype(key, "base64") });
  }

  /** Move or rename. Folders move with their contents. */
  rename(from: string, to: string): string {
    const source = normalizePath(from);
    const target = normalizePath(to);
    if (source === target) return target;
    const entry = this.require(source);
    if (this.entries.has(target)) throw new DocumentError(`already exists: ${target}`);
    if (target.startsWith(`${source}/`)) throw new DocumentError(`cannot move ${source} inside itself`);
    const moved = this.converted(entry, source, target);
    const touched = this.ensureParents(target);
    const next = new Map<string, Entry>();
    const paths: string[] = [...touched];
    for (const [path, value] of this.entries) {
      if (path === source) {
        next.set(target, moved);
        paths.push(source, target);
      } else if (path.startsWith(`${source}/`)) {
        next.set(target + path.slice(source.length), value);
      } else {
        next.set(path, value);
      }
    }
    this.entries = next;
    this.emit(paths);
    return target;
  }

  /** Duplicate next to the original: `name-Copy1.ext`. Folders are not copied. */
  copy(path: string): string {
    const source = normalizePath(path);
    const entry = this.require(source);
    if (entry.kind === "directory") throw new DocumentError(`cannot copy a folder: ${source}`);
    const name = nameOf(source);
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : "";
    let index = 1;
    while (this.entries.has(join(parentOf(source), `${stem}-Copy${index}${ext}`))) index += 1;
    const target = join(parentOf(source), `${stem}-Copy${index}${ext}`);
    const at = this.now();
    this.put(target, { ...entry, created: at, modified: at });
    this.emit([target]);
    return target;
  }

  /** Delete a file, or a folder and everything in it. */
  delete(path: string): void {
    const key = normalizePath(path);
    this.require(key);
    const removed = [...this.entries.keys()].filter((item) => item === key || item.startsWith(`${key}/`));
    for (const item of removed) this.entries.delete(item);
    this.emit(removed);
  }

  // ── persistence ────────────────────────────────────────────────────────

  toSnapshot(): StoreSnapshot {
    return {
      version: SNAPSHOT_VERSION,
      entries: [...this.entries].map(([path, entry]): SnapshotEntry => {
        const times = { created: entry.created, modified: entry.modified };
        if (entry.kind === "directory") return { path, kind: "directory", ...times };
        if (entry.kind === "notebook") return { path, kind: "notebook", ipynb: toIpynbDocument(entry.notebook), ...times };
        return { path, kind: "file", ...entry.file, ...times };
      }),
    };
  }

  static fromSnapshot(snapshot: StoreSnapshot, now?: () => number): DocumentStore {
    if (snapshot.version !== SNAPSHOT_VERSION) {
      throw new DocumentError(`snapshot version ${snapshot.version} is not ${SNAPSHOT_VERSION}`);
    }
    const store = new DocumentStore(now);
    for (const item of snapshot.entries) {
      const key = normalizePath(item.path);
      const times = { created: item.created, modified: item.modified };
      if (item.kind === "directory") store.entries.set(key, { kind: "directory", ...times });
      else if (item.kind === "notebook") store.entries.set(key, { kind: "notebook", notebook: parseIpynb(item.ipynb), ...times });
      else store.entries.set(key, { kind: "file", file: { format: item.format, content: item.content, mimetype: item.mimetype }, ...times });
    }
    return store;
  }

  // ── internals ──────────────────────────────────────────────────────────

  private writeFile(key: string, file: FileContent): void {
    const existing = this.entries.get(key);
    if (existing && existing.kind !== "file") throw new DocumentError(`not a file: ${key}`);
    if (existing?.kind === "file" && existing.file.content === file.content && existing.file.format === file.format) return;
    const touched = this.ensureParents(key);
    this.put(key, { kind: "file", file, ...this.times(key) });
    this.emit([...touched, key]);
  }

  /** The entry as it will look under `target`, converting across `.ipynb`. */
  private converted(entry: Entry, source: string, target: string): Entry {
    if (entry.kind === "directory" || isNotebookPath(source) === isNotebookPath(target)) return entry;
    const times = { created: entry.created, modified: this.now() };
    if (entry.kind === "notebook") {
      return { kind: "file", file: { format: "text", content: serializeIpynb(entry.notebook), mimetype: guessMimetype(target) }, ...times };
    }
    if (entry.file.format !== "text") throw new DocumentError(`binary file cannot become a notebook: ${source}`);
    return { kind: "notebook", notebook: parseIpynb(entry.file.content), ...times };
  }

  /** mkdir -p for the parents of `key`. Returns the folders it made. */
  private ensureParents(key: string): string[] {
    const made: string[] = [];
    const parts = key.split("/").slice(0, -1);
    for (let index = 1; index <= parts.length; index += 1) {
      const dir = parts.slice(0, index).join("/");
      const entry = this.entries.get(dir);
      if (!entry) {
        const at = this.now();
        this.entries.set(dir, { kind: "directory", created: at, modified: at });
        made.push(dir);
      } else if (entry.kind !== "directory") {
        throw new DocumentError(`not a folder: ${dir}`);
      }
    }
    return made;
  }

  private times(key: string): Times {
    const at = this.now();
    return { created: this.entries.get(key)?.created ?? at, modified: at };
  }

  private put(key: string, entry: Entry): void {
    if (this.entries.get(key)?.kind === "directory" && entry.kind !== "directory") {
      throw new DocumentError(`is a folder: ${key}`);
    }
    this.entries.set(key, entry);
  }

  private require(key: string): Entry {
    const entry = this.entries.get(key);
    if (!entry) throw new DocumentError(`not found: ${key}`);
    return entry;
  }

  private describe(path: string, entry: Entry): ContentEntry {
    const base = { path, name: nameOf(path), kind: entry.kind, created: entry.created, modified: entry.modified };
    if (entry.kind === "directory") return { ...base, size: 0, mimetype: "inode/directory" };
    if (entry.kind === "notebook") return { ...base, size: this.notebookSize(entry.notebook), mimetype: guessMimetype(path) };
    const size = entry.file.format === "text" ? encoder.encode(entry.file.content).length : base64Size(entry.file.content);
    return { ...base, size, mimetype: entry.file.mimetype };
  }

  private notebookSize(notebook: Notebook): number {
    let size = this.notebookSizes.get(notebook);
    if (size === undefined) {
      size = encoder.encode(serializeIpynb(notebook)).length;
      this.notebookSizes.set(notebook, size);
    }
    return size;
  }

  private emit(paths: readonly string[]): void {
    this.changes += 1;
    for (const listener of this.listeners) {
      try {
        listener(paths);
      } catch {
        /* one view must not break the others */
      }
    }
  }
}
