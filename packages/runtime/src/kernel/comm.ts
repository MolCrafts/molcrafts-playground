/**
 * Kernel comms: the channel ipywidgets and anywidget talk over.
 *
 * The kernel opens, messages and closes comms; the page answers with the
 * same three message types. {@link CommHub} fans the kernel's
 * comm messages out to listeners, and lets a listener claim cell output
 * before it reaches its cell: the Output widget captures every output whose
 * parent is the request it is recording.
 */

import type { JsonObject } from "../notebook/nbformat.ts";
import type { IopubEvent } from "../notebook/outputs.ts";

import type { CommMessageType } from "./protocol.ts";

export type { CommMessageType };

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

/** What a widget manager needs from a kernel. `Kernel` provides it. */
export interface CommTransport {
  subscribeComms(listener: CommListener): () => void;
  /** Null when the kernel is not running. */
  sendComm(type: CommMessageType, commId: string, data: JsonObject, options?: CommSendOptions): SentComm | null;
  captureOutput(hook: OutputHook): () => void;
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

  deliver(message: CommMessage): void {
    for (const listener of [...this.listeners]) guard(() => listener.onMessage(message));
  }

  /** Offer output to the hooks; true when one took it from its cell. */
  claim(parentId: string, event: IopubEvent): boolean {
    for (const hook of [...this.hooks]) {
      if (guard(() => hook(parentId, event)) === true) return true;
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
