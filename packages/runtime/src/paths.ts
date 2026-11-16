/** A path the document store refused. */
export class DocumentPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentPathError";
  }
}

/**
 * Store path: no leading slash, no empty segments, no `.` or `..`.
 * Callers pass `notes/caffeine.ipynb`, not a URL.
 */
export function normalizePath(path: string): string {
  const text = path.trim().replaceAll("\\", "/").replace(/^\/+/, "").replace(/\/+$/, "");
  if (!text || /[\0]/.test(text)) {
    throw new DocumentPathError(`invalid path: ${path}`);
  }
  const parts = text.split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new DocumentPathError(`invalid path: ${path}`);
  }
  return parts.join("/");
}

/** Notebook paths end in `.ipynb`. A name without a dot gets that suffix. */
export function notebookPath(path: string): string {
  const normal = normalizePath(path);
  if (normal.endsWith(".ipynb")) return normal;
  if (normal.split("/").pop()?.includes(".")) {
    throw new DocumentPathError(`not a notebook: ${normal}`);
  }
  return `${normal}.ipynb`;
}
