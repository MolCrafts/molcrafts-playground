/**
 * The workbench's confirmations and the shortcut list, as Fluent dialogs.
 */

import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  makeStyles,
  Subtitle2,
  Table,
  TableBody,
  TableCell,
  TableRow,
  tokens,
} from "@fluentui/react-components";

import { Keycaps } from "./controls.tsx";

export interface ConfirmProps {
  open: boolean;
  title: string;
  body: string;
  confirm: string;
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog({ open, title, body, confirm, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onCancel())} modalType="alert">
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            <Body1>{body}</Body1>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={onConfirm}>
              {confirm}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

interface Shortcut {
  readonly keys: string;
  readonly label: string;
}

const GROUPS: readonly { title: string; items: readonly Shortcut[] }[] = [
  {
    title: "Both modes",
    items: [
      { keys: "Shift+Enter", label: "Run, then select the cell below" },
      { keys: "Mod+Enter", label: "Run in place" },
      { keys: "Alt+Enter", label: "Run, then insert a cell below" },
      { keys: "Mod+S", label: "Save now" },
      { keys: "Mod+Shift+C", label: "Search commands" },
    ],
  },
  {
    title: "Command mode",
    items: [
      { keys: "Enter", label: "Edit the selected cell" },
      { keys: "A", label: "Insert a cell above" },
      { keys: "B", label: "Insert a cell below" },
      { keys: "D D", label: "Delete the selected cells" },
      { keys: "Z", label: "Undo the last delete" },
      { keys: "X", label: "Cut" },
      { keys: "C", label: "Copy" },
      { keys: "V", label: "Paste below" },
      { keys: "Shift+V", label: "Paste above" },
      { keys: "Y", label: "Change to code" },
      { keys: "M", label: "Change to Markdown" },
      { keys: "R", label: "Change to raw" },
      { keys: "1 … 6", label: "Markdown heading level" },
      { keys: "↑ K", label: "Select the cell above" },
      { keys: "↓ J", label: "Select the cell below" },
      { keys: "Shift+↑", label: "Extend the selection up" },
      { keys: "Shift+↓", label: "Extend the selection down" },
      { keys: "Mod+A", label: "Select all cells" },
      { keys: "Shift+M", label: "Merge the selected cells" },
      { keys: "O", label: "Hide or show outputs" },
      { keys: "L", label: "Line numbers" },
      { keys: "I I", label: "Interrupt the kernel" },
      { keys: "0 0", label: "Restart the kernel" },
      { keys: "H", label: "This list" },
    ],
  },
  {
    title: "Edit mode",
    items: [
      { keys: "Escape", label: "Leave the editor" },
      { keys: "Tab", label: "Complete, or indent" },
      { keys: "Shift+Tab", label: "Help for the name at the cursor" },
      { keys: "Mod+Shift+-", label: "Split the cell at the cursor" },
      { keys: "Mod+F", label: "Find in the cell" },
    ],
  },
];

const useStyles = makeStyles({
  surface: { width: "min(640px, calc(100vw - 32px))", maxWidth: "unset" },
  content: { maxHeight: "60dvh", overflowY: "auto", display: "flex", flexDirection: "column", gap: tokens.spacingVerticalM },
  keys: { width: "40%" },
});

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose(): void }) {
  const styles = useStyles();
  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onClose())}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogContent className={styles.content}>
            {GROUPS.map((group) => (
              <section key={group.title}>
                <Subtitle2 as="h3">{group.title}</Subtitle2>
                <Table size="small" aria-label={group.title}>
                  <TableBody>
                    {group.items.map((item) => (
                      <TableRow key={item.label}>
                        <TableCell className={styles.keys}>
                          <Keycaps shortcut={item.keys} />
                        </TableCell>
                        <TableCell>{item.label}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            ))}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
