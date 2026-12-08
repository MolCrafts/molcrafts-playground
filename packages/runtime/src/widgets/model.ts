/**
 * One widget model: the page's copy of a Python widget's state.
 *
 * State is an immutable snapshot, replaced on every change, so views can
 * subscribe with `useSyncExternalStore`. Local edits are `set`, then
 * `save`d. One update per model is in flight at a time; edits made
 * meanwhile go out together when it lands, so a dragged slider sends its
 * latest value rather than every step. ipywidgets 8 echoes each update
 * back; an echo is dropped when a newer local edit is on its way.
 */

import type { SentComm } from "../kernel/comm.ts";
import type { JsonObject } from "../notebook/nbformat.ts";
import { removeBuffers } from "./buffers.ts";

export type WidgetState = Readonly<Record<string, unknown>>;

export interface ModelChange {
  readonly keys: readonly string[];
  /** Edited on the page rather than sent by the kernel. */
  readonly local: boolean;
}

export type ModelListener = (change: ModelChange) => void;
export type CustomListener = (content: unknown, buffers: readonly DataView[]) => void;
/** Sends one `comm_msg` for this model. Null when the kernel is not running. */
export type ModelSender = (data: JsonObject, buffers: readonly DataView[]) => SentComm | null;

export const MODEL_REF_PREFIX = "IPY_MODEL_";

/** The model id in an `IPY_MODEL_<id>` reference, or null. */
export function modelRefId(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith(MODEL_REF_PREFIX)) return null;
  const id = value.slice(MODEL_REF_PREFIX.length);
  return id === "" ? null : id;
}

function pick(state: WidgetState, keys: readonly string[]): WidgetState {
  return Object.fromEntries(keys.map((key) => [key, state[key]]));
}

export class WidgetModel {
  readonly id: string;
  private snapshot: WidgetState;
  private isClosed = false;
  /** Keys edited locally and not yet sent. */
  private readonly dirty = new Set<string>();
  /** Key → `msg_id` of the update whose echo it waits for. */
  private readonly echoes = new Map<string, string>();
  private inflight = false;
  private saveRequested = false;
  private readonly listeners = new Set<ModelListener>();
  private readonly customListeners = new Set<CustomListener>();
  private readonly sender: ModelSender;

  constructor(id: string, state: WidgetState, sender: ModelSender) {
    this.id = id;
    this.snapshot = state;
    this.sender = sender;
  }

  get state(): WidgetState {
    return this.snapshot;
  }

  get closed(): boolean {
    return this.isClosed;
  }

  /** `_model_name`, e.g. `IntSliderModel`. */
  get modelName(): string {
    return String(this.snapshot._model_name ?? "");
  }

  get modelModule(): string {
    return String(this.snapshot._model_module ?? "");
  }

  /** `_view_name`, e.g. `IntSliderView`. Null for models without a view (Layout, links). */
  get viewName(): string | null {
    const name = this.snapshot._view_name;
    return typeof name === "string" && name !== "" ? name : null;
  }

  get(key: string): unknown {
    return this.snapshot[key];
  }

  subscribe(listener: ModelListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  onCustom(listener: CustomListener): () => void {
    this.customListeners.add(listener);
    return () => {
      this.customListeners.delete(listener);
    };
  }

  /** Change local state. Nothing reaches the kernel until `save`. */
  set(changes: WidgetState): void {
    if (this.isClosed) return;
    const keys = Object.keys(changes).filter((key) => !Object.is(this.snapshot[key], changes[key]));
    if (keys.length === 0) return;
    this.snapshot = { ...this.snapshot, ...pick(changes, keys) };
    for (const key of keys) this.dirty.add(key);
    this.emit({ keys, local: true });
  }

  /** Send every key set since the last save. */
  save(): void {
    if (this.isClosed || this.dirty.size === 0) return;
    this.saveRequested = true;
    if (!this.inflight) this.flush();
  }

  /** `set` and `save`. */
  update(changes: WidgetState): void {
    this.set(changes);
    this.save();
  }

  /** A `custom` message to the Python widget (`Button` clicks, anywidget `model.send`). */
  sendCustom(content: unknown, buffers: readonly DataView[] = []): void {
    if (this.isClosed) return;
    // Saved edits go first: an `on_submit` callback reads the value just typed.
    if (this.saveRequested && this.dirty.size > 0) this.flush();
    this.sender({ method: "custom", content }, buffers);
  }

  /** The kernel's `update` or `echo_update`. */
  applyRemote(state: WidgetState, options: { readonly echo: boolean; readonly parentId: string | null }): void {
    if (this.isClosed) return;
    const keys = Object.keys(state).filter((key) => this.acceptRemote(key, options.echo, options.parentId));
    if (keys.length === 0) return;
    this.snapshot = { ...this.snapshot, ...pick(state, keys) };
    this.emit({ keys, local: false });
  }

  receiveCustom(content: unknown, buffers: readonly DataView[]): void {
    if (this.isClosed) return;
    for (const listener of [...this.customListeners]) guard(() => listener(content, buffers));
  }

  /** The comm closed. The model keeps its last state but no longer changes. */
  close(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.emit({ keys: [], local: false });
    this.listeners.clear();
    this.customListeners.clear();
  }

  private acceptRemote(key: string, echo: boolean, parentId: string | null): boolean {
    if (!echo) return true;
    const expected = this.echoes.get(key);
    if (expected === undefined) return true;
    if (expected !== parentId) return false;
    this.echoes.delete(key);
    // The echo of an older send; the newer local value is still to go out.
    return !this.dirty.has(key);
  }

  private flush(): void {
    const keys = [...this.dirty];
    this.dirty.clear();
    this.saveRequested = false;
    const { state, buffers, bufferPaths } = removeBuffers(pick(this.snapshot, keys));
    const sent = this.sender({ method: "update", state, buffer_paths: bufferPaths }, buffers);
    if (!sent) return;
    for (const key of keys) this.echoes.set(key, sent.msgId);
    this.inflight = true;
    const landed = () => {
      this.inflight = false;
      if (this.saveRequested && !this.isClosed) this.flush();
    };
    void sent.done.then(landed, landed);
  }

  private emit(change: ModelChange): void {
    for (const listener of [...this.listeners]) guard(() => listener(change));
  }
}

function guard(run: () => void): void {
  try {
    run();
  } catch (err) {
    console.error("[playground] widget listener failed", err);
  }
}
