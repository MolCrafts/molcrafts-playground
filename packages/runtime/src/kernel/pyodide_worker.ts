/**
 * `PyodideKernel` with three page-side additions:
 *
 * - the worker URL is prepared before construction (cross-origin assets
 *   become blob URLs, and `initWorker` cannot await);
 * - worker RPC requests go to the page's router;
 * - a shared interrupt buffer, so Stop raises `KeyboardInterrupt`.
 *
 * The worker is coincident, so the page must be cross-origin isolated.
 * Comlink cannot carry the execute callbacks.
 */

import { PyodideKernel } from "@jupyterlite/pyodide-kernel/lib/kernel.js";

import { INTERRUPT_BUFFER, readRpcRequest, rpcFailure, rpcSuccess, type RpcRequest } from "../rpc/wire.ts";

/** Answers one RPC request from Python. */
export type RpcAnswer = (request: RpcRequest) => Promise<unknown>;

/** Parked by `PlaygroundWorkerKernel.create` for the synchronous `initWorker`. */
let pendingWorkerUrl: string | null = null;

type WorkerInternals = { _worker: Worker | null };

const SIGINT = 2;

export class PlaygroundWorkerKernel extends PyodideKernel {
  private answer: RpcAnswer | null = null;
  private readonly interruptView: Int32Array | null =
    typeof SharedArrayBuffer === "function" ? new Int32Array(new SharedArrayBuffer(4)) : null;

  /** Build a kernel whose worker loads from `workerUrl`. */
  static create(workerUrl: string, options: PyodideKernel.IOptions): PlaygroundWorkerKernel {
    pendingWorkerUrl = workerUrl;
    try {
      return new PlaygroundWorkerKernel(options);
    } finally {
      pendingWorkerUrl = null;
    }
  }

  setRpcAnswer(answer: RpcAnswer | null): void {
    this.answer = answer;
  }

  /** Hand the interrupt buffer to Python. Call once the bridge is imported. */
  shareInterruptBuffer(): boolean {
    if (!this.interruptView) return false;
    this.worker()?.postMessage({ type: INTERRUPT_BUFFER, buffer: this.interruptView });
    return true;
  }

  /** Drop a request that was not consumed, so it cannot hit the next run. */
  clearInterrupt(): void {
    if (this.interruptView) Atomics.store(this.interruptView, 0, 0);
  }

  /** Raise `KeyboardInterrupt` in the running cell (the bridge's SIGINT handler). */
  requestInterrupt(): boolean {
    if (!this.interruptView) return false;
    Atomics.store(this.interruptView, 0, SIGINT);
    return true;
  }

  protected initWorker(_options: PyodideKernel.IOptions): Worker {
    const url = pendingWorkerUrl;
    if (!url) throw new Error("PlaygroundWorkerKernel must be built with PlaygroundWorkerKernel.create");
    const worker = new Worker(url, { type: "module" });
    worker.addEventListener("message", (event) => {
      void this.onWorkerMessage(event.data);
    });
    return worker;
  }

  protected initRemoteOptions(options: PyodideKernel.IOptions) {
    const remote = super.initRemoteOptions(options);
    // Upstream appends its own bundled index URL; the page passes flat assets.
    return { ...remote, pipliteUrls: options.pipliteUrls ? [...options.pipliteUrls] : [] };
  }

  private worker(): Worker | null {
    return (this as unknown as WorkerInternals)._worker;
  }

  private async onWorkerMessage(data: unknown): Promise<void> {
    const request = readRpcRequest(data);
    if (!request) return;
    let reply;
    try {
      if (!this.answer) throw new Error("this kernel has no RPC router");
      reply = rpcSuccess(request.id, await this.answer(request));
    } catch (err) {
      reply = rpcFailure(request.id, err);
    }
    try {
      this.worker()?.postMessage(reply);
    } catch (err) {
      // The payload could not be cloned. Python still needs an answer.
      this.worker()?.postMessage(rpcFailure(request.id, err));
    }
  }
}
