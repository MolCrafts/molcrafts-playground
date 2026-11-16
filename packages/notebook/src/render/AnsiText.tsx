/**
 * Terminal-colored text. Named colors are classes the stylesheet themes;
 * 256-color and truecolor values are inline. URLs become links.
 */

import type { CSSProperties, ReactNode } from "react";

import { parseAnsi, type AnsiSegment } from "./ansi.ts";

const URL_PATTERN = /\bhttps?:\/\/[^\s<>"')\]]+/g;

function linkify(text: string, key: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(URL_PATTERN)) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    parts.push(
      <a key={`${key}-${match.index}`} href={match[0]} target="_blank" rel="noopener noreferrer">
        {match[0]}
      </a>,
    );
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function segmentProps(segment: AnsiSegment): { className?: string; style?: CSSProperties } {
  const { style } = segment;
  const [fg, bg] = style.inverse ? [style.bg ?? "inverse-fg", style.fg ?? "inverse-bg"] : [style.fg, style.bg];
  const classes: string[] = [];
  const inline: CSSProperties = {};
  if (fg) {
    if (fg.startsWith("rgb")) inline.color = fg;
    else classes.push(`mcnb-ansi-fg-${fg}`);
  }
  if (bg) {
    if (bg.startsWith("rgb")) inline.backgroundColor = bg;
    else classes.push(`mcnb-ansi-bg-${bg}`);
  }
  if (style.bold) classes.push("mcnb-ansi-bold");
  if (style.dim) classes.push("mcnb-ansi-dim");
  if (style.italic) classes.push("mcnb-ansi-italic");
  if (style.underline) classes.push("mcnb-ansi-underline");
  return {
    className: classes.length > 0 ? classes.join(" ") : undefined,
    style: Object.keys(inline).length > 0 ? inline : undefined,
  };
}

export function AnsiText({ text, className }: { text: string; className?: string }) {
  const segments = parseAnsi(text);
  return (
    <pre className={className ? `mcnb-text ${className}` : "mcnb-text"}>
      {segments.map((segment, index) => {
        const props = segmentProps(segment);
        const content = linkify(segment.text, String(index));
        return props.className || props.style ? (
          <span key={index} {...props}>
            {content}
          </span>
        ) : (
          content
        );
      })}
    </pre>
  );
}
