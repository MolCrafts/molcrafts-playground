/**
 * Keep a session across page loads.
 *
 * {@link Autosave} writes the files and the open tabs a moment after each
 * change, and at once on `flush` (the page calls it on `pagehide`). The
 * storage is pluggable: IndexedDB in the browser, a Map in tests. A
 * snapshot that fails to load is reported, never silently replaced.
 */

import { DocumentStore, type StoreSnapshot } from "./documents.ts";
import { PlaygroundSession, type SessionLayout } from "./session.ts";

export interface SessionRecord {
  readonly files: StoreSnapshot;
  readonly layout: SessionLayout;
  readonly savedAt: number;
}

export interface SessionStorage {
  load(): Promise<SessionRecord | null>;
  save(record: SessionRecord): Promise<void>;
  clear(): Promise<void>;
}

/** Rebuild a session; tabs whose files are missing are dropped. */
export function restoreSession(record: SessionRecord): PlaygroundSession {
  const session = new PlaygroundSession(DocumentStore.fromSnapshot(record.files));
  session.restoreLayout(record.layout);
  return session;
}

export interface AutosaveOptions {
  /** Quiet time before a write, ms. */
  readonly delay?: number;
  readonly onError?: (error: unknown) => void;
  readonly now?: () => number;
}

export class Autosave {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private writing: Promise<void> = Promise.resolve();
  private readonly stops: (() => void)[];
  private readonly delay: number;
  private readonly onError: (error: unknown) => void;
  private readonly now: () => number;
  private readonly session: PlaygroundSession;
  private readonly storage: SessionStorage;

  constructor(session: PlaygroundSession, storage: SessionStorage, options: AutosaveOptions = {}) {
    this.session = session;
    this.storage = storage;
    this.delay = options.delay ?? 800;
    this.onError = options.onError ?? (() => {});
    this.now = options.now ?? Date.now;
    const schedule = () => this.schedule();
    this.stops = [session.store.subscribe(schedule), session.subscribe(schedule)];
  }

  /** Write now if a change is waiting. Resolves when the write is done. */
  flush(): Promise<void> {
    if (this.timer === null) return this.writing;
    clearTimeout(this.timer);
    this.timer = null;
    return this.write();
  }

  /** Stop listening. A waiting change is written first. */
  async dispose(): Promise<void> {
    for (const stop of this.stops) stop();
    await this.flush();
  }

  private schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.write();
    }, this.delay);
  }

  private write(): Promise<void> {
    const record: SessionRecord = {
      files: this.session.store.toSnapshot(),
      layout: this.session.layout,
      savedAt: this.now(),
    };
    this.writing = this.writing.then(() => this.storage.save(record)).catch((error: unknown) => this.onError(error));
    return this.writing;
  }
}

/** Test and fallback storage. */
export class MemorySessionStorage implements SessionStorage {
  record: SessionRecord | null = null;
  saves = 0;

  async load(): Promise<SessionRecord | null> {
    return this.record ? structuredClone(this.record) : null;
  }

  async save(record: SessionRecord): Promise<void> {
    this.saves += 1;
    this.record = structuredClone(record);
  }

  async clear(): Promise<void> {
    this.record = null;
  }
}

/** One record in one IndexedDB object store. */
export class IndexedDbSessionStorage implements SessionStorage {
  private readonly database: string;
  private readonly key: string;

  constructor(database = "molcrafts-playground", key = "session") {
    this.database = database;
    this.key = key;
  }

  async load(): Promise<SessionRecord | null> {
    const value = await this.transact<unknown>("readonly", (store) => store.get(this.key));
    return value === undefined ? null : (value as SessionRecord);
  }

  async save(record: SessionRecord): Promise<void> {
    await this.transact("readwrite", (store) => store.put(record, this.key));
  }

  async clear(): Promise<void> {
    await this.transact("readwrite", (store) => store.delete(this.key));
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore("sessions");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
    });
  }

  private async transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.open();
    try {
      return await new Promise<T>((resolve, reject) => {
        const request = run(db.transaction("sessions", mode).objectStore("sessions"));
        request.onsuccess = () => resolve(request.result as T);
        request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
      });
    } finally {
      db.close();
    }
  }
}
