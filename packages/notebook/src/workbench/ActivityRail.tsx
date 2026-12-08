/** The activity rail: one icon per side panel; the selected one carries the brand stroke. */

import { Button, makeStyles, mergeClasses, tokens, Tooltip } from "@fluentui/react-components";
import { Box20Regular, Folder20Regular, TextBulletListLtr20Regular } from "@fluentui/react-icons";
import type { ReactElement } from "react";

export type SideView = "files" | "outline" | "packages";

export const SIDE_VIEWS: readonly { id: SideView; label: string; icon: ReactElement }[] = [
  { id: "files", label: "Files", icon: <Folder20Regular /> },
  { id: "outline", label: "Outline", icon: <TextBulletListLtr20Regular /> },
  { id: "packages", label: "Packages", icon: <Box20Regular /> },
];

const useStyles = makeStyles({
  rail: {
    width: "40px",
    flexShrink: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: tokens.spacingVerticalXS,
    paddingTop: tokens.spacingVerticalXS,
    borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  item: { position: "relative", width: "40px", display: "flex", justifyContent: "center" },
  selected: {
    "::before": {
      content: '""',
      position: "absolute",
      left: 0,
      top: "6px",
      bottom: "6px",
      width: tokens.strokeWidthThicker,
      borderRadius: tokens.borderRadiusCircular,
      backgroundColor: tokens.colorCompoundBrandStroke,
    },
  },
  selectedIcon: { color: tokens.colorNeutralForeground2BrandSelected },
});

export function ActivityRail({ selected, onSelect }: { selected: SideView | null; onSelect(view: SideView): void }) {
  const styles = useStyles();
  return (
    <nav className={styles.rail} aria-label="Side panels">
      {SIDE_VIEWS.map((view) => {
        const on = view.id === selected;
        return (
          <div key={view.id} className={mergeClasses(styles.item, on && styles.selected)}>
            <Tooltip content={view.label} relationship="label" withArrow positioning="after">
              <Button
                appearance="subtle"
                size="small"
                icon={view.icon}
                aria-pressed={on}
                className={on ? styles.selectedIcon : undefined}
                onClick={() => onSelect(view.id)}
              />
            </Tooltip>
          </div>
        );
      })}
    </nav>
  );
}
