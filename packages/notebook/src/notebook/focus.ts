/**
 * Where the user is in the notebooks: the active cell, the mode and the
 * cursor of the focused notebook, for the status bar and the outline; and
 * requests from the outline to show a cell.
 */

import type { CursorPosition } from "../editor/CodeEditor.tsx";
import type { NotebookMode } from "./selection.ts";

export interface FocusState {
  readonly path: string;
  readonly cellId: string | null;
  readonly mode: NotebookMode;
  /** The cursor while a cell is edited. */
  readonly cursor: CursorPosition | null;
}

type RevealListener = (cellId: string) => void;

export class NotebookFocus {
  private current: FocusState | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly revealers = new Map<string, RevealListener>();

  get(): FocusState | null {
    return this.current;
  }

  set(state: FocusState): void {
    const now = this.current;
    if (
      now &&
      now.path === state.path &&
      now.cellId === state.cellId &&
      now.mode === state.mode &&
      now.cursor?.line === state.cursor?.line &&
      now.cursor?.column === state.cursor?.column
    ) {
      return;
    }
    this.current = state;
    for (const listener of this.listeners) listener();
  }

  /** The notebook at `path` is no longer shown. */
  clear(path: string): void {
    if (this.current?.path !== path) return;
    this.current = null;
    for (const listener of this.listeners) listener();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Select and scroll to a cell of the notebook at `path`, if it is shown. */
  reveal(path: string, cellId: string): boolean {
    const show = this.revealers.get(path);
    if (!show) return false;
    show(cellId);
    return true;
  }

  /** The view of `path` shows cells on request; the returned function stops it. */
  onReveal(path: string, show: RevealListener): () => void {
    this.revealers.set(path, show);
    return () => {
      if (this.revealers.get(path) === show) this.revealers.delete(path);
    };
  }
}
