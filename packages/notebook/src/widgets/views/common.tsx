/**
 * Pieces every control view shares: the description label beside it (a
 * Fluent Field), the Jupyter `*_style` tones, notes and errors, and an edit
 * buffer for traits that only reach Python on commit (`continuous_update=False`).
 */

import { useState, type KeyboardEvent, type ReactElement, type ReactNode } from "react";

import {
  Button,
  Caption1,
  Field,
  FieldContextProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Tooltip,
  type ButtonProps,
} from "@fluentui/react-components";
import type { WidgetModel, WidgetState } from "@molcrafts/playground-runtime";

import { sanitizeHtml } from "../../render/sanitize.ts";
import { useRefState } from "../hooks.ts";
import { cssLength, text } from "../layout.ts";

export interface ViewProps {
  readonly model: WidgetModel;
  readonly state: WidgetState;
}

export type WidgetViewComponent = (props: ViewProps) => ReactNode;

/** Jupyter's description column; narrower on small screens. */
export const LABEL_WIDTH = "96px";
export const LABEL_WIDTH_NARROW = "80px";
export const NARROW_SCREEN = "@media (max-width: 640px)";

const useToneStyles = makeStyles({
  // Buttons: status text and border on a secondary button; hover and pressed keep Fluent's neutral fills.
  success: { color: tokens.colorStatusSuccessForeground1, ...shorthands.borderColor(tokens.colorStatusSuccessBorder1) },
  info: { color: tokens.colorPaletteBlueForeground2, ...shorthands.borderColor(tokens.colorPaletteBlueBorderActive) },
  warning: { color: tokens.colorStatusWarningForeground3, ...shorthands.borderColor(tokens.colorStatusWarningBorder1) },
  danger: { color: tokens.colorStatusDangerForeground1, ...shorthands.borderColor(tokens.colorStatusDangerBorder1) },
});

const useBorderToneStyles = makeStyles({
  primary: { ...shorthands.borderColor(tokens.colorBrandStroke1) },
  success: { ...shorthands.borderColor(tokens.colorStatusSuccessBorder1) },
  info: { ...shorthands.borderColor(tokens.colorPaletteBlueBorderActive) },
  warning: { ...shorthands.borderColor(tokens.colorStatusWarningBorder1) },
  danger: { ...shorthands.borderColor(tokens.colorStatusDangerBorder1) },
});

type Tone = "primary" | "success" | "info" | "warning" | "danger";
const TONES: ReadonlySet<string> = new Set(["primary", "success", "info", "warning", "danger"]);

export function toneOf(value: unknown): Tone | null {
  return typeof value === "string" && TONES.has(value) ? (value as Tone) : null;
}

/** `box_style` as a border color class, or undefined for the default. */
export function useBorderTone(value: unknown): string | undefined {
  const styles = useBorderToneStyles();
  const tone = toneOf(value);
  return tone ? styles[tone] : undefined;
}

/**
 * `button_style` on Fluent buttons. Primary is Fluent's primary appearance.
 * Fluent has no destructive or status button, so success, info, warning and
 * danger are secondary buttons with a status-colored text and border.
 */
export function useButtonTone(value: unknown): { appearance: ButtonProps["appearance"]; className: string | undefined } {
  const styles = useToneStyles();
  const tone = toneOf(value);
  if (tone === "primary") return { appearance: "primary", className: undefined };
  return { appearance: "secondary", className: tone ? styles[tone] : undefined };
}

/** Wrap `child` in a Fluent tooltip when the widget has one. */
export function WithTooltip({ content, children }: { content: string | undefined; children: ReactElement }) {
  if (!content) return children;
  return (
    <Tooltip content={content} relationship="description">
      {children}
    </Tooltip>
  );
}

