/**
 * A notebook as a Python script, as Jupyter's "Executable Script" export:
 * code cells verbatim with `# In[n]:` markers, Markdown as comments, raw
 * cells dropped. IPython magics are commented out so the file runs.
 */

import type { Notebook } from "@molcrafts/playground-runtime";

function commentOut(source: string): string {
  return source
    .split("\n")
    .map((line) => (line.trim() === "" ? "#" : `# ${line}`))
    .join("\n");
}

function guardMagics(source: string): string {
  return source
    .split("\n")
    .map((line) => (/^\s*[%!]/.test(line) ? `# ${line}` : line))
    .join("\n");
}

export function notebookToScript(notebook: Notebook): string {
  const blocks = ["#!/usr/bin/env python", "# coding: utf-8"];
  for (const cell of notebook.cells) {
    if (cell.cell_type === "markdown" && cell.source.trim()) blocks.push(commentOut(cell.source.trimEnd()));
    if (cell.cell_type === "code") blocks.push(`# In[${cell.execution_count ?? " "}]:\n\n\n${guardMagics(cell.source.trimEnd())}`);
  }
  return `${blocks.join("\n\n\n")}\n`;
}

export function scriptName(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.ipynb$/, ".py");
}
