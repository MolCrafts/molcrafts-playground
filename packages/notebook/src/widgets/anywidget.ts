/**
 * anywidget front-end modules on our widget models.
 *
 * An anywidget ships its view as ES module source (`_esm`) and optional CSS
 * (`_css`). The module exports `{ initialize?, render? }` (or a function
 * returning them, or a bare `render`); both receive a `model` with the
 * Backbone-style API anywidget documents. Listeners a view adds are
 * removed with the view; listeners `initialize` adds live with the model.
 */

import type { ModelChange, WidgetManager, WidgetModel } from "@molcrafts/playground-runtime";

type Callback = (...args: unknown[]) => void;
type Cleanup = () => void | Promise<void>;

export interface AnyModel {
  get(name: string): unknown;
  set(name: string, value: unknown): void;
  save_changes(): void;
  on(event: string, callback: Callback): void;
  off(event?: string | null, callback?: Callback | null): void;
  send(content: unknown, callbacks?: unknown, buffers?: readonly (ArrayBuffer | ArrayBufferView)[]): void;
  readonly widget_manager: { get_model(id: string): Promise<AnyModel> };
}

export interface AnyWidgetModule {
  initialize?: (props: { model: AnyModel; experimental: unknown }) => unknown;
  render?: (props: { model: AnyModel; el: HTMLElement; experimental: unknown }) => unknown;
}

/** A model handle whose listeners can all be dropped at once. */
export interface ScopedModel {
  readonly model: AnyModel;
  dispose(): void;
}

export function scopedModel(target: WidgetModel, manager: WidgetManager | null): ScopedModel {
  const callbacks = new Map<string, Set<Callback>>();
  const fire = (event: string, ...args: unknown[]) => {
    for (const callback of [...(callbacks.get(event) ?? [])]) callback(...args);
  };
  const stopChanges = target.subscribe((change: ModelChange) => {
    for (const key of change.keys) fire(`change:${key}`, model, target.get(key));
    if (change.keys.length > 0) fire("change", model);
  });
  const stopCustom = target.onCustom((content, buffers) => fire("msg:custom", content, buffers));
  const model: AnyModel = {
    get: (name) => target.get(name),
    set: (name, value) => target.set({ [name]: value }),
    save_changes: () => target.save(),
    on: (event, callback) => {
      for (const name of event.split(/\s+/).filter(Boolean)) {
        const set = callbacks.get(name) ?? new Set<Callback>();
        set.add(callback);
        callbacks.set(name, set);
      }
    },
    off: (event, callback) => {
      const names = event ? event.split(/\s+/).filter(Boolean) : [...callbacks.keys()];
      for (const name of names) {
        if (callback) callbacks.get(name)?.delete(callback);
        else callbacks.delete(name);
      }
    },
    send: (content, _callbacks, buffers = []) =>
      target.sendCustom(
        content,
        buffers.map((buffer) =>
          buffer instanceof ArrayBuffer ? new DataView(buffer) : new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength),
        ),
      ),
    widget_manager: {
      get_model: async (id) => {
        const other = manager?.resolve(id);
        if (!other) throw new Error(`no widget model ${id}`);
        return scopedModel(other, manager).model;
      },
    },
  };
  return {
    model,
    dispose: () => {
      stopChanges();
      stopCustom();
      callbacks.clear();
    },
  };
}

const modules = new Map<string, Promise<AnyWidgetModule>>();

/** Load `_esm`, a URL or module source. One import per distinct source. */
export function loadModule(esm: string): Promise<AnyWidgetModule> {
  const cached = modules.get(esm);
  if (cached) return cached;
  const loading = importModule(esm);
  modules.set(esm, loading);
  loading.catch(() => modules.delete(esm));
  return loading;
}

async function importModule(esm: string): Promise<AnyWidgetModule> {
  const isUrl = /^(https?:)?\/\//.test(esm.trim());
  const url = isUrl ? esm.trim() : URL.createObjectURL(new Blob([esm], { type: "text/javascript" }));
  try {
    const namespace = (await import(/* webpackIgnore: true */ url)) as Record<string, unknown>;
    const exported = namespace.default ?? namespace;
    const resolved = typeof exported === "function" ? await (exported as () => unknown)() : exported;
    if (typeof resolved !== "object" || resolved === null) throw new Error("the anywidget module exports nothing usable");
    return resolved as AnyWidgetModule;
  } finally {
    if (!isUrl) URL.revokeObjectURL(url);
  }
}

/** Run a returned cleanup, if the module gave one. */
export async function runCleanup(cleanup: unknown): Promise<void> {
  if (typeof cleanup === "function") await (cleanup as Cleanup)();
}

/** `initialize` once per model and module source; its cleanup runs when the model closes. */
const initialized = new WeakMap<WidgetModel, { esm: string; done: Promise<void> }>();

export function initializeOnce(
  target: WidgetModel,
  esm: string,
  module: AnyWidgetModule,
  manager: WidgetManager | null,
): Promise<void> {
  const previous = initialized.get(target);
  if (previous && previous.esm === esm) return previous.done;
  const done = (async () => {
    if (!module.initialize) return;
    const scope = scopedModel(target, manager);
    const cleanup = await module.initialize({ model: scope.model, experimental: {} });
    const stop = target.subscribe(() => {
      if (!target.closed) return;
      stop();
      scope.dispose();
      void runCleanup(cleanup);
    });
  })();
  initialized.set(target, { esm, done });
  return done;
}
