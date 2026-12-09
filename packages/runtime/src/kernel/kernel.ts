/**
 * The playground's Python kernel, page side.
 *
 * Owns one worker (`../worker/main.ts`) at a time and speaks the protocol in
 * `protocol.ts` with it. Views read {@link Kernel.getSnapshot} and
 * {@link Kernel.subscribe}; the snapshot is replaced on every change, so it
 * works with React's `useSyncExternalStore`.
 *
 * Executions run one at a time, in order. Completion, inspection and comm
 * messages go straight through, as in Jupyter. `input()` is answered through
 * shared memory, so the page must be cross-origin isolated
 * (`Cross-Origin-Opener-Policy: same-origin`,
 * `Cross-Origin-Embedder-Policy: require-corp`).
 */

import type { DocumentStore } from "../files/store.ts";
import type { JsonObject } from "../notebook/nbformat.ts";
import { RpcError, type RpcParams, type RpcRouter } from "../rpc/router.ts";
import { PLAYGROUND_KERNEL_SOURCES } from "../worker/python_source.ts";
import {
  CommHub,
  type CommListener,
  type CommMessageType,
  type CommSendOptions,
  type CommTransport,
  type OutputHook,
  type SentComm,
} from "./comm.ts";
import { DriveLink } from "./drive_link.ts";
import { answerInput, createInputBuffers, INPUT_INTERRUPTED, INPUT_OK, type InputBuffers } from "./input_channel.ts";
import { readKernelMessage } from "./messages.ts";
import {
  driveTransfer,
  type BootFailure,
  type FromWorker,
  type RpcReply,
  type StartStep,
  type StartupScript,
  type ToWorker,
} from "./protocol.ts";
import { SerialQueue } from "./serial_queue.ts";
import type {
  CompletionReply,
  ExecuteOptions,
  ExecuteReply,
  InspectReply,
  IsCompleteReply,
  KernelFailure,
  KernelListener,
  KernelLogLine,
  KernelSnapshot,
  KernelStatus,
  LogSource,
  PackageState,
} from "./types.ts";

export const PYODIDE_VERSION = "314.0.6";
export const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

/** What the kernel needs from a `Worker`; tests pass a `worker_threads` adapter. */
export interface WorkerLike {
  postMessage(message: ToWorker, transfer?: Transferable[]): void;
  addEventListener(type: "message", listener: (event: { data: FromWorker }) => void): void;
  addEventListener(type: "error", listener: (event: { message?: string }) => void): void;
  terminate(): void;
}

export interface KernelOptions {
  /** micropip requirements, installed in order at every start. */
  readonly requirements?: readonly string[];
  /** Python run after the requirements, before the first cell. */
  readonly startup?: readonly StartupScript[];
  readonly indexUrl?: string;
  /** Mounted at `/drive`, Python's working directory. */
  readonly store?: DocumentStore;
  /** Answers `playground_kernel.rpc.call` from Python. */
  readonly rpc?: RpcRouter;
  readonly createWorker?: () => WorkerLike;
}

export class KernelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KernelError";
  }
}

interface Run {
  readonly onEvent?: ExecuteOptions["onEvent"];
  readonly onInput?: ExecuteOptions["onInput"];
}

type Waiter = { resolve(json: string): void; reject(err: Error): void };

const MAX_LOG_LINES = 2000;
const ABORTED: ExecuteReply = { status: "aborted", executionCount: null };
const NO_COMPLETIONS: CompletionReply = { matches: [], cursorStart: 0, cursorEnd: 0, types: [] };
const SIGINT = 2;

/** Where each start step begins, as a fraction of the whole start. */
const STEP_START: Record<StartStep, number> = { pyodide: 0.05, kernel: 0.3, packages: 0.45, startup: 0.9 };

const INITIAL: KernelSnapshot = {
  status: "unstarted",
  progress: null,
  packages: [],
  versions: null,
  failure: null,
  log: [],
};

function defaultWorker(): WorkerLike {
  return new Worker(new URL("../worker/main.ts", import.meta.url), { type: "module" }) as unknown as WorkerLike;
}

/** Python counts cursor positions in code points; JavaScript in UTF-16 units. */
export function toCodePoints(text: string, offset: number): number {
  return [...text.slice(0, offset)].length;
}

export function fromCodePoints(text: string, points: number): number {
  let offset = 0;
  let count = 0;
  for (const char of text) {
    if (count === points) break;
    offset += char.length;
    count += 1;
  }
  return offset;
}

