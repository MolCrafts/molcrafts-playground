// A Kernel whose worker is a Node worker thread running real Pyodide 314
// from the `pyodide` npm package. Packages download from the Pyodide CDN
// and PyPI, so these tests need the network.
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { Worker } from "node:worker_threads";

import { Kernel, type KernelOptions, type WorkerLike } from "../../src/kernel/kernel.ts";
import type { IopubEvent } from "../../src/notebook/outputs.ts";
import type { ExecuteOptions, ExecuteReply } from "../../src/kernel/types.ts";

export const PYODIDE_DIR = `${dirname(createRequire(import.meta.url).resolve("pyodide/package.json"))}/`;

function nodeWorker(): WorkerLike {
  const worker = new Worker(new URL("./node_worker.ts", import.meta.url));
  return {
    postMessage: (message, transfer = []) => worker.postMessage(message, transfer as never),
    addEventListener: ((type: "message" | "error", listener: (event: never) => void) => {
      if (type === "message") worker.on("message", (data) => listener({ data } as never));
      else worker.on("error", (err: Error) => listener({ message: err.message } as never));
    }) as WorkerLike["addEventListener"],
    terminate: () => void worker.terminate(),
  };
}

export function nodeKernel(options: Omit<KernelOptions, "createWorker" | "indexUrl"> = {}): Kernel {
  return new Kernel({ ...options, indexUrl: PYODIDE_DIR, createWorker: nodeWorker });
}

export interface Ran {
  readonly reply: ExecuteReply;
  readonly events: IopubEvent[];
  /** All stream text, joined. */
  readonly text: string;
}

export async function run(kernel: Kernel, code: string, options: ExecuteOptions = {}): Promise<Ran> {
  const events: IopubEvent[] = [];
  const reply = await kernel.execute(code, {
    ...options,
    onEvent: (event) => {
      events.push(event);
      options.onEvent?.(event);
    },
  });
  const text = events.map((event) => (event.type === "stream" ? event.text : "")).join("");
  return { reply, events, text };
}
