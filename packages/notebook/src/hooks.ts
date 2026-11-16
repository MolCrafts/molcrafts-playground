/**
 * React subscriptions to the runtime's stores. Each returns a value that is
 * stable until its source changes, so views re-render only when they must.
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { ContentEntry, KernelStatus, Notebook, SessionLayout } from "@molcrafts/playground-runtime";

import { usePlayground } from "./context.tsx";

type Subscribable = { subscribe(listener: () => void): () => void };

/** A stable subscribe function for `useSyncExternalStore`. */
function useSubscribe(source: Subscribable): (listener: () => void) => () => void {
  return useCallback((listener: () => void) => source.subscribe(() => listener()), [source]);
}

/** The notebook at `path`, or null once it is gone. */
export function useNotebook(path: string): Notebook | null {
  const { store } = usePlayground().session;
  const read = useCallback(() => (store.stat(path)?.kind === "notebook" ? store.readNotebook(path) : null), [store, path]);
  return useSyncExternalStore(useSubscribe(store), read, read);
}

/** Bumps on every file change. */
export function useStoreVersion(): number {
  const { store } = usePlayground().session;
  const read = useCallback(() => store.version, [store]);
  return useSyncExternalStore(useSubscribe(store), read, read);
}

export function useDirectory(dir: string): ContentEntry[] {
  const { store } = usePlayground().session;
  const version = useStoreVersion();
  return useMemo(() => {
    void version;
    try {
      return store.list(dir);
    } catch {
      return [];
    }
  }, [store, dir, version]);
}

export function useEntry(path: string): ContentEntry | null {
  const { store } = usePlayground().session;
  const version = useStoreVersion();
  return useMemo(() => {
    void version;
    return store.stat(path);
  }, [store, path, version]);
}

export function useLayout(): SessionLayout {
  const { session } = usePlayground();
  const read = useCallback(() => session.layout, [session]);
  return useSyncExternalStore(useSubscribe(session), read, read);
}

export function useKernelStatus(): { status: KernelStatus; error: string | null } {
  const { kernel } = usePlayground();
  const subscribe = useSubscribe(kernel);
  const status = useSyncExternalStore(subscribe, () => kernel.getStatus(), () => kernel.getStatus());
  const error = useSyncExternalStore(subscribe, () => kernel.getLastError(), () => kernel.getLastError());
  return { status, error };
}

export function useKernelLogs() {
  const { kernel } = usePlayground();
  return useSyncExternalStore(useSubscribe(kernel), () => kernel.getLogs(), () => kernel.getLogs());
}

/** Bumps whenever any cell's run state or input prompt changes. */
export function useRunnerVersion(): number {
  const { runner } = usePlayground();
  const read = useCallback(() => runner.version, [runner]);
  return useSyncExternalStore(useSubscribe(runner), read, read);
}
