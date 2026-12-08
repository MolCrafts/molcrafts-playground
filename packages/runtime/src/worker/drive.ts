/**
 * `/drive`: the page's files as Python sees them.
 *
 * The page's store is the source of truth. The worker writes the page's
 * changes into Pyodide's in-memory file system as they arrive, and after
 * every Python run it walks the tree and reports what Python created,
 * changed or deleted. A file counts as changed when its size or
 * modification time differs from the last walk; the page's own writes are
 * recorded on arrival, so they are not reported back. Only folders and
 * regular files are synced; symbolic links stay in Python.
 */

import type { DriveChange } from "../kernel/protocol.ts";

/** The slice of Emscripten's `FS` the drive uses. */
export interface DriveFS {
  mkdirTree(path: string): void;
  writeFile(path: string, data: Uint8Array): void;
  readFile(path: string): Uint8Array;
  readdir(path: string): string[];
  stat(path: string): { mode: number; size: number; mtime: Date | number };
  /** Like `stat`, but a symbolic link is reported as itself. */
  lstat(path: string): { mode: number; size: number; mtime: Date | number };
  isDir(mode: number): boolean;
  isFile(mode: number): boolean;
  unlink(path: string): void;
  rmdir(path: string): void;
  analyzePath(path: string): { exists: boolean };
}

interface Seen {
  readonly dir: boolean;
  readonly size: number;
  readonly mtime: number;
}

/** Written by Python itself, never worth showing in the file browser. */
const IGNORED = new Set(["__pycache__", ".ipynb_checkpoints"]);

function parentOf(path: string): string {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? "" : path.slice(0, cut);
}

export class Drive {
  private manifest = new Map<string, Seen>();
  private readonly fs: DriveFS;
  readonly root: string;

  constructor(fs: DriveFS, root = "/drive") {
    this.fs = fs;
    this.root = root;
    fs.mkdirTree(root);
  }

  /** Write the page's changes. Returns one message per change that failed. */
  apply(changes: readonly DriveChange[]): string[] {
    const errors: string[] = [];
    for (const change of changes) {
      try {
        this.applyOne(change);
      } catch (err) {
        errors.push(`${change.path}: ${err instanceof Error ? err.message || err.name : String(err)}`);
      }
    }
    return errors;
  }

  private applyOne(change: DriveChange): void {
    const target = this.absolute(change.path);
    if (change.op === "delete") {
      this.removeIfPresent(target);
      for (const path of [...this.manifest.keys()]) {
        if (path === change.path || path.startsWith(`${change.path}/`)) this.manifest.delete(path);
      }
      return;
    }
    // A folder replaced by a file of the same name, or the other way round.
    const existing = this.fs.analyzePath(target).exists ? this.fs.lstat(target) : null;
    if (existing && this.fs.isDir(existing.mode) !== (change.op === "mkdir")) this.removeIfPresent(target);
    if (change.op === "mkdir") {
      this.fs.mkdirTree(target);
    } else {
      this.fs.mkdirTree(this.absolute(parentOf(change.path)));
      this.fs.writeFile(target, change.data);
    }
    this.record(change.path);
    for (let dir = parentOf(change.path); dir; dir = parentOf(dir)) this.record(dir);
  }

  /**
   * What changed since the last walk: deletes first, then folders and
   * files, parents before children. An entry that changed kind is deleted
   * and created again.
   */
  collect(): DriveChange[] {
    const seen = new Map<string, Seen>();
    this.walk("", seen);
    const removed = (path: string) => {
      const before = this.manifest.get(path);
      const now = seen.get(path);
      return before !== undefined && (now === undefined || now.dir !== before.dir);
    };
    const deletes: DriveChange[] = [];
    for (const path of this.manifest.keys()) {
      // A deleted folder takes its contents with it: report only the top.
      if (removed(path) && !removed(parentOf(path))) deletes.push({ op: "delete", path });
    }
    const writes: DriveChange[] = [];
    for (const [path, now] of seen) {
      const before = this.manifest.get(path);
      if (now.dir) {
        if (!before?.dir) writes.push({ op: "mkdir", path });
      } else if (!before || before.dir || before.size !== now.size || before.mtime !== now.mtime) {
        writes.push({ op: "write", path, data: this.fs.readFile(this.absolute(path)) });
      }
    }
    this.manifest = seen;
    return [...deletes, ...writes];
  }

  private walk(dir: string, seen: Map<string, Seen>): void {
    for (const name of this.fs.readdir(this.absolute(dir))) {
      if (name === "." || name === ".." || IGNORED.has(name)) continue;
      const path = dir ? `${dir}/${name}` : name;
      const stat = this.fs.lstat(this.absolute(path));
      const isDir = this.fs.isDir(stat.mode);
      if (!isDir && !this.fs.isFile(stat.mode)) continue;
      seen.set(path, { dir: isDir, size: stat.size, mtime: Number(stat.mtime) });
      if (isDir) this.walk(path, seen);
    }
  }

  private record(path: string): void {
    const stat = this.fs.stat(this.absolute(path));
    this.manifest.set(path, { dir: this.fs.isDir(stat.mode), size: stat.size, mtime: Number(stat.mtime) });
  }

  private removeIfPresent(target: string): void {
    if (!this.fs.analyzePath(target).exists) return;
    if (!this.fs.isDir(this.fs.lstat(target).mode)) {
      this.fs.unlink(target);
      return;
    }
    for (const name of this.fs.readdir(target)) {
      if (name !== "." && name !== "..") this.removeIfPresent(`${target}/${name}`);
    }
    this.fs.rmdir(target);
  }

  private absolute(path: string): string {
    return path ? `${this.root}/${path}` : this.root;
  }
}
