/**
 * One notebook cell: prompt, editor or rendered Markdown, outputs, and the
 * per-cell toolbar on the active cell. Memoized on its props; the notebook
 * passes stable callbacks so typing in one cell does not redraw the rest.
 */

import { ArrowDownRegular, ArrowUpRegular, DeleteRegular, DocumentCopyRegular } from "@fluentui/react-icons";
import { ToolButton } from "@molcrafts/ui";
import { memo, useMemo, type MouseEvent, type Ref } from "react";

import type { Cell, CellRunState, PendingInput } from "@molcrafts/playground-runtime";

import type { NotebookKernel } from "../context.tsx";
import { CodeEditor, type CodeEditorHandle } from "../editor/CodeEditor.tsx";
import type { EditorLanguage } from "../editor/extensions.ts";
import { renderMarkdown } from "../render/markdown.ts";
import { OutputArea } from "../render/OutputArea.tsx";
import { sanitizeHtml } from "../render/sanitize.ts";
import type { KeyBinding } from "@codemirror/view";

export interface CellCallbacks {
  select(id: string, extend: boolean): void;
  edit(id: string): void;
  setSource(id: string, source: string): void;
  answerInput(id: string, value: string): void;
  toggleOutputs(id: string): void;
  move(id: string, delta: -1 | 1): void;
  duplicate(id: string): void;
  remove(id: string): void;
}

export interface CellViewProps {
  cell: Cell;
  active: boolean;
  selected: boolean;
  editing: boolean;
  /** Markdown shows its source instead of the rendered text. */
  unrendered: boolean;
  runState: CellRunState;
  pendingInput: PendingInput | null;
  lineNumbers: boolean;
  keys: readonly KeyBinding[];
  kernel: Pick<NotebookKernel, "complete" | "inspect">;
  callbacks: CellCallbacks;
  editorRef?: Ref<CodeEditorHandle>;
}

function promptText(cell: Cell, runState: CellRunState): string {
  if (cell.cell_type !== "code") return "";
  if (runState !== "idle") return "[*]:";
  return `[${cell.execution_count ?? " "}]:`;
}

function MarkdownBody({ cell, onEdit }: { cell: Cell; onEdit: () => void }) {
  const attachments = cell.cell_type === "markdown" ? cell.attachments : undefined;
  const html = useMemo(
    () => (cell.source.trim() ? renderMarkdown(cell.source, { sanitize: sanitizeHtml, attachments }) : null),
    [cell.source, attachments],
  );
  if (html === null) {
    return (
      <div className="mcnb-markdown mcnb-markdown-empty" onDoubleClick={onEdit}>
        Double-click to write Markdown and LaTeX.
      </div>
    );
  }
  return <div className="mcnb-markdown" onDoubleClick={onEdit} dangerouslySetInnerHTML={{ __html: html }} />;
}

function CellToolbar({ id, callbacks }: { id: string; callbacks: CellCallbacks }) {
  return (
    <div className="mcnb-cell-toolbar" role="toolbar" aria-label="Cell actions">
      <ToolButton label="Move cell up" onClick={() => callbacks.move(id, -1)}>
        <ArrowUpRegular />
      </ToolButton>
      <ToolButton label="Move cell down" onClick={() => callbacks.move(id, 1)}>
        <ArrowDownRegular />
      </ToolButton>
      <ToolButton label="Duplicate cell" onClick={() => callbacks.duplicate(id)}>
        <DocumentCopyRegular />
      </ToolButton>
      <ToolButton label="Delete cell" onClick={() => callbacks.remove(id)}>
        <DeleteRegular />
      </ToolButton>
    </div>
  );
}

function CellViewImpl(props: CellViewProps) {
  const { cell, active, selected, editing, unrendered, runState, pendingInput, lineNumbers, keys, kernel, callbacks, editorRef } = props;
  const isCode = cell.cell_type === "code";
  const showRendered = cell.cell_type === "markdown" && !unrendered;
  const language: EditorLanguage = isCode ? "python" : cell.cell_type === "markdown" ? "markdown" : "text";
  const hidden = isCode && (cell.metadata.jupyter as { outputs_hidden?: boolean } | undefined)?.outputs_hidden === true;

  const onMouseDown = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest(".mcnb-cell-toolbar, a, input, button")) return;
    if (!active || event.shiftKey) callbacks.select(cell.id, event.shiftKey);
  };

  const classes = [
    "mcnb-cell",
    `mcnb-cell-${cell.cell_type}`,
    active ? "is-active" : "",
    selected ? "is-selected" : "",
    editing ? "is-editing" : "",
    runState !== "idle" ? `is-${runState}` : "",
  ].filter(Boolean);

  return (
    <div className={classes.join(" ")} data-cell-id={cell.id} onMouseDown={onMouseDown} aria-current={active ? "true" : undefined}>
      <div className="mcnb-collapser" aria-hidden="true" />
      <div className="mcnb-cell-body">
        <div className="mcnb-input">
          <div className={`mcnb-prompt${runState === "queued" ? " is-queued" : ""}`} aria-hidden="true">
            {promptText(cell, runState)}
          </div>
          <div className="mcnb-input-body">
            {showRendered ? (
              <MarkdownBody cell={cell} onEdit={() => callbacks.edit(cell.id)} />
            ) : (
              <CodeEditor
                ref={editorRef}
                value={cell.source}
                language={language}
                lineNumbers={lineNumbers}
                keys={keys}
                kernel={isCode ? kernel : undefined}
                placeholder={cell.cell_type === "raw" ? "Raw cell" : undefined}
                ariaLabel={`${cell.cell_type === "code" ? "Code" : cell.cell_type === "markdown" ? "Markdown" : "Raw"} cell`}
                onChange={(source) => callbacks.setSource(cell.id, source)}
                onFocus={() => callbacks.edit(cell.id)}
              />
            )}
          </div>
        </div>
        {isCode ? (
          <OutputArea
            outputs={cell.outputs}
            hidden={hidden}
            pendingInput={pendingInput}
            onInput={(value) => callbacks.answerInput(cell.id, value)}
            onToggle={() => callbacks.toggleOutputs(cell.id)}
          />
        ) : null}
      </div>
      {active ? <CellToolbar id={cell.id} callbacks={callbacks} /> : null}
    </div>
  );
}

export const CellView = memo(CellViewImpl);
