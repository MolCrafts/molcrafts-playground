/**
 * Named commands for menus and the command palette.
 *
 * The workbench registers page commands; the active notebook registers its
 * own while it is active and removes them when it is not. Menus and the
 * palette read the registry, so a command only shows where it can run.
 */

import { createContext, useContext, useSyncExternalStore } from "react";

export type CommandCategory = "File" | "Cell" | "Kernel" | "View" | "Workspace" | "Help";

export interface Command {
  readonly id: string;
  readonly label: string;
  readonly category: CommandCategory;
  /** Platform-neutral, as `shortcutKeys` in shortcuts.ts reads it: `Mod+Shift+C`, `D D`. */
  readonly shortcut?: string;
  readonly run: () => void;
}

export class CommandRegistry {
  private commands = new Map<string, Command>();
  private snapshot: readonly Command[] = [];
  private readonly listeners = new Set<() => void>();

  /** Add commands; the returned function removes exactly these. */
  register(commands: readonly Command[]): () => void {
    const next = new Map(this.commands);
    for (const command of commands) next.set(command.id, command);
    this.commit(next);
    return () => {
      const after = new Map(this.commands);
      for (const command of commands) if (after.get(command.id) === command) after.delete(command.id);
      this.commit(after);
    };
  }

  list(): readonly Command[] {
    return this.snapshot;
  }

  get(id: string): Command | undefined {
    return this.commands.get(id);
  }

  execute(id: string): boolean {
    const command = this.commands.get(id);
    if (!command) return false;
    command.run();
    return true;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private commit(next: Map<string, Command>): void {
    this.commands = next;
    this.snapshot = [...next.values()];
    for (const listener of this.listeners) listener();
  }
}

export const CommandsContext = createContext<CommandRegistry | null>(null);

/** The registry, or null when the notebook is rendered without a workbench. */
export function useCommandRegistry(): CommandRegistry | null {
  return useContext(CommandsContext);
}

const NO_COMMANDS: readonly Command[] = [];

export function useCommands(): readonly Command[] {
  const registry = useCommandRegistry();
  return useSyncExternalStore(
    (listener) => registry?.subscribe(listener) ?? (() => {}),
    () => registry?.list() ?? NO_COMMANDS,
    () => registry?.list() ?? NO_COMMANDS,
  );
}
