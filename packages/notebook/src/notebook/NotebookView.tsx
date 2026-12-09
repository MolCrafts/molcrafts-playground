/**
 * A notebook document: its cells, command and edit modes, and the command
 * registry entries for the application bar and the palette.
 *
 * Keys in command mode arrive on the cell list; in edit mode they come
 * from the cell editor's bindings. Both resolve to a
 * {@link NotebookCommand} and go through {@link NotebookActions}. Dialogs
 * (restart, shortcuts) and the palette belong to the workbench and are
 * reached through its commands.
 */

import { Body1, Button, makeStyles, tokens } from "@fluentui/react-components";
import { Add16Regular } from "@fluentui/react-icons";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { codeCell, markdownCell } from "@molcrafts/playground-runtime";

import { useCommandRegistry } from "../commands.ts";
import { usePlayground } from "../context.tsx";
import type { CodeEditorHandle } from "../editor/CodeEditor.tsx";
import { useNotebook, useRunnerVersion, useSettings } from "../hooks.ts";
import { NotebookActions, type ViewEffect, type ViewState } from "./actions.ts";
import { CellView, type CellCallbacks } from "./CellView.tsx";
import { editKeys } from "./editKeys.ts";
import { useNotebookFocus } from "./focusContext.ts";
import { resolveKey, type NotebookCommand, type PendingChord } from "./keymap.ts";
import { initialSelection, moveActive, select, selectedIds, setMode, settle } from "./selection.ts";
import { useNotebookCommands } from "./useNotebookCommands.ts";

export interface NotebookViewProps {
  path: string;
  /** The focused document: its commands go to the application bar and the palette. */
  active?: boolean;
}

