/**
 * React subscriptions to widget models. A model's state is an immutable
 * snapshot, so a view re-renders only when its own model changes.
 */

import { useCallback, useSyncExternalStore } from "react";

import type { WidgetManager, WidgetModel, WidgetState } from "@molcrafts/playground-runtime";

import { useOptionalPlayground } from "../context.tsx";

const EMPTY: WidgetState = Object.freeze({});
const noop = () => {};

export function useWidgetManager(): WidgetManager | null {
  return useOptionalPlayground()?.widgets ?? null;
}

/** The model an `IPY_MODEL_<id>` reference (or bare id) names, once it exists. */
export function useWidgetModel(ref: unknown): WidgetModel | null {
  const manager = useWidgetManager();
  const subscribe = useCallback((listener: () => void) => (manager ? manager.subscribe(listener) : noop), [manager]);
  const read = () => manager?.resolve(ref) ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

/** The model's state; `{}` for no model. */
export function useModelState(model: WidgetModel | null): WidgetState {
  const subscribe = useCallback((listener: () => void) => (model ? model.subscribe(() => listener()) : noop), [model]);
  const read = () => model?.state ?? EMPTY;
  return useSyncExternalStore(subscribe, read, read);
}

/** State of a referenced model such as `layout` or `style`. */
export function useRefState(ref: unknown): WidgetState {
  return useModelState(useWidgetModel(ref));
}
