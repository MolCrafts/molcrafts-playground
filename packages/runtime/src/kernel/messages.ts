/**
 * Reading what Python sends.
 *
 * The kernel writes `{type: "output", parent, event}` for everything a cell
 * shows and `{type: "comm", parent, msg_type, content, metadata}` for comm
 * traffic. The JSON crosses a trust boundary only in the sense that a bug on
 * the Python side must not crash the page, so each shape is checked and a
 * malformed message is reported as null.
 */

import type { JsonObject, MimeBundle } from "../notebook/nbformat.ts";
import type { IopubEvent } from "../notebook/outputs.ts";
import type { CommMessage } from "./comm.ts";

export type KernelMessage =
  | { readonly type: "output"; readonly parent: string | null; readonly event: IopubEvent }
  | { readonly type: "comm"; readonly comm: CommMessage };

type Loose = Record<string, unknown>;

function isObject(value: unknown): value is Loose {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function objectOr(value: unknown): JsonObject {
  return isObject(value) ? value : {};
}

function transientOf(value: unknown): { display_id?: string } | undefined {
  if (!isObject(value) || typeof value.display_id !== "string") return undefined;
  return { display_id: value.display_id };
}

export function readIopubEvent(raw: unknown): IopubEvent | null {
  if (!isObject(raw)) return null;
  switch (raw.type) {
    case "stream":
      if ((raw.name !== "stdout" && raw.name !== "stderr") || typeof raw.text !== "string") return null;
      return { type: "stream", name: raw.name, text: raw.text };
    case "display_data":
    case "update_display_data": {
      if (!isObject(raw.data)) return null;
      const transient = transientOf(raw.transient);
      return {
        type: raw.type,
        data: raw.data as MimeBundle,
        metadata: objectOr(raw.metadata),
        ...(transient ? { transient } : {}),
      };
    }
    case "execute_result": {
      if (!isObject(raw.data)) return null;
      const transient = transientOf(raw.transient);
      return {
        type: "execute_result",
        execution_count: typeof raw.execution_count === "number" ? raw.execution_count : null,
        data: raw.data as MimeBundle,
        metadata: objectOr(raw.metadata),
        ...(transient ? { transient } : {}),
      };
    }
    case "error":
      return {
        type: "error",
        ename: String(raw.ename ?? "Error"),
        evalue: String(raw.evalue ?? ""),
        traceback: Array.isArray(raw.traceback) ? raw.traceback.map(String) : [],
      };
    case "clear_output":
      return { type: "clear_output", wait: raw.wait === true };
    default:
      return null;
  }
}

const COMM_TYPES = new Set(["comm_open", "comm_msg", "comm_close"]);

export function readKernelMessage(json: string, buffers: readonly Uint8Array[]): KernelMessage | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(raw)) return null;
  const parent = typeof raw.parent === "string" ? raw.parent : null;
  if (raw.type === "output") {
    const event = readIopubEvent(raw.event);
    return event ? { type: "output", parent, event } : null;
  }
  if (raw.type !== "comm" || typeof raw.msg_type !== "string" || !COMM_TYPES.has(raw.msg_type)) return null;
  const content = objectOr(raw.content);
  if (typeof content.comm_id !== "string" || content.comm_id === "") return null;
  return {
    type: "comm",
    comm: {
      type: raw.msg_type as CommMessage["type"],
      commId: content.comm_id,
      targetName: typeof content.target_name === "string" ? content.target_name : null,
      data: objectOr(content.data),
      metadata: objectOr(raw.metadata),
      buffers: buffers.map((buffer) => new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)),
      parentId: parent,
    },
  };
}