const useStyles = makeStyles({
  scroll: { flex: 1, minHeight: 0, overflowY: "auto", backgroundColor: tokens.colorNeutralBackground2 },
  page: {
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "920px",
    marginInline: "auto",
    paddingBlock: tokens.spacingVerticalL,
    paddingInline: tokens.spacingHorizontalL,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalS,
    outline: "none",
    "@media (max-width: 640px)": { paddingInline: tokens.spacingHorizontalXS, paddingBlock: tokens.spacingVerticalM },
  },
  add: {
    display: "flex",
    gap: tokens.spacingHorizontalS,
    paddingLeft: "64px",
    paddingBlock: tokens.spacingVerticalS,
    "@media (max-width: 640px)": { paddingLeft: "40px" },
  },
  gone: { padding: tokens.spacingHorizontalL, color: tokens.colorNeutralForeground2 },
});

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function NotebookView({ path, active = false }: NotebookViewProps) {
  const styles = useStyles();
  const { workspace, runner, kernel, clipboard, settings } = usePlayground();
  const registry = useCommandRegistry();
  const focus = useNotebookFocus();
  const notebook = useNotebook(path);
  const { lineNumbers, wrapLines } = useSettings();
  useRunnerVersion();
  const actions = useMemo(() => new NotebookActions(workspace.store, runner, clipboard, path), [workspace, runner, clipboard, path]);
  const ids = useMemo(() => notebook?.cells.map((cell) => cell.id) ?? [], [notebook]);

  const [view, setViewState] = useState<ViewState>(() => ({ selection: initialSelection(ids), unrendered: new Set() }));
  const viewRef = useRef(view);
  const setView = useCallback((next: ViewState) => {
    viewRef.current = next;
    setViewState(next);
  }, []);
  const pending = useRef<PendingChord | null>(null);
  const editors = useRef(new Map<string, CodeEditorHandle>());
  const editorRefs = useRef(new Map<string, (handle: CodeEditorHandle | null) => void>());
  const root = useRef<HTMLDivElement>(null);
  const previousIds = useRef(ids);
  const cursor = useRef<{ cellId: string; line: number; column: number } | null>(null);

  // Keep the selection on real cells when the list changes underneath it.
  useLayoutEffect(() => {
    if (sameIds(previousIds.current, ids)) return;
    const settled = settle(viewRef.current.selection, ids, previousIds.current);
    previousIds.current = ids;
    if (settled !== viewRef.current.selection) setView({ ...viewRef.current, selection: settled });
  }, [ids, setView]);

  const effect = useCallback(
    (kind: ViewEffect) => {
      if (kind === "toggle-line-numbers") settings.update({ lineNumbers: !settings.get().lineNumbers });
      else if (kind === "confirm-restart") registry?.execute("kernel:restart");
      else if (kind === "help") registry?.execute("help:shortcuts");
      else if (kind === "save") registry?.execute("file:save");
      else registry?.execute("view:palette");
    },
    [registry, settings],
  );

  const dispatch = useCallback(
    (command: NotebookCommand) => {
      const result = actions.apply(command, viewRef.current);
      setView(result.view);
      if (result.effect) effect(result.effect);
    },
    [actions, effect, setView],
  );

  // Focus follows the mode: the active editor in edit mode, the cell list otherwise.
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

  // The status bar and the outline follow the focused notebook.
  useEffect(() => {
    if (!focus || !active) return;
    const position = mode === "edit" && cursor.current?.cellId === activeId ? cursor.current : null;
    focus.set({ path, cellId: activeId, mode, cursor: position ? { line: position.line, column: position.column } : null });
  }, [focus, active, path, activeId, mode]);
  useEffect(() => (focus && active ? () => focus.clear(path) : undefined), [focus, active, path]);
  useEffect(
    () =>
      focus?.onReveal(path, (cellId) => {
        setView({ ...viewRef.current, selection: { activeId: cellId, anchorId: cellId, mode: "command" } });
        root.current?.querySelector(`[data-cell-id="${CSS.escape(cellId)}"]`)?.scrollIntoView({ block: "start" });
      }),
    [focus, path, setView],
  );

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

  const callbacks = useMemo<CellCallbacks>(() => {
    const at = (id: string): ViewState => ({
      ...viewRef.current,
      selection: { activeId: id, anchorId: id, mode: viewRef.current.selection.mode },
    });
    return {
      select: (id, extend) => setView({ ...viewRef.current, selection: select(viewRef.current.selection, id, extend) }),
      edit: (id) => {
        const current = viewRef.current;
        if (current.selection.activeId === id && current.selection.mode === "edit") return;
        setView(actions.apply("edit", at(id)).view);
      },
      run: (id) => setView(actions.apply("run", at(id)).view),
      setSource: (id, source) => actions.setSource(id, source),
      setType: (id, type) => {
        const command = type === "code" ? "to-code" : type === "markdown" ? "to-markdown" : "to-raw";
        setView(actions.apply(command, at(id)).view);
      },
      answerInput: (id, value) => runner.answerInput(path, id, value),
      toggleOutputs: (id) => actions.apply("toggle-output", at(id)),
      clearOutputs: (id) => actions.clearOutputs([id]),
      move: (id, delta) => setView(actions.move(at(id), delta)),
      duplicate: (id) => setView(actions.duplicate(viewRef.current, id)),
      remove: (id) => setView(actions.apply("delete", at(id)).view),
      cursor: (id, position) => {
        cursor.current = { cellId: id, ...position };
        const selection = viewRef.current.selection;
        if (focus && active) focus.set({ path, cellId: id, mode: selection.mode, cursor: position });
      },
    };
  }, [actions, runner, path, setView, focus, active]);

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

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest(".cm-editor, input, textarea, select, button, [role=dialog], [role=menu], [role=toolbar]")) return;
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

  useNotebookCommands({ active, path, store: workspace.store, actions, view: viewRef, setView, dispatch });

  const append = (type: "code" | "markdown") => {
    const cell = type === "code" ? codeCell() : markdownCell("");
    workspace.store.updateNotebook(path, (nb) => ({ ...nb, cells: [...nb.cells, cell] }));
    setView({
      ...viewRef.current,
      selection: { activeId: cell.id, anchorId: cell.id, mode: "edit" },
      unrendered: type === "markdown" ? new Set([...viewRef.current.unrendered, cell.id]) : viewRef.current.unrendered,
    });
  };

  if (!notebook) {
    return <Body1 className={styles.gone}>This notebook was renamed or deleted.</Body1>;
  }

  const picked = new Set(selectedIds(view.selection, ids));
  return (
    <div className={styles.scroll}>
      <div ref={root} className={styles.page} tabIndex={0} role="list" aria-label={`Cells of ${path}`} onKeyDown={onKeyDown}>
        {notebook.cells.map((cell) => {
          const isActive = cell.id === view.selection.activeId;
          return (
            <CellView
              key={cell.id}
              cell={cell}
              active={isActive}
              selected={picked.has(cell.id)}
              editing={isActive && view.selection.mode === "edit"}
              unrendered={view.unrendered.has(cell.id)}
              runState={runner.stateOf(path, cell.id)}
              pendingInput={runner.inputFor(path, cell.id)}
              lineNumbers={lineNumbers}
              wrap={wrapLines}
              keys={keys}
              kernel={kernel}
              callbacks={callbacks}
              editorRef={editorRefFor(cell.id)}
            />
          );
        })}
        <div className={styles.add}>
          <Button size="small" appearance="subtle" icon={<Add16Regular />} onClick={() => append("code")}>
            Code
          </Button>
          <Button size="small" appearance="subtle" icon={<Add16Regular />} onClick={() => append("markdown")}>
            Markdown
          </Button>
        </div>
      </div>
    </div>
  );
}

