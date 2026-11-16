/**
 * Kernel comms: the channel ipywidgets and anywidget talk over.
 *
 * The kernel opens, messages and closes comms on iopub; the page answers on
 * shell with the same three message types. {@link CommHub} fans the kernel's
 * comm messages out to listeners, and lets a listener claim cell output
 * before it reaches its cell: the Output widget captures every output whose
 * parent is the request it is recording.
 */

import type { JsonObject } from "../nbformat.ts";
import type { IopubEvent } from "../outputs.ts";
import { messageType, parentId, toIopubEvent } from "./messages.ts";

export type CommMessageType = "comm_open" | "comm_msg" | "comm_close";

export interface CommMessage {
  readonly type: CommMessageType;
  readonly commId: string;
  /** Set on `comm_open` only. */
  readonly targetName: string | null;
  readonly data: JsonObject;
  readonly metadata: JsonObject;
  readonly buffers: readonly DataView[];
  /** `msg_id` of the request whose handling sent this message. */
  readonly parentId: string | null;
}

export interface CommListener {
  readonly onMessage: (message: CommMessage) => void;
  /** The kernel stopped; every comm it had open is gone. */
  readonly onReset?: () => void;
}

/** Returns true to take the output away from the cell that caused it. */
export type OutputHook = (parentId: string, event: IopubEvent) => boolean;

export interface CommSendOptions {
  /** Required for `comm_open`. */
  readonly targetName?: string;
  readonly metadata?: JsonObject;
  readonly buffers?: readonly DataView[];
}

export interface SentComm {
  readonly msgId: string;
  /** Settles once the kernel has handled the message. */
  readonly done: Promise<void>;
}

/** What a widget manager needs from a kernel. `BrowserKernel` provides it. */
export interface CommTransport {
  subscribeComms(listener: CommListener): () => void;
  /** Null when the kernel is not running. */
  sendComm(type: CommMessageType, commId: string, data: JsonObject, options?: CommSendOptions): SentComm | null;
  captureOutput(hook: OutputHook): () => void;
}

const COMM_TYPES: ReadonlySet<string> = new Set<CommMessageType>(["comm_open", "comm_msg", "comm_close"]);

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * A binary buffer as a `DataView`. The worker hands buffers over as typed
 * arrays, `ArrayBuffer`s or, after a JSON round trip, arrays of bytes.
 */
export function toDataView(value: unknown): DataView | null {
  if (value instanceof DataView) return value;
  if (ArrayBuffer.isView(value)) return new DataView(value.buffer, value.byteOffset, value.byteLength);
  if (value instanceof ArrayBuffer) return new DataView(value);
  if (Array.isArray(value) && value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte < 256)) {
    return new DataView(Uint8Array.from(value as number[]).buffer);
  }
  return null;
}

/** The comm message a kernel message carries, or null. */
export function toCommMessage(raw: unknown): CommMessage | null {
  if (!isObject(raw) || raw.channel !== "iopub" || !isObject(raw.content)) return null;
  const type = messageType(raw);
  if (!type || !COMM_TYPES.has(type)) return null;
  const content = raw.content;
  if (typeof content.comm_id !== "string" || content.comm_id === "") return null;
  const buffers = Array.isArray(raw.buffers) ? raw.buffers.map(toDataView) : [];
  if (buffers.some((buffer) => buffer === null)) return null;
  return {
    type: type as CommMessageType,
    commId: content.comm_id,
    targetName: typeof content.target_name === "string" ? content.target_name : null,
    data: isObject(content.data) ? content.data : {},
    metadata: isObject(raw.metadata) ? raw.metadata : {},
    buffers: buffers as DataView[],
    parentId: parentId(raw),
  };
}

export class CommHub {
  private readonly listeners = new Set<CommListener>();
  private readonly hooks = new Set<OutputHook>();

  subscribe(listener: CommListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  captureOutput(hook: OutputHook): () => void {
    this.hooks.add(hook);
    return () => {
      this.hooks.delete(hook);
    };
  }

  /** Deliver one kernel message. True when it was a comm message or claimed output. */
  deliver(raw: unknown): boolean {
    const comm = toCommMessage(raw);
    if (comm) {
      for (const listener of [...this.listeners]) guard(() => listener.onMessage(comm));
      return true;
    }
    if (this.hooks.size === 0) return false;
    const parent = parentId(raw);
    const event = parent ? toIopubEvent(raw) : null;
    if (!parent || !event) return false;
    for (const hook of [...this.hooks]) {
      if (guard(() => hook(parent, event)) === true) return true;
    }
    return false;
  }

  /** The kernel went away: tell every listener its comms are closed. */
  reset(): void {
    for (const listener of [...this.listeners]) guard(() => listener.onReset?.());
  }
}

/** A listener must not break kernel message routing. */
function guard<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch (err) {
    console.error("[playground] comm listener failed", err);
    return undefined;
  }
}
