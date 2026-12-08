/**
 * Terminal-colored text. The sixteen named colors are Fluent palette
 * tokens, so they follow the theme; 256-color and truecolor values are the
 * program's own and stay inline. URLs become links.
 */

import { makeStyles, mergeClasses, tokens } from "@fluentui/react-components";
import type { CSSProperties, ReactNode } from "react";

import { parseAnsi, type AnsiSegment } from "./ansi.ts";
import { useTextStyles } from "./styles.ts";

const FOREGROUND: Readonly<Record<string, string>> = {
  black: tokens.colorNeutralForeground1,
  red: tokens.colorPaletteRedForeground1,
  green: tokens.colorPaletteGreenForeground1,
  yellow: tokens.colorPaletteMarigoldForeground1,
  blue: tokens.colorPaletteBlueForeground2,
  magenta: tokens.colorPaletteBerryForeground1,
  cyan: tokens.colorPaletteTealForeground2,
  white: tokens.colorNeutralForeground3,
  "bright-black": tokens.colorNeutralForeground3,
  "bright-red": tokens.colorPaletteRedForeground2,
  "bright-green": tokens.colorPaletteGreenForeground2,
  "bright-yellow": tokens.colorPaletteMarigoldForeground2,
  "bright-blue": tokens.colorPaletteRoyalBlueForeground2,
  "bright-magenta": tokens.colorPaletteMagentaForeground2,
  "bright-cyan": tokens.colorPaletteLightTealForeground2,
  "bright-white": tokens.colorNeutralForeground2,
  "inverse-fg": tokens.colorNeutralForegroundInverted,
};

const BACKGROUND: Readonly<Record<string, string>> = {
  black: tokens.colorNeutralBackgroundInverted,
  red: tokens.colorPaletteRedBackground2,
  green: tokens.colorPaletteGreenBackground2,
  yellow: tokens.colorPaletteMarigoldBackground2,
  blue: tokens.colorPaletteBlueBackground2,
  magenta: tokens.colorPaletteBerryBackground2,
  cyan: tokens.colorPaletteTealBackground2,
  white: tokens.colorNeutralBackground3,
  "bright-black": tokens.colorNeutralBackground5,
  "bright-red": tokens.colorPaletteRedBackground3,
  "bright-green": tokens.colorPaletteGreenBackground3,
  "bright-yellow": tokens.colorPaletteMarigoldBackground3,
  "bright-blue": tokens.colorPaletteRoyalBlueBackground2,
  "bright-magenta": tokens.colorPaletteMagentaBackground2,
  "bright-cyan": tokens.colorPaletteLightTealBackground2,
  "bright-white": tokens.colorNeutralBackground1,
  "inverse-bg": tokens.colorNeutralBackgroundInverted,
};

const useStyles = makeStyles({
  bold: { fontWeight: tokens.fontWeightBold },
  dim: { opacity: 0.7 },
  italic: { fontStyle: "italic" },
  underline: { textDecorationLine: "underline" },
});

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"')\]]+/g;

function linkify(text: string, key: string, linkClass: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    parts.push(
      <a key={`${key}-${match.index}`} className={linkClass} href={match[0]} target="_blank" rel="noopener noreferrer">
        {match[0]}
      </a>,
    );
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function colorOf(value: string | undefined, named: Readonly<Record<string, string>>): string | undefined {
  if (!value) return undefined;
  return value.startsWith("rgb") ? value : named[value];
}

export function AnsiText({ text, className }: { text: string; className?: string }) {
  const styles = useStyles();
  const textStyles = useTextStyles();
  const segments = parseAnsi(text);
  const render = (segment: AnsiSegment, index: number) => {
    const { style } = segment;
    const [fg, bg] = style.inverse ? [style.bg ?? "inverse-fg", style.fg ?? "inverse-bg"] : [style.fg, style.bg];
    const inline: CSSProperties = {};
    const color = colorOf(fg, FOREGROUND);
    const background = colorOf(bg, BACKGROUND);
    if (color) inline.color = color;
    if (background) inline.backgroundColor = background;
    const classes = mergeClasses(
      style.bold && styles.bold,
      style.dim && styles.dim,
      style.italic && styles.italic,
      style.underline && styles.underline,
    );
    const content = linkify(segment.text, String(index), textStyles.link);
    if (!classes && !color && !background) return content;
    return (
      <span key={index} className={classes || undefined} style={inline}>
        {content}
      </span>
    );
  };
  return <pre className={mergeClasses(textStyles.text, className)}>{segments.map(render)}</pre>;
}
