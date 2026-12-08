/**
 * What the command palette lists for a query: recently run commands first,
 * then every other match, by category and label. A query matches when each
 * of its words is in "Category: label", ignoring case.
 */

import type { Command } from "../commands.ts";

export interface PaletteList {
  readonly recent: readonly Command[];
  readonly rest: readonly Command[];
}

export const RECENT_LIMIT = 3;

function matches(command: Command, words: readonly string[]): boolean {
  const text = `${command.category}: ${command.label}`.toLowerCase();
  return words.every((word) => text.includes(word));
}

export function paletteList(commands: readonly Command[], query: string, recentIds: readonly string[]): PaletteList {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = commands.filter((command) => matches(command, words));
  const byId = new Map(found.map((command) => [command.id, command]));
  const recent = recentIds
    .map((id) => byId.get(id))
    .filter((command): command is Command => command !== undefined)
    .slice(0, RECENT_LIMIT);
  const shown = new Set(recent.map((command) => command.id));
  const rest = found
    .filter((command) => !shown.has(command.id))
    .sort((a, b) => a.category.localeCompare(b.category) || a.label.localeCompare(b.label));
  return { recent, rest };
}

/** `id` moved to the front of the recent list. */
export function remember(recentIds: readonly string[], id: string): string[] {
  return [id, ...recentIds.filter((other) => other !== id)].slice(0, RECENT_LIMIT * 3);
}
