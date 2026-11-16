/**
 * Binary values in widget state.
 *
 * On the wire, binary values travel as separate message buffers and the
 * JSON state lists where each one belongs (`buffer_paths`). These are the
 * page halves of ipywidgets' `_put_buffers` and `_remove_buffers`. Both
 * return new objects; the input state is never changed.
 */

import type { WidgetState } from "./model.ts";

export type BufferPath = readonly (string | number)[];

export interface SplitState {
  readonly state: WidgetState;
  readonly buffers: readonly DataView[];
  readonly bufferPaths: readonly BufferPath[];
}

/** Read `buffer_paths` from a message, dropping malformed entries. */
export function readBufferPaths(value: unknown): BufferPath[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (path): path is BufferPath =>
      Array.isArray(path) && path.length > 0 && path.every((key) => typeof key === "string" || typeof key === "number"),
  );
}

/** `state` with `buffers[i]` placed at `paths[i]`. */
export function putBuffers(state: WidgetState, paths: readonly BufferPath[], buffers: readonly DataView[]): WidgetState {
  let next: unknown = state;
  paths.forEach((path, index) => {
    const buffer = buffers[index];
    if (buffer) next = setIn(next, path, buffer);
  });
  return next as WidgetState;
}

function setIn(container: unknown, path: BufferPath, value: unknown): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return value;
  if (Array.isArray(container) && typeof key === "number") {
    const copy = [...container];
    copy[key] = setIn(copy[key], rest, value);
    return copy;
  }
  const base = typeof container === "object" && container !== null ? (container as Record<string, unknown>) : {};
  return { ...base, [key]: setIn(base[key], rest, value) };
}

function isBinary(value: unknown): value is ArrayBuffer | ArrayBufferView {
  return value instanceof ArrayBuffer || ArrayBuffer.isView(value);
}

function asDataView(value: ArrayBuffer | ArrayBufferView): DataView {
  if (value instanceof DataView) return value;
  if (value instanceof ArrayBuffer) return new DataView(value);
  return new DataView(value.buffer, value.byteOffset, value.byteLength);
}

/**
 * Pull every binary value out of `state`. Object keys holding one are
 * dropped and array slots become null, as ipywidgets does.
 */
export function removeBuffers(state: WidgetState): SplitState {
  const buffers: DataView[] = [];
  const bufferPaths: BufferPath[] = [];
  const walk = (value: unknown, path: (string | number)[]): unknown => {
    if (Array.isArray(value)) {
      return value.map((item, index) => {
        if (!isBinary(item)) return walk(item, [...path, index]);
        buffers.push(asDataView(item));
        bufferPaths.push([...path, index]);
        return null;
      });
    }
    if (typeof value !== "object" || value === null || isBinary(value)) return value;
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (isBinary(item)) {
        buffers.push(asDataView(item));
        bufferPaths.push([...path, key]);
      } else {
        out[key] = walk(item, [...path, key]);
      }
    }
    return out;
  };
  return { state: walk(state, []) as WidgetState, buffers, bufferPaths };
}
