/** Entry point of the kernel's Web Worker. */

import type { FromWorker, ToWorker } from "../kernel/protocol.ts";
import { serve } from "./serve.ts";

interface WorkerScope {
  postMessage(message: FromWorker, transfer: Transferable[]): void;
  addEventListener(type: "message", listener: (event: MessageEvent<ToWorker>) => void): void;
}

const scope = globalThis as unknown as WorkerScope;

serve({
  post: (message, transfer = []) => scope.postMessage(message, transfer),
  listen: (handler) => scope.addEventListener("message", (event) => handler(event.data)),
});
