/**
 * Notebook commands applied to the document, the runner and the view state.
 *
 * The view owns a {@link ViewState} and hands each command here. Document
 * edits go through the store (so autosave and the kernel drive see them);
 * runs go to the runner. Anything that needs the page — a confirm dialog,
 * the help sheet, the palette — comes back as an `effect` for the view.
 */

import {
  cloneCells,
  codeCell,
  deleteCells,
  insertCells,
  markdownCell,
  mergeCells,
  moveCells,
  setCellsType,
  splitCell,
  updateCell,
  type Cell,
  type DocumentStore,
  type NotebookRunner,
} from "@molcrafts/playground-runtime";

import type { NotebookCommand } from "./keymap.ts";
import { moveActive, selectAll, selectedIds, setMode, settle, type SelectionState } from "./selection.ts";

export interface ViewState {
  readonly selection: SelectionState;
  /** Markdown cells showing their source instead of the rendered text. */
  readonly unrendered: ReadonlySet<string>;
  readonly lineNumbers: boolean;
}

export type ViewEffect = "help" | "save" | "palette" | "confirm-restart";

export interface ActionResult {
  readonly view: ViewState;
  readonly effect?: ViewEffect;
}

/** Copied cells, shared by every notebook on the page. */
export class CellClipboard {
  private cells: readonly Cell[] = [];

  get isEmpty(): boolean {
    return this.cells.length === 0;
  }

  write(cells: readonly Cell[]): void {
    this.cells = cells;
  }

  read(): Cell[] {
    return cloneCells(this.cells);
  }
}

interface Deleted {
  readonly index: number;
  readonly cells: readonly Cell[];
}

const HEADING = /^#{1,6}\s+/;

function withUnrendered(view: ViewState, ids: Iterable<string>, on: boolean): ViewState {
  const next = new Set(view.unrendered);
  for (const id of ids) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return { ...view, unrendered: next };
}

export class NotebookActions {
  private readonly undo: Deleted[] = [];
  private readonly store: DocumentStore;
  private readonly runner: NotebookRunner;
  private readonly clipboard: CellClipboard;
  readonly path: string;

  constructor(store: DocumentStore, runner: NotebookRunner, clipboard: CellClipboard, path: string) {
    this.store = store;
    this.runner = runner;
    this.clipboard = clipboard;
    this.path = path;
  }

  get canUndoDelete(): boolean {
    return this.undo.length > 0;
  }

  apply(command: NotebookCommand, view: ViewState): ActionResult {
    const ids = this.ids();
    const selection = view.selection;
    const picked = selectedIds(selection, ids);
    switch (command) {
      case "run":
        return { view: this.runCells(view, picked) };
      case "run-advance":
        return { view: this.runAdvance(view, picked) };
      case "run-insert-below": {
        const ran = this.runCells(view, picked);
        return { view: this.insertAt(ran, this.indexAfter(picked), codeCell(), "edit") };
      }
      case "edit":
        return { view: this.edit(view) };
      case "command-mode":
        return { view: { ...view, selection: setMode(selection, "command") } };
      case "insert-above":
        return { view: this.insertAt(view, this.indexOf(picked[0]), codeCell(), "command") };
      case "insert-below":
        return { view: this.insertAt(view, this.indexAfter(picked), codeCell(), "command") };
      case "delete":
        return { view: this.remove(view, picked) };
      case "cut":
        this.copy(picked);
        return { view: this.remove(view, picked) };
      case "copy":
        this.copy(picked);
        return { view };
      case "paste-below":
        return { view: this.paste(view, this.indexAfter(picked)) };
      case "paste-above":
        return { view: this.paste(view, this.indexOf(picked[0])) };
      case "undo-delete":
        return { view: this.undoDelete(view) };
      case "to-code":
      case "to-raw":
        this.change((nb) => setCellsType(nb, picked, command === "to-code" ? "code" : "raw"));
        return { view: withUnrendered(view, picked, false) };
      case "to-markdown": {
        const changed = picked.filter((id) => this.cell(id)?.cell_type !== "markdown");
        this.change((nb) => setCellsType(nb, picked, "markdown"));
        return { view: withUnrendered(view, changed, true) };
      }
      case "select-up":
      case "select-down":
      case "extend-up":
      case "extend-down": {
        const delta = command.endsWith("up") ? -1 : 1;
        return { view: { ...view, selection: moveActive(selection, ids, delta, command.startsWith("extend")) } };
      }
      case "select-all":
        return { view: { ...view, selection: selectAll(selection, ids) } };
      case "merge":
        return { view: this.merge(view, picked, ids) };
      case "toggle-output":
        this.toggleOutputs(picked);
        return { view };
      case "toggle-line-numbers":
        return { view: { ...view, lineNumbers: !view.lineNumbers } };
      case "interrupt":
        this.runner.interrupt();
        return { view };
      case "restart":
        return { view, effect: "confirm-restart" };
      case "save":
      case "help":
      case "palette":
        return { view, effect: command };
      case "split":
        return { view };
      default:
        return { view: this.heading(view, picked, Number(command.slice("heading-".length))) };
    }
  }

