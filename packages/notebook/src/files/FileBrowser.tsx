/**
 * The session's files, one folder at a time, as in JupyterLab.
 *
 * Double-click opens a file or enters a folder. Files dropped from the
 * desktop upload into the current folder; a row dropped on a folder (or a
 * breadcrumb) moves there. Keys: arrows select, Enter opens, F2 renames,
 * Delete deletes, Backspace goes up.
 */

import {
  ArrowUploadRegular,
  ChevronRightRegular,
  DocumentAddRegular,
  FolderAddRegular,
  HomeRegular,
  NotebookAddRegular,
} from "@fluentui/react-icons";
import { ConfirmDialog, EmptyState, ToolButton } from "@molcrafts/ui";
import { useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";

import type { ContentEntry } from "@molcrafts/playground-runtime";

import { usePlayground } from "../context.tsx";
import { useDirectory, useLayout } from "../hooks.ts";
import { DRAG_TYPE, FileRow, type FileRowActions } from "./FileRow.tsx";
import { downloadFile, uploadFile } from "./transfer.ts";

export interface FileBrowserProps {
  /** Report a failed file operation (toast, status line). */
  onError?: (message: string) => void;
}

function parentOf(path: string): string {
  const cut = path.lastIndexOf("/");
  return cut < 0 ? "" : path.slice(0, cut);
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function FileBrowser({ onError = () => {} }: FileBrowserProps) {
  const { session } = usePlayground();
  const { store } = session;
  const [dir, setDir] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ContentEntry | null>(null);
  const [uploadTarget, setUploadTarget] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const layout = useLayout();
  const entries = useDirectory(dir);
  const openPaths = useMemo(() => new Set(layout.panes.flatMap((pane) => pane.order)), [layout]);

  const guard = (run: () => void) => {
    try {
      run();
    } catch (err) {
      onError(message(err));
    }
  };

  const actions: FileRowActions = {
    open: (entry) => guard(() => (entry.kind === "directory" ? setDir(entry.path) : session.open(entry.path))),
    rename: (entry, name) => guard(() => setSelected(session.rename(entry.path, dir ? `${dir}/${name}` : name))),
    remove: (entry) => setDeleting(entry),
    duplicate: (entry) => guard(() => setSelected(store.copy(entry.path))),
    download: (entry) => guard(() => downloadFile(store, entry.path)),
    copyPath: (entry) => void navigator.clipboard?.writeText(entry.path).catch(() => onError("The browser blocked the clipboard.")),
    moveInto: (source, folder) => {
      if (source === folder || parentOf(source) === folder) return;
      guard(() => session.rename(source, `${folder ? `${folder}/` : ""}${source.split("/").pop()}`));
    },
  };

  const create = (kind: "notebook" | "file" | "directory") =>
    guard(() => {
      const path = store.createUntitled(dir, kind);
      setSelected(path);
      if (kind === "notebook") session.open(path);
      else setRenaming(path);
    });

  const upload = async (files: FileList | null) => {
    for (const file of Array.from(files ?? [])) {
      try {
        setSelected(await uploadFile(store, dir, file));
      } catch (err) {
        onError(message(err));
      }
    }
  };

  const onDrop = (event: DragEvent) => {
    setUploadTarget(false);
    if (event.dataTransfer.types.includes(DRAG_TYPE)) {
      event.preventDefault();
      actions.moveInto(event.dataTransfer.getData(DRAG_TYPE), dir);
      return;
    }
    if (event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    void upload(event.dataTransfer.files);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const index = entries.findIndex((entry) => entry.path === selected);
    const current = entries[index];
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = entries[Math.max(0, Math.min(entries.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))];
      if (next) setSelected(next.path);
    } else if (event.key === "Enter" && current) {
      actions.open(current);
    } else if (event.key === "F2" && current) {
      setRenaming(current.path);
    } else if ((event.key === "Delete" || (event.key === "Backspace" && event.metaKey)) && current) {
      setDeleting(current);
    } else if (event.key === "Backspace" && dir) {
      setDir(parentOf(dir));
    }
  };

  const crumbs = dir ? dir.split("/") : [];

  return (
    <section className="mcnb-files" aria-label="Files">
      <div className="mcnb-files-toolbar" role="toolbar" aria-label="File actions">
        <ToolButton label="New notebook" onClick={() => create("notebook")}>
          <NotebookAddRegular />
        </ToolButton>
        <ToolButton label="New file" onClick={() => create("file")}>
          <DocumentAddRegular />
        </ToolButton>
        <ToolButton label="New folder" onClick={() => create("directory")}>
          <FolderAddRegular />
        </ToolButton>
        <ToolButton label="Upload files" onClick={() => picker.current?.click()}>
          <ArrowUploadRegular />
        </ToolButton>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          onChange={(event) => {
            void upload(event.target.files);
            event.target.value = "";
          }}
        />
      </div>
      <nav className="mcnb-crumbs" aria-label="Folder">
        <Crumb label="Home" path="" onOpen={setDir} onMove={actions.moveInto} icon />
        {crumbs.map((part, index) => (
          <span key={index} className="mcnb-crumb-item">
            <ChevronRightRegular aria-hidden="true" />
            <Crumb label={part} path={crumbs.slice(0, index + 1).join("/")} onOpen={setDir} onMove={actions.moveInto} />
          </span>
        ))}
      </nav>
      <ul
        className={`mcnb-file-list${uploadTarget ? " is-drop" : ""}`}
        role="listbox"
        aria-label={dir ? `Files in ${dir}` : "Files"}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onDragOver={(event) => {
          event.preventDefault();
          setUploadTarget(true);
        }}
        onDragLeave={() => setUploadTarget(false)}
        onDrop={onDrop}
      >
        {entries.length === 0 ? (
          <li className="mcnb-files-empty">
            <EmptyState density="compact" title="No files here" description="Create one, or drop files from your computer." />
          </li>
        ) : (
          entries.map((entry) => (
            <FileRow
              key={entry.path}
              entry={entry}
              selected={entry.path === selected}
              open={openPaths.has(entry.path)}
              renaming={entry.path === renaming}
              onSelect={() => setSelected(entry.path)}
              onRenameStart={() => setRenaming(entry.path)}
              onRenameEnd={() => setRenaming(null)}
              actions={actions}
            />
          ))
        )}
      </ul>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? ""}?`}
        description={deleting?.kind === "directory" ? "The folder and everything in it will be deleted." : "This cannot be undone."}
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) guard(() => session.delete(target.path));
        }}
      />
    </section>
  );
}

function Crumb({
  label,
  path,
  onOpen,
  onMove,
  icon = false,
}: {
  label: string;
  path: string;
  onOpen: (path: string) => void;
  onMove: (source: string, folder: string) => void;
  icon?: boolean;
}) {
  return (
    <button
      type="button"
      className="mcnb-crumb"
      onClick={() => onOpen(path)}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(DRAG_TYPE)) event.preventDefault();
      }}
      onDrop={(event) => {
        const source = event.dataTransfer.getData(DRAG_TYPE);
        if (!source) return;
        event.preventDefault();
        event.stopPropagation();
        onMove(source, path);
      }}
      aria-label={icon ? "Home folder" : undefined}
    >
      {icon ? <HomeRegular aria-hidden="true" /> : label}
    </button>
  );
}
