/**
 * The outline of a notebook: the Markdown headings of its cells, in order,
 * with the cell each one is in. Headings inside fenced code are not
 * headings.
 */

import type { Notebook } from "@molcrafts/playground-runtime";

export interface OutlineItem {
  readonly cellId: string;
  readonly level: number;
  readonly text: string;
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;

export function outlineOf(notebook: Notebook): OutlineItem[] {
  const items: OutlineItem[] = [];
  for (const cell of notebook.cells) {
    if (cell.cell_type !== "markdown") continue;
    let fenced = false;
    for (const line of cell.source.split("\n")) {
      if (FENCE.test(line)) fenced = !fenced;
      if (fenced) continue;
      const match = HEADING.exec(line);
      if (match) items.push({ cellId: cell.id, level: match[1]!.length, text: match[2]!.replace(/[*_`]/g, "") });
    }
  }
  return items;
}

/** The item whose section holds `cellId`: the last heading at or before it. */
export function currentItem(notebook: Notebook, items: readonly OutlineItem[], cellId: string | null): number {
  if (cellId === null) return -1;
  const order = new Map(notebook.cells.map((cell, index) => [cell.id, index]));
  const at = order.get(cellId);
  if (at === undefined) return -1;
  let found = -1;
  items.forEach((item, index) => {
    if ((order.get(item.cellId) ?? Infinity) <= at) found = index;
  });
  return found;
}

export interface OutlineNode {
  readonly index: number;
  readonly item: OutlineItem;
  readonly children: OutlineNode[];
}

/** Headings nested by level: a heading holds the deeper ones after it. */
export function nest(items: readonly OutlineItem[]): OutlineNode[] {
  const roots: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  items.forEach((item, index) => {
    const node: OutlineNode = { index, item, children: [] };
    while (stack.length > 0 && stack.at(-1)!.item.level >= item.level) stack.pop();
    (stack.at(-1)?.children ?? roots).push(node);
    stack.push(node);
  });
  return roots;
}
