/**
 * nbformat 4 in memory.
 *
 * Same shapes as the file format with two differences: multi-line strings
 * are single strings (the file splits them into lines), and display outputs
 * keep `transient.display_id` so `update_display_data` can find them. The
 * writer drops `transient`, as Jupyter does.
 *
 * Every value here is treated as immutable. Helpers return new objects.
 */

/** MIME type → payload. JSON types (`application/json`, `*+json`) hold objects. */
export type MimeBundle = Readonly<Record<string, unknown>>;

export type JsonObject = Readonly<Record<string, unknown>>;

export interface StreamOutput {
  readonly output_type: "stream";
  readonly name: "stdout" | "stderr";
  readonly text: string;
}

export interface DisplayDataOutput {
  readonly output_type: "display_data";
  readonly data: MimeBundle;
  readonly metadata: JsonObject;
  readonly transient?: { readonly display_id?: string };
}

export interface ExecuteResultOutput {
  readonly output_type: "execute_result";
  readonly execution_count: number | null;
  readonly data: MimeBundle;
  readonly metadata: JsonObject;
  readonly transient?: { readonly display_id?: string };
}

export interface ErrorOutput {
  readonly output_type: "error";
  readonly ename: string;
  readonly evalue: string;
  readonly traceback: readonly string[];
}

export type Output = StreamOutput | DisplayDataOutput | ExecuteResultOutput | ErrorOutput;

export type CellType = "code" | "markdown" | "raw";

interface CellBase {
  readonly id: string;
  readonly source: string;
  readonly metadata: JsonObject;
}

export interface CodeCell extends CellBase {
  readonly cell_type: "code";
  readonly execution_count: number | null;
  readonly outputs: readonly Output[];
}

export interface MarkdownCell extends CellBase {
  readonly cell_type: "markdown";
  readonly attachments?: Readonly<Record<string, MimeBundle>>;
}

export interface RawCell extends CellBase {
  readonly cell_type: "raw";
  readonly attachments?: Readonly<Record<string, MimeBundle>>;
}

export type Cell = CodeCell | MarkdownCell | RawCell;

export interface Notebook {
  readonly cells: readonly Cell[];
  readonly metadata: JsonObject;
  readonly nbformat: 4;
  readonly nbformat_minor: number;
}

export const NBFORMAT = 4;
export const NBFORMAT_MINOR = 5;

export const PYTHON_METADATA: JsonObject = {
  kernelspec: { display_name: "Python (Pyodide)", language: "python", name: "python" },
  language_info: { name: "python", file_extension: ".py", mimetype: "text/x-python" },
};

/** nbformat 4.5 ids: 1–64 chars of `[a-zA-Z0-9-_]`. */
export function newCellId(): string {
  return crypto.randomUUID().replaceAll("-", "").slice(0, 16);
}

export function codeCell(source = "", id = newCellId()): CodeCell {
  return { id, cell_type: "code", source, metadata: {}, execution_count: null, outputs: [] };
}

export function markdownCell(source = "", id = newCellId()): MarkdownCell {
  return { id, cell_type: "markdown", source, metadata: {} };
}

export function rawCell(source = "", id = newCellId()): RawCell {
  return { id, cell_type: "raw", source, metadata: {} };
}

/** One empty code cell, Python kernelspec. */
export function emptyNotebook(): Notebook {
  return {
    cells: [codeCell()],
    metadata: PYTHON_METADATA,
    nbformat: NBFORMAT,
    nbformat_minor: NBFORMAT_MINOR,
  };
}

/**
 * Same id and source, other type. Outputs go when a code cell stops being
 * code; attachments go when a cell becomes code.
 */
export function changeCellType(cell: Cell, type: CellType): Cell {
  if (cell.cell_type === type) return cell;
  const base = { id: cell.id, source: cell.source, metadata: cell.metadata };
  if (type === "code") return { ...base, cell_type: "code", execution_count: null, outputs: [] };
  const attachments = cell.cell_type === "code" ? undefined : cell.attachments;
  return attachments ? { ...base, cell_type: type, attachments } : { ...base, cell_type: type };
}

/** A code cell with no outputs and no count. Other cells come back as they are. */
export function clearCellOutputs(cell: Cell): Cell {
  if (cell.cell_type !== "code") return cell;
  if (cell.outputs.length === 0 && cell.execution_count === null) return cell;
  return { ...cell, outputs: [], execution_count: null };
}
