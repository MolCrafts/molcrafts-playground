/**
 * One entry in the file browser, with its context menu and inline rename.
 */

import {
  ArrowDownloadRegular,
  DeleteRegular,
  DocumentCopyRegular,
  DocumentRegular,
  FolderRegular,
  ImageRegular,
  LinkRegular,
  NotebookRegular,
  OpenRegular,
  RenameRegular,
} from "@fluentui/react-icons";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@molcrafts/ui";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";

import type { ContentEntry } from "@molcrafts/playground-runtime";

export const DRAG_TYPE = "application/x-molcrafts-playground-path";

export interface FileRowActions {
  open(entry: ContentEntry): void;
  rename(entry: ContentEntry, name: string): void;
  remove(entry: ContentEntry): void;
  duplicate(entry: ContentEntry): void;
  download(entry: ContentEntry): void;
  copyPath(entry: ContentEntry): void;
  moveInto(source: string, folder: string): void;
}

function EntryIcon({ entry }: { entry: ContentEntry }) {
  if (entry.kind === "directory") return <FolderRegular />;
  if (entry.kind === "notebook") return <NotebookRegular />;
  if (entry.mimetype.startsWith("image/")) return <ImageRegular />;
  return <DocumentRegular />;
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

function modifiedLabel(ms: number, now = Date.now()): string {
  const seconds = Math.round((ms - now) / 1000);
  if (Math.abs(seconds) < 60) return relative.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

export interface FileRowProps {
  entry: ContentEntry;
  selected: boolean;
  open: boolean;
  renaming: boolean;
  onSelect: () => void;
  onRenameStart: () => void;
  onRenameEnd: () => void;
  actions: FileRowActions;
}

export function FileRow({ entry, selected, open, renaming, onSelect, onRenameStart, onRenameEnd, actions }: FileRowProps) {
  const [name, setName] = useState(entry.name);
  const [dropTarget, setDropTarget] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!renaming) return;
    setName(entry.name);
    const field = input.current;
    if (!field) return;
    field.focus();
    const dot = entry.kind === "directory" ? -1 : entry.name.lastIndexOf(".");
    field.setSelectionRange(0, dot > 0 ? dot : entry.name.length);
  }, [renaming, entry.name, entry.kind]);

  const commit = () => {
    const next = name.trim();
    onRenameEnd();
    if (next && next !== entry.name) actions.rename(entry, next);
  };

  const onRenameKey = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") commit();
    if (event.key === "Escape") onRenameEnd();
  };

  const folderDrop =
    entry.kind === "directory"
      ? {
          onDragOver: (event: DragEvent) => {
            if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
            event.preventDefault();
            setDropTarget(true);
          },
          onDragLeave: () => setDropTarget(false),
          onDrop: (event: DragEvent) => {
            setDropTarget(false);
            const source = event.dataTransfer.getData(DRAG_TYPE);
            if (!source) return;
            event.preventDefault();
            event.stopPropagation();
            actions.moveInto(source, entry.path);
          },
        }
      : {};

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <li
          className={["mcnb-file", selected ? "is-selected" : "", open ? "is-open" : "", dropTarget ? "is-drop" : ""].filter(Boolean).join(" ")}
          role="option"
          aria-selected={selected}
          draggable={!renaming}
          onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, entry.path)}
          onClick={onSelect}
          onDoubleClick={() => actions.open(entry)}
          onContextMenu={onSelect}
          {...folderDrop}
        >
          <span className="mcnb-file-icon" aria-hidden="true">
            <EntryIcon entry={entry} />
          </span>
          {renaming ? (
            <input
              ref={input}
              className="mcnb-file-rename"
              value={name}
              aria-label={`New name for ${entry.name}`}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={onRenameKey}
              onBlur={commit}
            />
          ) : (
            <span className="mcnb-file-name">{entry.name}</span>
          )}
          <span className="mcnb-file-time" title={new Date(entry.modified).toLocaleString()}>
            {modifiedLabel(entry.modified)}
          </span>
        </li>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={() => actions.open(entry)}>
          <OpenRegular /> Open
        </ContextMenuItem>
        <ContextMenuItem onSelect={onRenameStart}>
          <RenameRegular /> Rename
        </ContextMenuItem>
        {entry.kind !== "directory" ? (
          <>
            <ContextMenuItem onSelect={() => actions.duplicate(entry)}>
              <DocumentCopyRegular /> Duplicate
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => actions.download(entry)}>
              <ArrowDownloadRegular /> Download
            </ContextMenuItem>
          </>
        ) : null}
        <ContextMenuItem onSelect={() => actions.copyPath(entry)}>
          <LinkRegular /> Copy path
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem className="mcnb-menu-danger" onSelect={() => actions.remove(entry)}>
          <DeleteRegular /> Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
