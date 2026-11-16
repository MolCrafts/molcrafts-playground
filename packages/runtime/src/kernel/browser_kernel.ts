/**
 * One Pyodide kernel for a page.
 *
 * Speaks the Jupyter message protocol to the JupyterLite worker: each
 * request gets a `msg_id`, and outputs, input prompts and the reply are
 * routed back to it. Executions run one at a time; completion and
 * inspection go straight through, as in Jupyter. Comm messages (widgets)
 * go out in order and come back through a {@link CommHub}.
 *
 * Start-up: Pyodide → micropip requirements → `playground_bridge` →
 * interrupt buffer → `prepare` → policy bootstrap stages.
 */

import { KernelMessage } from "@jupyterlab/services";

import { DocumentStore } from "../documents.ts";
import type { JsonObject, MimeBundle } from "../nbformat.ts";
import type { IopubEvent } from "../outputs.ts";
import type { KernelInstallPolicy } from "../policy.ts";
import type { RpcRouter } from "../rpc/router.ts";
import type { RpcRequest } from "../rpc/wire.ts";
import { PLAYGROUND_BRIDGE_PY } from "./bridge_source.ts";
import {
  CommHub,
  type CommListener,
  type CommMessageType,
  type CommSendOptions,
  type CommTransport,
  type OutputHook,
  type SentComm,
} from "./comm.ts";
import { StoreContentsManager } from "./contents.ts";
import { toIopubEvent } from "./messages.ts";
import { PlaygroundWorkerKernel } from "./pyodide_worker.ts";
import { ReplyRouter, type KernelMessageLike } from "./reply_router.ts";
import { SerialQueue } from "./serial_queue.ts";
import type {
  CompletionReply,
  ExecuteOptions,
  ExecuteReply,
  InputRequest,
  InspectReply,
  IsCompleteReply,
  KernelAssets,
  KernelListener,
  KernelLogLine,
  KernelStatus,
  RunSource,
} from "./types.ts";
import { sameOriginWorkerUrl } from "./worker_url.ts";

export interface BrowserKernelOptions {
  readonly policy: KernelInstallPolicy;
  readonly assets: KernelAssets;
  /** Mounted at `/drive`, Python's working directory. Omit for no file access. */
  readonly store?: DocumentStore;
  /** Answers `playground_bridge.call` from Python. */
  readonly rpc?: RpcRouter;
  /**
   * Runs after the bridge and before the policy bootstrap. The MolVis
   * plugin overlays a local molvis checkout here.
   */
  readonly prepare?: (execute: (code: string) => Promise<void>) => Promise<void>;
}

const START_TIMEOUT_MS = 180_000;
const MAX_LOG_LINES = 2000;
const ABORTED: ExecuteReply = { status: "aborted", executionCount: null };
const NOT_STARTED: CompletionReply = { matches: [], cursorStart: 0, cursorEnd: 0, types: [] };

export class KernelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KernelError";
  }
}

export class BrowserKernel implements CommTransport {
  private status: KernelStatus = "unstarted";
  private lastError: string | null = null;
  private logs: readonly KernelLogLine[] = [];
  private logSeq = 0;
  private worker: PlaygroundWorkerKernel | null = null;
  private starting: Promise<void> | null = null;
  /** Bumped by every shutdown; a boot from an older generation stops quietly. */
  private generation = 0;
  private rpc: RpcRouter | null;
  private pendingInput: AbortController | null = null;
  private readonly listeners = new Set<KernelListener>();
  private readonly queue = new SerialQueue();
  private readonly replies = new ReplyRouter();
  private readonly comms = new CommHub();
  /** Comm messages reach Python in the order the page sent them. */
  private commChain: Promise<void> = Promise.resolve();
  private readonly session = crypto.randomUUID();
  private readonly options: BrowserKernelOptions;

  constructor(options: BrowserKernelOptions) {
    this.options = options;
    this.rpc = options.rpc ?? null;
  }

  // ── state ──────────────────────────────────────────────────────────────

