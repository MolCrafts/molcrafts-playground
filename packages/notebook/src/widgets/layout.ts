/**
 * `widgets.Layout` → inline CSS for the element a widget renders into.
 * Only Layout's own traits are read; values that are not strings are
 * Python's "unset" and are skipped.
 */

import type { CSSProperties } from "react";

import type { WidgetState } from "@molcrafts/playground-runtime";

const LAYOUT_PROPERTIES: Readonly<Record<string, string>> = {
  align_content: "alignContent",
  align_items: "alignItems",
  align_self: "alignSelf",
  border: "border",
  border_top: "borderTop",
  border_right: "borderRight",
  border_bottom: "borderBottom",
  border_left: "borderLeft",
  bottom: "bottom",
  display: "display",
  flex: "flex",
  flex_flow: "flexFlow",
  grid_area: "gridArea",
  grid_auto_columns: "gridAutoColumns",
  grid_auto_flow: "gridAutoFlow",
  grid_auto_rows: "gridAutoRows",
  grid_column: "gridColumn",
  grid_gap: "gap",
  grid_row: "gridRow",
  grid_template_areas: "gridTemplateAreas",
  grid_template_columns: "gridTemplateColumns",
  grid_template_rows: "gridTemplateRows",
  height: "height",
  justify_content: "justifyContent",
  justify_items: "justifyItems",
  left: "left",
  margin: "margin",
  max_height: "maxHeight",
  max_width: "maxWidth",
  min_height: "minHeight",
  min_width: "minWidth",
  object_fit: "objectFit",
  object_position: "objectPosition",
  order: "order",
  overflow: "overflow",
  padding: "padding",
  right: "right",
  top: "top",
  visibility: "visibility",
  width: "width",
};

export function layoutStyle(layout: WidgetState): CSSProperties {
  const style: Record<string, string> = {};
  for (const [trait, property] of Object.entries(LAYOUT_PROPERTIES)) {
    const value = layout[trait];
    if (typeof value === "string" && value.trim() !== "") style[property] = value;
  }
  return style as CSSProperties;
}

/** A CSS length from a trait that may be unset, a number of pixels or a string. */
export function cssLength(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return `${value}px`;
  if (typeof value === "string" && value.trim() !== "") return /^\d+(\.\d+)?$/.test(value) ? `${value}px` : value;
  return undefined;
}

/** A trait read as a string, or "" when unset. */
export function text(value: unknown): string {
  return typeof value === "string" ? value : value === null || value === undefined ? "" : String(value);
}

export function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
