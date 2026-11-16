/**
 * Pieces every control view shares: the description label beside it, the
 * Jupyter `*_style` tones, and an edit buffer for traits that only reach
 * Python on commit (`continuous_update=False`).
 */

import { useState, type ComponentProps, type ReactNode } from "react";

import { Button, cn, Tooltip, TooltipContent, TooltipTrigger } from "@molcrafts/ui";
import type { WidgetModel, WidgetState } from "@molcrafts/playground-runtime";

import { sanitizeHtml } from "../../render/sanitize.ts";
import { useRefState } from "../hooks.ts";
import { cssLength, text } from "../layout.ts";

export interface ViewProps {
  readonly model: WidgetModel;
  readonly state: WidgetState;
}

export type WidgetViewComponent = (props: ViewProps) => ReactNode;

const TONES: ReadonlySet<string> = new Set(["primary", "success", "info", "warning", "danger"]);
const STATUS_TONES: ReadonlySet<string> = new Set(["success", "info", "warning"]);

/** `bar_style` / `box_style` as a class, or "" for the default. */
export function toneClass(value: unknown): string {
  return typeof value === "string" && TONES.has(value) ? `mcnb-w-tone-${value}` : "";
}

/**
 * `button_style` on the design system's buttons. Primary and danger are the
 * primary and destructive actions; success, info and warning have no solid
 * action slot, so they are secondary buttons with a status-colored border and text.
 */
export function buttonTone(value: unknown): { variant: "default" | "destructive" | "secondary"; className: string } {
  if (value === "primary") return { variant: "default", className: "" };
  if (value === "danger") return { variant: "destructive", className: "" };
  const status = typeof value === "string" && STATUS_TONES.has(value);
  return { variant: "secondary", className: status ? `mcnb-w-tone-${value}` : "" };
}

/** An icon-only button: its name is the aria-label and a tooltip on hover and focus. */
export function IconButton({
  label,
  selected,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "aria-label" | "variant" | "size"> & { label: string; selected?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button size="icon" variant={selected ? "default" : "secondary"} aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** The widget's accessible name: its description, else `fallback`. */
export function accessibleName(state: WidgetState, fallback: string): string {
  return text(state.description).trim() || fallback;
}

export function tooltipOf(state: WidgetState): string | undefined {
  return text(state.tooltip ?? state.description_tooltip) || undefined;
}

function Description({ state, htmlFor }: { state: WidgetState; htmlFor?: string }) {
  const style = useRefState(state.style);
  const description = text(state.description);
  if (!description) return null;
  const width = cssLength(style.description_width);
  const props = { className: "mcnb-w-desc", style: width ? { width, minWidth: width } : undefined, htmlFor };
  if (state.description_allow_html === true) {
    // Sanitized: the description is HTML from Python.
    return <label {...props} dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} />;
  }
  return <label {...props}>{description}</label>;
}

/** A control with its description label in front, as ipywidgets lays it out. */
export function Described({
  state,
  htmlFor,
  vertical = false,
  className,
  children,
}: {
  state: WidgetState;
  htmlFor?: string;
  vertical?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("mcnb-w-row", vertical && "is-vertical", className)} title={tooltipOf(state)}>
      <Description state={state} htmlFor={htmlFor} />
      <div className="mcnb-w-control">{children}</div>
    </div>
  );
}

/**
 * A local edit buffer over one trait. With `continuous`, every edit is sent;
 * otherwise edits stay local until `commit`.
 */
export function useDraft<T>(model: WidgetModel, trait: string, current: T, continuous: boolean) {
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  const edit = (value: T) => {
    if (continuous) {
      setDraft(null);
      model.update({ [trait]: value });
    } else {
      setDraft({ value });
    }
  };
  const commit = (value: T = draft ? draft.value : current) => {
    setDraft(null);
    model.update({ [trait]: value });
  };
  return { value: draft ? draft.value : current, edit, commit, editing: draft !== null };
}

export function Unsupported({ model }: { model: WidgetModel }) {
  return (
    <p className="mcnb-output-note">
      {model.modelName || "This widget"} has no view in the playground yet
      {model.modelModule && !model.modelModule.startsWith("@jupyter-widgets/") ? ` (${model.modelModule})` : ""}.
    </p>
  );
}
