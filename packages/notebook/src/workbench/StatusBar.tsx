/**
 * The status bar: the kernel's state, its versions and newest message, or
 * the start-up progress; then the notebook mode and cursor. The kernel part
 * opens the kernel log.
 */

import { Badge, Button, Caption1, makeStyles, ProgressBar, Spinner, tokens, Tooltip } from "@fluentui/react-components";

import type { KernelSnapshot } from "@molcrafts/playground-runtime";

import type { FocusState } from "../notebook/focus.ts";
import { startingText } from "./kernelText.ts";

const useStyles = makeStyles({
  bar: {
    height: "24px",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    gap: tokens.spacingHorizontalM,
    paddingInline: tokens.spacingHorizontalS,
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
    whiteSpace: "nowrap",
    overflow: "hidden",
  },
  kernel: {
    flex: 1,
    minWidth: 0,
    height: "22px",
    justifyContent: "flex-start",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalXS,
    fontWeight: tokens.fontWeightRegular,
  },
  message: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", color: tokens.colorNeutralForeground3, textAlign: "start" },
  progress: { width: "120px", flexShrink: 0, "@media (max-width: 639px)": { width: "64px" } },
  secondary: { "@media (max-width: 639px)": { display: "none" } },
});

function KernelBadge({ status }: { status: KernelSnapshot["status"] }) {
  switch (status) {
    case "idle":
      return <Badge appearance="tint" color="success" size="small">Idle</Badge>;
    case "busy":
      return <Badge appearance="tint" color="brand" size="small">Busy</Badge>;
    case "starting":
      return <Badge appearance="tint" color="informative" size="small">Starting</Badge>;
    case "dead":
      return <Badge appearance="tint" color="danger" size="small">Stopped</Badge>;
    default:
      return <Badge appearance="tint" color="subtle" size="small">Not started</Badge>;
  }
}

export interface StatusBarProps {
  kernel: KernelSnapshot;
  focus: FocusState | null;
  onOpenLog(): void;
}

export function StatusBar({ kernel, focus, onOpenLog }: StatusBarProps) {
  const styles = useStyles();
  const versions = kernel.versions ? `Python ${kernel.versions.python} · Pyodide ${kernel.versions.pyodide}` : null;
  const newest = kernel.log.at(-1)?.text ?? "";
  const starting = kernel.status === "starting";
  return (
    <footer className={styles.bar}>
      <Tooltip content="Open the kernel log" relationship="description">
        <Button appearance="transparent" size="small" className={styles.kernel} onClick={onOpenLog} aria-label={`Kernel ${kernel.status}`}>
          {starting ? <Spinner size="extra-tiny" aria-hidden="true" /> : null}
          <KernelBadge status={kernel.status} />
          {versions ? <Caption1 className={styles.secondary}>{versions}</Caption1> : null}
          {starting ? (
            <>
              <ProgressBar className={styles.progress} value={kernel.progress?.fraction ?? 0} thickness="medium" aria-label="Kernel start" />
              <Caption1 role="status">{startingText(kernel)}</Caption1>
            </>
          ) : (
            <Caption1 className={styles.message}>{newest}</Caption1>
          )}
        </Button>
      </Tooltip>
      {focus ? <Caption1 className={styles.secondary}>{focus.mode === "edit" ? "Edit mode" : "Command mode"}</Caption1> : null}
      {focus?.cursor ? <Caption1 className={styles.secondary}>{`Ln ${focus.cursor.line}, Col ${focus.cursor.column}`}</Caption1> : null}
    </footer>
  );
}
