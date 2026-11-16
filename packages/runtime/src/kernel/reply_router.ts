/**
 * Routes kernel messages to the request that caused them.
 *
 * Every request the page sends has a `msg_id`; the kernel stamps it into
 * `parent_header` of each reply, output and input prompt. The shell reply
 * ends the request.
 */

import { parentId } from "./messages.ts";

export interface KernelMessageLike {
  readonly channel?: unknown;
  readonly header?: unknown;
  readonly parent_header?: unknown;
  readonly content?: unknown;
}

export interface RequestHandlers {
  readonly onIopub?: (message: KernelMessageLike) => void;
  readonly onStdin?: (message: KernelMessageLike) => void;
}

interface Pending extends RequestHandlers {
  readonly resolve: (reply: KernelMessageLike) => void;
  readonly reject: (error: Error) => void;
}

export class ReplyRouter {
  private readonly pending = new Map<string, Pending>();

  get size(): number {
    return this.pending.size;
  }

  /** Resolves with the shell reply to `msgId`. */
  expect(msgId: string, handlers: RequestHandlers = {}): Promise<KernelMessageLike> {
    return new Promise((resolve, reject) => {
      this.pending.set(msgId, { ...handlers, resolve, reject });
    });
  }

  /** Deliver one kernel message. Returns false when no request claims it. */
  dispatch(message: KernelMessageLike): boolean {
    const id = parentId(message);
    const pending = id ? this.pending.get(id) : undefined;
    if (!id || !pending) return false;
    switch (message.channel) {
      case "shell":
        this.pending.delete(id);
        pending.resolve(message);
        return true;
      case "iopub":
        pending.onIopub?.(message);
        return true;
      case "stdin":
        pending.onStdin?.(message);
        return true;
      default:
        return false;
    }
  }

  /** Forget one request whose send failed. Later messages for it are unclaimed. */
  drop(msgId: string): void {
    this.pending.delete(msgId);
  }

  /** Reject every open request (worker gone, restart). */
  failAll(error: Error): void {
    const open = [...this.pending.values()];
    this.pending.clear();
    for (const pending of open) pending.reject(error);
  }
}
