/**
 * The Files panel: the workspace as a Fluent tree, a filter, and new
 * notebook, new folder and upload. Each entry has Rename, Download and
 * Delete in its menu. Files dropped on the panel are uploaded.
 */

import {
  Body1,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Field,
  Input,
  Link,
  makeStyles,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  mergeClasses,
  SearchBox,
  tokens,
  Tree,
  TreeItem,
  TreeItemLayout,
  type TreeOpenChangeData,
} from "@fluentui/react-components";
import {
  Add20Regular,
  ArrowUpload20Regular,
  Document16Regular,
  Folder16Regular,
  FolderAdd20Regular,
  Image16Regular,
  MoreHorizontal16Regular,
  Notebook16Regular,
} from "@fluentui/react-icons";
import { useMemo, useState, type DragEvent, type ReactElement } from "react";

import type { ContentEntry } from "@molcrafts/playground-runtime";

import { usePlayground } from "../context.tsx";
import { downloadFile, uploadFile } from "../files/transfer.ts";
import { formatSize } from "../format.ts";
import { useAllEntries, useLayout } from "../hooks.ts";
import { IconCommand } from "../workbench/controls.tsx";
import { ConfirmDialog } from "../workbench/dialogs.tsx";
import { messageOf, useNotify } from "../workbench/notify.tsx";

