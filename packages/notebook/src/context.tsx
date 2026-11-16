/**
 * What the notebook UI needs from the page: the session (files and tabs),
 * the kernel, the runner and the widget manager. The site and the MolVis
 * plugin each build these and wrap the workbench in a
 * {@link PlaygroundProvider}.
 */

import { createContext, useContext, type ReactNode } from "react";

import type {
  CompletionReply,
  ExecutionKernel,
  InspectReply,
  KernelLogLine,
  KernelStatus,
  NotebookRunner,
  PlaygroundSession,
  WidgetManager,
} from "@molcrafts/playground-runtime";

import { CellClipboard } from "./notebook/actions.ts";

/** The kernel calls the UI makes. `BrowserKernel` satisfies it. */
export interface NotebookKernel extends ExecutionKernel {
  getStatus(): KernelStatus;
  getLastError(): string | null;
  getLogs(): readonly KernelLogLine[];
  clearLogs(): void;
  subscribe(listener: () => void): () => void;
  start(): Promise<void>;
  restart(): Promise<void>;
  complete(code: string, cursorPos: number): Promise<CompletionReply>;
  inspect(code: string, cursorPos: number, detail?: 0 | 1): Promise<InspectReply>;
}

export interface PlaygroundServices {
  readonly session: PlaygroundSession;
  readonly kernel: NotebookKernel;
  readonly runner: NotebookRunner;
  readonly clipboard: CellClipboard;
  /** ipywidgets for this kernel. Without it, widget outputs show their text. */
  readonly widgets?: WidgetManager;
}

const ServicesContext = createContext<PlaygroundServices | null>(null);

export function PlaygroundProvider({ services, children }: { services: PlaygroundServices; children: ReactNode }) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}

/** The services, or null outside a provider (an `OutputArea` used on its own). */
export function useOptionalPlayground(): PlaygroundServices | null {
  return useContext(ServicesContext);
}

export function usePlayground(): PlaygroundServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error("usePlayground needs a <PlaygroundProvider> above it");
  return services;
}
