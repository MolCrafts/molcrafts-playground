/**
 * File / Edit / Run / Kernel / View / Help, filled from the command
 * registry. A menu with nothing to run is not shown.
 */

import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut, DropdownMenuTrigger } from "@molcrafts/ui";

import { useCommands, type CommandCategory } from "../commands.ts";

const ORDER: readonly CommandCategory[] = ["File", "Edit", "Run", "Kernel", "View", "Help"];

export function MenuBar() {
  const commands = useCommands();
  return (
    <nav className="mcnb-menubar" aria-label="Main menu">
      {ORDER.map((category) => {
        const items = commands.filter((command) => command.category === category);
        if (items.length === 0) return null;
        return (
          <DropdownMenu key={category}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="mcnb-menubar-trigger">
                {category}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="mcnb-menu">
              {items.map((command) => (
                <DropdownMenuItem key={command.id} onSelect={() => command.run()}>
                  {command.label}
                  {command.shortcut ? <DropdownMenuShortcut>{command.shortcut}</DropdownMenuShortcut> : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </nav>
  );
}
