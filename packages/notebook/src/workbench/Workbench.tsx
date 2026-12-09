/**
 * The playground workbench: application bar, activity rail and side panel,
 * the open documents, the kernel log and the status bar. It fills its
 * parent and adapts to its width: in a narrow window the side panel opens
 * over the documents and the bar folds its commands and search.
 *
 * Render it inside a {@link PlaygroundProvider} and a Fluent provider
 * ({@link PlaygroundTheme} for a page of its own).
 */

import { makeStyles, tokens } from "@fluentui/react-components";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

import type { KernelFailure } from "@molcrafts/playground-runtime";

import { CommandRegistry, CommandsContext, type Command } from "../commands.ts";
import { usePlayground } from "../context.tsx";
import { DocumentArea } from "../documents/DocumentArea.tsx";
import { useKernel, useLayout, useRunnerVersion, useSettings } from "../hooks.ts";
import { NotebookFocus } from "../notebook/focus.ts";
import { NotebookFocusContext } from "../notebook/focusContext.ts";
import { FilesActions, FilesPanel } from "../panels/FilesPanel.tsx";
import { OutlinePanel } from "../panels/OutlinePanel.tsx";
import { PackagesActions, PackagesPanel } from "../panels/PackagesPanel.tsx";
import { ActivityRail, SIDE_VIEWS, type SideView } from "./ActivityRail.tsx";
import { AppBar } from "./AppBar.tsx";
import { ConfirmDialog, ShortcutsDialog } from "./dialogs.tsx";
import { KernelErrorBar } from "./KernelErrorBar.tsx";
import { KernelLogPanel } from "./KernelLogPanel.tsx";
import { NotifyProvider, useNotify } from "./notify.tsx";
import { remember } from "./palette.ts";
import { SettingsDialog, type SettingsPage } from "./SettingsDialog.tsx";
import { SidePanel } from "./SidePanel.tsx";
import { StatusBar } from "./StatusBar.tsx";
import { NARROW, useMediaQuery, WIDE } from "./useMediaQuery.ts";
import { useWorkbenchCommands } from "./useWorkbenchCommands.ts";

const useStyles = makeStyles({
  root: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    width: "100%",
    height: "100%",
    minHeight: 0,
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
  },
  body: { flex: 1, minHeight: 0, display: "flex" },
  column: { flex: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" },
});

export interface WorkbenchProps {
  /** Write the workspace to storage now (Save now, Mod+S). */
  onSave?: () => void;
  /** Delete every file and restore the examples; offered after a confirmation. */
  onReset?: () => void;
  /**
   * Offer the theme choice (default true). False inside a host page that
   * owns the theme, such as MolVis: its FluentProvider styles the workbench.
   */
  themeControls?: boolean;
}

export function Workbench(props: WorkbenchProps) {
  return (
    <NotifyProvider>
      <WorkbenchBody {...props} />
    </NotifyProvider>
  );
}

type Restart = { runAll: boolean; clear: boolean };

