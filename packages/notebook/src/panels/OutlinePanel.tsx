/** The Outline panel: the headings of the open notebook as a tree; a click shows that cell. */

import { Body1, makeStyles, tokens, Tree, TreeItem, TreeItemLayout } from "@fluentui/react-components";
import { useMemo, useSyncExternalStore, type ReactElement } from "react";

import { useNotebook } from "../hooks.ts";
import type { NotebookFocus } from "../notebook/focus.ts";
import { currentItem, nest, outlineOf, type OutlineNode } from "./outline.ts";

const useStyles = makeStyles({
  current: { backgroundColor: tokens.colorSubtleBackgroundSelected },
  top: { fontWeight: tokens.fontWeightSemibold },
  empty: { display: "block", padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, color: tokens.colorNeutralForeground3 },
});

export interface OutlinePanelProps {
  path: string | null;
  focus: NotebookFocus;
  /** A heading was chosen (an overlay panel then closes). */
  onNavigate?: () => void;
}

export function OutlinePanel({ path, focus, onNavigate }: OutlinePanelProps) {
  const styles = useStyles();
  const notebook = useNotebook(path);
  const items = useMemo(() => (notebook ? outlineOf(notebook) : []), [notebook]);
  const tree = useMemo(() => nest(items), [items]);
  const focused = useSyncExternalStore(
    (listener) => focus.subscribe(listener),
    () => focus.get(),
    () => focus.get(),
  );
  if (!path || !notebook) return <Body1 className={styles.empty}>Open a notebook to see its outline.</Body1>;
  if (items.length === 0) return <Body1 className={styles.empty}>This notebook has no headings.</Body1>;
  const current = currentItem(notebook, items, focused?.path === path ? focused.cellId : null);
  const allOpen = items.map((_, index) => String(index));

  const render = (node: OutlineNode): ReactElement => (
    <TreeItem
      key={node.index}
      value={String(node.index)}
      itemType={node.children.length > 0 ? "branch" : "leaf"}
      aria-current={node.index === current ? "location" : undefined}
      onClick={() => {
        focus.reveal(path, node.item.cellId);
        onNavigate?.();
      }}
    >
      <TreeItemLayout className={node.index === current ? styles.current : undefined}>
        <span className={node.item.level === 1 ? styles.top : undefined}>{node.item.text}</span>
      </TreeItemLayout>
      {node.children.length > 0 ? <Tree>{node.children.map(render)}</Tree> : null}
    </TreeItem>
  );

  return (
    <Tree aria-label="Outline" size="small" defaultOpenItems={allOpen}>
      {tree.map(render)}
    </Tree>
  );
}
