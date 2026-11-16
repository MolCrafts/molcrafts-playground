/**
 * Runs notebook cells on the kernel.
 *
 * Owns the per-cell run state Jupyter shows as `[*]` and a queued marker,
 * folds kernel output into the cells as it arrives, and holds `input()`
 * prompts until the page answers. An error stops the rest of that run, as
 * with Run All in Jupyter. Run state is not part of the notebook file.
 */

import type { DocumentStore } from "./documents.ts";
import type { ExecuteOptions, ExecuteReply, InputRequest } from "./kernel/types.ts";
import type { Cell, CodeCell, Notebook, Output } from "./nbformat.ts";
import { updateCell } from "./notebook_ops.ts";
import { emptyOutputArea, reduceOutputs, updateDisplay, type IopubEvent, type OutputArea } from "./outputs.ts";

/** The two kernel calls the runner needs. `BrowserKernel` provides them. */
export interface ExecutionKernel {
  execute(code: string, options?: ExecuteOptions): Promise<ExecuteReply>;
  interrupt(): void;
}

export type CellRunState = "idle" | "queued" | "running";

export interface PendingInput extends InputRequest {
  readonly path: string;
  readonly cellId: string;
}

export interface RunOutcome {
  /** Cells that reached the kernel. */
  readonly ran: number;
  readonly status: "ok" | "error" | "aborted";
}

type Waiting = PendingInput & { readonly resolve: (value: string) => void };

const keyOf = (path: string, cellId: string) => `${path}\u0000${cellId}`;

export class NotebookRunner {
  private readonly states = new Map<string, CellRunState>();
  private readonly inputs = new Map<string, Waiting>();
  private readonly batches = new Set<AbortController>();
  private readonly listeners = new Set<() => void>();
  private changes = 0;
  private readonly store: DocumentStore;
  private readonly kernel: ExecutionKernel;

  constructor(store: DocumentStore, kernel: ExecutionKernel) {
    this.store = store;
    this.kernel = kernel;
  }

