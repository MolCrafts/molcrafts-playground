/**
 * The page half of `/drive`: the store's files, as bytes for the worker.
 *
 * Paths the store reports as changed are remembered and sent in one batch
 * right before the next request reaches Python, so typing in a notebook
 * costs nothing until something runs. What Python changed comes back after
 * each run and is written into the store; those writes are not sent back.
 * A file the page edited while Python ran keeps the page's version: it is
 * newer than anything the run started from, and it reaches Python before
 * the next run.
 */

import { serializeIpynb } from "../notebook/ipynb.ts";
import { guessMimetype, isTextMimetype } from "../files/mimetypes.ts";
import type { DocumentStore } from "../files/store.ts";
import type { DriveChange } from "./protocol.ts";

const encoder = new TextEncoder();
// `ignoreBOM` keeps a byte-order mark in the text, so it is written back.
const strictDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const CHUNK = 0x8000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function utf8(bytes: Uint8Array): string | null {
  try {
    return strictDecoder.decode(bytes);
  } catch {
    return null;
  }
}

export class DriveLink {
  private readonly store: DocumentStore;
  private readonly dirty = new Set<string>();
  private applying = false;
  private readonly stop: () => void;

  constructor(store: DocumentStore) {
    this.store = store;
    this.stop = store.subscribe((paths) => {
      if (this.applying) return;
      for (const path of paths) this.dirty.add(path);
    });
  }

  /** Every file, for a fresh worker. Clears the pending changes. */
  snapshot(): DriveChange[] {
    this.dirty.clear();
    return this.store.walk().map((entry) => this.changeFor(entry.path)).filter((change) => change !== null);
  }

  /** The changes since the last call, parents before children. */
  takeChanges(): DriveChange[] {
    if (this.dirty.size === 0) return [];
    const paths = [...this.dirty].sort();
    this.dirty.clear();
    const changes: DriveChange[] = [];
    const deleted: string[] = [];
    for (const path of paths) {
      const change = this.changeFor(path);
      if (!change) {
        // A deleted folder takes its contents with it: send only the top.
        if (!deleted.some((dir) => path.startsWith(`${dir}/`))) changes.push({ op: "delete", path });
        deleted.push(path);
        continue;
      }
      changes.push(change);
      if (change.op === "mkdir") {
        // A folder renamed or copied in: its contents moved with it.
        for (const entry of this.store.walk()) {
          if (entry.path.startsWith(`${path}/`)) changes.push(this.changeFor(entry.path)!);
        }
      }
    }
    return changes;
  }

  /**
   * Write Python's changes into the store. Returns one message per change
   * not applied (a notebook that is not valid JSON, a file the page edited
   * meanwhile), for the kernel log.
   */
  apply(changes: readonly DriveChange[]): string[] {
    const refused: string[] = [];
    this.applying = true;
    try {
      for (const change of changes) {
        if (this.editedOnPage(change.path)) {
          refused.push(`${change.path}: edited on the page while Python ran; the page's version is kept`);
          continue;
        }
        try {
          this.applyOne(change);
        } catch (err) {
          refused.push(`${change.path}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } finally {
      this.applying = false;
    }
    return refused;
  }

  dispose(): void {
    this.stop();
  }

  /** Whether the page changed `path`, or a folder above it, since the last flush. */
  private editedOnPage(path: string): boolean {
    for (let current = path; current; current = current.slice(0, Math.max(0, current.lastIndexOf("/")))) {
      if (this.dirty.has(current)) return true;
    }
    return false;
  }

  private applyOne(change: DriveChange): void {
    const existing = this.store.stat(change.path);
    if (change.op === "delete") {
      if (existing) this.store.delete(change.path);
      return;
    }
    // A folder replaced by a file of the same name, or the other way round.
    if (existing && (existing.kind === "directory") !== (change.op === "mkdir")) this.store.delete(change.path);
    if (change.op === "mkdir") {
      this.store.createDirectory(change.path);
      return;
    }
    const text = isTextMimetype(guessMimetype(change.path)) || change.path.endsWith(".ipynb") ? utf8(change.data) : null;
    if (text !== null) this.store.writeText(change.path, text);
    else this.store.writeBase64(change.path, bytesToBase64(change.data));
  }

  private changeFor(path: string): DriveChange | null {
    const entry = this.store.stat(path);
    if (!entry) return null;
    if (entry.kind === "directory") return { op: "mkdir", path };
    if (entry.kind === "notebook") return { op: "write", path, data: encoder.encode(serializeIpynb(this.store.readNotebook(path))) };
    const file = this.store.readFile(path);
    const data = file.format === "text" ? encoder.encode(file.content) : base64ToBytes(file.content);
    return { op: "write", path, data };
  }
}
