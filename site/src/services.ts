/**
 * Build the playground for this page: restore the last workspace from
 * IndexedDB (or seed the examples), then the settings, kernel, runner,
 * widget manager and autosave.
 */

import {
  Autosave,
  IndexedDbWorkspaceStorage,
  Kernel,
  NotebookRunner,
  restoreWorkspace,
  RpcRouter,
  WidgetManager,
  Workspace,
  type WorkspaceStorage,
} from "@molcrafts/playground-runtime";
import { CellClipboard, SettingsStore, type PlaygroundServices, type Settings } from "@molcrafts/playground-notebook";

import { seedExamples } from "./examples";

/** What a new visitor's kernel installs: the MolCrafts packages and ipywidgets. */
export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  codeFontSize: 13,
  lineNumbers: false,
  wrapLines: false,
  requirements: ["molcrafts-molrs", "molcrafts-molpy", "molcrafts-molvis", "ipywidgets"],
  restartOnPackageChange: true,
};

export interface Playground {
  readonly services: PlaygroundServices;
  readonly storage: WorkspaceStorage;
  /**
   * Start saving the workspace on every change. Not started for a workspace
   * whose saved record could not be read: saving would overwrite it.
   */
  readonly startAutosave: () => Autosave;
  /** Why the saved workspace could not be restored, if it could not. */
  readonly restoreError: string | null;
}

async function loadWorkspace(storage: WorkspaceStorage): Promise<{ workspace: Workspace; error: string | null }> {
  // IndexedDB is outside the page: a blocked or corrupt database must not stop the playground.
  try {
    const record = await storage.load();
    if (record) return { workspace: restoreWorkspace(record), error: null };
  } catch (err) {
    return { workspace: new Workspace(), error: err instanceof Error ? err.message : String(err) };
  }
  return { workspace: new Workspace(), error: null };
}

/** localStorage, or none where the browser refuses it (private windows, blocked storage). */
function settingsStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export async function createPlayground(onSaveError: (error: unknown) => void): Promise<Playground> {
  const storage = new IndexedDbWorkspaceStorage();
  const { workspace, error } = await loadWorkspace(storage);
  // A workspace that failed to load keeps the examples out, so a later fix can still restore it.
  if (!error) seedExamples(workspace);

  const settings = new SettingsStore(DEFAULT_SETTINGS, settingsStorage());
  const rpc = new RpcRouter();
  rpc.register("page.location", () => location.href);

  const kernel = new Kernel({ requirements: settings.get().requirements, store: workspace.store, rpc });
  const runner = new NotebookRunner(workspace.store, kernel);
  const widgets = new WidgetManager(kernel);
  return {
    services: { workspace, kernel, runner, widgets, settings, clipboard: new CellClipboard() },
    storage,
    startAutosave: () => new Autosave(workspace, storage, { onError: onSaveError }),
    restoreError: error,
  };
}
