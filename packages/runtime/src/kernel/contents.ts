/**
 * The kernel drive, backed by the session's {@link DocumentStore}.
 *
 * With `mountDrive`, the Pyodide worker mounts `/drive` and forwards file
 * system calls here. Python's `open("data.csv")` and the file browser then
 * see the same files. Only the calls the drive makes are implemented:
 * `get`, `save`, `delete`, `rename`, and `newUntitled` for folders.
 */

import type { Contents } from "@jupyterlab/services";
import { Signal, type ISignal } from "@lumino/signaling";

import type { ContentEntry, DocumentStore } from "../documents.ts";
import { toIpynbDocument } from "../ipynb.ts";
import { normalizePath } from "../paths.ts";

function storePath(path: string): string {
  const trimmed = path.replace(/^\/+/, "").replace(/\/+$/, "");
  return trimmed === "" ? "" : normalizePath(trimmed);
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function unsupported(name: string): never {
  throw new Error(`the playground drive does not support ${name}`);
}

export class StoreContentsManager implements Contents.IManager {
  readonly serverSettings = {} as Contents.IManager["serverSettings"];
  readonly isDisposed = false;
  private readonly changed = new Signal<this, Contents.IChangedArgs>(this);
  private readonly store: DocumentStore;

  constructor(store: DocumentStore) {
    this.store = store;
  }

  get fileChanged(): ISignal<Contents.IManager, Contents.IChangedArgs> {
    return this.changed as unknown as ISignal<Contents.IManager, Contents.IChangedArgs>;
  }

  async get(path: string, options?: Contents.IFetchOptions): Promise<Contents.IModel> {
    const key = storePath(path);
    const withContent = options?.content !== false;
    if (key === "") return this.directoryModel("", withContent);
    const entry = this.store.stat(key);
    if (!entry) throw new Error(`No such file or directory: ${key}`);
    if (entry.kind === "directory") return this.directoryModel(key, withContent, entry);
    return this.model(entry, withContent);
  }

  async save(path: string, options: Partial<Contents.IModel> = {}): Promise<Contents.IModel> {
    const key = storePath(path);
    const content = options.content;
    if (options.type === "directory") {
      this.store.createDirectory(key);
    } else if (content === undefined || content === null) {
      // mknod: an empty file that a later put fills.
      if (!this.store.has(key)) {
        if (key.endsWith(".ipynb")) this.store.createNotebook(key);
        else this.store.writeText(key, "");
      }
    } else if (options.format === "base64") {
      this.store.writeBase64(key, String(content), options.mimetype ?? undefined);
    } else if (options.format === "json" || typeof content === "object") {
      this.store.writeText(key, JSON.stringify(content));
    } else {
      this.store.writeText(key, String(content));
    }
    return this.get(key, { content: false });
  }

  async newUntitled(options: Contents.ICreateOptions = {}): Promise<Contents.IModel> {
    const dir = storePath(options.path ?? "");
    const kind = options.type === "directory" ? "directory" : options.type === "notebook" ? "notebook" : "file";
    const path = this.store.createUntitled(dir, kind);
    return this.get(path, { content: false });
  }

  async delete(path: string): Promise<void> {
    this.store.delete(storePath(path));
  }

  async rename(oldPath: string, newPath: string): Promise<Contents.IModel> {
    const target = this.store.rename(storePath(oldPath), storePath(newPath));
    return this.get(target, { content: false });
  }

  async copy(path: string, _toDir: string): Promise<Contents.IModel> {
    return this.get(this.store.copy(storePath(path)), { content: false });
  }

  // ── Contents.IManager members the drive never calls ──────────────────

  dispose(): void {}
  addDrive(): void {}
  listDrives(): Contents.IDrive[] {
    return [];
  }
  removeDrive(): void {}
  localPath(path: string): string {
    return storePath(path);
  }
  normalize(path: string): string {
    return storePath(path);
  }
  resolvePath(root: string, path: string): string {
    return path.startsWith("/") ? storePath(path) : storePath(`${root}/${path}`);
  }
  driveName(): string {
    return "";
  }
  getSharedModelFactory(): Contents.ISharedFactory | null {
    return null;
  }
  async getDownloadUrl(): Promise<string> {
    return unsupported("download URLs");
  }
  async createCheckpoint(): Promise<Contents.ICheckpointModel> {
    return unsupported("checkpoints");
  }
  async listCheckpoints(): Promise<Contents.ICheckpointModel[]> {
    return [];
  }
  async restoreCheckpoint(): Promise<void> {
    unsupported("checkpoints");
  }
  async deleteCheckpoint(): Promise<void> {}

  // ── models ────────────────────────────────────────────────────────────

  private directoryModel(path: string, withContent: boolean, entry?: ContentEntry): Contents.IModel {
    const at = iso(entry?.modified ?? 0);
    return {
      name: entry?.name ?? "",
      path,
      type: "directory",
      writable: true,
      created: iso(entry?.created ?? 0),
      last_modified: at,
      mimetype: "",
      format: withContent ? "json" : null,
      content: withContent ? this.store.list(path).map((child) => this.model(child, false)) : null,
      size: 0,
    };
  }

  private model(entry: ContentEntry, withContent: boolean): Contents.IModel {
    const base = {
      name: entry.name,
      path: entry.path,
      writable: true,
      created: iso(entry.created),
      last_modified: iso(entry.modified),
      mimetype: entry.mimetype,
      size: entry.size,
    };
    if (entry.kind === "directory") return { ...base, type: "directory", format: null, content: null };
    if (entry.kind === "notebook") {
      return {
        ...base,
        type: "notebook",
        format: withContent ? "json" : null,
        content: withContent ? toIpynbDocument(this.store.readNotebook(entry.path)) : null,
      };
    }
    const file = withContent ? this.store.readFile(entry.path) : null;
    return { ...base, type: "file", format: file?.format ?? null, content: file?.content ?? null };
  }
}
