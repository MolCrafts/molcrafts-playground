/**
 * The active notebook's entries in the command registry: Run, Edit and
 * Kernel commands that need its selection. Registered only while active.
 */

import { useEffect, type RefObject } from "react";

import type { DocumentStore } from "@molcrafts/playground-runtime";

import { useCommandRegistry, type Command } from "../commands.ts";
import type { NotebookActions, ViewState } from "./actions.ts";
import { notebookToScript, scriptName } from "./export.ts";
import type { NotebookCommand } from "./keymap.ts";
import { selectedIds } from "./selection.ts";

export interface NotebookCommandHost {
  readonly active: boolean;
  readonly path: string;
  readonly store: DocumentStore;
  readonly actions: NotebookActions;
  readonly view: RefObject<ViewState>;
  readonly setView: (view: ViewState) => void;
  readonly dispatch: (command: NotebookCommand) => void;
  readonly confirmRestart: (runAll: boolean, clear: boolean) => void;
}

function saveText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function useNotebookCommands(host: NotebookCommandHost): void {
  const registry = useCommandRegistry();
  const { active, path, store, actions, view, setView, dispatch, confirmRestart } = host;

  useEffect(() => {
    if (!registry || !active) return;
    const current = () => view.current;
    const commands: Command[] = [
      { id: "notebook:run", label: "Run selected cells", category: "Run", shortcut: "Shift+Enter", run: () => dispatch("run-advance") },
      { id: "notebook:run-all", label: "Run all cells", category: "Run", run: () => setView(actions.runAll(current())) },
      { id: "notebook:run-above", label: "Run all above the selected cell", category: "Run", run: () => setView(actions.runFrom(current(), "above")) },
      { id: "notebook:run-below", label: "Run the selected cell and all below", category: "Run", run: () => setView(actions.runFrom(current(), "below")) },
      { id: "notebook:restart-run-all", label: "Restart the kernel and run all cells", category: "Kernel", run: () => confirmRestart(true, false) },
      { id: "notebook:restart-clear", label: "Restart the kernel and clear all outputs", category: "Kernel", run: () => confirmRestart(false, true) },
      {
        id: "notebook:clear-outputs",
        label: "Clear outputs of selected cells",
        category: "Edit",
        run: () => actions.clearOutputs(selectedIds(current().selection, store.readNotebook(path).cells.map((cell) => cell.id))),
      },
      { id: "notebook:clear-all-outputs", label: "Clear all outputs", category: "Edit", run: () => actions.clearOutputs() },
      { id: "notebook:undo-delete", label: "Undo cell deletion", category: "Edit", shortcut: "Z", run: () => dispatch("undo-delete") },
      { id: "notebook:select-all", label: "Select all cells", category: "Edit", shortcut: "Ctrl+A", run: () => dispatch("select-all") },
      { id: "notebook:merge", label: "Merge selected cells", category: "Edit", shortcut: "Shift+M", run: () => dispatch("merge") },
      { id: "notebook:to-code", label: "Change cell type to code", category: "Edit", shortcut: "Y", run: () => dispatch("to-code") },
      { id: "notebook:to-markdown", label: "Change cell type to Markdown", category: "Edit", shortcut: "M", run: () => dispatch("to-markdown") },
      { id: "notebook:line-numbers", label: "Show or hide line numbers", category: "View", shortcut: "L", run: () => dispatch("toggle-line-numbers") },
      {
        id: "notebook:export-py",
        label: "Download as Python script",
        category: "File",
        run: () => saveText(scriptName(path), notebookToScript(store.readNotebook(path)), "text/x-python"),
      },
    ];
    return registry.register(commands);
  }, [registry, active, path, store, actions, view, setView, dispatch, confirmRestart]);
}
