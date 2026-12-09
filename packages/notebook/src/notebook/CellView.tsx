/**
 * One notebook cell: prompt, editor or rendered Markdown, outputs, and the
 * cell toolbar on the active cell. Memoized on its props; the notebook
 * passes stable callbacks so typing in one cell does not redraw the rest.
 */

import {
  Button,
  Caption1,
  makeStyles,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  Spinner,
  tokens,
  Tooltip,
} from "@fluentui/react-components";
import {
  ArrowDown20Regular,
  ArrowUp20Regular,
  Delete20Regular,
  MoreHorizontal20Regular,
  Play20Regular,
} from "@fluentui/react-icons";
import type { KeyBinding } from "@codemirror/view";
import { memo, useMemo, type MouseEvent, type Ref } from "react";

import type { Cell, CellRunState, CellType, Kernel, PendingInput } from "@molcrafts/playground-runtime";

import { CodeEditor, type CodeEditorHandle, type CursorPosition } from "../editor/CodeEditor.tsx";
import type { EditorLanguage } from "../editor/extensions.ts";
import { renderMarkdown } from "../render/markdown.ts";
import { OutputArea } from "../render/OutputArea.tsx";
import { sanitizeHtml } from "../render/sanitize.ts";
import { CODE_FONT_SIZE, useProseStyles } from "../render/styles.ts";
import { IconCommand } from "../workbench/controls.tsx";

export interface CellCallbacks {
  select(id: string, extend: boolean): void;
  edit(id: string): void;
  run(id: string): void;
  setSource(id: string, source: string): void;
  setType(id: string, type: CellType): void;
  answerInput(id: string, value: string): void;
  toggleOutputs(id: string): void;
  clearOutputs(id: string): void;
  move(id: string, delta: -1 | 1): void;
  duplicate(id: string): void;
  remove(id: string): void;
  cursor(id: string, position: CursorPosition): void;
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
  wrap: boolean;
  keys: readonly KeyBinding[];
  kernel: Pick<Kernel, "complete" | "inspect">;
  callbacks: CellCallbacks;
  editorRef?: Ref<CodeEditorHandle>;
}

const useStyles = makeStyles({
  cell: {
    position: "relative",
    display: "grid",
    gridTemplateColumns: "56px minmax(0, 1fr)",
    columnGap: tokens.spacingHorizontalS,
    paddingBlock: tokens.spacingVerticalXS,
    paddingRight: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    scrollMarginBlock: tokens.spacingVerticalXXL,
    "@media (max-width: 640px)": { gridTemplateColumns: "36px minmax(0, 1fr)", columnGap: tokens.spacingHorizontalXS, paddingRight: 0 },
  },
  selected: {
    backgroundColor: tokens.colorNeutralBackground1,
    "::before": {
      content: '""',
      position: "absolute",
      left: 0,
      top: tokens.spacingVerticalXS,
      bottom: tokens.spacingVerticalXS,
      width: tokens.strokeWidthThicker,
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorCompoundBrandStroke,
    },
  },
  active: { boxShadow: tokens.shadow2 },
  gutter: {
    display: "flex",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    height: "fit-content",
    paddingTop: tokens.spacingVerticalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
    "@media (max-width: 640px)": { fontSize: tokens.fontSizeBase100 },
  },
  queued: { color: tokens.colorNeutralForeground4 },
  editor: {
    minWidth: 0,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  editing: {
    border: `${tokens.strokeWidthThin} solid ${tokens.colorCompoundBrandStroke}`,
    boxShadow: `0 0 0 ${tokens.strokeWidthThin} ${tokens.colorCompoundBrandStroke}`,
  },
  markdown: {
    minWidth: 0,
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalM,
    cursor: "default",
  },
  placeholder: { color: tokens.colorNeutralForeground4, fontStyle: "italic" },
  outputs: { gridColumn: "2", minWidth: 0 },
  toolbar: {
    position: "absolute",
    top: "-14px",
    right: tokens.spacingHorizontalM,
    zIndex: 1,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalXXS,
    padding: tokens.spacingHorizontalXXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow4,
  },
  kind: { paddingInline: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3 },
  code: { fontSize: CODE_FONT_SIZE },
});

const KIND: Readonly<Record<CellType, string>> = { code: "Code", markdown: "Markdown", raw: "Raw" };

function prompt(cell: Cell, runState: CellRunState): string {
  if (cell.cell_type !== "code") return "";
  if (runState !== "idle") return "[*]";
  return `[${cell.execution_count ?? " "}]`;
}

function CellToolbar({ cell, callbacks }: { cell: Cell; callbacks: CellCallbacks }) {
  const styles = useStyles();
  const id = cell.id;
  const isCode = cell.cell_type === "code";
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Cell">
      <Caption1 className={styles.kind}>{KIND[cell.cell_type]}</Caption1>
      {isCode ? <IconCommand appearance="transparent" label="Run cell" icon={<Play20Regular />} onClick={() => callbacks.run(id)} /> : null}
      <IconCommand appearance="transparent" label="Move up" icon={<ArrowUp20Regular />} onClick={() => callbacks.move(id, -1)} />
      <IconCommand appearance="transparent" label="Move down" icon={<ArrowDown20Regular />} onClick={() => callbacks.move(id, 1)} />
      <IconCommand appearance="transparent" label="Delete cell" icon={<Delete20Regular />} onClick={() => callbacks.remove(id)} />
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <Tooltip content="More" relationship="label" withArrow>
            <Button appearance="transparent" size="small" icon={<MoreHorizontal20Regular />} />
          </Tooltip>
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            <MenuItem onClick={() => callbacks.duplicate(id)}>Duplicate</MenuItem>
            {cell.cell_type !== "code" ? <MenuItem onClick={() => callbacks.setType(id, "code")}>Change to code</MenuItem> : null}
            {cell.cell_type !== "markdown" ? <MenuItem onClick={() => callbacks.setType(id, "markdown")}>Change to Markdown</MenuItem> : null}
            {cell.cell_type !== "raw" ? <MenuItem onClick={() => callbacks.setType(id, "raw")}>Change to raw</MenuItem> : null}
            {isCode ? <MenuItem onClick={() => callbacks.toggleOutputs(id)}>Hide or show outputs</MenuItem> : null}
            {isCode ? <MenuItem onClick={() => callbacks.clearOutputs(id)}>Clear outputs</MenuItem> : null}
          </MenuList>
        </MenuPopover>
      </Menu>
    </div>
  );
}