export function describeFailure(failure: KernelFailure): string {
  switch (failure.kind) {
    case "isolation":
      return "This page is not cross-origin isolated, so it cannot run Python.";
    case "pyodide":
      return `Pyodide could not load: ${failure.detail}`;
    case "package":
      return `${failure.requirement} could not be installed: ${failure.detail}`;
    case "startup":
      return `Start-up script ${failure.label} failed: ${failure.ename}: ${failure.evalue}`;
    case "kernel":
    case "worker":
      return failure.detail;
  }
}

export class Kernel implements CommTransport {
  private state: KernelSnapshot = INITIAL;
  private requirements: readonly string[];
  private readonly startup: readonly StartupScript[];
  private readonly indexUrl: string;
  private readonly rpc: RpcRouter | null;
  private readonly createWorker: () => WorkerLike;
  private readonly drive: DriveLink | null;
  private readonly listeners = new Set<KernelListener>();
  private readonly queue = new SerialQueue();
  private readonly comms = new CommHub();
  private readonly waiters = new Map<string, Waiter>();
  private readonly runs = new Map<string, Run>();
  private worker: WorkerLike | null = null;
  private interruptView: Int32Array | null = null;
  private input: InputBuffers | null = null;
  /** The `input()` request Python is blocked on, if any. */
  private inputWaiting: number | null = null;
  private inputSeq = 0;
  private starting: Promise<void> | null = null;
  private settleBoot: { resolve(): void; reject(err: Error): void } | null = null;
  private seq = 0;
  private logSeq = 0;

  constructor(options: KernelOptions = {}) {
    this.requirements = [...(options.requirements ?? [])];
    this.startup = [...(options.startup ?? [])];
    this.indexUrl = withSlash(options.indexUrl ?? PYODIDE_INDEX_URL);
    this.rpc = options.rpc ?? null;
    this.createWorker = options.createWorker ?? defaultWorker;
    this.drive = options.store ? new DriveLink(options.store) : null;
  }

  // ── state ──────────────────────────────────────────────────────────────

  getSnapshot(): KernelSnapshot {
    return this.state;
  }