  /** Split the active cell at a cursor offset (the editor knows it). */
  splitAt(view: ViewState, offset: number): ViewState {
    const id = view.selection.activeId;
    if (!id) return view;
    const before = this.ids();
    this.change((nb) => splitCell(nb, id, offset));
    const after = this.ids();
    const second = after[after.indexOf(id) + 1];
    return second && !before.includes(second)
      ? { ...view, selection: { activeId: second, anchorId: second, mode: "edit" } }
      : view;
  }

  /** Insert a copy of one cell below it and select the copy. */
  duplicate(view: ViewState, id: string): ViewState {
    const cell = this.cell(id);
    if (!cell) return view;
    const [copy] = cloneCells([cell]);
    this.change((nb) => insertCells(nb, this.indexOf(id) + 1, [copy!]));
    return { ...view, selection: { activeId: copy!.id, anchorId: copy!.id, mode: "command" } };
  }

  /** Move the selected cells up or down one place. */
  move(view: ViewState, delta: -1 | 1): ViewState {
    this.change((nb) => moveCells(nb, selectedIds(view.selection, this.ids()), delta));
    return view;
  }

  setSource(id: string, source: string): void {
    this.change((nb) => updateCell(nb, id, (cell) => (cell.source === source ? cell : { ...cell, source })));
  }

  /** Clear outputs of the given cells, or of all cells. */
  clearOutputs(ids?: readonly string[]): void {
    const only = ids ? new Set(ids) : null;
    this.change((nb) => ({
      ...nb,
      cells: nb.cells.map((cell) =>
        cell.cell_type === "code" && (!only || only.has(cell.id)) && (cell.outputs.length > 0 || cell.execution_count !== null)
          ? { ...cell, outputs: [], execution_count: null }
          : cell,
      ),
    }));
  }

  /** Run every cell, in order. */
  runAll(view: ViewState): ViewState {
    return this.runCells(view, this.ids());
  }

  /** Run the cells above the active one (`above`), or it and all below. */
  runFrom(view: ViewState, direction: "above" | "below"): ViewState {
    const ids = this.ids();
    const at = view.selection.activeId === null ? 0 : Math.max(0, ids.indexOf(view.selection.activeId));
    return this.runCells(view, direction === "above" ? ids.slice(0, at) : ids.slice(at));
  }

  // ── internals ──────────────────────────────────────────────────────────

  private ids(): string[] {
    return this.store.readNotebook(this.path).cells.map((cell) => cell.id);
  }

  private cell(id: string): Cell | undefined {
    return this.store.readNotebook(this.path).cells.find((cell) => cell.id === id);
  }

  private indexOf(id: string | undefined): number {
    return id === undefined ? 0 : Math.max(0, this.ids().indexOf(id));
  }

  private indexAfter(picked: readonly string[]): number {
    const last = picked.at(-1);
    return last === undefined ? this.ids().length : this.ids().indexOf(last) + 1;
  }

  private change(update: Parameters<DocumentStore["updateNotebook"]>[1]): void {
    this.store.updateNotebook(this.path, update);
  }

  private runCells(view: ViewState, picked: readonly string[]): ViewState {
    if (picked.length === 0) return view;
    void this.runner.run(this.path, picked);
    return { ...withUnrendered(view, picked, false), selection: setMode(view.selection, "command") };
  }

