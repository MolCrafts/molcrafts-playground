/**
 * The playground's settings: appearance, editor and the packages the
 * kernel installs at start. One store per page; the Settings dialog and the
 * application bar edit it, and the page saves it in `localStorage`.
 */

export type ThemePreference = "system" | "light" | "dark";

export interface Settings {
  readonly theme: ThemePreference;
  /** Code and output text, in CSS pixels. */
  readonly codeFontSize: number;
  readonly lineNumbers: boolean;
  readonly wrapLines: boolean;
  /** pip requirements the kernel installs at start, in order. */
  readonly requirements: readonly string[];
  /** Restart the kernel when the requirements change. */
  readonly restartOnPackageChange: boolean;
}

export const CODE_FONT_SIZES = { min: 10, max: 24 } as const;

/** Where settings are kept: `localStorage`, or a map in tests. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const THEMES: readonly ThemePreference[] = ["system", "light", "dark"];

/** One requirement per line; blank lines and `#` comments are dropped. */
export function parseRequirements(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/#.*$/, "").trim())
    .filter((line) => line.length > 0);
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** `saved`, field by field, where it is valid; `defaults` elsewhere. */
export function readSettings(saved: unknown, defaults: Settings): Settings {
  if (typeof saved !== "object" || saved === null) return defaults;
  const value = saved as Record<string, unknown>;
  const size = value.codeFontSize;
  const requirements = value.requirements;
  return {
    theme: THEMES.includes(value.theme as ThemePreference) ? (value.theme as ThemePreference) : defaults.theme,
    codeFontSize:
      typeof size === "number" && Number.isInteger(size) && size >= CODE_FONT_SIZES.min && size <= CODE_FONT_SIZES.max
        ? size
        : defaults.codeFontSize,
    lineNumbers: typeof value.lineNumbers === "boolean" ? value.lineNumbers : defaults.lineNumbers,
    wrapLines: typeof value.wrapLines === "boolean" ? value.wrapLines : defaults.wrapLines,
    requirements:
      Array.isArray(requirements) && requirements.every((item) => typeof item === "string" && item.trim() === item && item !== "")
        ? requirements
        : defaults.requirements,
    restartOnPackageChange:
      typeof value.restartOnPackageChange === "boolean" ? value.restartOnPackageChange : defaults.restartOnPackageChange,
  };
}

export class SettingsStore {
  private value: Settings;
  private readonly listeners = new Set<() => void>();
  private readonly storage: SettingsStorage | null;
  private readonly key: string;
  readonly defaults: Settings;

  /**
   * `storage` is read once here and written on every change. A value it
   * holds that is not valid falls back to `defaults`, field by field.
   */
  constructor(defaults: Settings, storage: SettingsStorage | null = null, key = "molcrafts.playground.settings") {
    this.defaults = defaults;
    this.storage = storage;
    this.key = key;
    const text = storage?.getItem(key) ?? null;
    this.value = text === null ? defaults : readSettings(parseJson(text), defaults);
  }

  get(): Settings {
    return this.value;
  }

  update(patch: Partial<Settings>): void {
    const next = readSettings({ ...this.value, ...patch }, this.value);
    const changed = (Object.keys(next) as (keyof Settings)[]).some((name) =>
      name === "requirements" ? !sameList(next.requirements, this.value.requirements) : next[name] !== this.value[name],
    );
    if (!changed) return;
    this.value = next;
    for (const listener of this.listeners) listener();
    // Browser storage is outside the page: full or blocked, it keeps the
    // change for this visit only.
    try {
      this.storage?.setItem(this.key, JSON.stringify(next));
    } catch {
      // Nothing to undo: the page already uses the new value.
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // A hand-edited or truncated entry: the defaults apply.
    return null;
  }
}