function WorkbenchBody({ onSave, onReset, themeControls = true }: WorkbenchProps) {
  const styles = useStyles();
  const services = usePlayground();
  const { kernel, runner, settings } = services;
  const notify = useNotify();
  const registry = useMemo(() => new CommandRegistry(), []);
  const focus = useMemo(() => new NotebookFocus(), []);
  const snapshot = useKernel();
  const layout = useLayout();
  const prefs = useSettings();
  useRunnerVersion();
  const wide = useMediaQuery(WIDE);
  const narrow = useMediaQuery(NARROW);

  const [side, setSide] = useState<SideView | null>(() => (matchMedia(WIDE).matches ? "files" : null));
  const [logOpen, setLogOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recent, setRecent] = useState<readonly string[]>([]);
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null);
  const [restart, setRestart] = useState<Restart | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [dismissed, setDismissed] = useState<KernelFailure | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const focused = useSyncExternalStore(
    (listener) => focus.subscribe(listener),
    () => focus.get(),
    () => focus.get(),
  );
  const activePath = layout.panes.find((pane) => pane.id === layout.focusedPaneId)?.activeId ?? null;

  // Narrowing the window closes the panel instead of turning it into an overlay.
  const wasWide = useRef(wide);
  useEffect(() => {
    if (wasWide.current && !wide) setSide(null);
    wasWide.current = wide;
  }, [wide]);

  const showSide = useCallback((view: SideView) => setSide(view), []);
  const toggleLog = useCallback(() => setLogOpen((open) => !open), []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const openSettings = useCallback((page: SettingsPage) => setSettingsPage(page), []);
  const confirmRestart = useCallback((options: Restart) => setRestart(options), []);
  const reset = useMemo(() => (onReset ? () => setResetting(true) : undefined), [onReset]);

  useWorkbenchCommands({
    registry,
    services,
    notify,
    save: onSave,
    reset,
    confirmRestart,
    openPalette,
    openShortcuts,
    openSettings,
    showSide,
    toggleLog,
  });

  // Search commands and Save from anywhere in the workbench, also with
  // nothing focused (after a dialog closes).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const focused = document.activeElement;
      if (focused && focused !== document.body && !root.current?.contains(focused)) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if ((mod && event.shiftKey && (key === "c" || key === "p")) || event.key === "F1") {
        event.preventDefault();
        setPaletteOpen(true);
      } else if (mod && !event.shiftKey && !event.altKey && key === "s") {
        // Mod+S is the playground's save, never the browser's "Save page".
        // A notebook that saved already marked the event handled.
        if (event.defaultPrevented) return;
        event.preventDefault();
        registry.execute("file:save");
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [registry]);

  const runCommand = useCallback(
    (command: Command) => {
      setRecent((ids) => remember(ids, command.id));
      command.run();
    },
    [],
  );

  // Over the document, the panel steps aside once it has taken the user somewhere.
  const afterNavigate = useCallback(() => {
    if (!matchMedia(WIDE).matches) setSide(null);
  }, []);

  const doRestart = async ({ runAll, clear }: Restart) => {
    setRestart(null);
    runner.interrupt();
    if (clear) registry.execute("notebook:clear-all-outputs");
    try {
      await kernel.restart();
    } catch {
      // The kernel's failure shows in the error bar and the status bar.
      return;
    }
    if (runAll) registry.execute("notebook:run-all");
  };

  const failure = snapshot.status === "dead" ? snapshot.failure : null;
  const banner = failure && failure !== dismissed ? <KernelErrorBar failure={failure} onDismiss={() => setDismissed(failure)} /> : undefined;
  const sideView = SIDE_VIEWS.find((view) => view.id === side);
  const kernelReady = snapshot.status !== "starting" && snapshot.status !== "dead";
  const running = snapshot.status === "busy" || runner.isBusy();
  const style = { "--playground-code-font-size": `${prefs.codeFontSize}px` } as CSSProperties;

  return (
    <CommandsContext.Provider value={registry}>
      <NotebookFocusContext.Provider value={focus}>
        <div ref={root} className={styles.root} style={style}>
          <AppBar
            kernelReady={kernelReady}
            running={running}
            sideOpen={side !== null}
            onToggleSide={() => setSide((view) => (view === null ? "files" : null))}
            logOpen={logOpen}
            onToggleLog={toggleLog}
            theme={prefs.theme}
            onThemeChange={themeControls ? (theme) => settings.update({ theme }) : undefined}
            onSettings={() => setSettingsPage("appearance")}
            search={{ open: paletteOpen, onOpenChange: setPaletteOpen, recent, onRun: runCommand }}
            narrow={narrow}
          />
          <div className={styles.body}>
            <ActivityRail selected={side} onSelect={(view) => setSide((current) => (current === view ? null : view))} />
            {sideView ? (
              <SidePanel
                title={sideView.label}
                open
                inline={wide}
                onClose={() => setSide(null)}
                actions={
                  side === "files" ? <FilesActions /> : side === "packages" ? <PackagesActions onEdit={() => setSettingsPage("kernel")} /> : undefined
                }
              >
                {side === "files" ? (
                  <FilesPanel onOpen={afterNavigate} />
                ) : side === "outline" ? (
                  <OutlinePanel path={activePath} focus={focus} onNavigate={afterNavigate} />
                ) : (
                  <PackagesPanel />
                )}
              </SidePanel>
            ) : null}
            <div className={styles.column}>
              <DocumentArea banner={banner} />
              {logOpen ? <KernelLogPanel lines={snapshot.log} onClear={() => kernel.clearLog()} onClose={() => setLogOpen(false)} /> : null}
            </div>
          </div>
          <StatusBar kernel={snapshot} focus={focused} onOpenLog={() => setLogOpen(true)} />
        </div>
        <SettingsDialog
          open={settingsPage !== null}
          page={settingsPage ?? "appearance"}
          onPageChange={setSettingsPage}
          onClose={() => setSettingsPage(null)}
          themeControls={themeControls}
          onReset={
            reset
              ? () => {
                  setSettingsPage(null);
                  reset();
                }
              : undefined
          }
        />
        <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
        <ConfirmDialog
          open={restart !== null}
          title={restart?.runAll ? "Restart the kernel and run all cells?" : restart?.clear ? "Restart the kernel and clear all outputs?" : "Restart the kernel?"}
          body="Variables and imports are lost. Files stay."
          confirm={restart?.runAll ? "Restart and run all" : "Restart"}
          onCancel={() => setRestart(null)}
          onConfirm={() => restart && void doRestart(restart)}
        />
        <ConfirmDialog
          open={resetting}
          title="Reset the playground?"
          body="Every file in this browser is deleted and the examples come back. This cannot be undone."
          confirm="Reset"
          onCancel={() => setResetting(false)}
          onConfirm={() => {
            setResetting(false);
            onReset?.();
          }}
        />
      </NotebookFocusContext.Provider>
    </CommandsContext.Provider>
  );
}
