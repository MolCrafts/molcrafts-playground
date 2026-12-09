/**
 * Which cells are selected, and whether the active one is being edited.
 *
 * Jupyter's model: one active cell, an anchor, and every cell between them
 * is selected. Command mode acts on the selection; edit mode types into
 * the active cell. Pure functions over a small state object.
 */

export type NotebookMode = "command" | "edit";

export interface SelectionState {
  readonly activeId: string | null;
  readonly anchorId: string | null;
  readonly mode: NotebookMode;
}

export function initialSelection(ids: readonly string[]): SelectionState {
  const first = ids[0] ?? null;
  return { activeId: first, anchorId: first, mode: "command" };
}

export function selectedIds(state: SelectionState, ids: readonly string[]): string[] {
  const active = state.activeId === null ? -1 : ids.indexOf(state.activeId);
  if (active < 0) return [];
  const anchor = state.anchorId === null ? active : ids.indexOf(state.anchorId);
  const from = Math.min(active, anchor < 0 ? active : anchor);
  const to = Math.max(active, anchor < 0 ? active : anchor);
  return ids.slice(from, to + 1);
}

export function isSelected(state: SelectionState, ids: readonly string[], id: string): boolean {
  return selectedIds(state, ids).includes(id);
}

/** Up/down. With `extend`, the anchor stays and the range grows or shrinks. */
export function moveActive(state: SelectionState, ids: readonly string[], delta: number, extend = false): SelectionState {
  if (ids.length === 0) return state;
  const current = state.activeId === null ? 0 : Math.max(0, ids.indexOf(state.activeId));
  const next = ids[Math.max(0, Math.min(ids.length - 1, current + delta))]!;
  return extend
    ? { activeId: next, anchorId: state.anchorId ?? state.activeId ?? next, mode: "command" }
    : { activeId: next, anchorId: next, mode: "command" };
}

/** Make `id` active; with `extend`, keep the anchor (Shift+click). */
export function select(state: SelectionState, id: string, extend = false): SelectionState {
  return extend ? selectRange(state, id) : { activeId: id, anchorId: id, mode: state.activeId === id ? state.mode : "command" };
}

export function selectRange(state: SelectionState, id: string): SelectionState {
  return { activeId: id, anchorId: state.anchorId ?? state.activeId ?? id, mode: "command" };
}

export function selectAll(state: SelectionState, ids: readonly string[]): SelectionState {
  if (ids.length === 0) return state;
  return { activeId: ids.at(-1)!, anchorId: ids[0]!, mode: "command" };
}

export function setMode(state: SelectionState, mode: NotebookMode): SelectionState {
  if (mode === state.mode) return state;
  return mode === "edit" ? { ...state, anchorId: state.activeId, mode } : { ...state, mode };
}

/**
 * Repair the selection after the cell list changed. A removed active cell
 * hands over to the cell that took its place (or the new last cell).
 */
export function settle(state: SelectionState, ids: readonly string[], before: readonly string[]): SelectionState {
  if (ids.length === 0) return { activeId: null, anchorId: null, mode: "command" };
  if (state.activeId !== null && ids.includes(state.activeId)) {
    const anchorId = state.anchorId !== null && ids.includes(state.anchorId) ? state.anchorId : state.activeId;
    return anchorId === state.anchorId ? state : { ...state, anchorId };
  }
  const oldIndex = state.activeId === null ? 0 : before.indexOf(state.activeId);
  const survivor =
    before.slice(Math.max(0, oldIndex)).find((id) => ids.includes(id)) ?? ids[Math.min(Math.max(0, oldIndex), ids.length - 1)]!;
  return { activeId: survivor, anchorId: survivor, mode: "command" };
}
