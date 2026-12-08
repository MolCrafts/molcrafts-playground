/**
 * Shortcuts are written once, platform-neutral, and shown with the user's
 * key names: `Mod+Shift+C` is ⌘⇧C on a Mac and Ctrl+Shift+C elsewhere.
 * `+` joins keys pressed together; a space separates keys pressed in turn
 * (`D D`).
 */

const MAC: Readonly<Record<string, string>> = { Mod: "⌘", Ctrl: "⌃", Shift: "⇧", Alt: "⌥", Enter: "↩", Escape: "Esc" };
const OTHER: Readonly<Record<string, string>> = { Mod: "Ctrl", Escape: "Esc" };

/** Whether the page runs on macOS or iOS (⌘ instead of Ctrl). */
export function isApplePlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** The keycaps of a shortcut, in order, with this platform's names. */
export function shortcutKeys(shortcut: string, apple: boolean): string[] {
  const names = apple ? MAC : OTHER;
  return shortcut
    .split(" ")
    .filter(Boolean)
    .flatMap((step) => step.split("+").map((key) => names[key] ?? key));
}

/** One line of text, for tooltips and accessible names. */
export function shortcutText(shortcut: string, apple: boolean): string {
  const names = apple ? MAC : OTHER;
  return shortcut
    .split(" ")
    .filter(Boolean)
    .map((step) =>
      step
        .split("+")
        .map((key) => names[key] ?? key)
        .join(apple ? "" : "+"),
    )
    .join(", ");
}