/** An icon-only button: its name is the aria-label and a Fluent tooltip on hover and focus. */
export function IconButton({
  label,
  icon,
  appearance,
  disabled,
  onClick,
}: {
  label: string;
  icon: ReactElement;
  appearance?: ButtonProps["appearance"];
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tooltip content={label} relationship="label">
      <Button size="small" aria-label={label} icon={icon} appearance={appearance} disabled={disabled} onClick={onClick} />
    </Tooltip>
  );
}

/** Keys typed in a widget must not drive the notebook's command mode. */
export function keepKeys(event: KeyboardEvent) {
  event.stopPropagation();
}

/** The widget's accessible name: its description, else `fallback`. */
export function accessibleName(state: WidgetState, fallback: string): string {
  return text(state.description).trim() || fallback;
}

export function tooltipOf(state: WidgetState): string | undefined {
  return text(state.tooltip ?? state.description_tooltip) || undefined;
}

const useDescribedStyles = makeStyles({
  // Top-aligned: the label sits on the control's first line, also beside radio groups and list boxes.
  horizontal: {
    gridTemplateColumns: `${LABEL_WIDTH} minmax(0, 1fr)`,
    alignItems: "start",
    width: "100%",
    [NARROW_SCREEN]: { gridTemplateColumns: `${LABEL_WIDTH_NARROW} minmax(0, 1fr)` },
  },
  vertical: { justifyItems: "center" },
  label: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  verticalLabel: { textAlign: "center" },
  bare: { display: "flex", alignItems: "center", minWidth: 0, width: "100%" },
});

/**
 * A control with its description label in front, as ipywidgets lays it
 * out: a horizontal Fluent Field, or a vertical one above a vertical
 * slider or progress bar. Without a description the control stands alone.
 *
 * `labelFor` is for views holding more than one Fluent field control (range
 * sliders): Field's context would give every control the same id and label,
 * so it is cleared and the label points at the first control instead.
 */
export function Described({
  state,
  vertical = false,
  labelFor,
  children,
}: {
  state: WidgetState;
  vertical?: boolean;
  labelFor?: string;
  children: ReactNode;
}) {
  const styles = useDescribedStyles();
  const style = useRefState(state.style);
  const description = text(state.description);
  const tooltip = tooltipOf(state);
  if (!description) {
    return (
      <WithTooltip content={tooltip}>
        <div className={styles.bare}>{children}</div>
      </WithTooltip>
    );
  }
  const width = cssLength(style.description_width);
  // Sanitized: the description is HTML from Python.
  const content =
    state.description_allow_html === true ? <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(description) }} /> : description;
  const label = {
    children: content,
    className: mergeClasses(styles.label, vertical && styles.verticalLabel),
    ...(labelFor ? { htmlFor: labelFor } : {}),
  };
  return (
    <WithTooltip content={tooltip}>
      <Field
        size="small"
        orientation={vertical ? "vertical" : "horizontal"}
        label={label}
        className={vertical ? styles.vertical : styles.horizontal}
        style={width && !vertical ? { gridTemplateColumns: `${width} minmax(0, 1fr)` } : undefined}
      >
        {labelFor ? <FieldContextProvider value={undefined}>{children}</FieldContextProvider> : children}
      </Field>
    </WithTooltip>
  );
}

const useNoteStyles = makeStyles({
  note: { display: "block", margin: 0, color: tokens.colorNeutralForeground3 },
  error: { color: tokens.colorStatusDangerForeground1 },
});

/** A short line about the widget; with `error`, announced as an alert. */
export function Note({ error = false, children }: { error?: boolean; children: ReactNode }) {
  const styles = useNoteStyles();
  return (
    <Caption1 block className={mergeClasses(styles.note, error && styles.error)} role={error ? "alert" : undefined}>
      {children}
    </Caption1>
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
    <Note>
      {model.modelName || "This widget"} has no view in the playground yet
      {model.modelModule && !model.modelModule.startsWith("@jupyter-widgets/") ? ` (${model.modelModule})` : ""}.
    </Note>
  );
}
