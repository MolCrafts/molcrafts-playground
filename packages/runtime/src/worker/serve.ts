/**
 * The kernel worker: Pyodide, the `playground_kernel` package and `/drive`.
 *
 * Start-up, after the page's `boot` request:
 *
 * 1. `pyodide`  — load the Pyodide distribution;
 * 2. `kernel`   — IPython and jedi from the distribution, `comm` from PyPI,
 *                 and the `playground_kernel` sources;
 * 3. `packages` — the page's requirements, one at a time, each reported;
 * 4. `startup`  — the page's start-up scripts, as silent runs.
 *
 * Every step reports to the page; the first failure ends the boot. After
 * `ready`, requests are answered as they arrive. Python runs one thing at
 * a time, but an awaiting cell lets comm messages and completions through,
 * as it would in Jupyter.
 */

import { waitForInput, type InputBuffers } from "../kernel/input_channel.ts";
import {
  driveTransfer,
  type BootFailure,
  type BootRequest,
  type FromWorker,
  type InstalledPackage,
  type RpcReply,
  type ToWorker,
} from "../kernel/protocol.ts";
import { Drive, type DriveFS } from "./drive.ts";

export interface Endpoint {
  post(message: FromWorker, transfer?: Transferable[]): void;
  listen(handler: (message: ToWorker) => void): void;
}

/** The parts of a `PyProxy` and of the Pyodide API the worker touches. */
interface PyProxy {
  [name: string]: any;
  destroy(): void;
}

interface Pyodide {
  readonly version: string;
  readonly FS: DriveFS & { writeFile(path: string, data: string | Uint8Array): void };
  loadPackage(names: string[], options: { messageCallback(text: string): void; errorCallback(text: string): void }): Promise<unknown>;
  runPython(code: string): any;
  runPythonAsync(code: string): Promise<any>;
  registerJsModule(name: string, module: object): void;
  setInterruptBuffer(buffer: Int32Array): void;
  readonly ffi: { readonly PyProxy: abstract new (...args: never[]) => PyProxy };
}

/** Kernel packages from the Pyodide distribution. */
const KERNEL_PACKAGES = ["micropip", "packaging", "ipython", "jedi"];

