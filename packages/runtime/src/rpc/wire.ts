/**
 * Messages between the kernel worker and the page.
 *
 * Every reply key is always present: Python reads a JsProxy, where a
 * missing key raises instead of defaulting, and that strands the call.
 */

import { RpcError, type RpcErrorCode } from "./router.ts";

export const RPC_REQUEST = "playground_rpc";
export const RPC_REPLY = "playground_rpc_reply";
export const INTERRUPT_BUFFER = "playground_interrupt_buffer";

export interface RpcRequest {
  readonly type: typeof RPC_REQUEST;
  readonly id: string;
  readonly method: string;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface RpcReply {
  readonly type: typeof RPC_REPLY;
  readonly id: string;
  readonly ok: boolean;
  readonly payload: unknown;
  readonly error: string | null;
  readonly code: RpcErrorCode | null;
}

export const RPC_REPLY_KEYS = ["type", "id", "ok", "payload", "error", "code"] as const;

/** A worker message that is an RPC request, or null for other traffic. */
export function readRpcRequest(data: unknown): RpcRequest | null {
  if (typeof data !== "object" || data === null) return null;
  const message = data as Record<string, unknown>;
  if (message.type !== RPC_REQUEST) return null;
  if (typeof message.id !== "string" || typeof message.method !== "string") return null;
  const params = message.params;
  const valid = typeof params === "object" && params !== null && !Array.isArray(params);
  return {
    type: RPC_REQUEST,
    id: message.id,
    method: message.method,
    params: valid ? (params as Record<string, unknown>) : {},
  };
}

export function rpcSuccess(id: string, payload: unknown): RpcReply {
  return { type: RPC_REPLY, id, ok: true, payload: payload === undefined ? null : payload, error: null, code: null };
}

export function rpcFailure(id: string, err: unknown): RpcReply {
  return {
    type: RPC_REPLY,
    id,
    ok: false,
    payload: null,
    error: err instanceof Error ? err.message : String(err),
    code: err instanceof RpcError ? err.code : "handler_error",
  };
}
