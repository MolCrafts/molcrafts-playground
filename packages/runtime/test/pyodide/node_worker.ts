// The kernel worker on a Node worker thread, for the end-to-end tests.
import { parentPort } from "node:worker_threads";

import { serve } from "../../src/worker/serve.ts";

const port = parentPort!;
serve({
  post: (message, transfer = []) => port.postMessage(message, transfer as never),
  listen: (handler) => port.on("message", handler),
});
