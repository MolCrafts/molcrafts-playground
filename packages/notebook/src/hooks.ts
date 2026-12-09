/**
 * React subscriptions to the runtime's stores. Each returns a value that is
 * stable until its source changes, so views re-render only when they must.
 */

import { useCallback, useMemo, useSyncExternalStore } from "react";

import type { ContentEntry, KernelSnapshot, Notebook, WorkspaceLayout } from "@molcrafts/playground-runtime";

import { usePlayground } from "./context.tsx";
import type { Settings } from "./settings.ts";

type Subscribable = { subscribe(listener: () => void): () => void };

/** A stable subscribe function for `useSyncExternalStore`. */
function useSubscribe(source: Subscribable): (listener: () => void) => () => void {
  return useCallback((listener: () => void) => source.subscribe(() => listener()), [source]);
}

/** The notebook at `path`, or null once it is gone (or with no path). */
export function useNotebook(path: string | null): Notebook | null {
  const { store } = usePlayground().workspace;
  const read = useCallback(
    () => (path !== null && store.stat(path)?.kind === "notebook" ? store.readNotebook(path) : null),
    [store, path],
  );
  return useSyncExternalStore(useSubscribe(store), read, read);
}

/** Bumps on every file change. */
export function useStoreVersion(): number {
  const { store } = usePlayground().workspace;
  const read = useCallback(() => store.version, [store]);
  return useSyncExternalStore(useSubscribe(store), read, read);
}

/** Every file and folder, depth first, re-read when a file changes. */
export function useAllEntries(): readonly ContentEntry[] {
  const { store } = usePlayground().workspace;
  const version = useStoreVersion();
  return useMemo(() => {
    void version;
    return store.walk();
  }, [store, version]);
}

export function useEntry(path: string): ContentEntry | null {
  const { store } = usePlayground().workspace;
  const version = useStoreVersion();
  return useMemo(() => {
    void version;
    return store.stat(path);
  }, [store, path, version]);
}

export function useLayout(): WorkspaceLayout {
  const { workspace } = usePlayground();
  const read = useCallback(() => workspace.layout, [workspace]);
  return useSyncExternalStore(useSubscribe(workspace), read, read);
}

export function useKernel(): KernelSnapshot {
  const { kernel } = usePlayground();
  const read = useCallback(() => kernel.getSnapshot(), [kernel]);
  return useSyncExternalStore(useSubscribe(kernel), read, read);
}

/** Bumps whenever any cell's run state or input prompt changes. */
export function useRunnerVersion(): number {
  const { runner } = usePlayground();
  const read = useCallback(() => runner.version, [runner]);
  return useSyncExternalStore(useSubscribe(runner), read, read);
}

export function useSettings(): Settings {
  const { settings } = usePlayground();
  const read = useCallback(() => settings.get(), [settings]);
  return useSyncExternalStore(useSubscribe(settings), read, read);
}
