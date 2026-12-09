/**
 * The application bar: the product mark, the file and run commands, the
 * command search, and the view, Theme and Settings commands. Commands that
 * do not fit move into an overflow menu, so the bar works at any width.
 */

import {
  Divider,
  makeStyles,
  Menu,
  MenuItem,
  MenuItemRadio,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  Overflow,
  OverflowDivider,
  OverflowItem,
  Toolbar,
  ToolbarDivider,
  ToolbarToggleButton,
  tokens,
  Tooltip,
  useIsOverflowItemVisible,
  useOverflowMenu,
  type MenuProps,
} from "@fluentui/react-components";
import {
  ArrowClockwise20Regular,
  ArrowDownload20Regular,
  DarkTheme20Regular,
  DocumentAdd20Regular,
  FastForward20Regular,
  FolderOpen20Regular,
  MoreHorizontal20Regular,
  PanelBottom20Regular,
  PanelLeft20Regular,
  Play20Regular,
  Settings20Regular,
  Stop20Regular,
} from "@fluentui/react-icons";
import type { ReactElement } from "react";

import { useCommandRegistry, useCommands, type Command } from "../commands.ts";
import type { ThemePreference } from "../settings.ts";
import { CommandSearch, type CommandSearchProps } from "./CommandSearch.tsx";
import { IconCommand } from "./controls.tsx";
import { PlaygroundMark } from "./PlaygroundMark.tsx";

