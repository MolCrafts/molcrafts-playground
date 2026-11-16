/**
 * Build the playground for this page: restore the last session from
 * IndexedDB (or seed the examples), then the kernel, runner, widget
 * manager and autosave.
 */

import {
  Autosave,
  IndexedDbSessionStorage,
  NotebookRunner,
  PlaygroundSession,
  restoreSession,
  RpcRouter,
  standalonePolicy,
  WidgetManager,
  type SessionStorage,
} from "@molcrafts/playground-runtime";
import { BrowserKernel } from "@molcrafts/playground-runtime/kernel";
import { CellClipboard, type PlaygroundServices } from "@molcrafts/playground-notebook";

import { seedExamples } from "./examples";

export interface Playground {
  readonly services: PlaygroundServices;
  readonly autosave: Autosave;
  /** Why the saved session could not be restored, if it could not. */
  readonly restoreError: string | null;
}

async function loadSession(storage: SessionStorage): Promise<{ session: PlaygroundSession; error: string | null }> {
  try {
    const record = await storage.load();
    if (record) return { session: restoreSession(record), error: null };
  } catch (err) {
    console.error("[playground] could not restore the saved session", err);
    return { session: new PlaygroundSession(), error: err instanceof Error ? err.message : String(err) };
  }
  return { session: new PlaygroundSession(), error: null };
}

function assetUrl(name: string): string {
  return new URL(name, document.baseURI).href;
}

export async function createPlayground(onSaveError: (error: unknown) => void): Promise<Playground> {
  const storage = new IndexedDbSessionStorage();
  const { session, error } = await loadSession(storage);
  if (!error) seedExamples(session);

  const rpc = new RpcRouter();
  rpc.register("page.location", () => location.href);

  const kernel = new BrowserKernel({
    policy: standalonePolicy(),
    assets: {
      workerUrl: assetUrl("coincident.worker.js"),
      pipliteWheelUrl: assetUrl(__PIPLITE_WHEEL__),
      pipliteUrls: [assetUrl("all.json")],
    },
    store: session.store,
    rpc,
  });
  const runner = new NotebookRunner(session.store, kernel);
  const widgets = new WidgetManager(kernel);
  // A session that failed to load is not saved over until the user changes something.
  const autosave = new Autosave(session, storage, { onError: onSaveError });
  return { services: { session, kernel, runner, widgets, clipboard: new CellClipboard() }, autosave, restoreError: error };
}