  get version(): number {
    return this.changes;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  stateOf(path: string, cellId: string): CellRunState {
    return this.states.get(keyOf(path, cellId)) ?? "idle";
  }

  /** Whether any cell of `path` is queued or running. */
  isBusy(path?: string): boolean {
    if (path === undefined) return this.states.size > 0;
    const prefix = `${path}\u0000`;
    return [...this.states.keys()].some((key) => key.startsWith(prefix));
  }

  inputFor(path: string, cellId: string): PendingInput | null {
    const waiting = this.inputs.get(keyOf(path, cellId));
    return waiting ? { path: waiting.path, cellId: waiting.cellId, prompt: waiting.prompt, password: waiting.password } : null;
  }

  answerInput(path: string, cellId: string, value: string): void {
    const key = keyOf(path, cellId);
    const waiting = this.inputs.get(key);
    if (!waiting) return;
    this.inputs.delete(key);
    waiting.resolve(value);
    this.emit();
  }

  /** Stop the running cell and drop everything queued. */
  interrupt(): void {
    for (const batch of this.batches) batch.abort();
    for (const key of [...this.inputs.keys()]) {
      const waiting = this.inputs.get(key)!;
      this.inputs.delete(key);
      waiting.resolve("");
    }
    this.kernel.interrupt();
    this.emit();
  }

  /** Run the code cells among `cellIds`, in notebook order. */
  async run(path: string, cellIds: readonly string[]): Promise<RunOutcome> {
    const wanted = new Set(cellIds);
    const ids = this.store
      .readNotebook(path)
      .cells.filter((cell) => wanted.has(cell.id) && cell.cell_type === "code" && cell.source.trim() !== "")
      .map((cell) => cell.id);
    const batch = new AbortController();
    this.batches.add(batch);
    for (const id of ids) this.setState(path, id, "queued");
    let ran = 0;
    let status: RunOutcome["status"] = "ok";
    try {
      for (const id of ids) {
        if (batch.signal.aborted) {
          status = "aborted";
          break;
        }
        const cell = this.currentCell(path, id);
        if (!cell) {
          this.setState(path, id, null);
          continue;
        }
        ran += 1;
        const reply = await this.runCell(path, cell, batch.signal);
        if (reply.status !== "ok") {
          status = reply.status;
          break;
        }
      }
    } finally {
      this.batches.delete(batch);
      for (const id of ids) this.setState(path, id, null);
    }
    return { ran, status };
  }

  private async runCell(path: string, cell: CodeCell, signal: AbortSignal): Promise<ExecuteReply> {
    let area: OutputArea = emptyOutputArea();
    this.writeCell(path, cell.id, (current) => ({ ...current, outputs: [], execution_count: null }));
    this.setState(path, cell.id, "running");
    const apply = (event: IopubEvent) => {
      area = reduceOutputs(area, event);
      this.writeOutputs(path, cell.id, area.outputs, event);
    };
    const reply = await this.kernel.execute(cell.source, {
      signal,
      source: "cell",
      onEvent: apply,
      onInput: async (request) => {
        const value = await this.waitForInput(path, cell.id, request);
        const echo = request.password ? "·".repeat(8) : value;
        apply({ type: "stream", name: "stdout", text: `${request.prompt}${echo}\n` });
        return value;
      },
    });
    if (reply.status !== "aborted") {
      this.writeCell(path, cell.id, (current) => ({ ...current, execution_count: reply.executionCount }));
    }
    return reply;
  }

  private waitForInput(path: string, cellId: string, request: InputRequest): Promise<string> {
    return new Promise((resolve) => {
      this.inputs.set(keyOf(path, cellId), { path, cellId, prompt: request.prompt, password: request.password, resolve });
      this.emit();
    });
  }

  /** The cell as it is now; null if it was deleted or is no longer code. */
  private currentCell(path: string, cellId: string): CodeCell | null {
    if (!this.store.has(path)) return null;
    const cell = this.store.readNotebook(path).cells.find((item) => item.id === cellId);
    return cell?.cell_type === "code" ? cell : null;
  }

  /** Own outputs from the area; `update_display_data` also reaches other cells. */
  private writeOutputs(path: string, cellId: string, outputs: readonly Output[], event: IopubEvent): void {
    this.writeNotebook(path, (notebook) => {
      let next = updateCell(notebook, cellId, (cell) => (cell.cell_type === "code" ? { ...cell, outputs } : cell));
      if (event.type !== "update_display_data") return next;
      const displayId = event.transient?.display_id;
      if (!displayId) return next;
      for (const cell of next.cells) {
        if (cell.id === cellId || cell.cell_type !== "code") continue;
        const updated = updateDisplay(cell.outputs, displayId, event.data, event.metadata);
        if (updated !== cell.outputs) next = updateCell(next, cell.id, () => ({ ...cell, outputs: updated }));
      }
      return next;
    });
  }

  private writeCell(path: string, cellId: string, update: (cell: CodeCell) => Cell): void {
    this.writeNotebook(path, (notebook) =>
      updateCell(notebook, cellId, (cell) => (cell.cell_type === "code" ? update(cell) : cell)),
    );
  }

  /** A notebook closed or deleted mid-run just stops receiving output. */
  private writeNotebook(path: string, update: (notebook: Notebook) => Notebook): void {
    if (this.store.stat(path)?.kind !== "notebook") return;
    this.store.updateNotebook(path, update);
  }

  private setState(path: string, cellId: string, state: CellRunState | null): void {
    const key = keyOf(path, cellId);
    if ((this.states.get(key) ?? null) === state) return;
    if (state === null) this.states.delete(key);
    else this.states.set(key, state);
    this.emit();
  }

  private emit(): void {
    this.changes += 1;
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* one view must not break the others */
      }
    }
  }
}
