/**
 * Every registered command, searchable. Ctrl+Shift+C opens it.
 */

import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@molcrafts/ui";

import { useCommands, type CommandCategory } from "../commands.ts";

const ORDER: readonly CommandCategory[] = ["Run", "Edit", "Kernel", "File", "View", "Help"];

export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const commands = useCommands();
  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Commands" description="Run any notebook or workbench command">
      <CommandInput placeholder="Search commands" />
      <CommandList>
        <CommandEmpty>No command matches.</CommandEmpty>
        {ORDER.map((category) => {
          const items = commands.filter((command) => command.category === category);
          if (items.length === 0) return null;
          return (
            <CommandGroup key={category} heading={category}>
              {items.map((command) => (
                <CommandItem
                  key={command.id}
                  value={`${category} ${command.label}`}
                  onSelect={() => {
                    onOpenChange(false);
                    command.run();
                  }}
                >
                  {command.label}
                  {command.shortcut ? <CommandShortcut>{command.shortcut}</CommandShortcut> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
      </CommandList>
    </CommandDialog>
  );
}
