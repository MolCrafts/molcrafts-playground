/**
 * The whole playground: menu bar, file browser, open documents in panes,
 * and the kernel log. The site mounts it as the page; the MolVis plugin
 * mounts it inside its panel. Wrap it in a {@link PlaygroundProvider}.
 */

import { NotebookAddRegular } from "@fluentui/react-icons";
import {
  Button,
  ConfirmDialog,
  DocumentDock,
  EmptyState,
  ThemeToggle,
  WorkbenchHeader,
  WorkbenchShell,
  type ThemeMode,
} from "@molcrafts/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { CommandRegistry, CommandsContext } from "../commands.ts";
import { usePlayground } from "../context.tsx";
import { DocumentView } from "../documents/DocumentView.tsx";
import { FileBrowser } from "../files/FileBrowser.tsx";
import { uploadFile } from "../files/transfer.ts";
import { useLayout } from "../hooks.ts";
import { ShortcutsDialog } from "../notebook/ShortcutsDialog.tsx";
import { CommandPalette } from "./CommandPalette.tsx";
import { KernelLog } from "./KernelLog.tsx";
import { MenuBar } from "./MenuBar.tsx";
import { NoticeStack, useNotices } from "./Notices.tsx";
import { useWorkbenchCommands } from "./useWorkbenchCommands.ts";

/** The collapsed dock is the kernel status line: 28px plus the dock's 1px top border. */
const STATUS_LINE_HEIGHT = 29;

export interface PlaygroundWorkbenchProps {
  title?: ReactNode;
  /** Prefix for persisted panel sizes. */
  storageKey?: string;
  /** Write the session now (Ctrl+S). Resolves when it is stored. */
  onSave?: () => Promise<void> | void;
  theme?: ThemeMode;
  onThemeChange?: (theme: ThemeMode) => void;
  /** Shown once, as an error notice, when the workbench mounts. */
  startupNotice?: string;
}

function baseName(path: string): string {
  return path.split("/").pop() ?? path;
}

export function PlaygroundWorkbench({
  title = "MolCrafts Playground",
  storageKey = "molcrafts.playground",
  onSave,
  theme,
  onThemeChange,
  startupNotice,
}: PlaygroundWorkbenchProps) {
  const services = usePlayground();
  const { session } = services;
  const registry = useMemo(() => new CommandRegistry(), []);
  const layout = useLayout();
  const { notices, notify, dismiss } = useNotices();
  const [palette, setPalette] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const save = useCallback(() => {
    void Promise.resolve(onSave?.()).then(
      () => notify("Saved in this browser."),
      (err: unknown) => notify(`Saving failed: ${err instanceof Error ? err.message : String(err)}`, "error"),
    );
  }, [onSave, notify]);
  const upload = useCallback(() => picker.current?.click(), []);
  const confirmRestart = useCallback(() => setRestarting(true), []);
  const openPalette = useCallback(() => setPalette(true), []);
  const openShortcuts = useCallback(() => setShortcuts(true), []);

  useEffect(() => {
    if (startupNotice) notify(startupNotice, "error");
  }, [startupNotice, notify]);

  useWorkbenchCommands({ registry, services, save, upload, notify, confirmRestart, openPalette, openShortcuts, theme, onThemeChange });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // The notebook and editors handle these first and mark them handled.
      if (event.defaultPrevented) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.shiftKey && event.key.toLowerCase() === "c") {
        event.preventDefault();
        setPalette(true);
      } else if (mod && !event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [save]);

  const panes = layout.panes.map((pane) => ({
    id: pane.id,
    activeId: pane.activeId,
    tabs: pane.order.map((path) => ({ id: path, title: baseName(path) })),
  }));
  const hasDocuments = layout.panes.some((pane) => pane.order.length > 0);
  const activePath = session.activePath;
  const guard = (run: () => void) => {
    try {
      run();
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), "error");
    }
  };

  return (
    <CommandsContext.Provider value={registry}>
      <WorkbenchShell
        storageKey={storageKey}
        labels={{ navigator: "Files", main: "Documents", dock: "Kernel log" }}
        dockCollapsedSize={STATUS_LINE_HEIGHT}
        header={
          <WorkbenchHeader
            title={title}
            breadcrumb={activePath ? activePath.split("/") : undefined}
            actions={
              <div className="mcnb-header-actions">
                <MenuBar />
                {theme && onThemeChange ? <ThemeToggle theme={theme} onThemeChange={onThemeChange} /> : null}
              </div>
            }
          />
        }
        navigator={<FileBrowser onError={(text) => notify(text, "error")} />}
        dock={<KernelLog />}
      >
        {hasDocuments ? (
          <DocumentDock
            label="Open documents"
            panes={panes}
            onActivate={(paneId, path) => guard(() => session.activate(paneId, path))}
            onMove={(path, target) => guard(() => session.move(path, target))}
            onClose={(path) => session.close(path)}
            renderDocument={(path) => (
              <DocumentView path={path} active={path === activePath} onSave={save} onCommandPalette={openPalette} />
            )}
          />
        ) : (
          <div className="mcnb-welcome">
            <EmptyState
              title="No document open"
              description="Open a file from the browser, or start a notebook."
              action={
                <Button onClick={() => registry.execute("file:new-notebook")}>
                  <NotebookAddRegular /> New notebook
                </Button>
              }
            />
          </div>
        )}
      </WorkbenchShell>
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void (async () => {
            for (const file of files) {
              try {
                await uploadFile(session.store, "", file);
              } catch (err) {
                notify(err instanceof Error ? err.message : String(err), "error");
              }
            }
          })();
        }}
      />
      <CommandPalette open={palette} onOpenChange={setPalette} />
      <ShortcutsDialog open={shortcuts} onOpenChange={setShortcuts} />
      <ConfirmDialog
        open={restarting}
        onOpenChange={setRestarting}
        title="Restart the kernel?"
        description="Variables and imports are lost. Files stay."
        confirmLabel="Restart"
        destructive
        onConfirm={() => {
          setRestarting(false);
          services.runner.interrupt();
          void services.kernel.restart().catch((err: unknown) => notify(`Restart failed: ${String(err)}`, "error"));
        }}
      />
      <NoticeStack notices={notices} onDismiss={dismiss} />
    </CommandsContext.Provider>
  );
}
