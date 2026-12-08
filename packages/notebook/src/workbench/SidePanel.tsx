/**
 * The side panel: beside the document in a wide window, over it in a
 * narrow one. Body1Strong title, its own actions, and close.
 */

import { Body1Strong, InlineDrawer, makeStyles, OverlayDrawer, tokens } from "@fluentui/react-components";
import { Dismiss20Regular } from "@fluentui/react-icons";
import type { ReactNode } from "react";

import { IconCommand } from "./controls.tsx";

const useStyles = makeStyles({
  drawer: { width: "272px", backgroundColor: tokens.colorNeutralBackground1 },
  overlay: { width: "min(320px, calc(100vw - 48px))" },
  frame: { display: "flex", flexDirection: "column", width: "100%", height: "100%", minHeight: 0 },
  head: {
    height: "36px",
    flexShrink: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  actions: { display: "flex", alignItems: "center" },
  body: { flex: 1, minHeight: 0, overflowY: "auto" },
});

export interface SidePanelProps {
  title: string;
  actions?: ReactNode;
  open: boolean;
  /** Beside the document (wide window) or over it. */
  inline: boolean;
  onClose(): void;
  children: ReactNode;
}

export function SidePanel({ title, actions, open, inline, onClose, children }: SidePanelProps) {
  const styles = useStyles();
  const content = (
    <div className={styles.frame}>
      <div className={styles.head}>
        <Body1Strong as="h2">{title}</Body1Strong>
        <div className={styles.actions}>
          {actions}
          <IconCommand label="Close panel" icon={<Dismiss20Regular />} onClick={onClose} />
        </div>
      </div>
      <div className={styles.body}>{children}</div>
    </div>
  );
  if (inline) {
    return (
      <InlineDrawer open={open} separator className={styles.drawer} aria-label={title}>
        {content}
      </InlineDrawer>
    );
  }
  return (
    <OverlayDrawer open={open} onOpenChange={(_, data) => (data.open ? undefined : onClose())} className={styles.overlay} aria-label={title}>
      {content}
    </OverlayDrawer>
  );
}