function MarkdownBody({ cell, onEdit }: { cell: Cell; onEdit: () => void }) {
  const styles = useStyles();
  const prose = useProseStyles();
  const attachments = cell.cell_type === "markdown" ? cell.attachments : undefined;
  const html = useMemo(
    () => (cell.source.trim() ? renderMarkdown(cell.source, { sanitize: sanitizeHtml, attachments }) : null),
    [cell.source, attachments],
  );
  if (html === null) {
    return (
      <div className={mergeClasses(styles.markdown, prose.prose, styles.placeholder)} onDoubleClick={onEdit}>
        Double-click to write Markdown
      </div>
    );
  }
  // Sanitized in `renderMarkdown`.
  return <div className={mergeClasses(styles.markdown, prose.prose)} onDoubleClick={onEdit} dangerouslySetInnerHTML={{ __html: html }} />;
}

function CellViewImpl(props: CellViewProps) {
  const { cell, active, selected, editing, unrendered, runState, pendingInput, lineNumbers, wrap, keys, kernel, callbacks, editorRef } = props;
  const styles = useStyles();
  const isCode = cell.cell_type === "code";
  const showRendered = cell.cell_type === "markdown" && !unrendered;
  const language: EditorLanguage = isCode ? "python" : cell.cell_type === "markdown" ? "markdown" : "text";
  const hidden = isCode && (cell.metadata.jupyter as { outputs_hidden?: boolean } | undefined)?.outputs_hidden === true;

  const onMouseDown = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest("[role=toolbar], a, input, button, [role=menu]")) return;
    if (!active || event.shiftKey) callbacks.select(cell.id, event.shiftKey);
  };

  return (
    <section
      className={mergeClasses(styles.cell, (selected || active) && styles.selected, active && styles.active)}
      data-cell-id={cell.id}
      aria-label={`${KIND[cell.cell_type]} cell`}
      aria-current={active ? "true" : undefined}
      onMouseDown={onMouseDown}
    >
      {active ? <CellToolbar cell={cell} callbacks={callbacks} /> : null}
      <div className={mergeClasses(styles.gutter, runState === "queued" && styles.queued)} aria-hidden="true">
        {runState === "running" ? <Spinner size="extra-tiny" /> : null}
        <span>{prompt(cell, runState)}</span>
      </div>
      {showRendered ? (
        <MarkdownBody cell={cell} onEdit={() => callbacks.edit(cell.id)} />
      ) : (
        <CodeEditor
          ref={editorRef}
          className={mergeClasses(styles.editor, editing && styles.editing)}
          value={cell.source}
          language={language}
          lineNumbers={lineNumbers}
          wrap={wrap}
          keys={keys}
          kernel={isCode ? kernel : undefined}
          placeholder={isCode ? "Type code, Shift+Enter to run" : cell.cell_type === "markdown" ? "Markdown, Shift+Enter to render" : "Raw text"}
          ariaLabel={`${KIND[cell.cell_type]} cell`}
          onChange={(source) => callbacks.setSource(cell.id, source)}
          onFocus={() => callbacks.edit(cell.id)}
          onCursor={(position) => callbacks.cursor(cell.id, position)}
        />
      )}
      {isCode ? (
        <div className={styles.outputs}>
          <OutputArea
            outputs={cell.outputs}
            hidden={hidden}
            pendingInput={pendingInput}
            onInput={(value) => callbacks.answerInput(cell.id, value)}
            onToggle={() => callbacks.toggleOutputs(cell.id)}
          />
        </div>
      ) : null}
    </section>
  );
}

export const CellView = memo(CellViewImpl);
