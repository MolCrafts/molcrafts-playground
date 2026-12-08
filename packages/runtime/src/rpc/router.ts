/**
 * Page-side router for calls from Python.
 *
 * Python calls `await playground_kernel.rpc.call("molvis.camera.set_pose", {...})`.
 * The kernel hands that to `router.call`, which picks an exact method
 * first and otherwise the longest mounted prefix. A mount is another
 * router or a plain dispatch function (the MolVis `RPCRouter` adapts to
 * one), and receives the method name with the prefix removed.
 */

export type RpcParams = Readonly<Record<string, unknown>>;
export type RpcHandler = (params: RpcParams) => unknown;
export type RpcDispatch = (method: string, params: RpcParams) => unknown;

export type RpcErrorCode = "method_not_found" | "invalid_params" | "handler_error";

export class RpcError extends Error {
  readonly code: RpcErrorCode;

  constructor(code: RpcErrorCode, message: string) {
    super(message);
    this.name = "RpcError";
    this.code = code;
  }
}

const METHOD_NAME = /^[A-Za-z_][\w-]*(\.[A-Za-z_][\w-]*)*$/;

function checkName(name: string): string {
  if (!METHOD_NAME.test(name)) throw new TypeError(`invalid RPC method name: ${JSON.stringify(name)}`);
  return name;
}

type Mount = RpcRouter | RpcDispatch;

export class RpcRouter {
  private readonly handlers = new Map<string, RpcHandler>();
  private readonly mounts = new Map<string, Mount>();

  register(method: string, handler: RpcHandler): () => void {
    checkName(method);
    if (this.handlers.has(method)) throw new Error(`RPC method already registered: ${method}`);
    this.handlers.set(method, handler);
    return () => {
      if (this.handlers.get(method) === handler) this.handlers.delete(method);
    };
  }

  /** Route every `prefix.<rest>` call to `target` with `<rest>` as the method. */
  mount(prefix: string, target: Mount): () => void {
    checkName(prefix);
    if (this.mounts.has(prefix)) throw new Error(`RPC prefix already mounted: ${prefix}`);
    this.mounts.set(prefix, target);
    return () => {
      if (this.mounts.get(prefix) === target) this.mounts.delete(prefix);
    };
  }

  /** Whether a call to `method` would reach a handler or a mount. */
  has(method: string): boolean {
    if (this.handlers.has(method)) return true;
    const route = this.route(method);
    if (!route) return false;
    return route.target instanceof RpcRouter ? route.target.has(route.rest) : true;
  }

  /** Registered names. A function mount shows as `prefix.*`. */
  methods(): string[] {
    const names = [...this.handlers.keys()];
    for (const [prefix, target] of this.mounts) {
      if (target instanceof RpcRouter) names.push(...target.methods().map((name) => `${prefix}.${name}`));
      else names.push(`${prefix}.*`);
    }
    return names.sort();
  }

  async call(method: string, params: RpcParams = {}): Promise<unknown> {
    if (typeof params !== "object" || params === null || Array.isArray(params)) {
      throw new RpcError("invalid_params", `params for ${method} must be an object`);
    }
    const handler = this.handlers.get(method);
    if (handler) return invoke(() => handler(params));
    const route = this.route(method);
    if (!route) throw new RpcError("method_not_found", `no RPC method ${method}`);
    const { target, rest } = route;
    if (target instanceof RpcRouter) return target.call(rest, params);
    return invoke(() => target(rest, params));
  }

  /** The longest mounted prefix of `method`, and what follows it. */
  private route(method: string): { target: Mount; rest: string } | null {
    const parts = method.split(".");
    for (let cut = parts.length - 1; cut > 0; cut -= 1) {
      const target = this.mounts.get(parts.slice(0, cut).join("."));
      if (target) return { target, rest: parts.slice(cut).join(".") };
    }
    return null;
  }
}

async function invoke(run: () => unknown): Promise<unknown> {
  try {
    return await run();
  } catch (err) {
    if (err instanceof RpcError) throw err;
    throw new RpcError("handler_error", err instanceof Error ? err.message : String(err));
  }
}
