/** The Packages panel: each requirement of the kernel and how far it got. */

import { Badge, Body1, Caption1, Caption1Strong, makeStyles, Spinner, tokens } from "@fluentui/react-components";
import { Settings20Regular } from "@fluentui/react-icons";

import type { PackageState } from "@molcrafts/playground-runtime";

import { useKernel } from "../hooks.ts";
import { IconCommand } from "../workbench/controls.tsx";

const useStyles = makeStyles({
  section: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingInline: tokens.spacingHorizontalM,
    paddingTop: tokens.spacingVerticalM,
    paddingBottom: tokens.spacingVerticalXS,
    color: tokens.colorNeutralForeground2,
  },
  list: { listStyle: "none", margin: 0, padding: 0 },
  row: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "center",
    gap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalM,
    paddingBlock: "6px",
  },
  name: { display: "flex", flexDirection: "column", minWidth: 0, overflowWrap: "anywhere" },
  meta: { color: tokens.colorNeutralForeground3 },
  error: { color: tokens.colorStatusDangerForeground1 },
  empty: { display: "block", padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, color: tokens.colorNeutralForeground3 },
});

const SOURCE = { pyodide: "Pyodide", pypi: "PyPI" } as const;

function State({ item }: { item: PackageState }) {
  switch (item.status) {
    case "installed":
      return <Badge appearance="tint" color="success" size="small">Installed</Badge>;
    case "installing":
      return <Spinner size="extra-tiny" label="Installing" labelPosition="before" />;
    case "queued":
      return <Badge appearance="tint" color="informative" size="small">Queued</Badge>;
    default:
      return <Badge appearance="tint" color="danger" size="small">Failed</Badge>;
  }
}

export function PackagesActions({ onEdit }: { onEdit(): void }) {
  return <IconCommand label="Edit packages" icon={<Settings20Regular />} onClick={onEdit} />;
}

export function PackagesPanel() {
  const styles = useStyles();
  const { packages } = useKernel();
  return (
    <>
      <div className={styles.section}>
        <Caption1Strong as="h3">Started with the kernel</Caption1Strong>
        <Caption1>{packages.length}</Caption1>
      </div>
      {packages.length === 0 ? (
        <Caption1 className={styles.empty}>The kernel starts without extra packages.</Caption1>
      ) : (
        <ul className={styles.list}>
          {packages.map((item) => (
            <li key={item.requirement} className={styles.row}>
              <div className={styles.name}>
                <Body1>{item.installed?.name ?? item.requirement}</Body1>
                {item.installed ? (
                  <Caption1 className={styles.meta}>{`${item.installed.version} · ${SOURCE[item.installed.source]}`}</Caption1>
                ) : item.error ? (
                  <Caption1 className={styles.error}>{item.error}</Caption1>
                ) : null}
              </div>
              <State item={item} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
