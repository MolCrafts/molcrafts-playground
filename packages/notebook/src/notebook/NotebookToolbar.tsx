/**
 * The notebook's toolbar: the same verbs as the Jupyter notebook toolbar,
 * icon-only with tooltips, then the cell type and the kernel status.
 */

import {
  AddRegular,
  ArrowClockwiseRegular,
  ClipboardPasteRegular,
  CopyRegular,
  CutRegular,
  FastForwardRegular,
  PlayRegular,
  SaveRegular,
  StopRegular,
} from "@fluentui/react-icons";
import { KernelStatus, NativeSelect, ToolButton, type KernelPhase } from "@molcrafts/ui";

import type { CellType, KernelStatus as RuntimeStatus } from "@molcrafts/playground-runtime";

import type { NotebookCommand } from "./keymap.ts";

export const KERNEL_PHASE: Readonly<Record<RuntimeStatus, KernelPhase>> = {
  unstarted: "idle",
  starting: "loading",
  idle: "ready",
  busy: "busy",
  dead: "error",
};

export interface NotebookToolbarProps {
  cellType: CellType | "mixed";
  kernelStatus: RuntimeStatus;
  kernelError: string | null;
  busy: boolean;
  onCommand: (command: NotebookCommand) => void;
  onRestartRunAll: () => void;
}

export function NotebookToolbar({ cellType, kernelStatus, kernelError, busy, onCommand, onRestartRunAll }: NotebookToolbarProps) {
  return (
    <div className="mcnb-toolbar" role="toolbar" aria-label="Notebook">
      <ToolButton label="Save (Ctrl+S)" onClick={() => onCommand("save")}>
        <SaveRegular />
      </ToolButton>
      <ToolButton label="Insert a cell below (B)" onClick={() => onCommand("insert-below")}>
        <AddRegular />
      </ToolButton>
      <ToolButton label="Cut cells (X)" onClick={() => onCommand("cut")}>
        <CutRegular />
      </ToolButton>
      <ToolButton label="Copy cells (C)" onClick={() => onCommand("copy")}>
        <CopyRegular />
      </ToolButton>
      <ToolButton label="Paste cells below (V)" onClick={() => onCommand("paste-below")}>
        <ClipboardPasteRegular />
      </ToolButton>
      <span className="mcnb-toolbar-gap" />
      <ToolButton label="Run and advance (Shift+Enter)" onClick={() => onCommand("run-advance")}>
        <PlayRegular />
      </ToolButton>
      <ToolButton label="Interrupt the kernel (I, I)" disabled={!busy} onClick={() => onCommand("interrupt")}>
        <StopRegular />
      </ToolButton>
      <ToolButton label="Restart the kernel (0, 0)" onClick={() => onCommand("restart")}>
        <ArrowClockwiseRegular />
      </ToolButton>
      <ToolButton label="Restart the kernel and run all cells" onClick={onRestartRunAll}>
        <FastForwardRegular />
      </ToolButton>
      <span className="mcnb-toolbar-gap" />
      <NativeSelect
        sizeVariant="compact"
        aria-label="Cell type"
        className="mcnb-celltype"
        value={cellType}
        onChange={(event) => {
          const value = event.target.value;
          if (value === "code") onCommand("to-code");
          else if (value === "markdown") onCommand("to-markdown");
          else if (value === "raw") onCommand("to-raw");
        }}
      >
        <option value="code">Code</option>
        <option value="markdown">Markdown</option>
        <option value="raw">Raw</option>
        {cellType === "mixed" ? (
          <option value="mixed" disabled>
            Mixed
          </option>
        ) : null}
      </NativeSelect>
      <span className="mcnb-toolbar-fill" />
      <KernelStatus phase={KERNEL_PHASE[kernelStatus]} error={kernelError} />
    </div>
  );
}
