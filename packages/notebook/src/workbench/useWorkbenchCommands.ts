/**
 * Page-level commands: new files, upload, download, save, kernel, view.
 */

import { useEffect } from "react";

import type { ThemeMode } from "@molcrafts/ui";

import type { Command, CommandRegistry } from "../commands.ts";
import type { PlaygroundServices } from "../context.tsx";
import { downloadFile } from "../files/transfer.ts";

export interface WorkbenchCommandHost {
  readonly registry: CommandRegistry;
  readonly services: PlaygroundServices;
  readonly save: () => void;
  readonly upload: () => void;
  readonly notify: (text: string, tone?: "info" | "error") => void;
  readonly confirmRestart: () => void;
  readonly openPalette: () => void;
  readonly openShortcuts: () => void;
  readonly theme?: ThemeMode;
  readonly onThemeChange?: (theme: ThemeMode) => void;
}

export function useWorkbenchCommands(host: WorkbenchCommandHost): void {
  const { registry, services, save, upload, notify, confirmRestart, openPalette, openShortcuts, theme, onThemeChange } = host;

  useEffect(() => {
    const { session, runner, kernel } = services;
    const guard = (run: () => void) => () => {
      try {
        run();
      } catch (err) {
        notify(err instanceof Error ? err.message : String(err), "error");
      }
    };
    const commands: Command[] = [
      { id: "file:new-notebook", label: "New notebook", category: "File", run: guard(() => session.open(session.store.createUntitled("", "notebook"))) },
      { id: "file:new-file", label: "New text file", category: "File", run: guard(() => session.open(session.store.createUntitled("", "file"))) },
      { id: "file:upload", label: "Upload files…", category: "File", run: upload },
      { id: "file:save", label: "Save", category: "File", shortcut: "Ctrl+S", run: save },
      {
        id: "file:download",
        label: "Download the open file",
        category: "File",
        run: guard(() => {
          const path = session.activePath;
          if (!path) throw new Error("Open a file first.");
          downloadFile(session.store, path);
        }),
      },
      {
        id: "file:close",
        label: "Close the open file",
        category: "File",
        run: () => {
          const path = session.activePath;
          if (path) session.close(path);
        },
      },
      { id: "kernel:interrupt", label: "Interrupt the kernel", category: "Kernel", shortcut: "I, I", run: () => runner.interrupt() },
      { id: "kernel:restart", label: "Restart the kernel…", category: "Kernel", shortcut: "0, 0", run: confirmRestart },
      { id: "kernel:clear-log", label: "Clear the kernel log", category: "Kernel", run: () => kernel.clearLogs() },
      { id: "view:palette", label: "Command palette", category: "View", shortcut: "Ctrl+Shift+C", run: openPalette },
      { id: "help:shortcuts", label: "Keyboard shortcuts", category: "Help", shortcut: "H", run: openShortcuts },
    ];
    if (theme && onThemeChange) {
      commands.push({
        id: "view:theme",
        label: theme === "dark" ? "Use the light theme" : "Use the dark theme",
        category: "View",
        run: () => onThemeChange(theme === "dark" ? "light" : "dark"),
      });
    }
    return registry.register(commands);
  }, [registry, services, save, upload, notify, confirmRestart, openPalette, openShortcuts, theme, onThemeChange]);
}
