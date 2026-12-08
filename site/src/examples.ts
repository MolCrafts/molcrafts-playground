/**
 * Files a first visit starts with. They come from `files/` in this repo and
 * are only written into an empty workspace, never over the user's work.
 */

import type { Workspace } from "@molcrafts/playground-runtime";

import readme from "../../files/README.md?raw";
import molpyQuickstart from "../../files/molpy-quickstart.ipynb?raw";
import molvisNotebook from "../../files/molvis.ipynb?raw";
import widgetsNotebook from "../../files/widgets.ipynb?raw";

const EXAMPLES: readonly (readonly [path: string, text: string])[] = [
  ["README.md", readme],
  ["molpy-quickstart.ipynb", molpyQuickstart],
  ["molvis.ipynb", molvisNotebook],
  ["widgets.ipynb", widgetsNotebook],
];

/** Write the examples into an empty workspace and open the first notebook. */
export function seedExamples(workspace: Workspace): void {
  if (workspace.store.walk().length > 0) return;
  for (const [path, text] of EXAMPLES) workspace.store.writeText(path, text);
  workspace.open("molpy-quickstart.ipynb");
}