class BootError extends Error {
  readonly failure: BootFailure;
  constructor(failure: BootFailure) {
    super(failure.kind);
    this.failure = failure;
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message || err.name : String(err);
}

/** The last line of a Python traceback: `ValueError: ...`. */
function lastLine(text: string): string {
  const lines = text.trim().split("\n");
  return lines[lines.length - 1] ?? text;
}

export function serve(endpoint: Endpoint): void {
  let kernel: KernelSession | null = null;
  let booting = false;
  const early: ToWorker[] = [];
  endpoint.listen((message) => {
    if (message.kind === "boot") {
      if (booting) return;
      booting = true;
      void boot(endpoint, message).then((session) => {
        kernel = session;
        for (const queued of early.splice(0)) void session?.handle(queued).catch((err) => reportHandleError(endpoint, err));
      });
      return;
    }
    if (kernel) void kernel.handle(message).catch((err) => reportHandleError(endpoint, err));
    else early.push(message);
  });
}

function reportHandleError(endpoint: Endpoint, err: unknown): void {
  endpoint.post({ kind: "log", level: "warning", text: `The kernel worker failed a request: ${messageOf(err)}` });
}

async function boot(endpoint: Endpoint, request: BootRequest): Promise<KernelSession | null> {
  try {
    endpoint.post({ kind: "step", step: "pyodide" });
    const pyodide = await loadRuntime(endpoint, request.indexUrl);
    endpoint.post({ kind: "step", step: "kernel" });
    await installKernelPackages(endpoint, pyodide, request.python);
    endpoint.post({ kind: "step", step: "packages" });
    for (const requirement of request.requirements) {
      endpoint.post({ kind: "installing", requirement });
      const installed = await installRequirement(pyodide, requirement);
      endpoint.post({ kind: "installed", requirement, package: installed });
    }
    const session = startKernel(endpoint, pyodide, request);
    endpoint.post({ kind: "step", step: "startup" });
    for (const script of request.startup) await session.runStartup(script.label, script.source);
    session.reportDrive();
    endpoint.post({
      kind: "ready",
      python: String(pyodide.runPython("import platform; platform.python_version()")),
      pyodide: pyodide.version,
    });
    return session;
  } catch (err) {
    const failure: BootFailure = err instanceof BootError ? err.failure : { kind: "kernel", detail: messageOf(err) };
    endpoint.post({ kind: "boot_failed", failure });
    return null;
  }
}

async function loadRuntime(endpoint: Endpoint, indexUrl: string): Promise<Pyodide> {
  const log = (level: "info" | "warning") => (text: string) => endpoint.post({ kind: "log", level, text });
  try {
    endpoint.post({ kind: "log", level: "info", text: `Loading Pyodide from ${indexUrl}` });
    const module = await import(/* webpackIgnore: true */ /* @vite-ignore */ `${indexUrl}pyodide.mjs`);
    return (await module.loadPyodide({ indexURL: indexUrl, stdout: log("info"), stderr: log("warning") })) as Pyodide;
  } catch (err) {
    throw new BootError({ kind: "pyodide", detail: messageOf(err) });
  }
}

async function installKernelPackages(endpoint: Endpoint, pyodide: Pyodide, sources: Readonly<Record<string, string>>): Promise<void> {
  try {
    await pyodide.loadPackage(KERNEL_PACKAGES, {
      messageCallback: (text) => endpoint.post({ kind: "log", level: "info", text }),
      errorCallback: (text) => endpoint.post({ kind: "log", level: "warning", text }),
    });
    const sitePackages = String(pyodide.runPython("import site; site.getsitepackages()[0]"));
    for (const [path, source] of Object.entries(sources)) {
      const target = `${sitePackages}/${path}`;
      pyodide.FS.mkdirTree(target.slice(0, target.lastIndexOf("/")));
      pyodide.FS.writeFile(target, source);
    }
    await pyodide.runPythonAsync(
      [
        "import importlib, micropip, sys",
        "importlib.invalidate_caches()",
        "sys.dont_write_bytecode = True",
        "from playground_kernel import packages",
        "packages.mock_frontend_packages()",
        "await micropip.install('comm')",
      ].join("\n"),
    );
  } catch (err) {
    throw new BootError({ kind: "kernel", detail: lastLine(messageOf(err)) });
  }
}

async function installRequirement(pyodide: Pyodide, requirement: string): Promise<InstalledPackage> {
  const install = pyodide.runPython("from playground_kernel.packages import install; install") as PyProxy & ((requirement: string) => Promise<string>);
  try {
    return JSON.parse(await install(requirement)) as InstalledPackage;
  } catch (err) {
    throw new BootError({ kind: "package", requirement, detail: lastLine(messageOf(err)) });
  } finally {
    install.destroy();
  }
}

function startKernel(endpoint: Endpoint, pyodide: Pyodide, request: BootRequest): KernelSession {
  try {
    return new KernelSession(endpoint, pyodide, request);
  } catch (err) {
    throw new BootError({ kind: "kernel", detail: lastLine(messageOf(err)) });
  }
}

class KernelSession {
  private readonly endpoint: Endpoint;
  private readonly pyodide: Pyodide;
  private readonly kernel: PyProxy;
  private readonly drive: Drive;
  private readonly input: InputBuffers;
  private readonly interruptView: Int32Array;
  private readonly rpcWaiting = new Map<string, (reply: RpcReply) => void>();
  private rpcSeq = 0;

  constructor(endpoint: Endpoint, pyodide: Pyodide, request: BootRequest) {
    this.endpoint = endpoint;
    this.pyodide = pyodide;
    this.input = request.input;
    this.drive = new Drive(pyodide.FS);
    this.drive.apply(request.drive);
    pyodide.registerJsModule("_playground_host", {
      send: (json: string, buffers: PyProxy | undefined) => this.sendKernel(json, buffers),
      read_input: (prompt: string, password: boolean) => this.readInput(prompt, password),
      rpc: (method: string, params: unknown) => this.callPage(method, params),
    });
    this.kernel = pyodide.runPython(
      [
        "import os, _playground_host",
        `os.chdir(${JSON.stringify(this.drive.root)})`,
        "from playground_kernel.kernel import Kernel",
        "Kernel(_playground_host)",
      ].join("\n"),
    ) as PyProxy;
    this.interruptView = new Int32Array(request.interrupt);
    pyodide.setInterruptBuffer(this.interruptView);
    this.kernel.install_interrupt_handler(this.interruptView);
  }

  async runStartup(label: string, source: string): Promise<void> {
    const reply = JSON.parse(await this.kernel.execute(`startup:${label}`, source, true)) as Record<string, unknown>;
    if (reply.status === "ok") return;
    throw new BootError({
      kind: "startup",
      label,
      ename: String(reply.ename ?? "Error"),
      evalue: String(reply.evalue ?? ""),
      traceback: Array.isArray(reply.traceback) ? reply.traceback.map(String) : [],
    });
  }

