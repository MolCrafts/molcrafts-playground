/** The kernel log below the document: time, text, warnings and errors in color. */

import { Body1Strong, makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import { Copy20Regular, Dismiss20Regular, Eraser20Regular } from "@fluentui/react-icons";
import { useEffect, useRef } from "react";

import type { KernelLogLine } from "@molcrafts/playground-runtime";

import { formatClock } from "../format.ts";
import { IconCommand } from "./controls.tsx";

const useStyles = makeStyles({
  panel: {
    height: "min(220px, 35dvh)",
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  head: {
    height: "32px",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  actions: { display: "flex" },
  body: {
    flex: 1,
    overflow: "auto",
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    userSelect: "text",
  },
  time: { color: tokens.colorNeutralForeground3, marginRight: tokens.spacingHorizontalM },
  warning: { color: tokens.colorPaletteMarigoldForeground2 },
  error: { color: tokens.colorStatusDangerForeground1 },
});

export interface KernelLogPanelProps {
  lines: readonly KernelLogLine[];
  onClear(): void;
  onClose(): void;
}

export function KernelLogPanel({ lines, onClear, onClose }: KernelLogPanelProps) {
  const styles = useStyles();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = body.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lines]);
  const copy = () => void navigator.clipboard.writeText(lines.map((line) => `${formatClock(line.at)}  ${line.text}`).join("\n"));
  return (
    <section className={styles.panel} aria-label="Kernel log">
      <div className={styles.head}>
        <Body1Strong as="h2">Kernel log</Body1Strong>
        <div className={styles.actions}>
          <IconCommand label="Copy log" icon={<Copy20Regular />} onClick={copy} />
          <IconCommand label="Clear log" icon={<Eraser20Regular />} onClick={onClear} />
          <IconCommand label="Close panel" icon={<Dismiss20Regular />} onClick={onClose} />
        </div>
      </div>
      <div ref={body} className={styles.body} role="log" aria-live="polite">
        {lines.map((line) => (
          <div key={line.id}>
            <span className={styles.time}>{formatClock(line.at)}</span>
            <span className={mergeClasses(line.level === "warning" && styles.warning, line.level === "error" && styles.error)}>{line.text}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
