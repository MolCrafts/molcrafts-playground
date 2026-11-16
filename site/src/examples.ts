/**
 * Files a first visit starts with. They come from `files/` in this repo and
 * are only written into an empty session, never over the user's work.
 */

import type { PlaygroundSession } from "@molcrafts/playground-runtime";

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

/** Write the examples into an empty session and open the first notebook. */
export function seedExamples(session: PlaygroundSession): void {
  if (session.store.walk().length > 0) return;
  for (const [path, text] of EXAMPLES) session.store.writeText(path, text);
  session.open("molpy-quickstart.ipynb");
}
