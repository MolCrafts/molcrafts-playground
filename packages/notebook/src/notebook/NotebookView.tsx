/**
 * A notebook document: toolbar, cells, command/edit modes and dialogs.
 *
 * Keys in command mode arrive on the notebook element; in edit mode they
 * come from the cell editor's bindings. Both resolve to a
 * {@link NotebookCommand} and go through {@link NotebookActions}.
 */

import { ConfirmDialog, EmptyState } from "@molcrafts/ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { CellType, Notebook } from "@molcrafts/playground-runtime";

import { usePlayground } from "../context.tsx";
import type { CodeEditorHandle } from "../editor/CodeEditor.tsx";
import { useKernelStatus, useNotebook, useRunnerVersion } from "../hooks.ts";
import { NotebookActions, type ViewEffect, type ViewState } from "./actions.ts";
import { CellView, type CellCallbacks } from "./CellView.tsx";
import { editKeys } from "./editKeys.ts";
import { resolveKey, type NotebookCommand, type PendingChord } from "./keymap.ts";
import { NotebookToolbar } from "./NotebookToolbar.tsx";
import { initialSelection, moveActive, select, selectedIds, setMode, settle } from "./selection.ts";
import { ShortcutsDialog } from "./ShortcutsDialog.tsx";
import { useNotebookCommands } from "./useNotebookCommands.ts";

export interface NotebookViewProps {
  path: string;
  /** The focused document: its commands go to the menus and the palette. */
  active?: boolean;
  /** Ctrl+S and the Save button. The page flushes its autosave. */
  onSave?: () => void;
  onCommandPalette?: () => void;
}

type Dialog = { kind: "help" } | { kind: "restart"; runAll: boolean; clear: boolean } | null;

function cellTypeOf(notebook: Notebook, ids: readonly string[]): CellType | "mixed" {
  const types = new Set(notebook.cells.filter((cell) => ids.includes(cell.id)).map((cell) => cell.cell_type));
  return types.size === 1 ? [...types][0]! : "mixed";
}

