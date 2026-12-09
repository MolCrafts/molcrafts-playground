/**
 * Which MIME type of a bundle to show: the first of JupyterLab's default
 * order that this notebook renders. Widget views are picked before this,
 * in `MimeView`.
 */

import type { MimeBundle } from "@molcrafts/playground-runtime";

export const RENDER_ORDER = [
  "text/html",
  "text/markdown",
  "image/svg+xml",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "text/latex",
  "application/json",
  "text/plain",
] as const;

export type RenderableMime = (typeof RENDER_ORDER)[number];

export function preferredMimeType(bundle: MimeBundle): RenderableMime | null {
  return RENDER_ORDER.find((mime) => bundle[mime] !== undefined && bundle[mime] !== null) ?? null;
}

/** Text payload of a bundle entry; JSON payloads are pretty-printed. */
export function mimeText(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? "";
}
