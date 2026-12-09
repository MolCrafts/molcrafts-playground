/**
 * File-extension → MIME type for the file browser and the kernel drive.
 * Unknown extensions are `text/plain` when stored as text and
 * `application/octet-stream` when stored as base64.
 */

const BY_EXTENSION: Readonly<Record<string, string>> = {
  ipynb: "application/x-ipynb+json",
  py: "text/x-python",
  md: "text/markdown",
  txt: "text/plain",
  json: "application/json",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  yaml: "text/yaml",
  yml: "text/yaml",
  toml: "text/plain",
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  xyz: "chemical/x-xyz",
  pdb: "chemical/x-pdb",
  mol: "chemical/x-mdl-molfile",
  sdf: "chemical/x-mdl-sdfile",
  cif: "chemical/x-cif",
  lammps: "text/plain",
  data: "text/plain",
  in: "text/plain",
  log: "text/plain",
  zip: "application/zip",
  gz: "application/gzip",
  npy: "application/octet-stream",
  h5: "application/x-hdf5",
};

export function extensionOf(path: string): string {
  const name = path.split("/").pop() ?? path;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function guessMimetype(path: string, format: "text" | "base64" = "text"): string {
  return BY_EXTENSION[extensionOf(path)] ?? (format === "text" ? "text/plain" : "application/octet-stream");
}

/** Whether a file of this type should be stored and edited as text. */
export function isTextMimetype(mimetype: string): boolean {
  return (
    mimetype.startsWith("text/") ||
    mimetype.startsWith("chemical/") ||
    mimetype === "application/json" ||
    mimetype === "image/svg+xml" ||
    mimetype.endsWith("+json")
  );
}
