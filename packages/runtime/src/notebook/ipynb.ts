/**
 * nbformat 4 files ⇄ the in-memory notebook.
 *
 * `parseIpynb(serializeIpynb(nb))` gives back `nb` for every cell type,
 * cell and notebook metadata, attachments and outputs. The only thing the
 * file does not keep is `transient` (display ids), as in Jupyter.
 *
 * Files come from users, so the reader checks every field it uses and
 * names the cell it rejects.
 */

import {
  NBFORMAT,
  NBFORMAT_MINOR,
  newCellId,
  PYTHON_METADATA,
  type Cell,
  type JsonObject,
  type MimeBundle,
  type Notebook,
  type Output,
} from "./nbformat.ts";

type MultilineString = string | string[];

export interface IpynbOutput {
  output_type: Output["output_type"];
  name?: string;
  text?: MultilineString;
  data?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  execution_count?: number | null;
  ename?: string;
  evalue?: string;
  traceback?: string[];
}

export type IpynbCell =
  | {
      cell_type: "code";
      id: string;
      metadata: Record<string, unknown>;
      source: MultilineString;
      execution_count: number | null;
      outputs: IpynbOutput[];
    }
  | {
      cell_type: "markdown" | "raw";
      id: string;
      metadata: Record<string, unknown>;
      source: MultilineString;
      attachments?: Record<string, Record<string, unknown>>;
    };

export interface IpynbDocument {
  cells: IpynbCell[];
  metadata: Record<string, unknown>;
  nbformat: number;
  nbformat_minor: number;
}

export class IpynbError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IpynbError";
  }
}

export interface SerializeOptions {
  /** Drop outputs and execution counts. Shipped examples use this. */
  readonly stripOutputs?: boolean;
}

// ── write ────────────────────────────────────────────────────────────────

/** nbformat stores multi-line text as a list of lines that keep their `\n`. */
function toLines(text: string): string[] {
  return text.length === 0 ? [] : text.split(/(?<=\n)/);
}

function isJsonMime(mime: string): boolean {
  return mime === "application/json" || mime.endsWith("+json");
}

/** Text payloads are written as lines; base64 and JSON payloads as they are. */
function writeBundle(bundle: MimeBundle): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [mime, value] of Object.entries(bundle)) {
    const lined = typeof value === "string" && (mime.startsWith("text/") || mime === "image/svg+xml");
    out[mime] = lined ? toLines(value) : value;
  }
  return out;
}

function writeOutput(output: Output): IpynbOutput {
  switch (output.output_type) {
    case "stream":
      return { output_type: "stream", name: output.name, text: toLines(output.text) };
    case "display_data":
      return { output_type: "display_data", data: writeBundle(output.data), metadata: { ...output.metadata } };
    case "execute_result":
      return {
        output_type: "execute_result",
        execution_count: output.execution_count,
        data: writeBundle(output.data),
        metadata: { ...output.metadata },
      };
    case "error":
      return { output_type: "error", ename: output.ename, evalue: output.evalue, traceback: [...output.traceback] };
  }
}

function writeCell(cell: Cell, strip: boolean): IpynbCell {
  const base = { id: cell.id, metadata: { ...cell.metadata }, source: toLines(cell.source) };
  if (cell.cell_type === "code") {
    return {
      ...base,
      cell_type: "code",
      execution_count: strip ? null : cell.execution_count,
      outputs: strip ? [] : cell.outputs.map(writeOutput),
    };
  }
  const attachments = cell.attachments
    ? Object.fromEntries(Object.entries(cell.attachments).map(([name, bundle]) => [name, writeBundle(bundle)]))
    : undefined;
  return attachments ? { ...base, cell_type: cell.cell_type, attachments } : { ...base, cell_type: cell.cell_type };
}

export function toIpynbDocument(notebook: Notebook, options: SerializeOptions = {}): IpynbDocument {
  const strip = options.stripOutputs === true;
  return {
    cells: notebook.cells.map((cell) => writeCell(cell, strip)),
    metadata: { ...notebook.metadata },
    nbformat: NBFORMAT,
    nbformat_minor: NBFORMAT_MINOR,
  };
}

/** Jupyter's layout: one-space indent, trailing newline. */
export function serializeIpynb(notebook: Notebook, options?: SerializeOptions): string {
  return `${JSON.stringify(toIpynbDocument(notebook, options), null, 1)}\n`;
}

// ── read ─────────────────────────────────────────────────────────────────

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readText(value: unknown, where: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value) && value.every((line) => typeof line === "string")) return value.join("");
  throw new IpynbError(`${where}: expected a string or a list of strings`);
}