  /** Shift+Enter: run, then select the next cell; at the end, add one and edit it. */
  private runAdvance(view: ViewState, picked: readonly string[]): ViewState {
    const ran = this.runCells(view, picked);
    const ids = this.ids();
    const next = ids[this.indexAfter(picked)];
    if (next) return { ...ran, selection: { activeId: next, anchorId: next, mode: "command" } };
    return this.insertAt(ran, ids.length, codeCell(), "edit");
  }

  private edit(view: ViewState): ViewState {
    const id = view.selection.activeId;
    if (!id) return view;
    const selection = setMode(view.selection, "edit");
    return this.cell(id)?.cell_type === "markdown" ? { ...withUnrendered(view, [id], true), selection } : { ...view, selection };
  }

  private insertAt(view: ViewState, index: number, cell: Cell, mode: "edit" | "command"): ViewState {
    this.change((nb) => insertCells(nb, index, [cell]));
    const next = { ...view, selection: { activeId: cell.id, anchorId: cell.id, mode } };
    return cell.cell_type === "markdown" ? withUnrendered(next, [cell.id], true) : next;
  }

  private remove(view: ViewState, picked: readonly string[]): ViewState {
    if (picked.length === 0) return view;
    const before = this.ids();
    const notebook = this.store.readNotebook(this.path);
    this.undo.push({ index: before.indexOf(picked[0]!), cells: notebook.cells.filter((cell) => picked.includes(cell.id)) });
    this.change((nb) => deleteCells(nb, picked));
    return { ...view, selection: settle(view.selection, this.ids(), before) };
  }

  private copy(picked: readonly string[]): void {
    const wanted = new Set(picked);
    this.clipboard.write(this.store.readNotebook(this.path).cells.filter((cell) => wanted.has(cell.id)));
  }

  private paste(view: ViewState, index: number): ViewState {
    if (this.clipboard.isEmpty) return view;
    const cells = this.clipboard.read();
    this.change((nb) => insertCells(nb, index, cells));
    const last = cells.at(-1)!.id;
    return { ...view, selection: { activeId: last, anchorId: cells[0]!.id, mode: "command" } };
  }

  private undoDelete(view: ViewState): ViewState {
    const deleted = this.undo.pop();
    if (!deleted) return view;
    this.change((nb) => insertCells(nb, deleted.index, cloneCells(deleted.cells)));
    const first = this.ids()[deleted.index];
    return first ? { ...view, selection: { activeId: first, anchorId: first, mode: "command" } } : view;
  }

  private merge(view: ViewState, picked: readonly string[], ids: readonly string[]): ViewState {
    const below = picked.length === 1 ? ids[ids.indexOf(picked[0]!) + 1] : undefined;
    const targets = picked.length > 1 ? picked : below ? [picked[0]!, below] : [];
    if (targets.length < 2) return view;
    this.change((nb) => mergeCells(nb, targets));
    const head = targets[0]!;
    return { ...view, selection: { activeId: head, anchorId: head, mode: "command" } };
  }

  private toggleOutputs(picked: readonly string[]): void {
    this.change((nb) =>
      picked.reduce(
        (current, id) =>
          updateCell(current, id, (cell) => {
            if (cell.cell_type !== "code") return cell;
            const jupyter = (cell.metadata.jupyter ?? {}) as Record<string, unknown>;
            const hidden = jupyter.outputs_hidden === true;
            return { ...cell, metadata: { ...cell.metadata, jupyter: { ...jupyter, outputs_hidden: !hidden } } };
          }),
        nb,
      ),
    );
  }

  private heading(view: ViewState, picked: readonly string[], level: number): ViewState {
    const prefix = `${"#".repeat(level)} `;
    this.change((nb) =>
      picked.reduce(
        (current, id) =>
          updateCell(current, id, (cell) => {
            const typed = cell.cell_type === "markdown" ? cell : markdownCell(cell.source, cell.id);
            return { ...typed, source: prefix + typed.source.replace(HEADING, "") };
          }),
        nb,
      ),
    );
    return withUnrendered(view, picked, false);
  }
}
