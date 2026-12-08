/**
 * The workbench's {@link NotebookFocus}, for notebooks inside it. Null for a
 * notebook rendered on its own.
 */

import { createContext, useContext } from "react";

import type { NotebookFocus } from "./focus.ts";

export const NotebookFocusContext = createContext<NotebookFocus | null>(null);

export function useNotebookFocus(): NotebookFocus | null {
  return useContext(NotebookFocusContext);
}
