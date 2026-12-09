/**
 * Jupyter key bindings, as a pure function of the key, the mode and a
 * pending chord. The view turns the returned command into an action.
 */

import type { NotebookMode } from "./selection.ts";

export type NotebookCommand =
  | "run-advance"
  | "run"
  | "run-insert-below"
  | "edit"
  | "command-mode"
  | "insert-above"
  | "insert-below"
  | "delete"
  | "cut"
  | "copy"
  | "paste-below"
  | "paste-above"
  | "undo-delete"
  | "to-code"
  | "to-markdown"
  | "to-raw"
  | `heading-${1 | 2 | 3 | 4 | 5 | 6}`
  | "select-up"
  | "select-down"
  | "extend-up"
  | "extend-down"
  | "select-all"
  | "merge"
  | "split"
  | "toggle-output"
  | "toggle-line-numbers"
  | "interrupt"
  | "restart"
  | "save"
  | "help"
  | "palette";

export interface KeyInput {
  readonly key: string;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
}

export interface PendingChord {
  readonly key: string;
  readonly at: number;
}

export interface KeyResult {
  readonly command?: NotebookCommand;
  readonly pending: PendingChord | null;
}

export const CHORD_TIMEOUT_MS = 1000;

const CHORDS: Readonly<Record<string, NotebookCommand>> = { d: "delete", i: "interrupt", "0": "restart" };

const PLAIN: Readonly<Record<string, NotebookCommand>> = {
  Enter: "edit",
  a: "insert-above",
  b: "insert-below",
  x: "cut",
  c: "copy",
  v: "paste-below",
  z: "undo-delete",
  y: "to-code",
  m: "to-markdown",
  r: "to-raw",
  ArrowUp: "select-up",
  k: "select-up",
  ArrowDown: "select-down",
  j: "select-down",
  o: "toggle-output",
  l: "toggle-line-numbers",
  h: "help",
};

const SHIFTED: Readonly<Record<string, NotebookCommand>> = {
  v: "paste-above",
  m: "merge",
  ArrowUp: "extend-up",
  k: "extend-up",
  ArrowDown: "extend-down",
  j: "extend-down",
};

function sharedCommand(input: KeyInput): NotebookCommand | undefined {
  const mod = input.ctrl || input.meta;
  if (input.key === "Enter") {
    if (input.shift && !mod && !input.alt) return "run-advance";
    if (mod && !input.shift) return "run";
    if (input.alt) return "run-insert-below";
  }
  const lower = input.key.toLowerCase();
  if (mod && !input.shift && lower === "s") return "save";
  if (mod && input.shift && lower === "c") return "palette";
  return undefined;
}

export function resolveKey(input: KeyInput, mode: NotebookMode, pending: PendingChord | null, now: number): KeyResult {
  const shared = sharedCommand(input);
  if (shared) return { command: shared, pending: null };

  if (mode === "edit") {
    if (input.key === "Escape") return { command: "command-mode", pending: null };
    if ((input.ctrl || input.meta) && input.shift && (input.key === "-" || input.key === "_")) {
      return { command: "split", pending: null };
    }
    return { pending: null };
  }

  if (input.alt) return { pending: null };
  const mod = input.ctrl || input.meta;
  const lower = input.key.length === 1 ? input.key.toLowerCase() : input.key;
  if (mod) return { command: !input.shift && lower === "a" ? "select-all" : undefined, pending: null };

  if (!input.shift && CHORDS[lower]) {
    if (pending && pending.key === lower && now - pending.at <= CHORD_TIMEOUT_MS) {
      return { command: CHORDS[lower], pending: null };
    }
    return { pending: { key: lower, at: now } };
  }
  if (!input.shift && /^[1-6]$/.test(lower)) return { command: `heading-${Number(lower) as 1}`, pending: null };
  const command = input.shift ? SHIFTED[lower] : PLAIN[lower];
  return { command, pending: null };
}