const useStyles = makeStyles({
  bar: {
    height: "40px",
    flexShrink: 0,
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    paddingInline: tokens.spacingHorizontalS,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  left: { display: "flex", alignItems: "center", gap: tokens.spacingHorizontalXS, minWidth: 0 },
  // Fluent's overflow sums item widths only: no gap, nothing else inside.
  overflow: { minWidth: 0, flex: 1, overflow: "hidden", gap: 0 },
  toolbar: { padding: 0, gap: tokens.spacingHorizontalXS, flexWrap: "nowrap", minWidth: 0 },
  right: { display: "flex", justifyContent: "flex-end", minWidth: 0 },
  separator: { flexGrow: 0, height: "20px", paddingInline: tokens.spacingHorizontalXS },
  mark: { display: "flex", alignItems: "center", paddingInline: tokens.spacingHorizontalXS, flexShrink: 0 },
});

/** A bar command bound to a registry command. */
interface BarCommand {
  readonly id: string;
  readonly group: "file" | "run";
  readonly label: string;
  readonly icon: ReactElement;
  /** Enabled only while the kernel can run code. */
  readonly needsKernel?: boolean;
  /** Enabled only while something runs. */
  readonly needsRun?: boolean;
}

const BAR_COMMANDS: readonly BarCommand[] = [
  { id: "file:new-notebook", group: "file", label: "New notebook", icon: <DocumentAdd20Regular /> },
  { id: "file:upload", group: "file", label: "Open file", icon: <FolderOpen20Regular /> },
  { id: "file:download", group: "file", label: "Download", icon: <ArrowDownload20Regular /> },
  { id: "notebook:run", group: "run", label: "Run cell", icon: <Play20Regular />, needsKernel: true },
  { id: "notebook:run-all", group: "run", label: "Run all", icon: <FastForward20Regular />, needsKernel: true },
  { id: "kernel:interrupt", group: "run", label: "Interrupt", icon: <Stop20Regular />, needsRun: true },
  { id: "kernel:restart", group: "run", label: "Restart kernel", icon: <ArrowClockwise20Regular /> },
];

export interface AppBarProps {
  /** The kernel can take code now (not starting, not stopped). */
  kernelReady: boolean;
  running: boolean;
  sideOpen: boolean;
  onToggleSide(): void;
  logOpen: boolean;
  onToggleLog(): void;
  theme: ThemePreference;
  /** Without it there is no Theme menu: the host page owns the theme. */
  onThemeChange?: (theme: ThemePreference) => void;
  onSettings(): void;
  search: Omit<CommandSearchProps, "compact">;
  narrow: boolean;
}

function useBarState(props: Pick<AppBarProps, "kernelReady" | "running">) {
  const registry = useCommandRegistry();
  const commands = useCommands();
  const byId = new Map(commands.map((command) => [command.id, command]));
  const enabled = (item: BarCommand) =>
    byId.has(item.id) && (!item.needsKernel || props.kernelReady) && (!item.needsRun || props.running);
  const run = (id: string) => registry?.execute(id);
  return { byId, enabled, run };
}

function OverflowMenuItem({ item, command, disabled, onClick }: { item: BarCommand; command?: Command; disabled: boolean; onClick(): void }) {
  const visible = useIsOverflowItemVisible(item.id);
  if (visible) return null;
  return (
    <MenuItem icon={item.icon} disabled={disabled} onClick={onClick}>
      {command?.label ?? item.label}
    </MenuItem>
  );
}

function BarOverflowMenu(props: Pick<AppBarProps, "kernelReady" | "running">) {
  const { ref, isOverflowing } = useOverflowMenu<HTMLButtonElement>();
  const { byId, enabled, run } = useBarState(props);
  if (!isOverflowing) return null;
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <IconCommand ref={ref} label="More commands" icon={<MoreHorizontal20Regular />} />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {BAR_COMMANDS.map((item) => (
            <OverflowMenuItem key={item.id} item={item} command={byId.get(item.id)} disabled={!enabled(item)} onClick={() => run(item.id)} />
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}

export function AppBar(props: AppBarProps) {
  const styles = useStyles();
  const { byId, enabled, run } = useBarState(props);
  const { sideOpen, onToggleSide, logOpen, onToggleLog, theme, onThemeChange, onSettings, search, narrow } = props;

  const themeChecked = { theme: [theme] };
  const onThemeCheck: MenuProps["onCheckedValueChange"] = (_, data) => {
    const value = data.checkedItems[0];
    if (value === "system" || value === "light" || value === "dark") onThemeChange?.(value);
  };

  return (
    <header className={styles.bar}>
      <div className={styles.left}>
        <Tooltip content="MolCrafts Playground" relationship="label">
          <span className={styles.mark} role="img" aria-label="MolCrafts Playground" tabIndex={0}>
            <PlaygroundMark />
          </span>
        </Tooltip>
        <Divider vertical className={styles.separator} />
        <Overflow padding={32}>
          <Toolbar size="small" className={mergeClasses(styles.toolbar, styles.overflow)} aria-label="File and run">
            {BAR_COMMANDS.map((item, index) => (
              <BarItem
                key={item.id}
                item={item}
                command={byId.get(item.id)}
                disabled={!enabled(item)}
                onClick={() => run(item.id)}
                divider={index > 0 && BAR_COMMANDS[index - 1]!.group !== item.group}
              />
            ))}
            <BarOverflowMenu kernelReady={props.kernelReady} running={props.running} />
          </Toolbar>
        </Overflow>
      </div>
      <CommandSearch {...search} compact={narrow} />
      <div className={styles.right}>
        <Toolbar size="small" className={styles.toolbar} aria-label="View" checkedValues={{ view: [...(sideOpen ? ["side"] : []), ...(logOpen ? ["log"] : [])] }}>
          {/* In a narrow window the rail opens panels and the status bar opens the log. */}
          {narrow ? null : (
            <>
              <Tooltip content="Side panel" relationship="label" withArrow>
                <ToolbarToggleButton
                  appearance="subtle"
                  size="small"
                  icon={<PanelLeft20Regular />}
                  name="view"
                  value="side"
                  onClick={onToggleSide}
                />
              </Tooltip>
              <Tooltip content="Kernel log" relationship="label" withArrow>
                <ToolbarToggleButton
                  appearance="subtle"
                  size="small"
                  icon={<PanelBottom20Regular />}
                  name="view"
                  value="log"
                  onClick={onToggleLog}
                />
              </Tooltip>
              <ToolbarDivider />
            </>
          )}
          {onThemeChange ? (
            <Menu checkedValues={themeChecked} onCheckedValueChange={onThemeCheck}>
              <MenuTrigger disableButtonEnhancement>
                <IconCommand label="Theme" icon={<DarkTheme20Regular />} />
              </MenuTrigger>
              <MenuPopover>
                <MenuList>
                  <MenuItemRadio name="theme" value="system">
                    System
                  </MenuItemRadio>
                  <MenuItemRadio name="theme" value="light">
                    Light
                  </MenuItemRadio>
                  <MenuItemRadio name="theme" value="dark">
                    Dark
                  </MenuItemRadio>
                </MenuList>
              </MenuPopover>
            </Menu>
          ) : null}
          <IconCommand label="Settings" icon={<Settings20Regular />} onClick={onSettings} />
          <MoreMenu />
        </Toolbar>
      </div>
    </header>
  );
}

function BarItem({ item, command, disabled, onClick, divider }: { item: BarCommand; command?: Command; disabled: boolean; onClick(): void; divider: boolean }) {
  return (
    <>
      {divider ? (
        <OverflowDivider groupId={item.group}>
          <ToolbarDivider />
        </OverflowDivider>
      ) : null}
      <OverflowItem id={item.id} groupId={item.group}>
        <IconCommand
          label={item.label}
          shortcut={command?.shortcut}
          icon={item.icon}
          disabled={disabled}
          onClick={onClick}
        />
      </OverflowItem>
    </>
  );
}

/** Commands without a place in the bar: the palette, shortcuts, the workspace. */
function MoreMenu() {
  const registry = useCommandRegistry();
  const commands = useCommands();
  const ids = ["view:palette", "help:shortcuts", "workspace:reset"];
  const shown = ids.map((id) => commands.find((command) => command.id === id)).filter((command): command is Command => !!command);
  return (
    <Menu>
      <MenuTrigger disableButtonEnhancement>
        <IconCommand label="More" icon={<MoreHorizontal20Regular />} />
      </MenuTrigger>
      <MenuPopover>
        <MenuList>
          {shown.map((command) => (
            <MenuItem key={command.id} onClick={() => registry?.execute(command.id)}>
              {command.label}
            </MenuItem>
          ))}
        </MenuList>
      </MenuPopover>
    </Menu>
  );
}
