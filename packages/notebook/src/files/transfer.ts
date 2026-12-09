/**
 * Moving files between the user's disk and the workspace store.
 */

import { guessMimetype, isTextMimetype, serializeIpynb, type DocumentStore } from "@molcrafts/playground-runtime";

/** Larger uploads are refused: the session lives in IndexedDB and in memory. */
export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function fromBase64(content: string): Uint8Array<ArrayBuffer> {
  const binary = atob(content);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

/** Write one dropped or picked file into `dir`. Returns its store path. */
/**
 * Where an upload named `name` goes in `dir`: the name itself, or
 * `stem (1).ext`, `stem (2).ext`… when it is taken, so an upload never
 * replaces a file.
 */
export function freePath(store: Pick<DocumentStore, "stat">, dir: string, name: string): string {
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let path = joinPath(dir, name);
  for (let index = 1; store.stat(path); index += 1) path = joinPath(dir, `${stem} (${index})${ext}`);
  return path;
}

export async function uploadFile(store: DocumentStore, dir: string, file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UploadError(`${file.name} is larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
  }
  const path = freePath(store, dir, file.name);
  const mimetype = guessMimetype(file.name, "base64");
  if (file.name.endsWith(".ipynb") || isTextMimetype(mimetype) || isTextMimetype(file.type || "")) {
    store.writeText(path, await file.text());
  } else {
    store.writeBase64(path, toBase64(new Uint8Array(await file.arrayBuffer())), file.type || mimetype);
  }
  return path;
}

/** A Blob of what `path` holds, as the user would save it. */
export function fileBlob(store: DocumentStore, path: string): Blob {
  const entry = store.stat(path);
  if (!entry || entry.kind === "directory") throw new UploadError(`cannot download ${path}`);
  if (entry.kind === "notebook") {
    return new Blob([serializeIpynb(store.readNotebook(path))], { type: "application/x-ipynb+json" });
  }
  const file = store.readFile(path);
  return file.format === "text" ? new Blob([file.content], { type: file.mimetype }) : new Blob([fromBase64(file.content)], { type: file.mimetype });
}

/** Hand `blob` to the browser's download as `name`. */
export function saveBlob(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function saveText(name: string, text: string, type: string): void {
  saveBlob(name, new Blob([text], { type }));
}

/** Save `path` through the browser's download. */
export function downloadFile(store: DocumentStore, path: string): void {
  saveBlob(path.split("/").pop() ?? path, fileBlob(store, path));
}

/** `data:` URL for showing an image file. */
export function imageUrl(store: DocumentStore, path: string): string {
  const file = store.readFile(path);
  return file.format === "base64"
    ? `data:${file.mimetype};base64,${file.content}`
    : `data:${file.mimetype};charset=utf-8,${encodeURIComponent(file.content)}`;
}