const useStyles = makeStyles({
  root: { display: "flex", flexDirection: "column", minHeight: "100%" },
  filter: { margin: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, width: "auto", maxWidth: "unset" },
  empty: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: tokens.spacingVerticalXS, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`, color: tokens.colorNeutralForeground3 },
  tree: { paddingBottom: tokens.spacingVerticalM },
  open: { backgroundColor: tokens.colorSubtleBackgroundSelected },
  size: { color: tokens.colorNeutralForeground3 },
  dropping: { outline: `${tokens.strokeWidthThick} dashed ${tokens.colorCompoundBrandStroke}`, outlineOffset: "-4px" },
});

function iconOf(entry: ContentEntry): ReactElement {
  if (entry.kind === "directory") return <Folder16Regular />;
  if (entry.kind === "notebook") return <Notebook16Regular />;
  if (entry.mimetype.startsWith("image/")) return <Image16Regular />;
  return <Document16Regular />;
}

function parentOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash < 0 ? "" : path.slice(0, slash);
}

function compareEntries(a: ContentEntry, b: ContentEntry): number {
  if ((a.kind === "directory") !== (b.kind === "directory")) return a.kind === "directory" ? -1 : 1;
  return a.name.localeCompare(b.name);
}

export function FilesActions() {
  const { workspace } = usePlayground();
  const notify = useNotify();
  const guard = (run: () => void) => () => {
    try {
      run();
    } catch (err) {
      notify("That did not work.", messageOf(err));
    }
  };
  return (
    <>
      <IconCommand label="New notebook" icon={<Add20Regular />} onClick={guard(() => workspace.createNotebook())} />
      <IconCommand label="New folder" icon={<FolderAdd20Regular />} onClick={guard(() => workspace.store.createUntitled("", "directory"))} />
      <IconCommand label="Upload" icon={<ArrowUpload20Regular />} onClick={() => pickFiles((files) => void uploadAll(workspace.store, files, notify))} />
    </>
  );
}

/** Open the browser's file picker; a browser service opened by a Fluent command. */
export function pickFiles(onPick: (files: File[]) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.onchange = () => onPick([...(input.files ?? [])]);
  input.click();
}

/** Upload each file, under a free name; returns the paths written. */
export async function uploadAll(store: Parameters<typeof uploadFile>[0], files: readonly File[], notify: ReturnType<typeof useNotify>, dir = ""): Promise<string[]> {
  const written: string[] = [];
  for (const file of files) {
    try {
      written.push(await uploadFile(store, dir, file));
    } catch (err) {
      notify(`${file.name} was not uploaded.`, messageOf(err));
    }
  }
  return written;
}

type Pending = { kind: "rename"; entry: ContentEntry } | { kind: "delete"; entry: ContentEntry } | null;

/** `onOpen`: a file was opened from the panel (an overlay panel then closes). */
export function FilesPanel({ onOpen }: { onOpen?: () => void }) {
  const styles = useStyles();
  const { workspace } = usePlayground();
  const notify = useNotify();
  const entries = useAllEntries();
  const layout = useLayout();
  const [query, setQuery] = useState("");
  const [userOpen, setUserOpen] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState<Pending>(null);
  const [dropping, setDropping] = useState(false);

  const activePath = layout.panes.find((pane) => pane.id === layout.focusedPaneId)?.activeId ?? null;
  const children = useMemo(() => {
    const map = new Map<string, ContentEntry[]>();
    for (const entry of entries) {
      const parent = parentOf(entry.path);
      map.set(parent, [...(map.get(parent) ?? []), entry]);
    }
    for (const list of map.values()) list.sort(compareEntries);
    return map;
  }, [entries]);

  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!needle) return null;
    const keep = new Set<string>();
    for (const entry of entries) {
      if (!entry.name.toLowerCase().includes(needle)) continue;
      keep.add(entry.path);
      for (let dir = parentOf(entry.path); dir; dir = parentOf(dir)) keep.add(dir);
    }
    return keep;
  }, [entries, needle]);

  const openItems = shown ? new Set([...userOpen, ...shown]) : userOpen;
  const onOpenChange = (_: unknown, data: TreeOpenChangeData) => setUserOpen(new Set([...data.openItems].map(String)));

  const guard = (run: () => void) => {
    try {
      run();
    } catch (err) {
      notify("That did not work.", messageOf(err));
    }
  };
  const open = (path: string) => {
    workspace.open(path);
    onOpen?.();
  };

  const renderEntry = (entry: ContentEntry): ReactElement | null => {
    if (shown && !shown.has(entry.path)) return null;
    const isDir = entry.kind === "directory";
    const actions = (
      <Menu>
        <MenuTrigger disableButtonEnhancement>
          <IconCommand label={`Actions for ${entry.name}`} icon={<MoreHorizontal16Regular />} />
        </MenuTrigger>
        <MenuPopover>
          <MenuList>
            {!isDir ? <MenuItem onClick={() => open(entry.path)}>Open</MenuItem> : null}
            <MenuItem onClick={() => setPending({ kind: "rename", entry })}>Rename…</MenuItem>
            {!isDir ? <MenuItem onClick={() => guard(() => downloadFile(workspace.store, entry.path))}>Download</MenuItem> : null}
            <MenuItem onClick={() => setPending({ kind: "delete", entry })}>Delete…</MenuItem>
          </MenuList>
        </MenuPopover>
      </Menu>
    );
    return (
      <TreeItem key={entry.path} value={entry.path} itemType={isDir ? "branch" : "leaf"} onClick={isDir ? undefined : () => open(entry.path)}>
        <TreeItemLayout
          iconBefore={iconOf(entry)}
          className={entry.path === activePath ? styles.open : undefined}
          aside={!isDir && entry.kind !== "notebook" ? <Caption1 className={styles.size}>{formatSize(entry.size)}</Caption1> : undefined}
          actions={actions}
        >
          {entry.name}
        </TreeItemLayout>
        {isDir ? <Tree>{(children.get(entry.path) ?? []).map(renderEntry)}</Tree> : null}
      </TreeItem>
    );
  };

  const onDragOver = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDropping(true);
  };
  const onDrop = (event: DragEvent) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    setDropping(false);
    void uploadAll(workspace.store, [...event.dataTransfer.files], notify);
  };

  const top = children.get("") ?? [];
  const noMatch = shown !== null && shown.size === 0;
  return (
    <div className={mergeClasses(styles.root, dropping && styles.dropping)} onDragOver={onDragOver} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
      <SearchBox
        className={styles.filter}
        size="small"
        appearance="underline"
        placeholder="Filter files"
        aria-label="Filter files"
        value={query}
        onChange={(_, data) => setQuery(data.value)}
      />
      {noMatch ? (
        <div className={styles.empty}>
          <Body1>No files match “{query.trim()}”.</Body1>
          <Link as="button" onClick={() => setQuery("")}>
            Clear filter
          </Link>
        </div>
      ) : top.length === 0 ? (
        <div className={styles.empty}>
          <Body1>No files yet. Drop files here to upload them.</Body1>
        </div>
      ) : (
        <Tree aria-label="Files" size="small" className={styles.tree} openItems={openItems} onOpenChange={onOpenChange}>
          {top.map(renderEntry)}
        </Tree>
      )}
      <RenameDialog
        entry={pending?.kind === "rename" ? pending.entry : null}
        onClose={() => setPending(null)}
        onRename={(entry, name) => workspace.rename(entry.path, parentOf(entry.path) ? `${parentOf(entry.path)}/${name}` : name)}
      />
      <ConfirmDialog
        open={pending?.kind === "delete"}
        title={pending?.kind === "delete" ? `Delete ${pending.entry.name}?` : ""}
        body={pending?.entry.kind === "directory" ? "The folder and everything in it are deleted. This cannot be undone." : "This cannot be undone."}
        confirm="Delete"
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending?.kind === "delete") guard(() => workspace.delete(pending.entry.path));
          setPending(null);
        }}
      />
    </div>
  );
}

function RenameDialog({ entry, onClose, onRename }: { entry: ContentEntry | null; onClose(): void; onRename(entry: ContentEntry, name: string): void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (entry && shownFor !== entry.path) {
    setShownFor(entry.path);
    setName(entry.name);
    setError(null);
  }
  const close = () => {
    setShownFor(null);
    onClose();
  };
  const submit = () => {
    if (!entry) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.includes("/")) {
      setError("Use a name without slashes.");
      return;
    }
    try {
      onRename(entry, trimmed);
      close();
    } catch (err) {
      setError(messageOf(err));
    }
  };
  return (
    <Dialog
      open={entry !== null}
      onOpenChange={(_, data) => (data.open ? undefined : close())}
    >
      <DialogSurface>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogBody>
            <DialogTitle>Rename</DialogTitle>
            <DialogContent>
              <Field label="Name" validationState={error ? "error" : "none"} validationMessage={error ?? undefined}>
                <Input appearance="underline" value={name} autoFocus onChange={(_, data) => setName(data.value)} />
              </Field>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={close}>
                Cancel
              </Button>
              <Button appearance="primary" type="submit">
                Rename
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