  async handle(message: ToWorker): Promise<void> {
    switch (message.kind) {
      case "execute": {
        let json: string;
        try {
          json = await this.kernel.execute(message.id, message.code, message.silent);
        } catch (err) {
          json = JSON.stringify({ status: "error", execution_count: null, ename: "KernelError", evalue: lastLine(messageOf(err)), traceback: [] });
        }
        this.reportDrive();
        this.endpoint.post({ kind: "reply", id: message.id, json });
        return;
      }
      case "complete":
        return this.answer(message.id, () => this.kernel.complete(message.code, message.cursor));
      case "inspect":
        return this.answer(message.id, () => this.kernel.inspect(message.code, message.cursor, message.detail));
      case "is_complete":
        return this.answer(message.id, () => this.kernel.is_complete(message.code));
      case "comm":
        this.answer(message.id, () => {
          this.kernel.handle_comm(message.id, message.type, message.content, message.metadata, message.buffers);
          return "null";
        });
        this.reportDrive();
        return;
      case "drive":
        for (const error of this.drive.apply(message.changes)) this.endpoint.post({ kind: "log", level: "warning", text: error });
        return;
      case "rpc_reply":
        this.rpcWaiting.get(message.id)?.(message.reply);
        this.rpcWaiting.delete(message.id);
        return;
      case "interrupt":
        // Python is idle, so the cell, if any, is awaiting: an armed buffer
        // would fire in whatever Python runs next. Cancel the cell instead.
        Atomics.store(this.interruptView, 0, 0);
        this.answer("interrupt", () => {
          this.kernel.interrupt_awaiting();
          return "null";
        }, false);
        for (const resolve of this.rpcWaiting.values()) {
          resolve({ ok: false, payload: null, error: "Interrupted", code: "interrupted" });
        }
        this.rpcWaiting.clear();
        return;
      case "boot":
        return;
    }
  }

  /** Send what Python changed under `/drive`. Never throws: a run's reply must still go out. */
  reportDrive(): void {
    try {
      const changes = this.drive.collect();
      if (changes.length > 0) this.endpoint.post({ kind: "drive", changes }, driveTransfer(changes));
    } catch (err) {
      this.endpoint.post({ kind: "log", level: "warning", text: `Files Python changed could not be read: ${messageOf(err)}` });
    }
  }

  /** A synchronous request; a Python exception becomes `{error}`. */
  private answer(id: string, run: () => string, reply = true): void {
    let json: string;
    try {
      json = String(run());
    } catch (err) {
      json = JSON.stringify({ error: lastLine(messageOf(err)) });
    }
    if (reply) this.endpoint.post({ kind: "reply", id, json });
  }

  private sendKernel(json: string, buffers: PyProxy | undefined): void {
    let list: Uint8Array[] = [];
    if (buffers instanceof this.pyodide.ffi.PyProxy) {
      list = (buffers.toJs() as Uint8Array[]).map((buffer) => new Uint8Array(buffer));
      buffers.destroy();
    }
    this.endpoint.post({ kind: "kernel", json, buffers: list }, list.map((buffer) => buffer.buffer as ArrayBuffer));
  }

  private readInput(prompt: string, password: boolean): [number, string] {
    const parent = this.kernel.parent;
    return waitForInput(this.input, () =>
      this.endpoint.post({ kind: "input_request", parent: typeof parent === "string" ? parent : null, prompt, password }),
    );
  }

  private callPage(method: string, params: unknown): Promise<RpcReply> {
    let value: unknown = params;
    try {
      if (params instanceof this.pyodide.ffi.PyProxy) {
        value = params.toJs({ dict_converter: Object.fromEntries, create_pyproxies: false });
      }
    } catch (err) {
      return Promise.resolve({ ok: false, payload: null, error: `params cannot reach the page: ${messageOf(err)}`, code: "invalid_params" });
    }
    const id = `rpc-${++this.rpcSeq}`;
    return new Promise<RpcReply>((resolve) => {
      this.rpcWaiting.set(id, resolve);
      try {
        this.endpoint.post({ kind: "rpc", id, method, params: value });
      } catch (err) {
        this.rpcWaiting.delete(id);
        resolve({ ok: false, payload: null, error: `params cannot reach the page: ${messageOf(err)}`, code: "invalid_params" });
      }
    });
  }
}
