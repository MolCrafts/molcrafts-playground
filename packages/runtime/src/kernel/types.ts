import type { MimeBundle } from "../nbformat.ts";
import type { IopubEvent } from "../outputs.ts";

/**
 * `unstarted` until the first `start`; `dead` when start failed or the
 * worker was disposed. A restart passes through `starting` again.
 */
export type KernelStatus = "unstarted" | "starting" | "idle" | "busy" | "dead";

export type RunSource = "cell" | "console" | "system";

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
  readonly source?: RunSource;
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
  readonly source: RunSource;
  readonly level: "info" | "warning" | "error";
  readonly text: string;
  readonly at: number;
}

export interface KernelAssets {
  /** `coincident.worker.js`. Cross-origin URLs are fetched into a blob. */
  readonly workerUrl: string;
  readonly pipliteWheelUrl: string;
  readonly pipliteUrls: readonly string[];
}

export type InspectReply = MimeBundle | null;
