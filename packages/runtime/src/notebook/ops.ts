/**
 * Notebook edits as pure functions. Each returns a new notebook, or the
 * same one when nothing changed, so a store can skip no-op writes.
 */

import { changeCellType, codeCell, newCellId, type Cell, type CellType, type Notebook } from "./nbformat.ts";

export function insertCells(notebook: Notebook, index: number, cells: readonly Cell[]): Notebook {
  if (cells.length === 0) return notebook;
  const at = Math.max(0, Math.min(index, notebook.cells.length));
  return { ...notebook, cells: [...notebook.cells.slice(0, at), ...cells, ...notebook.cells.slice(at)] };
}

/** Removing every cell leaves one empty code cell, as Jupyter does. */
export function deleteCells(notebook: Notebook, ids: readonly string[]): Notebook {
  const drop = new Set(ids);
  const cells = notebook.cells.filter((cell) => !drop.has(cell.id));
  if (cells.length === notebook.cells.length) return notebook;
  return { ...notebook, cells: cells.length > 0 ? cells : [codeCell()] };
}

/**
 * Move the selected cells one step up (`-1`) or down (`1`). The selection
 * moves as a block; at an edge nothing moves.
 */
export function moveCells(notebook: Notebook, ids: readonly string[], delta: -1 | 1): Notebook {
  const picked = new Set(ids);
  const indexes = notebook.cells.flatMap((cell, index) => (picked.has(cell.id) ? [index] : []));
  if (indexes.length === 0) return notebook;
  const first = indexes[0]!;
  const last = indexes.at(-1)!;
  if ((delta < 0 && first === 0) || (delta > 0 && last === notebook.cells.length - 1)) return notebook;
  const block = notebook.cells.filter((cell) => picked.has(cell.id));
  const rest = notebook.cells.filter((cell) => !picked.has(cell.id));
  const at = delta < 0 ? first - 1 : first + 1;
  return { ...notebook, cells: [...rest.slice(0, at), ...block, ...rest.slice(at)] };
}

export function updateCell(notebook: Notebook, id: string, update: (cell: Cell) => Cell): Notebook {
  const index = notebook.cells.findIndex((cell) => cell.id === id);
  if (index < 0) return notebook;
  const current = notebook.cells[index]!;
  const next = update(current);
  if (next === current) return notebook;
  return { ...notebook, cells: notebook.cells.with(index, next) };
}

export function setCellsType(notebook: Notebook, ids: readonly string[], type: CellType): Notebook {
  return ids.reduce((current, id) => updateCell(current, id, (cell) => changeCellType(cell, type)), notebook);
}

/**
 * Split at `offset` into the source. The first half keeps the id; a single
 * newline at the cut is dropped, as JupyterLab does.
 */
export function splitCell(notebook: Notebook, id: string, offset: number): Notebook {
  const index = notebook.cells.findIndex((cell) => cell.id === id);
  if (index < 0) return notebook;
  const cell = notebook.cells[index]!;
  const head = cell.source.slice(0, offset).replace(/\n$/, "");
  const tail = cell.source.slice(offset).replace(/^\n/, "");
  const first: Cell =
    cell.cell_type === "code" ? { ...cell, source: head, outputs: [], execution_count: null } : { ...cell, source: head };
  const second = changeCellType(codeCell(tail), cell.cell_type);
  return { ...notebook, cells: notebook.cells.toSpliced(index, 1, first, second) };
}

/** Merge into the first selected cell. Its type wins; code outputs are cleared. */
export function mergeCells(notebook: Notebook, ids: readonly string[]): Notebook {
  const picked = new Set(ids);
  const chosen = notebook.cells.filter((cell) => picked.has(cell.id));
  if (chosen.length < 2) return notebook;
  const head = chosen[0]!;
  const source = chosen.map((cell) => cell.source).join("\n\n");
  const merged: Cell =
    head.cell_type === "code" ? { ...head, source, outputs: [], execution_count: null } : { ...head, source };
  const cells = notebook.cells.flatMap((cell) => {
    if (cell.id === head.id) return [merged];
    return picked.has(cell.id) ? [] : [cell];
  });
  return { ...notebook, cells };
}

/** Copies for paste and duplicate. Ids must stay unique in a notebook. */
export function cloneCells(cells: readonly Cell[]): Cell[] {
  return cells.map((cell) => ({ ...cell, id: newCellId() }));
}
