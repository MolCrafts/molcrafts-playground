/**
 * What the notebook UI needs from the page: the workspace (files and
 * tabs), the kernel, the runner, the settings and the widget manager. The
 * site and the MolVis plugin each build these and wrap the UI in a
 * {@link PlaygroundProvider}.
 */

import { createContext, useContext, type ReactNode } from "react";

import type { Kernel, NotebookRunner, WidgetManager, Workspace } from "@molcrafts/playground-runtime";

import type { CellClipboard } from "./notebook/actions.ts";
import type { SettingsStore } from "./settings.ts";

export interface PlaygroundServices {
  readonly workspace: Workspace;
  readonly kernel: Kernel;
  readonly runner: NotebookRunner;
  readonly clipboard: CellClipboard;
  readonly settings: SettingsStore;
  /** ipywidgets for this kernel. Without it, widget outputs show their text. */
  readonly widgets?: WidgetManager;
}

const ServicesContext = createContext<PlaygroundServices | null>(null);

export function PlaygroundProvider({ services, children }: { services: PlaygroundServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** The services, or null outside a provider (an output rendered on its own). */
export function useOptionalPlayground(): PlaygroundServices | null {
  return useContext(ServicesContext);
}

export function usePlayground(): PlaygroundServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("usePlayground needs a <PlaygroundProvider> above it");
  return services;
}
