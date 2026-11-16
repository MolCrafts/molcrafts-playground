/**
 * The key bindings, grouped by mode. Opened with H in command mode.
 */

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Kbd } from "@molcrafts/ui";

interface Shortcut {
  readonly keys: readonly string[];
  readonly label: string;
}

const BOTH: readonly Shortcut[] = [
  { keys: ["Shift", "Enter"], label: "Run, then select the cell below" },
  { keys: ["Ctrl", "Enter"], label: "Run in place" },
  { keys: ["Alt", "Enter"], label: "Run, then insert a cell below" },
  { keys: ["Ctrl", "S"], label: "Save now" },
  { keys: ["Ctrl", "Shift", "C"], label: "Command palette" },
];

const COMMAND: readonly Shortcut[] = [
  { keys: ["Enter"], label: "Edit the selected cell" },
  { keys: ["A"], label: "Insert a cell above" },
  { keys: ["B"], label: "Insert a cell below" },
  { keys: ["D", "D"], label: "Delete the selected cells" },
  { keys: ["Z"], label: "Undo the last delete" },
  { keys: ["X"], label: "Cut" },
  { keys: ["C"], label: "Copy" },
  { keys: ["V"], label: "Paste below" },
  { keys: ["Shift", "V"], label: "Paste above" },
  { keys: ["Y"], label: "Change to code" },
  { keys: ["M"], label: "Change to Markdown" },
  { keys: ["R"], label: "Change to raw" },
  { keys: ["1–6"], label: "Markdown heading level" },
  { keys: ["↑ / K"], label: "Select the cell above" },
  { keys: ["↓ / J"], label: "Select the cell below" },
  { keys: ["Shift", "↑ / ↓"], label: "Extend the selection" },
  { keys: ["Ctrl", "A"], label: "Select all cells" },
  { keys: ["Shift", "M"], label: "Merge the selected cells" },
  { keys: ["O"], label: "Hide or show outputs" },
  { keys: ["L"], label: "Line numbers" },
  { keys: ["I", "I"], label: "Interrupt the kernel" },
  { keys: ["0", "0"], label: "Restart the kernel" },
  { keys: ["H"], label: "This list" },
];

const EDIT: readonly Shortcut[] = [
  { keys: ["Esc"], label: "Leave the editor" },
  { keys: ["Tab"], label: "Complete, or indent" },
  { keys: ["Shift", "Tab"], label: "Show help for the name at the cursor" },
  { keys: ["Ctrl", "Shift", "-"], label: "Split the cell at the cursor" },
  { keys: ["Ctrl", "F"], label: "Find in the cell" },
];

function Group({ title, items }: { title: string; items: readonly Shortcut[] }) {
  return (
    <section className="mcnb-shortcuts-group">
      <h3>{title}</h3>
      <dl>
        {items.map((item) => (
          <div key={item.label} className="mcnb-shortcut">
            <dt>
              {item.keys.map((key, index) => (
                <Kbd key={index}>{key}</Kbd>
              ))}
            </dt>
            <dd>{item.label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mcnb-shortcuts">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>On macOS, Cmd works wherever Ctrl is shown.</DialogDescription>
        </DialogHeader>
        <div className="mcnb-shortcuts-columns">
          <div>
            <Group title="Both modes" items={BOTH} />
            <Group title="Edit mode" items={EDIT} />
          </div>
          <Group title="Command mode" items={COMMAND} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
