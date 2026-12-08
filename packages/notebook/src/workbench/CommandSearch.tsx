/**
 * The command palette: the centered "Search commands" field in the
 * application bar opens the list beneath it. Arrow keys move, Enter runs,
 * Escape closes. In a narrow window the field is a button, and the palette
 * opens over the top of the page.
 */

import { Body1, Caption1, makeStyles, mergeClasses, SearchBox, tokens } from "@fluentui/react-components";
import { Search20Regular } from "@fluentui/react-icons";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useCommands, type Command } from "../commands.ts";
import { commandTip, IconCommand, Keycaps } from "./controls.tsx";
import { paletteList } from "./palette.ts";

const useStyles = makeStyles({
  anchor: { position: "relative", display: "flex", justifyContent: "center", minWidth: 0 },
  field: { width: "clamp(160px, 28vw, 300px)", maxWidth: "unset" },
  list: {
    position: "absolute",
    top: "calc(100% + 2px)",
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 10,
    boxSizing: "border-box",
    width: "min(600px, calc(100vw - 16px))",
    maxHeight: "min(480px, calc(100dvh - 64px))",
    overflowY: "auto",
    padding: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
  },
  overlay: {
    position: "fixed",
    top: tokens.spacingVerticalXS,
    left: "50%",
    transform: "translateX(-50%)",
    zIndex: 10,
    boxSizing: "border-box",
    width: "calc(100vw - 16px)",
    maxHeight: "calc(100dvh - 16px)",
    display: "flex",
    flexDirection: "column",
    padding: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
  },
  overlayList: { overflowY: "auto", minHeight: 0 },
  overlayField: { width: "100%", maxWidth: "unset", marginBottom: tokens.spacingVerticalXS },
  group: {
    display: "block",
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS} ${tokens.spacingVerticalXS}`,
    color: tokens.colorNeutralForeground3,
  },
  separator: { height: tokens.strokeWidthThin, marginBlock: tokens.spacingVerticalXS, backgroundColor: tokens.colorNeutralStroke2 },
  row: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: tokens.spacingHorizontalM,
    minHeight: "28px",
    paddingInline: tokens.spacingHorizontalS,
    borderRadius: tokens.borderRadiusMedium,
    cursor: "pointer",
    ":hover": { backgroundColor: tokens.colorSubtleBackgroundHover },
  },
  active: { backgroundColor: tokens.colorSubtleBackgroundSelected },
  category: { color: tokens.colorNeutralForeground3 },
  empty: { display: "block", padding: tokens.spacingHorizontalS, color: tokens.colorNeutralForeground3 },
});

export interface CommandSearchProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  recent: readonly string[];
  onRun(command: Command): void;
  /** A narrow window: a button, and the palette over the page. */
  compact: boolean;
}

export function CommandSearch({ open, onOpenChange, recent, onRun, compact }: CommandSearchProps) {
  const styles = useStyles();
  const commands = useCommands();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const listId = useId();
  const list = useMemo(() => paletteList(commands, query, recent), [commands, query, recent]);
  const rows = useMemo(() => [...list.recent, ...list.rest], [list]);

  useEffect(() => {
    if (open) input.current?.focus();
    else setQuery("");
  }, [open]);
  useEffect(() => setActiveIndex(0), [query, open]);

  // Where the keyboard was before the search: it goes back there after, so
  // the notebook's keys keep working without a click.
  const returnTo = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && !anchor.current?.contains(target)) returnTo.current = target;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);
  const giveBackFocus = () => {
    const target = returnTo.current;
    if (target?.isConnected) target.focus();
    else input.current?.blur();
  };

  // A click outside closes it.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onPointer, true);
    return () => document.removeEventListener("pointerdown", onPointer, true);
  }, [open, onOpenChange]);

  const run = (command: Command | undefined) => {
    if (!command) return;
    onOpenChange(false);
    giveBackFocus();
    onRun(command);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index) => (rows.length === 0 ? 0 : (index + delta + rows.length) % rows.length));
    } else if (event.key === "Enter") {
      event.preventDefault();
      run(rows[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      onOpenChange(false);
      giveBackFocus();
    }
  };

  const optionId = (index: number) => `${listId}-${index}`;
  const row = (command: Command, index: number) => (
    <div
      key={command.id}
      id={optionId(index)}
      role="option"
      aria-selected={index === activeIndex}
      aria-label={commandTip(`${command.category}: ${command.label}`, command.shortcut)}
      className={mergeClasses(styles.row, index === activeIndex && styles.active)}
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => run(command)}
      onPointerMove={() => setActiveIndex(index)}
    >
      <Body1>
        <span className={styles.category}>{command.category}: </span>
        {command.label}
      </Body1>
      {command.shortcut ? <Keycaps shortcut={command.shortcut} /> : null}
    </div>
  );

  const listbox = (
    <div id={listId} role="listbox" aria-label="Commands" className={compact ? styles.overlayList : undefined}>
      {list.recent.length > 0 ? (
        <>
          <Caption1 className={styles.group}>Recent</Caption1>
          {list.recent.map((command, index) => row(command, index))}
          {list.rest.length > 0 ? <div className={styles.separator} role="presentation" /> : null}
        </>
      ) : null}
      {list.rest.map((command, index) => row(command, list.recent.length + index))}
      {rows.length === 0 ? <Caption1 className={styles.empty}>No commands match “{query}”.</Caption1> : null}
    </div>
  );

  const field = (
    <SearchBox
      ref={input}
      className={compact ? styles.overlayField : styles.field}
      size="small"
      appearance="underline"
      placeholder="Search commands"
      aria-label="Search commands"
      role="combobox"
      aria-expanded={open}
      aria-controls={listId}
      aria-activedescendant={open && rows.length > 0 ? optionId(activeIndex) : undefined}
      value={query}
      onChange={(_, data) => {
        setQuery(data.value);
        if (!open) onOpenChange(true);
      }}
      onFocus={() => onOpenChange(true)}
      onKeyDown={onKeyDown}
    />
  );

  if (compact) {
    return (
      <div ref={anchor} className={styles.anchor}>
        <IconCommand label="Search commands" icon={<Search20Regular />} onClick={() => onOpenChange(!open)} />
        {open ? (
          <div className={styles.overlay} role="dialog" aria-label="Command palette">
            {field}
            {listbox}
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div ref={anchor} className={styles.anchor}>
      {field}
      {open ? <div className={styles.list}>{listbox}</div> : null}
    </div>
  );
}
