/**
 * Jupyter messages from the kernel, read defensively.
 *
 * The worker builds these from Python objects, so every field is checked
 * before it becomes an {@link IopubEvent}. Anything malformed is dropped
 * rather than half-rendered.
 */

import type { IopubEvent } from "../outputs.ts";

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `msg_id` of the request this message answers, if any. */
export function parentId(message: unknown): string | null {
  if (!isObject(message) || !isObject(message.parent_header)) return null;
  const id = message.parent_header.msg_id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export function messageType(message: unknown): string | null {
  if (!isObject(message) || !isObject(message.header)) return null;
  const type = message.header.msg_type;
  return typeof type === "string" ? type : null;
}

function displayId(content: Loose): { display_id: string } | undefined {
  const transient = content.transient;
  if (!isObject(transient) || typeof transient.display_id !== "string") return undefined;
  return { display_id: transient.display_id };
}

function bundle(content: Loose): { data: Loose; metadata: Loose } | null {
  if (!isObject(content.data)) return null;
  return { data: content.data, metadata: isObject(content.metadata) ? content.metadata : {} };
}

/** The output event an iopub message carries, or null. */
export function toIopubEvent(message: unknown): IopubEvent | null {
  if (!isObject(message) || message.channel !== "iopub" || !isObject(message.content)) return null;
  const content = message.content;
  switch (messageType(message)) {
    case "stream": {
      if (typeof content.text !== "string") return null;
      return { type: "stream", name: content.name === "stderr" ? "stderr" : "stdout", text: content.text };
    }
    case "display_data": {
      const parts = bundle(content);
      if (!parts) return null;
      const transient = displayId(content);
      return transient ? { type: "display_data", ...parts, transient } : { type: "display_data", ...parts };
    }
    case "update_display_data": {
      const parts = bundle(content);
      const transient = displayId(content);
      return parts && transient ? { type: "update_display_data", ...parts, transient } : null;
    }
    case "execute_result": {
      const parts = bundle(content);
      if (!parts) return null;
      const count = typeof content.execution_count === "number" ? content.execution_count : null;
      const transient = displayId(content);
      const event = { type: "execute_result" as const, execution_count: count, ...parts };
      return transient ? { ...event, transient } : event;
    }
    case "error":
      return {
        type: "error",
        ename: String(content.ename ?? "Error"),
        evalue: String(content.evalue ?? ""),
        traceback: Array.isArray(content.traceback) ? content.traceback.map(String) : [],
      };
    case "clear_output":
      return { type: "clear_output", wait: content.wait === true };
    default:
      return null;
  }
}
