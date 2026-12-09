/**
 * ANSI escape codes to styled text segments.
 *
 * IPython tracebacks and many libraries color their output with SGR codes.
 * The 16 base colors become named slots the stylesheet themes for light
 * and dark; 256-color and truecolor values become `rgb()`. Every other
 * escape sequence (cursor moves, titles) is removed.
 */

export const ANSI_COLORS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"] as const;

export interface AnsiStyle {
  readonly fg?: string;
  readonly bg?: string;
  readonly bold?: boolean;
  readonly dim?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly inverse?: boolean;
}

export interface AnsiSegment {
  readonly text: string;
  readonly style: AnsiStyle;
}

// SGR is CSI … m. Other CSI sequences, OSC (ESC ] … BEL/ST) and two-byte escapes are stripped.
const ESCAPES = /\u001b\[([0-9;]*)m|\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[@-Z\\-_]/g;

function baseColor(index: number): string {
  return index < 8 ? ANSI_COLORS[index]! : `bright-${ANSI_COLORS[index - 8]}`;
}

/** xterm 256-color index → a named slot (0–15) or `rgb()`. */
function color256(index: number): string {
  if (index < 16) return baseColor(index);
  if (index < 232) {
    const steps = [0, 95, 135, 175, 215, 255];
    const n = index - 16;
    return `rgb(${steps[Math.floor(n / 36)]},${steps[Math.floor(n / 6) % 6]},${steps[n % 6]})`;
  }
  const gray = 8 + (index - 232) * 10;
  return `rgb(${gray},${gray},${gray})`;
}

function without(style: AnsiStyle, ...keys: (keyof AnsiStyle)[]): AnsiStyle {
  const next: Record<string, unknown> = { ...style };
  for (const key of keys) delete next[key];
  return next as AnsiStyle;
}

/** Apply one SGR parameter list. Returns the new style. */
function applySgr(style: AnsiStyle, params: number[]): AnsiStyle {
  let next = style;
  for (let i = 0; i < params.length; i += 1) {
    const code = params[i]!;
    if (code === 0) next = {};
    else if (code === 1) next = { ...next, bold: true };
    else if (code === 2) next = { ...next, dim: true };
    else if (code === 3) next = { ...next, italic: true };
    else if (code === 4) next = { ...next, underline: true };
    else if (code === 7) next = { ...next, inverse: true };
    else if (code === 22) next = without(next, "bold", "dim");
    else if (code === 23) next = without(next, "italic");
    else if (code === 24) next = without(next, "underline");
    else if (code === 27) next = without(next, "inverse");
    else if (code >= 30 && code <= 37) next = { ...next, fg: baseColor(code - 30) };
    else if (code >= 90 && code <= 97) next = { ...next, fg: baseColor(code - 90 + 8) };
    else if (code >= 40 && code <= 47) next = { ...next, bg: baseColor(code - 40) };
    else if (code >= 100 && code <= 107) next = { ...next, bg: baseColor(code - 100 + 8) };
    else if (code === 39) next = without(next, "fg");
    else if (code === 49) next = without(next, "bg");
    else if (code === 38 || code === 48) {
      const key = code === 38 ? "fg" : "bg";
      if (params[i + 1] === 5 && params[i + 2] !== undefined) {
        next = { ...next, [key]: color256(params[i + 2]!) };
        i += 2;
      } else if (params[i + 1] === 2 && params[i + 4] !== undefined) {
        next = { ...next, [key]: `rgb(${params[i + 2]},${params[i + 3]},${params[i + 4]})` };
        i += 4;
      }
    }
  }
  return next;
}

export function parseAnsi(input: string): AnsiSegment[] {
  const segments: AnsiSegment[] = [];
  let style: AnsiStyle = {};
  let text = "";
  let cursor = 0;
  const push = () => {
    if (!text) return;
    const last = segments.at(-1);
    if (last && sameStyle(last.style, style)) segments[segments.length - 1] = { text: last.text + text, style };
    else segments.push({ text, style });
    text = "";
  };
  for (const match of input.matchAll(ESCAPES)) {
    text += input.slice(cursor, match.index);
    cursor = match.index + match[0].length;
    if (match[1] === undefined) continue;
    push();
    const params = match[1] === "" ? [0] : match[1].split(";").map((part) => Number(part || 0));
    style = applySgr(style, params);
  }
  text += input.slice(cursor);
  push();
  return segments;
}

function sameStyle(a: AnsiStyle, b: AnsiStyle): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof AnsiStyle>;
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
}
