/**
 * The open documents: per pane, a tab strip and the active document. One
 * pane fills the area; several share it side by side. With nothing open,
 * one line and New notebook.
 */

import { Body1, Button, makeStyles, mergeClasses, Tab, TabList, tokens } from "@fluentui/react-components";
import { Dismiss12Regular } from "@fluentui/react-icons";
import type { ReactNode } from "react";

import type { WorkspacePane } from "@molcrafts/playground-runtime";

import { usePlayground } from "../context.tsx";
import { useLayout } from "../hooks.ts";
import { IconCommand } from "../workbench/controls.tsx";
import { DocumentView } from "./DocumentView.tsx";

const useStyles = makeStyles({
  area: { flex: 1, minHeight: 0, minWidth: 0, display: "flex" },
  pane: { flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" },
  divided: { borderLeft: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  tabs: {
    height: "36px",
    flexShrink: 0,
    display: "flex",
    alignItems: "flex-end",
    paddingInline: tokens.spacingHorizontalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
    overflowX: "auto",
    overflowY: "hidden",
    scrollbarWidth: "thin",
  },
  tabList: { flexWrap: "nowrap" },
  tab: { display: "inline-flex", alignItems: "center", flexShrink: 0 },
  close: { minWidth: "20px", width: "20px", height: "20px", marginLeft: `calc(-1 * ${tokens.spacingHorizontalXS})`, marginBottom: "6px" },
  empty: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalM,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
  },
});

function nameOf(path: string): string {
  return path.split("/").pop() ?? path;
}

function Pane({ pane, focused, divided, banner }: { pane: WorkspacePane; focused: boolean; divided: boolean; banner?: ReactNode }) {
  const styles = useStyles();
  const { workspace } = usePlayground();
  return (
    <div className={mergeClasses(styles.pane, divided && styles.divided)} onFocusCapture={() => (focused ? undefined : workspace.focus(pane.id))}>
      <div className={styles.tabs}>
        <TabList
          size="small"
          className={styles.tabList}
          selectedValue={pane.activeId ?? undefined}
          onTabSelect={(_, data) => workspace.activate(pane.id, String(data.value))}
          aria-label="Open files"
        >
          {pane.order.map((path) => (
            <span key={path} className={styles.tab}>
              <Tab value={path} title={path}>
                {nameOf(path)}
              </Tab>
              <IconCommand
                className={styles.close}
                appearance="transparent"
                label={`Close ${nameOf(path)}`}
                icon={<Dismiss12Regular />}
                onClick={() => workspace.close(path)}
              />
            </span>
          ))}
        </TabList>
      </div>
      {banner}
      {pane.activeId ? <DocumentView key={pane.activeId} path={pane.activeId} active={focused} /> : null}
    </div>
  );
}

export function DocumentArea({ banner }: { banner?: ReactNode }) {
  const styles = useStyles();
  const { workspace } = usePlayground();
  const layout = useLayout();
  const panes = layout.panes.filter((pane) => pane.order.length > 0);
  if (panes.length === 0) {
    return (
      <div className={styles.pane}>
        {banner}
        <div className={styles.empty}>
          <Body1>No notebook is open.</Body1>
          <Button size="small" appearance="primary" onClick={() => workspace.createNotebook()}>
            New notebook
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.area}>
      {panes.map((pane, index) => (
        <Pane key={pane.id} pane={pane} focused={pane.id === layout.focusedPaneId} divided={index > 0} banner={index === 0 ? banner : undefined} />
      ))}
    </div>
  );
}