function readMetadata(value: unknown): JsonObject {
  return isObject(value) ? value : {};
}

function readBundle(value: unknown, where: string): MimeBundle {
  if (value === undefined) return {};
  if (!isObject(value)) throw new IpynbError(`${where}: data must be an object`);
  const out: Record<string, unknown> = {};
  for (const [mime, payload] of Object.entries(value)) {
    out[mime] = isJsonMime(mime) ? payload : readText(payload, `${where} ${mime}`);
  }
  return out;
}

function readCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function readOutput(raw: unknown, where: string): Output {
  if (!isObject(raw)) throw new IpynbError(`${where}: output must be an object`);
  switch (raw.output_type) {
    case "stream":
      return {
        output_type: "stream",
        name: raw.name === "stderr" ? "stderr" : "stdout",
        text: readText(raw.text, where),
      };
    case "display_data":
      return { output_type: "display_data", data: readBundle(raw.data, where), metadata: readMetadata(raw.metadata) };
    case "execute_result":
      return {
        output_type: "execute_result",
        execution_count: readCount(raw.execution_count),
        data: readBundle(raw.data, where),
        metadata: readMetadata(raw.metadata),
      };
    case "error":
      return {
        output_type: "error",
        ename: String(raw.ename ?? "Error"),
        evalue: String(raw.evalue ?? ""),
        traceback: Array.isArray(raw.traceback) ? raw.traceback.map(String) : [],
      };
    default:
      throw new IpynbError(`${where}: unknown output_type ${JSON.stringify(raw.output_type)}`);
  }
}

/** One nbformat output from JSON, or null when it is not one. Widget state carries these. */
export function parseOutput(raw: unknown): Output | null {
  try {
    return readOutput(raw, "output");
  } catch {
    return null;
  }
}

function readAttachments(value: unknown, where: string): Record<string, MimeBundle> | undefined {
  if (!isObject(value)) return undefined;
  return Object.fromEntries(
    Object.entries(value).map(([name, bundle]) => [name, readBundle(bundle, `${where} attachment ${name}`)]),
  );
}

function readCell(raw: unknown, index: number, takeId: (id: unknown) => string): Cell {
  const where = `cell ${index}`;
  if (!isObject(raw)) throw new IpynbError(`${where}: must be an object`);
  const base = { id: takeId(raw.id), source: readText(raw.source, where), metadata: readMetadata(raw.metadata) };
  switch (raw.cell_type) {
    case "code": {
      const outputs = Array.isArray(raw.outputs) ? raw.outputs : [];
      return {
        ...base,
        cell_type: "code",
        execution_count: readCount(raw.execution_count),
        outputs: outputs.map((output, at) => readOutput(output, `${where} output ${at}`)),
      };
    }
    case "markdown":
    case "raw": {
      const attachments = readAttachments(raw.attachments, where);
      return attachments ? { ...base, cell_type: raw.cell_type, attachments } : { ...base, cell_type: raw.cell_type };
    }
    default:
      throw new IpynbError(`${where}: unknown cell_type ${JSON.stringify(raw.cell_type)}`);
  }
}

/** Ids are kept when valid and unique; anything else gets a fresh one. */
function idAllocator(): (id: unknown) => string {
  const seen = new Set<string>();
  return (id) => {
    let next = typeof id === "string" && /^[a-zA-Z0-9-_]{1,64}$/.test(id) && !seen.has(id) ? id : newCellId();
    while (seen.has(next)) next = newCellId();
    seen.add(next);
    return next;
  };
}

/** Parse an nbformat 4 document, or its JSON text. */
export function parseIpynb(input: string | unknown): Notebook {
  let doc: unknown = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input);
    } catch (err) {
      throw new IpynbError(`not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (!isObject(doc)) throw new IpynbError("notebook must be a JSON object");
  if (doc.nbformat !== NBFORMAT) {
    throw new IpynbError(`nbformat ${String(doc.nbformat)} is not supported; open it in Jupyter and save as nbformat 4`);
  }
  if (!Array.isArray(doc.cells)) throw new IpynbError("notebook has no 'cells' list");
  const takeId = idAllocator();
  const metadata = readMetadata(doc.metadata);
  return {
    cells: doc.cells.map((cell, index) => readCell(cell, index, takeId)),
    metadata: Object.keys(metadata).length > 0 ? metadata : PYTHON_METADATA,
    nbformat: NBFORMAT,
    nbformat_minor: NBFORMAT_MINOR,
  };
}
