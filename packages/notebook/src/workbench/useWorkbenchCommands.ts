/**
 * Page-level commands: files, the kernel, the views, help and the
 * workspace. The active notebook adds its own (see useNotebookCommands).
 */

import { useEffect } from "react";

import type { Command, CommandRegistry } from "../commands.ts";
import type { PlaygroundServices } from "../context.tsx";
import { downloadFile } from "../files/transfer.ts";
import { pickFiles, uploadAll } from "../panels/FilesPanel.tsx";
import type { SideView } from "./ActivityRail.tsx";
import { messageOf, type Notify } from "./notify.tsx";
import type { SettingsPage } from "./SettingsDialog.tsx";

export interface WorkbenchCommandHost {
  readonly registry: CommandRegistry;
  readonly services: PlaygroundServices;
  readonly notify: Notify;
  readonly save?: () => void;
  readonly reset?: () => void;
  readonly confirmRestart: (options: { runAll: boolean; clear: boolean }) => void;
  readonly openPalette: () => void;
  readonly openShortcuts: () => void;
  readonly openSettings: (page: SettingsPage) => void;
  readonly showSide: (view: SideView) => void;
  readonly toggleLog: () => void;
}

export function useWorkbenchCommands(host: WorkbenchCommandHost): void {
  const { registry, services, notify, save, reset, confirmRestart, openPalette, openShortcuts, openSettings, showSide, toggleLog } = host;

  useEffect(() => {
    const { workspace, runner, kernel } = services;
    const guard = (run: () => void) => () => {
      try {
        run();
      } catch (err) {
        notify("That did not work.", messageOf(err));
      }
    };
    const commands: Command[] = [
      { id: "file:new-notebook", label: "New notebook", category: "File", run: guard(() => workspace.createNotebook()) },
      { id: "file:new-file", label: "New text file", category: "File", run: guard(() => workspace.open(workspace.store.createUntitled("", "file"))) },
      {
        id: "file:upload",
        label: "Open file from your computer…",
        category: "File",
        run: () =>
          pickFiles((files) =>
            void uploadAll(workspace.store, files, notify).then((paths) => {
              for (const path of paths) workspace.open(path);
            }),
          ),
      },
      {
        id: "file:download",
        label: "Download",
        category: "File",
        run: guard(() => {
          const path = workspace.activePath;
          if (!path) throw new Error("Open a file first.");
          downloadFile(workspace.store, path);
        }),
      },
      {
        id: "file:close",
        label: "Close the open file",
        category: "File",
        run: () => {
          const path = workspace.activePath;
          if (path) workspace.close(path);
        },
      },
      { id: "kernel:interrupt", label: "Interrupt", category: "Kernel", shortcut: "I I", run: () => runner.interrupt() },
      { id: "kernel:restart", label: "Restart", category: "Kernel", shortcut: "0 0", run: () => confirmRestart({ runAll: false, clear: false }) },
      { id: "kernel:restart-run-all", label: "Restart and run all", category: "Kernel", run: () => confirmRestart({ runAll: true, clear: false }) },
      { id: "kernel:restart-clear", label: "Restart and clear all outputs", category: "Kernel", run: () => confirmRestart({ runAll: false, clear: true }) },
      { id: "kernel:clear-log", label: "Clear the log", category: "Kernel", run: () => kernel.clearLog() },
      { id: "kernel:packages", label: "Edit packages…", category: "Kernel", run: () => openSettings("kernel") },
      { id: "view:palette", label: "Search commands", category: "View", shortcut: "Mod+Shift+C", run: openPalette },
      { id: "view:kernel-log", label: "Kernel log", category: "View", run: toggleLog },
      { id: "view:files", label: "Files", category: "View", run: () => showSide("files") },
      { id: "view:outline", label: "Outline", category: "View", run: () => showSide("outline") },
      { id: "view:packages", label: "Packages", category: "View", run: () => showSide("packages") },
      { id: "view:settings", label: "Settings…", category: "View", run: () => openSettings("appearance") },
      { id: "help:shortcuts", label: "Keyboard shortcuts", category: "Help", shortcut: "H", run: openShortcuts },
    ];
    if (save) commands.push({ id: "file:save", label: "Save now", category: "File", shortcut: "Mod+S", run: save });
    if (reset) commands.push({ id: "workspace:reset", label: "Reset playground…", category: "Workspace", run: reset });
    return registry.register(commands);
  }, [registry, services, notify, save, reset, confirmRestart, openPalette, openShortcuts, openSettings, showSide, toggleLog]);
}
