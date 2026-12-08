import type { MimeBundle } from "../notebook/nbformat.ts";
import type { IopubEvent } from "../notebook/outputs.ts";
import type { BootFailure, InstalledPackage, StartStep } from "./protocol.ts";

/**
 * `unstarted` until the first `start`; `dead` when start failed or the
 * worker died. A restart passes through `starting` again.
 */
export type KernelStatus = "unstarted" | "starting" | "idle" | "busy" | "dead";

/** `system`: the kernel's own lines. `python`: output no cell took. */
export type LogSource = "system" | "python";

export type PackageStatus = "queued" | "installing" | "installed" | "failed";

/** One requirement of the kernel, as the Packages panel shows it. */
export interface PackageState {
  readonly requirement: string;
  readonly status: PackageStatus;
  /** Set once installed. */
  readonly installed: InstalledPackage | null;
  /** Set when it failed: the last line of the error. */
  readonly error: string | null;
}

export interface StartProgress {
  readonly step: StartStep;
  /** 0 to 1 across the whole start. */
  readonly fraction: number;
}

/** Why the kernel is `dead`. */
export type KernelFailure =
  | BootFailure
  /** The page cannot share memory with a worker (no cross-origin isolation). */
  | { readonly kind: "isolation" }
  /** The worker crashed or could not load. */
  | { readonly kind: "worker"; readonly detail: string };

/** Everything a view shows about the kernel; replaced on every change. */
export interface KernelSnapshot {
  readonly status: KernelStatus;
  /** Set while `starting`. */
  readonly progress: StartProgress | null;
  readonly packages: readonly PackageState[];
  /** Python and Pyodide versions, once the kernel has started. */
  readonly versions: { readonly python: string; readonly pyodide: string } | null;
  readonly failure: KernelFailure | null;
  readonly log: readonly KernelLogLine[];
}

export interface InputRequest {
  readonly prompt: string;
  readonly password: boolean;
}

export interface ExecuteOptions {
  /** Not in history, no execution count. Bootstrap code runs this way. */
  readonly silent?: boolean;
  readonly onEvent?: (event: IopubEvent) => void;
  /** `input()` and `getpass()`. Without it Python gets an empty line. */
  readonly onInput?: (request: InputRequest) => Promise<string>;
  /** Abort before it starts: the reply is `aborted`. */
  readonly signal?: AbortSignal;
}

export type ExecuteReply =
  | { readonly status: "ok"; readonly executionCount: number | null }
  | {
      readonly status: "error";
      readonly executionCount: number | null;
      readonly ename: string;
      readonly evalue: string;
      readonly traceback: readonly string[];
    }
  | { readonly status: "aborted"; readonly executionCount: null };

export interface CompletionReply {
  readonly matches: readonly string[];
  readonly cursorStart: number;
  readonly cursorEnd: number;
  /** Jedi types per match when the kernel sends them (`function`, `module`, …). */
  readonly types: readonly (string | null)[];
}

export interface IsCompleteReply {
  readonly status: "complete" | "incomplete" | "invalid" | "unknown";
  readonly indent: string;
}

export type KernelListener = () => void;

export interface KernelLogLine {
  readonly id: string;
  readonly source: LogSource;
  readonly level: "info" | "warning" | "error";
  readonly text: string;
  readonly at: number;
}

export type InspectReply = MimeBundle | null;
