/**
 * `application/json` outputs as a Fluent tree. Containers with up to
 * twenty entries start open, and so does the top level.
 */

import { makeStyles, tokens, Tree, TreeItem, TreeItemLayout } from "@fluentui/react-components";
import type { ReactNode } from "react";

const OPEN_LIMIT = 20;

const useStyles = makeStyles({
  tree: { fontFamily: tokens.fontFamilyMonospace },
  key: { color: tokens.colorNeutralForeground2 },
  string: { color: tokens.colorPaletteRedForeground1 },
  number: { color: tokens.colorPaletteGreenForeground1 },
  literal: { color: tokens.colorPaletteBlueForeground2 },
  summary: { color: tokens.colorNeutralForeground3 },
});

type Styles = ReturnType<typeof useStyles>;

function leaf(value: unknown, styles: Styles): ReactNode {
  if (value === null || typeof value === "boolean") return <span className={styles.literal}>{String(value)}</span>;
  if (typeof value === "string") return <span className={styles.string}>{JSON.stringify(value)}</span>;
  if (typeof value === "number") return <span className={styles.number}>{String(value)}</span>;
  return <span>{String(value)}</span>;
}

function entriesOf(value: object): (readonly [string, unknown])[] {
  return Array.isArray(value) ? value.map((item, index) => [String(index), item] as const) : Object.entries(value);
}

function openValues(value: unknown, path: string, depth: number, out: string[]): string[] {
  if (typeof value !== "object" || value === null) return out;
  const entries = entriesOf(value);
  if (depth === 0 || entries.length <= OPEN_LIMIT) out.push(path);
  for (const [key, item] of entries) openValues(item, `${path}/${key}`, depth + 1, out);
  return out;
}

function Node({ name, value, path, styles }: { name: string; value: unknown; path: string; styles: Styles }) {
  const label = <span className={styles.key}>{name}: </span>;
  if (typeof value !== "object" || value === null) {
    return (
      <TreeItem itemType="leaf" value={path}>
        <TreeItemLayout>
          {label}
          {leaf(value, styles)}
        </TreeItemLayout>
      </TreeItem>
    );
  }
  const entries = entriesOf(value);
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  return (
    <TreeItem itemType="branch" value={path}>
      <TreeItemLayout>
        {label}
        <span className={styles.summary}>{`${open}${entries.length} ${entries.length === 1 ? "item" : "items"}${close}`}</span>
      </TreeItemLayout>
      <Tree>
        {entries.map(([key, item]) => (
          <Node key={key} name={key} value={item} path={`${path}/${key}`} styles={styles} />
        ))}
      </Tree>
    </TreeItem>
  );
}

export function JsonView({ value }: { value: unknown }) {
  const styles = useStyles();
  if (typeof value !== "object" || value === null) return leaf(value, styles);
  return (
    <Tree aria-label="JSON" size="small" className={styles.tree} defaultOpenItems={openValues(value, "$", 0, [])}>
      {entriesOf(value).map(([key, item]) => (
        <Node key={key} name={key} value={item} path={`$/${key}`} styles={styles} />
      ))}
    </Tree>
  );
}
