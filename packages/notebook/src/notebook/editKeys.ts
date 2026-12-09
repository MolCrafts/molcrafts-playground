/**
 * Key bindings for a cell editor in edit mode. They run before the
 * editor's own bindings but yield to an open completion list or help
 * tooltip, so arrows and Escape still work there.
 */

import { completionStatus } from "@codemirror/autocomplete";
import type { EditorView, KeyBinding } from "@codemirror/view";

import { atFirstLine, atLastLine, closeInspection, cursorOffset } from "../editor/extensions.ts";
import type { NotebookCommand } from "./keymap.ts";

export interface EditKeyHandlers {
  command(command: NotebookCommand): void;
  split(offset: number): void;
  /** Leave this cell for the one above (-1) or below (1), still editing. */
  navigate(delta: -1 | 1): void;
}

function completing(view: EditorView): boolean {
  return completionStatus(view.state) !== null;
}

export function editKeys(handlers: EditKeyHandlers): KeyBinding[] {
  const run = (command: NotebookCommand) => () => {
    handlers.command(command);
    return true;
  };
  return [
    { key: "Shift-Enter", run: run("run-advance") },
    // Jupyter runs in place on Ctrl+Enter everywhere; Cmd+Enter on macOS too.
    { key: "Mod-Enter", run: run("run") },
    { key: "Ctrl-Enter", run: run("run") },
    { key: "Alt-Enter", run: run("run-insert-below") },
    { key: "Mod-s", run: run("save"), preventDefault: true },
    { key: "Mod-Shift-c", run: run("palette"), preventDefault: true },
    {
      key: "Escape",
      run: (view) => {
        if (completing(view)) return false; // the completion keymap closes the list
        if (closeInspection(view)) return true;
        handlers.command("command-mode");
        return true;
      },
    },
    {
      key: "Mod-Shift--",
      run: (view) => {
        handlers.split(cursorOffset(view));
        return true;
      },
    },
    {
      key: "ArrowUp",
      run: (view) => {
        if (completing(view) || !atFirstLine(view)) return false;
        handlers.navigate(-1);
        return true;
      },
    },
    {
      key: "ArrowDown",
      run: (view) => {
        if (completing(view) || !atLastLine(view)) return false;
        handlers.navigate(1);
        return true;
      },
    },
  ];
}
