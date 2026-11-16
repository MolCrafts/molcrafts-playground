/**
 * The browser kernel. A separate entry so importing the runtime does not
 * pull in `@jupyterlite/pyodide-kernel` until a page actually starts one.
 */
export { BrowserKernel, KernelError } from "./browser_kernel.ts";
export type { BrowserKernelOptions } from "./browser_kernel.ts";
