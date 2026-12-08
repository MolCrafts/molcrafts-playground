/**
 * Messages between the page and the kernel worker.
 *
 * Plain `postMessage` traffic, except `input()`: Python blocks on it, so the
 * page answers through a shared buffer (see `input_channel.ts`). Kernel
 * output and replies arrive as JSON text written by Python, parsed on the
 * page; binary comm buffers travel beside the text.
 */

/** One change to the files Python sees under `/drive`. */
export type DriveChange =
  | { readonly op: "write"; readonly path: string; readonly data: Uint8Array }
  | { readonly op: "mkdir"; readonly path: string }
  | { readonly op: "delete"; readonly path: string };

export interface StartupScript {
  /** Names the script in the log and in a start failure. */
  readonly label: string;
  readonly source: string;
}

export interface BootRequest {
  readonly kind: "boot";
  /** Pyodide distribution, ending in `/`. */
  readonly indexUrl: string;
  readonly requirements: readonly string[];
  readonly startup: readonly StartupScript[];
  /** `playground_kernel/*.py`, keyed by path under site-packages. */
  readonly python: Readonly<Record<string, string>>;
  readonly interrupt: SharedArrayBuffer;
  readonly input: { readonly control: SharedArrayBuffer; readonly data: SharedArrayBuffer };
  readonly drive: readonly DriveChange[];
}

export type CommMessageType = "comm_open" | "comm_msg" | "comm_close";

export type ToWorker =
  | BootRequest
  | { readonly kind: "execute"; readonly id: string; readonly code: string; readonly silent: boolean }
  | { readonly kind: "complete"; readonly id: string; readonly code: string; readonly cursor: number }
  | { readonly kind: "inspect"; readonly id: string; readonly code: string; readonly cursor: number; readonly detail: 0 | 1 }
  | { readonly kind: "is_complete"; readonly id: string; readonly code: string }
  | {
      readonly kind: "comm";
      readonly id: string;
      readonly type: CommMessageType;
      /** JSON of `{comm_id, data, target_name?}`. */
      readonly content: string;
      readonly metadata: string;
      readonly buffers: readonly Uint8Array[];
    }
  | { readonly kind: "drive"; readonly changes: readonly DriveChange[] }
  | { readonly kind: "rpc_reply"; readonly id: string; readonly reply: RpcReply }
  /** Fail every pending RPC call; the page has already armed the interrupt buffer. */
  | { readonly kind: "interrupt" };

export interface RpcReply {
  readonly ok: boolean;
  readonly payload: unknown;
  readonly error: string | null;
  readonly code: string | null;
}

export type StartStep = "pyodide" | "kernel" | "packages" | "startup";

export type BootFailure =
  | { readonly kind: "pyodide"; readonly detail: string }
  | { readonly kind: "package"; readonly requirement: string; readonly detail: string }
  | {
      readonly kind: "startup";
      readonly label: string;
      readonly ename: string;
      readonly evalue: string;
      readonly traceback: readonly string[];
    }
  | { readonly kind: "kernel"; readonly detail: string };

export interface InstalledPackage {
  readonly name: string;
  readonly version: string;
  readonly source: "pyodide" | "pypi";
}

export type FromWorker =
  | { readonly kind: "step"; readonly step: StartStep }
  | { readonly kind: "installing"; readonly requirement: string }
  | { readonly kind: "installed"; readonly requirement: string; readonly package: InstalledPackage }
  | { readonly kind: "ready"; readonly python: string; readonly pyodide: string }
  | { readonly kind: "boot_failed"; readonly failure: BootFailure }
  /** Text Pyodide printed outside the kernel's streams (start-up, C extensions). */
  | { readonly kind: "log"; readonly level: "info" | "warning"; readonly text: string }
  /** A `{type: "output" | "comm", parent, ...}` message from Python. */
  | { readonly kind: "kernel"; readonly json: string; readonly buffers: readonly Uint8Array[] }
  | { readonly kind: "reply"; readonly id: string; readonly json: string }
  | { readonly kind: "input_request"; readonly parent: string | null; readonly prompt: string; readonly password: boolean }
  | { readonly kind: "rpc"; readonly id: string; readonly method: string; readonly params: unknown }
  | { readonly kind: "drive"; readonly changes: readonly DriveChange[] };

/** Transferable buffers of a drive change list. */
export function driveTransfer(changes: readonly DriveChange[]): ArrayBuffer[] {
  const buffers: ArrayBuffer[] = [];
  for (const change of changes) {
    if (change.op === "write" && change.data.buffer instanceof ArrayBuffer) buffers.push(change.data.buffer);
  }
  return buffers;
}