function restartTitle(dialog: Dialog): string {
  if (dialog?.kind !== "restart") return "";
  if (dialog.runAll) return "Restart the kernel and run all cells?";
  if (dialog.clear) return "Restart the kernel and clear all outputs?";
  return "Restart the kernel?";
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function NotebookView({ path, active = false, onSave, onCommandPalette }: NotebookViewProps) {
  const { session, runner, kernel, clipboard } = usePlayground();
  const notebook = useNotebook(path);
  useRunnerVersion();
  const { status, error } = useKernelStatus();
  const actions = useMemo(() => new NotebookActions(session.store, runner, clipboard, path), [session, runner, clipboard, path]);
  const ids = useMemo(() => notebook?.cells.map((cell) => cell.id) ?? [], [notebook]);

  const [view, setViewState] = useState<ViewState>(() => ({
    selection: initialSelection(ids),
    unrendered: new Set(),
    lineNumbers: false,
  }));
  const viewRef = useRef(view);
  const setView = useCallback((next: ViewState) => {
    viewRef.current = next;
    setViewState(next);
  }, []);
  const [dialog, setDialog] = useState<Dialog>(null);
  const pending = useRef<PendingChord | null>(null);
  const editors = useRef(new Map<string, CodeEditorHandle>());
  const editorRefs = useRef(new Map<string, (handle: CodeEditorHandle | null) => void>());
  const root = useRef<HTMLDivElement>(null);
  const previousIds = useRef(ids);

  // Keep the selection on real cells when the list changes underneath it.
  useLayoutEffect(() => {
    if (sameIds(previousIds.current, ids)) return;
    const settled = settle(viewRef.current.selection, ids, previousIds.current);
    previousIds.current = ids;
    if (settled !== viewRef.current.selection) setView({ ...viewRef.current, selection: settled });
  }, [ids, setView]);

  const effect = useCallback(
    (kind: ViewEffect) => {
      if (kind === "help") setDialog({ kind: "help" });
      else if (kind === "confirm-restart") setDialog({ kind: "restart", runAll: false, clear: false });
      else if (kind === "save") onSave?.();
      else onCommandPalette?.();
    },
    [onSave, onCommandPalette],
  );

  const dispatch = useCallback(
    (command: NotebookCommand) => {
      const result = actions.apply(command, viewRef.current);
      setView(result.view);
      if (result.effect) effect(result.effect);
    },
    [actions, effect, setView],
  );

  // Focus follows the mode: the active editor in edit mode, the notebook otherwise.
  const { activeId, mode } = view.selection;
  useEffect(() => {
    if (!activeId) return;
    const element = root.current?.querySelector(`[data-cell-id="${CSS.escape(activeId)}"]`);
    element?.scrollIntoView({ block: "nearest" });
    if (mode === "edit") {
      editors.current.get(activeId)?.focus();
    } else if (root.current && root.current.contains(document.activeElement) && document.activeElement !== root.current) {
      root.current.focus({ preventScroll: true });
    }
  }, [activeId, mode]);

  const keys = useMemo(
    () =>
      editKeys({
        command: dispatch,
        split: (offset) => setView(actions.splitAt(viewRef.current, offset)),
        navigate: (delta) => {
          const moved = moveActive(viewRef.current.selection, previousIds.current, delta);
          setView({ ...viewRef.current, selection: setMode(moved, "edit") });
        },
      }),
    [actions, dispatch, setView],
  );

  const callbacks = useMemo<CellCallbacks>(
    () => ({
      select: (id, extend) => setView({ ...viewRef.current, selection: select(viewRef.current.selection, id, extend) }),
      edit: (id) => {
        const current = viewRef.current;
        if (current.selection.activeId === id && current.selection.mode === "edit") return;
        dispatchAt(id, "edit");
      },
      setSource: (id, source) => actions.setSource(id, source),
      answerInput: (id, value) => runner.answerInput(path, id, value),
      toggleOutputs: (id) => actions.apply("toggle-output", at(id)),
      move: (id, delta) => setView(actions.move(at(id), delta)),
      duplicate: (id) => setView(actions.duplicate(viewRef.current, id)),
      remove: (id) => setView(actions.apply("delete", at(id)).view),
    }),
    // `at` and `dispatchAt` read refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [actions, runner, path, setView],
  );

  /** One stable ref callback per cell, so memoized cells stay memoized. */
  function editorRefFor(id: string) {
    let ref = editorRefs.current.get(id);
    if (!ref) {
      ref = (handle) => {
        if (handle) editors.current.set(id, handle);
        else editors.current.delete(id);
      };
      editorRefs.current.set(id, ref);
    }
    return ref;
  }

  function at(id: string): ViewState {
    return { ...viewRef.current, selection: { activeId: id, anchorId: id, mode: viewRef.current.selection.mode } };
  }

  function dispatchAt(id: string, command: NotebookCommand) {
    const result = actions.apply(command, at(id));
    setView(result.view);
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".cm-editor, input, textarea, select, [role=dialog]")) return;
    const result = resolveKey(
      { key: event.key, shift: event.shiftKey, ctrl: event.ctrlKey, meta: event.metaKey, alt: event.altKey },
      "command",
      pending.current,
      event.timeStamp,
    );
    pending.current = result.pending;
    if (result.command || result.pending) event.preventDefault();
    if (result.command) dispatch(result.command);
  };

  const confirmRestart = useCallback((runAll: boolean, clear: boolean) => setDialog({ kind: "restart", runAll, clear }), []);

  useNotebookCommands({
    active,
    path,
    store: session.store,
    actions,
    view: viewRef,
    setView,
    dispatch,
    confirmRestart,
  });

  const restart = async (runAll: boolean, clear: boolean) => {
    setDialog(null);
    runner.interrupt();
    if (clear) actions.clearOutputs();
    await kernel.restart();
    if (runAll) setView(actions.runAll(viewRef.current));
  };

  if (!notebook) {
    return <EmptyState title="This notebook is gone" description="It was renamed or deleted. Open it again from the file browser." />;
  }

  const picked = selectedIds(view.selection, ids);
  const pickedSet = new Set(picked);
  return (
    <div className="mcnb-notebook" data-mode={view.selection.mode}>
      <NotebookToolbar
        cellType={cellTypeOf(notebook, picked)}
        kernelStatus={status}
        kernelError={error}
        busy={runner.isBusy(path) || status === "busy"}
        onCommand={dispatch}
        onRestartRunAll={() => confirmRestart(true, false)}
      />
      <div ref={root} className="mcnb-cells" tabIndex={0} role="list" aria-label={`Cells of ${path}`} onKeyDown={onKeyDown}>
        {notebook.cells.map((cell) => {
          const active = cell.id === view.selection.activeId;
          return (
            <CellView
              key={cell.id}
              cell={cell}
              active={active}
              selected={pickedSet.has(cell.id)}
              editing={active && view.selection.mode === "edit"}
              unrendered={view.unrendered.has(cell.id)}
              runState={runner.stateOf(path, cell.id)}
              pendingInput={runner.inputFor(path, cell.id)}
              lineNumbers={view.lineNumbers}
              keys={keys}
              kernel={kernel}
              callbacks={callbacks}
              editorRef={editorRefFor(cell.id)}
            />
          );
        })}
        <button type="button" className="mcnb-append" onClick={() => setView(actions.apply("insert-below", at(ids.at(-1) ?? "")).view)}>
          Add a cell
        </button>
      </div>
      <ShortcutsDialog open={dialog?.kind === "help"} onOpenChange={(open) => setDialog(open ? { kind: "help" } : null)} />
      <ConfirmDialog
        open={dialog?.kind === "restart"}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
        title={restartTitle(dialog)}
        description="Variables and imports are lost. Files stay."
        confirmLabel={dialog?.kind === "restart" && dialog.runAll ? "Restart and run all" : "Restart"}
        destructive
        onConfirm={() => {
          if (dialog?.kind === "restart") void restart(dialog.runAll, dialog.clear);
        }}
      />
    </div>
  );
}