  getStatus(): KernelStatus {
    return this.status;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  getLogs(): readonly KernelLogLine[] {
    return this.logs;
  }

  /** Executions queued or running. */
  get pending(): number {
    return this.queue.size;
  }

  subscribe(listener: KernelListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  clearLogs(): void {
    this.logs = [];
    this.emit();
  }

  setRpc(router: RpcRouter | null): void {
    this.rpc = router;
  }

  // ── lifecycle ──────────────────────────────────────────────────────────

  /** Boot the worker. Concurrent calls share one start; a failed start can be retried. */
  start(): Promise<void> {
    if (this.status === "idle" || this.status === "busy") return Promise.resolve();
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
    this.pushLog("system", "info", "Restarting kernel…");
    await this.start();
  }

  /** Stop the worker. `start` boots a new one. */
  dispose(): void {
    this.shutdown("Kernel shut down.");
  }

  /** Raise `KeyboardInterrupt` in the running cell; answer a pending `input()` with "". */
  interrupt(): void {
    this.pendingInput?.abort();
    if (!this.worker || this.status !== "busy") return;
    if (!this.worker.requestInterrupt()) {
      this.pushLog("system", "warning", "This page cannot interrupt Python. Restart the kernel instead.");
    }
  }

  // ── requests ───────────────────────────────────────────────────────────

  /** Run `code` after everything queued before it. */
  execute(code: string, options: ExecuteOptions = {}): Promise<ExecuteReply> {
    return this.queue.run(() => this.executeNow(code, options), () => ABORTED, options.signal);
  }

  async complete(code: string, cursorPos: number): Promise<CompletionReply> {
    const content = await this.request("complete_request", { code, cursor_pos: cursorPos });
    if (!content || content.status !== "ok") return NOT_STARTED;
    const matches = Array.isArray(content.matches) ? content.matches.map(String) : [];
    const metadata = (content.metadata ?? {}) as Record<string, unknown>;
    const experimental = Array.isArray(metadata._jupyter_types_experimental)
      ? (metadata._jupyter_types_experimental as { text?: unknown; type?: unknown }[])
      : [];
    const typeOf = new Map(experimental.map((item) => [String(item.text), typeof item.type === "string" ? item.type : null]));
    return {
      matches,
      cursorStart: Number(content.cursor_start ?? cursorPos),
      cursorEnd: Number(content.cursor_end ?? cursorPos),
      types: matches.map((match) => typeOf.get(match) ?? null),
    };
  }

  /** Help for the name at the cursor (Shift+Tab). `detail` 1 includes source. */
  async inspect(code: string, cursorPos: number, detail: 0 | 1 = 0): Promise<InspectReply> {
    const content = await this.request("inspect_request", { code, cursor_pos: cursorPos, detail_level: detail });
    if (!content || content.status !== "ok" || content.found !== true) return null;
    return (content.data ?? null) as MimeBundle | null;
  }

  async isComplete(code: string): Promise<IsCompleteReply> {
    const content = await this.request("is_complete_request", { code });
    const status = content?.status;
    return {
      status: status === "complete" || status === "incomplete" || status === "invalid" ? status : "unknown",
      indent: typeof content?.indent === "string" ? content.indent : "",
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
    const worker = this.worker;
    if (!worker || (this.status !== "idle" && this.status !== "busy")) return null;
    const content =
      type === "comm_open" ? { comm_id: commId, target_name: options.targetName ?? "", data } : { comm_id: commId, data };
    // Same `never` cast as `request`: the message type is a runtime value.
    const message = KernelMessage.createMessage({
      msgType: type,
      channel: "shell",
      session: this.session,
      content,
      metadata: options.metadata ?? {},
      buffers: [...(options.buffers ?? [])],
    } as never) as KernelMessage.IMessage;
    const handled = this.commChain.then(() => worker.handleMessage(message));
    this.commChain = handled.catch((err) => {
      if (this.worker === worker) this.pushLog("system", "warning", `${type} failed: ${String(err)}`);
    });
    return { msgId: message.header.msg_id, done: this.commChain };
  }

  // ── internals ──────────────────────────────────────────────────────────

  private async boot(): Promise<void> {
    if (!globalThis.crossOriginIsolated) {
      this.fail(
        "Python needs a cross-origin isolated page. Serve it with " +
          "Cross-Origin-Opener-Policy: same-origin and Cross-Origin-Embedder-Policy: require-corp.",
      );
      throw new KernelError(this.lastError ?? "not isolated");
    }
    const generation = this.generation;
    const current = () => {
      if (generation !== this.generation) throw new KernelError("superseded by a restart");
    };
    this.lastError = null;
    this.setStatus("starting");
    this.pushLog("system", "info", "Starting Pyodide…");
    try {
      const worker = await this.createWorker();
      current();
      this.worker = worker;
      await withTimeout(worker.ready, START_TIMEOUT_MS, "Pyodide start");
      current();
      const { micropipRequirements, bootstrap } = this.options.policy;
      if (micropipRequirements.length > 0) {
        this.pushLog("system", "info", `Installing ${micropipRequirements.join(", ")}…`);
        await this.runSystem(
          `import micropip\nawait micropip.install(${JSON.stringify([...micropipRequirements])})\n`,
          "micropip install",
        );
      }
      await this.runSystem(bridgeInstallSource(), "playground bridge");
      worker.shareInterruptBuffer();
      if (this.options.prepare) await this.options.prepare((code) => this.runSystem(code, "prepare"));
      for (const stage of bootstrap) await this.runSystem(stage.source, `bootstrap stage '${stage.label}'`);
      // Start-up code ran through IPython too; the first user cell is In[1].
      await this.runSystem("get_ipython().execution_count = 1", "reset execution count");
      current();
      this.setStatus("idle");
      this.pushLog("system", "info", "Kernel ready.");
    } catch (err) {
      if (generation !== this.generation) throw err;
      this.shutdown("Kernel start failed.");
      this.fail(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  private async createWorker(): Promise<PlaygroundWorkerKernel> {
    const { policy, assets, store } = this.options;
    const index = policy.pyodideIndexUrl.endsWith("/") ? policy.pyodideIndexUrl : `${policy.pyodideIndexUrl}/`;
    const workerUrl = await sameOriginWorkerUrl(assets.workerUrl);
    const worker = PlaygroundWorkerKernel.create(workerUrl, {
      id: `pyodide-${this.session.slice(0, 8)}`,
      name: "python",
      location: "",
      sendMessage: (message) => this.onKernelMessage(message),
      pyodideUrl: `${index}pyodide.mjs`,
      pipliteWheelUrl: assets.pipliteWheelUrl,
      pipliteUrls: [...assets.pipliteUrls],
      disablePyPIFallback: false,
      mountDrive: store !== undefined,
      loadPyodideOptions: {
        lockFileURL: `${index}pyodide-lock.json`,
        packages: [...policy.pyodidePackages],
      },
      contentsManager: new StoreContentsManager(store ?? new DocumentStore()),
    });
    worker.setRpcAnswer((request) => this.answerRpc(request));
    return worker;
  }

  /** Silent execute during start-up. Output goes to the log; an error throws. */
  private async runSystem(code: string, label: string): Promise<void> {
    const reply = await this.send(code, {
      silent: true,
      source: "system",
      onEvent: (event) => this.logSystemOutput(event),
    });
    if (reply.status === "error") {
      throw new KernelError(`${label} failed: ${reply.ename}: ${reply.evalue}`);
    }
  }

  private async executeNow(code: string, options: ExecuteOptions): Promise<ExecuteReply> {
    try {
      await this.start();
    } catch (err) {
      // A restart replaced the boot this run was waiting on.
      if (this.status !== "dead") return ABORTED;
      const message = err instanceof Error ? err.message : String(err);
      return { status: "error", executionCount: null, ename: "KernelError", evalue: message, traceback: [] };
    }
    this.setStatus("busy");
    try {
      return await this.send(code, options);
    } catch {
      return ABORTED;
    } finally {
      if (this.status === "busy") this.setStatus("idle");
    }
  }

  /** One execute_request on the current worker. Rejects if the worker goes away. */
  private async send(code: string, options: ExecuteOptions): Promise<ExecuteReply> {
    const worker = this.worker;
    if (!worker) throw new KernelError("kernel is not running");
    const silent = options.silent === true;
    worker.clearInterrupt();
    const message = KernelMessage.createMessage({
      msgType: "execute_request",
      channel: "shell",
      session: this.session,
      content: { code, silent, store_history: !silent, user_expressions: {}, allow_stdin: true, stop_on_error: true },
    });
    const id = message.header.msg_id;
    const reply = this.replies.expect(id, {
      onIopub: (raw) => {
        const event = toIopubEvent(raw);
        if (event) options.onEvent?.(event);
      },
      onStdin: (raw) => void this.answerInput(worker, raw, options),
    });
    try {
      await Promise.race([reply, worker.handleMessage(message).then(() => reply)]);
    } catch (err) {
      this.replies.drop(id);
      throw err;
    } finally {
      worker.clearInterrupt();
    }
    return toExecuteReply((await reply).content);
  }

  /** complete / inspect / is_complete. Null when the kernel is not up. */
  private async request(
    msgType: "complete_request" | "inspect_request" | "is_complete_request",
    content: Record<string, unknown>,
  ): Promise<Record<string, unknown> | null> {
    const worker = this.worker;
    if (!worker || (this.status !== "idle" && this.status !== "busy")) return null;
    // The message type is only known at run time; createMessage's overloads
    // are keyed on the literal, so the options go through as `never`.
    const message = KernelMessage.createMessage({
      msgType,
      channel: "shell",
      session: this.session,
      content,
    } as never) as KernelMessage.IMessage;
    const reply = this.replies.expect(message.header.msg_id);
    try {
      await Promise.race([reply, worker.handleMessage(message).then(() => reply)]);
      const answered = (await reply).content;
      return answered && typeof answered === "object" ? (answered as Record<string, unknown>) : null;
    } catch {
      this.replies.drop(message.header.msg_id);
      return null;
    }
  }

  private async answerInput(worker: PlaygroundWorkerKernel, raw: KernelMessageLike, options: ExecuteOptions): Promise<void> {
    const content = (raw.content ?? {}) as Record<string, unknown>;
    const request: InputRequest = { prompt: String(content.prompt ?? ""), password: content.password === true };
    const abort = new AbortController();
    this.pendingInput = abort;
    let value = "";
    try {
      if (options.onInput) {
        value = await Promise.race([
          options.onInput(request),
          new Promise<string>((resolve) => abort.signal.addEventListener("abort", () => resolve(""))),
        ]);
      }
    } catch {
      value = "";
    } finally {
      if (this.pendingInput === abort) this.pendingInput = null;
    }
    await worker.inputReply({ status: "ok", value });
  }

  private async answerRpc(request: RpcRequest): Promise<unknown> {
    if (request.method === "rpc.ping") return "pong";
    if (request.method === "rpc.methods") return ["rpc.methods", "rpc.ping", ...(this.rpc?.methods() ?? [])];
    if (!this.rpc) throw new KernelError("no RPC router is attached to this kernel");
    return this.rpc.call(request.method, request.params);
  }

  private onKernelMessage(message: KernelMessage.IMessage): void {
    if (this.comms.deliver(message)) return;
    if (this.replies.dispatch(message)) return;
    // Output of a widget callback that no Output widget recorded.
    const event = toIopubEvent(message);
    if (event) this.logCallbackOutput(event);
  }

  private logCallbackOutput(event: IopubEvent): void {
    if (event.type === "stream") this.pushLog("cell", event.name === "stderr" ? "warning" : "info", event.text);
    else if (event.type === "error") this.pushLog("cell", "error", `${event.ename}: ${event.evalue}`);
  }

  private logSystemOutput(event: IopubEvent): void {
    if (event.type === "stream") this.pushLog("system", event.name === "stderr" ? "warning" : "info", event.text);
    else if (event.type === "error") this.pushLog("system", "error", `${event.ename}: ${event.evalue}`);
  }

  private shutdown(reason: string): void {
    this.generation += 1;
    this.starting = null;
    this.queue.skipPending();
    this.pendingInput?.abort();
    this.replies.failAll(new KernelError(reason));
    this.worker?.dispose();
    this.worker = null;
    this.commChain = Promise.resolve();
    this.comms.reset();
    this.setStatus("unstarted");
  }

  private fail(message: string): void {
    this.lastError = message;
    this.setStatus("dead");
    this.pushLog("system", "error", message);
  }

  private setStatus(status: KernelStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.emit();
  }

  private pushLog(source: RunSource, level: KernelLogLine["level"], text: string): void {
    const line: KernelLogLine = { id: `log-${++this.logSeq}`, source, level, text, at: Date.now() };
    this.logs = [...this.logs, line].slice(-MAX_LOG_LINES);
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* a listener must not break the kernel */
      }
    }
  }
}

function toExecuteReply(content: unknown): ExecuteReply {
  const reply = (content ?? {}) as Record<string, unknown>;
  const executionCount = typeof reply.execution_count === "number" ? reply.execution_count : null;
  if (reply.status === "ok") return { status: "ok", executionCount };
  if (reply.status === "aborted") return ABORTED;
  return {
    status: "error",
    executionCount,
    ename: String(reply.ename ?? "Error"),
    evalue: String(reply.evalue ?? ""),
    traceback: Array.isArray(reply.traceback) ? reply.traceback.map(String) : [],
  };
}

/** Python that writes the bridge into site-packages and imports it. */
function bridgeInstallSource(): string {
  return [
    "import importlib, json, pathlib, site",
    `_source = json.loads(${JSON.stringify(JSON.stringify(PLAYGROUND_BRIDGE_PY))})`,
    'pathlib.Path(site.getsitepackages()[0], "playground_bridge.py").write_text(_source)',
    "importlib.invalidate_caches()",
    "import playground_bridge",
    "del _source",
  ].join("\n");
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new KernelError(`${label} timed out after ${Math.round(ms / 1000)}s.`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