  subscribe(listener: KernelListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  get status(): KernelStatus {
    return this.state.status;
  }

  /** Executions queued or running. */
  get pending(): number {
    return this.queue.size;
  }

  /** Requirements for the next start. The running kernel keeps its own. */
  setRequirements(requirements: readonly string[]): void {
    this.requirements = [...requirements];
  }

  clearLog(): void {
    this.update({ log: [] });
  }

  // ── lifecycle ──────────────────────────────────────────────────────────

  /** Boot a worker. Concurrent calls share one start; a failed start can be retried. */
  start(): Promise<void> {
    if (this.state.status === "idle" || this.state.status === "busy") return Promise.resolve();
    if (this.starting) return this.starting;
    const boot = this.boot().finally(() => {
      if (this.starting === boot) this.starting = null;
    });
    this.starting = boot;
    return boot;
  }

  /** Stop the worker and start a fresh one. Queued runs are aborted. */
  async restart(): Promise<void> {
    this.shutdown("Kernel restarted.");
    this.log("system", "info", "Restarting the kernel.");
    await this.start();
  }

  /** Stop the worker. `start` boots a new one. */
  dispose(): void {
    this.shutdown("Kernel shut down.");
  }

  /** Raise `KeyboardInterrupt` in the running cell. */
  interrupt(): void {
    if (this.state.status !== "busy" || !this.worker) return;
    if (this.inputWaiting !== null && this.input) {
      // Python is blocked on input(); it raises KeyboardInterrupt itself.
      this.inputWaiting = null;
      answerInput(this.input, INPUT_INTERRUPTED);
    } else if (this.interruptView) {
      Atomics.store(this.interruptView, 0, SIGINT);
    }
    this.post({ kind: "interrupt" });
  }

  // ── requests ───────────────────────────────────────────────────────────

  /** Run `code` after everything queued before it. */
  execute(code: string, options: ExecuteOptions = {}): Promise<ExecuteReply> {
    return this.queue.run(() => this.executeNow(code, options), () => ABORTED, options.signal);
  }

  /** `cursor` is a UTF-16 offset, as editors count. */
  async complete(code: string, cursor: number): Promise<CompletionReply> {
    const reply = await this.request({ kind: "complete", id: this.nextId(), code, cursor: toCodePoints(code, cursor) });
    if (!reply || !Array.isArray(reply.matches)) return NO_COMPLETIONS;
    const matches = reply.matches.map(String);
    const types = Array.isArray(reply.types) ? reply.types : [];
    return {
      matches,
      cursorStart: fromCodePoints(code, Number(reply.cursor_start ?? 0)),
      cursorEnd: fromCodePoints(code, Number(reply.cursor_end ?? 0)),
      types: matches.map((_, index) => (typeof types[index] === "string" ? (types[index] as string) : null)),
    };
  }

  /** Help for the name at the cursor (Shift+Tab). `detail` 1 includes source. */
  async inspect(code: string, cursor: number, detail: 0 | 1 = 0): Promise<InspectReply> {
    const reply = await this.request({ kind: "inspect", id: this.nextId(), code, cursor: toCodePoints(code, cursor), detail });
    if (!reply || reply.found !== true || typeof reply.data !== "object" || reply.data === null) return null;
    return reply.data as InspectReply;
  }

  async isComplete(code: string): Promise<IsCompleteReply> {
    const reply = await this.request({ kind: "is_complete", id: this.nextId(), code });
    const status = reply?.status;
    return {
      status: status === "complete" || status === "incomplete" || status === "invalid" ? status : "unknown",
      indent: typeof reply?.indent === "string" ? reply.indent : "",
    };
  }

  // ── comms ──────────────────────────────────────────────────────────────

  subscribeComms(listener: CommListener): () => void {
    return this.comms.subscribe(listener);
  }

  captureOutput(hook: OutputHook): () => void {
    return this.comms.captureOutput(hook);
  }

  sendComm(type: CommMessageType, commId: string, data: JsonObject, options: CommSendOptions = {}): SentComm | null {
    if (!this.running()) return null;
    const id = this.nextId();
    const content = type === "comm_open" ? { comm_id: commId, target_name: options.targetName ?? "", data } : { comm_id: commId, data };
    const buffers = (options.buffers ?? []).map((view) => new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength)));
    const reply = this.wait(id);
    this.flushDrive();
    this.post(
      { kind: "comm", id, type, content: JSON.stringify(content), metadata: JSON.stringify(options.metadata ?? {}), buffers },
      buffers.map((buffer) => buffer.buffer as ArrayBuffer),
    );
    const done = reply.then(
      (json) => {
        const error = parseObject(json)?.error;
        if (typeof error === "string") this.log("python", "warning", `${type} failed: ${error}`);
      },
      () => undefined,
    );
    return { msgId: id, done };
  }

  // ── internals: lifecycle ───────────────────────────────────────────────

  private boot(): Promise<void> {
    if (typeof SharedArrayBuffer !== "function") {
      this.fail({ kind: "isolation" });
      return Promise.reject(new KernelError(describeFailure({ kind: "isolation" })));
    }
    const interrupt = new SharedArrayBuffer(4);
    this.interruptView = new Int32Array(interrupt);
    this.input = createInputBuffers();
    this.update({
      status: "starting",
      progress: { step: "pyodide", fraction: 0 },
      packages: this.requirements.map((requirement) => ({ requirement, status: "queued", installed: null, error: null })),
      versions: null,
      failure: null,
    });
    this.log("system", "info", "Starting the kernel.");
    let worker: WorkerLike;
    try {
      worker = this.createWorker();
    } catch (err) {
      this.fail({ kind: "worker", detail: messageOf(err) });
      return Promise.reject(new KernelError(messageOf(err)));
    }
    const done = new Promise<void>((resolve, reject) => {
      this.settleBoot = { resolve, reject };
    });
    this.worker = worker;
    worker.addEventListener("message", (event) => {
      if (this.worker === worker) this.onMessage(event.data);
    });
    worker.addEventListener("error", (event) => {
      if (this.worker === worker) this.crash(event.message || "The kernel worker stopped.");
    });
    const drive = this.drive?.snapshot() ?? [];
    this.post(
      {
        kind: "boot",
        indexUrl: this.indexUrl,
        requirements: this.requirements,
        startup: this.startup,
        python: PLAYGROUND_KERNEL_SOURCES,
        interrupt,
        input: this.input,
        drive,
      },
      driveTransfer(drive),
    );
    return done;
  }

  private shutdown(reason: string): void {
    this.queue.skipPending();
    this.worker?.terminate();
    this.worker = null;
    this.starting = null;
    this.settleBoot?.reject(new KernelError(reason));
    this.settleBoot = null;
    this.failWaiters(reason);
    this.inputWaiting = null;
    this.comms.reset();
    this.update({ status: "unstarted", progress: null, versions: null });
  }

  private crash(detail: string): void {
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
    this.failWaiters(detail);
    this.comms.reset();
    this.fail({ kind: "worker", detail });
  }

  private fail(failure: KernelFailure): void {
    this.queue.skipPending();
    this.settleBoot?.reject(new KernelError(describeFailure(failure)));
    this.settleBoot = null;
    this.update({ status: "dead", progress: null, failure });
    this.log("system", "error", describeFailure(failure));
  }

  private failWaiters(reason: string): void {
    const error = new KernelError(reason);
    for (const waiter of this.waiters.values()) waiter.reject(error);
    this.waiters.clear();
    this.runs.clear();
  }

  // ── internals: messages ────────────────────────────────────────────────

  private onMessage(message: FromWorker): void {
    switch (message.kind) {
      case "step":
        this.update({ progress: { step: message.step, fraction: STEP_START[message.step] } });
        return;
      case "installing":
        this.setPackage(message.requirement, { status: "installing" });
        this.log("system", "info", `Installing ${message.requirement}`);
        return;
      case "installed": {
        this.setPackage(message.requirement, { status: "installed", installed: message.package });
        const done = this.state.packages.filter((item) => item.status === "installed").length;
        const share = (STEP_START.startup - STEP_START.packages) * (done / Math.max(1, this.state.packages.length));
        this.update({ progress: { step: "packages", fraction: STEP_START.packages + share } });
        this.log("system", "info", `Installed ${message.package.name} ${message.package.version} from ${message.package.source}`);
        return;
      }
      case "ready":
        this.update({ status: "idle", progress: null, versions: { python: message.python, pyodide: message.pyodide } });
        this.log("system", "info", "Kernel ready.");
        this.settleBoot?.resolve();
        this.settleBoot = null;
        return;
      case "boot_failed":
        this.onBootFailed(message.failure);
        return;
      case "log":
        this.log("system", message.level, message.text);
        return;
      case "kernel":
        this.onKernelMessage(message.json, message.buffers);
        return;
      case "reply":
        this.waiters.get(message.id)?.resolve(message.json);
        this.waiters.delete(message.id);
        return;
      case "input_request":
        void this.onInputRequest(message.parent, message.prompt, message.password);
        return;
      case "rpc":
        void this.onRpc(message.id, message.method, message.params);
        return;
      case "drive":
        for (const refused of this.drive?.apply(message.changes) ?? []) this.log("system", "warning", refused);
        return;
    }
  }

  private onBootFailed(failure: BootFailure): void {
    if (failure.kind === "package") this.setPackage(failure.requirement, { status: "failed", error: failure.detail });
    const worker = this.worker;
    this.worker = null;
    worker?.terminate();
    this.fail(failure);
  }

  private onKernelMessage(json: string, buffers: readonly Uint8Array[]): void {
    const message = readKernelMessage(json, buffers);
    if (!message) {
      this.log("system", "warning", "The kernel sent a message the page cannot read.");
      return;
    }
    if (message.type === "comm") {
      this.comms.deliver(message.comm);
      return;
    }
    const { parent, event } = message;
    if (parent && this.comms.claim(parent, event)) return;
    const run = parent ? this.runs.get(parent) : undefined;
    if (run?.onEvent) {
      run.onEvent(event);
      return;
    }
    // Output no cell is waiting for: start-up scripts and widget callbacks.
    if (event.type === "stream") this.log("python", event.name === "stderr" ? "warning" : "info", event.text);
    else if (event.type === "error") this.log("python", "error", `${event.ename}: ${event.evalue}`);
  }

  private async onInputRequest(parent: string | null, prompt: string, password: boolean): Promise<void> {
    const input = this.input;
    if (!input) return;
    const run = parent ? this.runs.get(parent) : undefined;
    const token = ++this.inputSeq;
    this.inputWaiting = token;
    let value = "";
    if (run?.onInput) {
      try {
        value = await run.onInput({ prompt, password });
      } catch {
        value = "";
      }
    }
    // Interrupted or restarted while the page was asking.
    if (this.inputWaiting !== token || this.input !== input) return;
    this.inputWaiting = null;
    try {
      answerInput(input, INPUT_OK, value);
    } catch (err) {
      this.log("system", "warning", messageOf(err));
      answerInput(input, INPUT_OK, "");
    }
  }

  private async onRpc(id: string, method: string, params: unknown): Promise<void> {
    const worker = this.worker;
    let reply: RpcReply;
    try {
      reply = { ok: true, payload: (await this.answerRpc(method, params)) ?? null, error: null, code: null };
    } catch (err) {
      reply = { ok: false, payload: null, error: messageOf(err), code: err instanceof RpcError ? err.code : "handler_error" };
    }
    if (this.worker !== worker) return;
    try {
      this.post({ kind: "rpc_reply", id, reply });
    } catch (err) {
      // The result could not be cloned. Python still needs an answer.
      this.post({ kind: "rpc_reply", id, reply: { ok: false, payload: null, error: messageOf(err), code: "handler_error" } });
    }
  }

  private async answerRpc(method: string, params: unknown): Promise<unknown> {
    if (method === "rpc.ping") return "pong";
    if (method === "rpc.methods") return ["rpc.methods", "rpc.ping", ...(this.rpc?.methods() ?? [])];
    if (!this.rpc) throw new RpcError("method_not_found", "this page answers no RPC methods");
    return this.rpc.call(method, (params ?? {}) as RpcParams);
  }

  // ── internals: requests ────────────────────────────────────────────────

  private async executeNow(code: string, options: ExecuteOptions): Promise<ExecuteReply> {
    if (this.state.status === "dead") {
      // A crashed or failed kernel restarts only when asked: a run must not
      // quietly continue on a fresh interpreter.
      const failure = this.state.failure;
      return { status: "error", executionCount: null, ename: "KernelError", evalue: failure ? describeFailure(failure) : "The kernel is not running.", traceback: [] };
    }
    try {
      await this.start();
    } catch (err) {
      // A restart replaced the start this run was waiting on.
      if (this.status !== "dead") return ABORTED;
      return { status: "error", executionCount: null, ename: "KernelError", evalue: messageOf(err), traceback: [] };
    }
    const id = this.nextId();
    const reply = this.wait(id);
    this.runs.set(id, { onEvent: options.onEvent, onInput: options.onInput });
    this.update({ status: "busy" });
    if (this.interruptView) Atomics.store(this.interruptView, 0, 0);
    this.flushDrive();
    this.post({ kind: "execute", id, code, silent: options.silent === true });
    try {
      return toExecuteReply(parseObject(await reply));
    } catch {
      return ABORTED;
    } finally {
      this.runs.delete(id);
      if (this.interruptView) Atomics.store(this.interruptView, 0, 0);
      if (this.state.status === "busy") this.update({ status: "idle" });
    }
  }

  /** A request that is answered at once. Null when the kernel is not up or Python failed. */
  private async request(message: ToWorker & { id: string }): Promise<Record<string, unknown> | null> {
    if (!this.running()) return null;
    const reply = this.wait(message.id);
    this.post(message);
    try {
      const parsed = parseObject(await reply);
      return parsed && typeof parsed.error !== "string" ? parsed : null;
    } catch {
      return null;
    }
  }

  private wait(id: string): Promise<string> {
    return new Promise<string>((resolve, reject) => this.waiters.set(id, { resolve, reject }));
  }

  private flushDrive(): void {
    const changes = this.drive?.takeChanges() ?? [];
    if (changes.length > 0) this.post({ kind: "drive", changes }, driveTransfer(changes));
  }

  private post(message: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(message, transfer);
  }

  private running(): boolean {
    return this.worker !== null && (this.state.status === "idle" || this.state.status === "busy");
  }

  private nextId(): string {
    this.seq += 1;
    return `msg-${this.seq}`;
  }

  // ── internals: state ───────────────────────────────────────────────────

  private setPackage(requirement: string, change: Partial<PackageState>): void {
    this.update({
      packages: this.state.packages.map((item) => (item.requirement === requirement ? { ...item, ...change } : item)),
    });
  }

  private log(source: LogSource, level: KernelLogLine["level"], text: string): void {
    const line: KernelLogLine = { id: `log-${++this.logSeq}`, source, level, text, at: Date.now() };
    this.update({ log: [...this.state.log, line].slice(-MAX_LOG_LINES) });
  }

  private update(change: Partial<KernelSnapshot>): void {
    this.state = { ...this.state, ...change };
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (err) {
        console.error("[playground] kernel listener failed", err);
      }
    }
  }
}

function withSlash(url: string): string {
  return url.endsWith("/") ? url : `${url}/`;
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function parseObject(json: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(json);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function toExecuteReply(reply: Record<string, unknown> | null): ExecuteReply {
  const executionCount = typeof reply?.execution_count === "number" ? reply.execution_count : null;
  if (reply?.status === "ok") return { status: "ok", executionCount };
  return {
    status: "error",
    executionCount,
    ename: String(reply?.ename ?? "KernelError"),
    evalue: String(reply?.evalue ?? "The kernel sent no reply."),
    traceback: Array.isArray(reply?.traceback) ? reply.traceback.map(String) : [],
  };
}
