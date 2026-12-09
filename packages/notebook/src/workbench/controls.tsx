/**
 * Small compositions the workbench repeats: an icon command with its
 * tooltip and shortcut, and keycaps.
 */

import { Button, makeStyles, tokens, Tooltip, type ButtonProps } from "@fluentui/react-components";
import type { ReactElement, Ref } from "react";

import { isApplePlatform, shortcutKeys, shortcutText } from "../shortcuts.ts";

const useStyles = makeStyles({
  keys: { display: "inline-flex", gap: tokens.spacingHorizontalXXS },
  key: {
    minWidth: "14px",
    paddingInline: tokens.spacingHorizontalXXS,
    textAlign: "center",
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase100,
    lineHeight: tokens.lineHeightBase200,
    borderRadius: tokens.borderRadiusSmall,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    color: tokens.colorNeutralForeground2,
  },
});

export const APPLE = typeof navigator !== "undefined" && isApplePlatform(navigator.platform || navigator.userAgent);

/** The tooltip text of a command: its name, and its shortcut if it has one. */
export function commandTip(label: string, shortcut?: string): string {
  return shortcut ? `${label} (${shortcutText(shortcut, APPLE)})` : label;
}

export function Keycaps({ shortcut }: { shortcut: string }) {
  const styles = useStyles();
  return (
    <span className={styles.keys} aria-hidden="true">
      {shortcutKeys(shortcut, APPLE).map((key, index) => (
        <kbd key={index} className={styles.key}>
          {key}
        </kbd>
      ))}
    </span>
  );
}

export interface IconCommandProps extends Omit<ButtonProps, "children" | "icon"> {
  label: string;
  icon: ReactElement;
  shortcut?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * An icon-only command: its name (and shortcut) is its tooltip and
 * accessible name. Inside a Fluent Toolbar it joins the arrow-key order.
 */
export function IconCommand({ label, icon, shortcut, ...props }: IconCommandProps) {
  const tip = commandTip(label, shortcut);
  return (
    <Tooltip content={tip} relationship="label" withArrow>
      {/* ButtonProps is a union over `as`; the rest of it spreads as one object. */}
      <Button appearance="subtle" size="small" icon={icon} {...(props as object)} />
    </Tooltip>
  );
}
