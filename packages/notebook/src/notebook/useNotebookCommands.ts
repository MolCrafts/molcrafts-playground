/**
 * The active notebook's entries in the command registry: the cell and run
 * commands that need its selection. Registered only while it is active, so
 * the application bar and the palette offer them only then.
 */

import { useEffect, type RefObject } from "react";

import type { DocumentStore } from "@molcrafts/playground-runtime";

import { useCommandRegistry, type Command } from "../commands.ts";
import { saveText } from "../files/transfer.ts";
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
}

export function useNotebookCommands(host: NotebookCommandHost): void {
  const registry = useCommandRegistry();
  const { active, path, store, actions, view, setView, dispatch } = host;

  useEffect(() => {
    if (!registry || !active) return;
    const current = () => view.current;
    const picked = () => selectedIds(current().selection, store.readNotebook(path).cells.map((cell) => cell.id));
    const commands: Command[] = [
      { id: "notebook:run", label: "Run selected cells", category: "Cell", shortcut: "Shift+Enter", run: () => dispatch("run-advance") },
      { id: "notebook:run-all", label: "Run all", category: "Cell", run: () => setView(actions.runAll(current())) },
      { id: "notebook:run-above", label: "Run all above", category: "Cell", run: () => setView(actions.runFrom(current(), "above")) },
      { id: "notebook:run-below", label: "Run selected and all below", category: "Cell", run: () => setView(actions.runFrom(current(), "below")) },
      { id: "notebook:insert-above", label: "Insert above", category: "Cell", shortcut: "A", run: () => dispatch("insert-above") },
      { id: "notebook:insert-below", label: "Insert below", category: "Cell", shortcut: "B", run: () => dispatch("insert-below") },
      { id: "notebook:delete", label: "Delete", category: "Cell", shortcut: "D D", run: () => dispatch("delete") },
      { id: "notebook:undo-delete", label: "Undo delete", category: "Cell", shortcut: "Z", run: () => dispatch("undo-delete") },
      { id: "notebook:to-code", label: "Change to code", category: "Cell", shortcut: "Y", run: () => dispatch("to-code") },
      { id: "notebook:to-markdown", label: "Change to Markdown", category: "Cell", shortcut: "M", run: () => dispatch("to-markdown") },
      { id: "notebook:merge", label: "Merge selected cells", category: "Cell", shortcut: "Shift+M", run: () => dispatch("merge") },
      { id: "notebook:select-all", label: "Select all cells", category: "Cell", shortcut: "Mod+A", run: () => dispatch("select-all") },
      { id: "notebook:clear-outputs", label: "Clear outputs of selected cells", category: "Cell", run: () => actions.clearOutputs(picked()) },
      { id: "notebook:clear-all-outputs", label: "Clear all outputs", category: "Cell", run: () => actions.clearOutputs() },
      { id: "notebook:line-numbers", label: "Show or hide line numbers", category: "View", shortcut: "L", run: () => dispatch("toggle-line-numbers") },
      {
        id: "notebook:export-py",
        label: "Export as Python script",
        category: "File",
        run: () => saveText(scriptName(path), notebookToScript(store.readNotebook(path)), "text/x-python"),
      },
    ];
    return registry.register(commands);
  }, [registry, active, path, store, actions, view, setView, dispatch]);
}
