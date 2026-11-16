/**
 * Text and number fields, booleans, buttons, and the color and date pickers.
 *
 * Text fields send as you type unless `continuous_update=False`; number
 * fields send on Enter or blur, as in Jupyter, and clamp to `min`/`max`
 * when bounded. Enter in a `Text` also fires its `on_submit` callback.
 */

import { useId, useState, type KeyboardEvent } from "react";

import { Button, Checkbox, cn, Input, Textarea } from "@molcrafts/ui";

import { num, text } from "../layout.ts";
import {
  accessibleName,
  buttonTone,
  Described,
  tooltipOf,
  useDraft,
  type ViewProps,
  type WidgetViewComponent,
} from "./common.tsx";

/** Keys typed in a widget must not drive the notebook's command mode. */
function keepKeys(event: KeyboardEvent) {
  event.stopPropagation();
}

function TextField({ model, state, kind }: ViewProps & { kind: "text" | "password" | "textarea" | "combobox" }) {
  const id = useId();
  const listId = useId();
  const continuous = state.continuous_update !== false;
  const draft = useDraft(model, "value", text(state.value), continuous);
  const common = {
    id,
    value: draft.value,
    placeholder: text(state.placeholder),
    disabled: state.disabled === true,
    "aria-label": accessibleName(state, "Text"),
    onBlur: () => {
      if (draft.editing) draft.commit();
    },
  };
  if (kind === "textarea") {
    const rows = num(state.rows, 0);
    return (
      <Described state={state} htmlFor={id}>
        <Textarea
          {...common}
          rows={rows > 0 ? rows : undefined}
          className="mcnb-w-textarea"
          onKeyDown={keepKeys}
          onChange={(event) => draft.edit(event.target.value)}
        />
      </Described>
    );
  }
  const options = kind === "combobox" && Array.isArray(state.options) ? state.options.map(text) : [];
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    keepKeys(event);
    if (event.key !== "Enter") return;
    if (draft.editing) draft.commit();
    model.sendCustom({ event: "submit" });
  };
  return (
    <Described state={state} htmlFor={id}>
      <Input
        {...common}
        type={kind === "password" ? "password" : "text"}
        list={options.length > 0 ? listId : undefined}
        className="mcnb-w-input"
        onKeyDown={onKeyDown}
        onChange={(event) => draft.edit(event.target.value)}
      />
      {options.length > 0 ? (
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      ) : null}
    </Described>
  );
}

function NumberField({ model, state, integer }: ViewProps & { integer: boolean }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const current = String(num(state.value, 0));
  const min = typeof state.min === "number" ? state.min : undefined;
  const max = typeof state.max === "number" ? state.max : undefined;
  /** The typed text as a value for Python, or null when it is not a number. */
  const parse = (typed: string): number | null => {
    const parsed = Number(typed);
    if (typed.trim() === "" || !Number.isFinite(parsed)) return null;
    let value = integer ? Math.round(parsed) : parsed;
    if (min !== undefined) value = Math.max(min, value);
    if (max !== undefined) value = Math.min(max, value);
    return value;
  };
  // Unreadable text reverts to the current value.
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    const value = parse(draft);
    if (value !== null) model.update({ value });
  };
  return (
    <Described state={state} htmlFor={id}>
      <Input
        id={id}
        type="number"
        inputMode={integer ? "numeric" : "decimal"}
        className="mcnb-w-input mcnb-w-number"
        value={draft ?? current}
        min={min}
        max={max}
        step={typeof state.step === "number" ? state.step : integer ? 1 : "any"}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Number")}
        onChange={(event) => {
          setDraft(event.target.value);
          const value = state.continuous_update === true ? parse(event.target.value) : null;
          if (value !== null) model.update({ value });
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          keepKeys(event);
          if (event.key === "Enter") commit();
        }}
      />
    </Described>
  );
}

function CheckboxView({ model, state }: ViewProps) {
  const id = useId();
  const indent = state.indent !== false;
  return (
    <div className={cn("mcnb-w-row", indent && "is-indented")} title={tooltipOf(state)}>
      <div className="mcnb-w-control mcnb-w-check">
        <Checkbox
          id={id}
          checked={state.value === true}
          disabled={state.disabled === true}
          onCheckedChange={(checked) => model.update({ value: checked === true })}
        />
        {text(state.description) ? <label htmlFor={id}>{text(state.description)}</label> : null}
      </div>
    </div>
  );
}

function ToggleButtonView({ model, state }: ViewProps) {
  const pressed = state.value === true;
  return (
    <Button
      variant={pressed ? "default" : "secondary"}
      className={cn("mcnb-w-button", !pressed && buttonTone(state.button_style).className)}
      aria-pressed={pressed}
      title={tooltipOf(state)}
      disabled={state.disabled === true}
      onClick={() => model.update({ value: !pressed })}
    >
      {text(state.description) || "Toggle"}
    </Button>
  );
}

function ValidView({ state }: ViewProps) {
  const valid = state.value === true;
  return (
    <Described state={state}>
      <span className={cn("mcnb-w-valid", valid ? "is-valid" : "is-invalid")} role="status">
        {valid ? "✓" : `✗ ${text(state.readout)}`}
      </span>
    </Described>
  );
}

function ButtonView({ model, state }: ViewProps) {
  const label = text(state.description);
  const tone = buttonTone(state.button_style);
  return (
    <Button
      variant={tone.variant}
      className={cn("mcnb-w-button", tone.className)}
      title={tooltipOf(state)}
      aria-label={label || tooltipOf(state) || "Button"}
      disabled={state.disabled === true}
      onClick={() => model.sendCustom({ event: "click" })}
    >
      {label || " "}
    </Button>
  );
}

const HEX = /^#[0-9a-f]{6}$/i;

function ColorPickerView({ model, state }: ViewProps) {
  const id = useId();
  const value = text(state.value);
  const continuous = state.continuous_update !== false;
  const draft = useDraft(model, "value", value, continuous);
  return (
    <Described state={state} htmlFor={id}>
      <div className="mcnb-w-color">
        <input
          id={id}
          type="color"
          className="mcnb-w-swatch mol-focus"
          value={HEX.test(draft.value) ? draft.value : "#000000"}
          disabled={state.disabled === true}
          aria-label={accessibleName(state, "Color")}
          onChange={(event) => draft.edit(event.target.value)}
          onBlur={() => {
            if (draft.editing) draft.commit();
          }}
        />
        {state.concise === true ? null : (
          <Input
            className="mcnb-w-input mcnb-w-color-text"
            value={draft.value}
            disabled={state.disabled === true}
            aria-label={`${accessibleName(state, "Color")} value`}
            onChange={(event) => draft.edit(event.target.value)}
            onKeyDown={(event) => {
              keepKeys(event);
              if (event.key === "Enter") draft.commit();
            }}
            onBlur={() => {
              if (draft.editing) draft.commit();
            }}
          />
        )}
      </div>
    </Described>
  );
}

interface PyDate {
  readonly year: number;
  readonly month: number;
  readonly date: number;
}

/** ipywidgets serializes dates as `{year, month (0-based), date}`. */
function toIsoDate(value: unknown): string {
  if (typeof value !== "object" || value === null) return "";
  const { year, month, date } = value as Partial<PyDate>;
  if (typeof year !== "number" || typeof month !== "number" || typeof date !== "number") return "";
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`;
}

function fromIsoDate(value: string): PyDate | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) - 1, date: Number(match[3]) } : null;
}

function DatePickerView({ model, state }: ViewProps) {
  const id = useId();
  return (
    <Described state={state} htmlFor={id}>
      <Input
        id={id}
        type="date"
        className="mcnb-w-input mcnb-w-date"
        value={toIsoDate(state.value)}
        min={toIsoDate(state.min) || undefined}
        max={toIsoDate(state.max) || undefined}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Date")}
        onKeyDown={keepKeys}
        onChange={(event) => model.update({ value: fromIsoDate(event.target.value) })}
      />
    </Described>
  );
}

export const INPUT_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  TextView: (props) => <TextField {...props} kind="text" />,
  PasswordView: (props) => <TextField {...props} kind="password" />,
  TextareaView: (props) => <TextField {...props} kind="textarea" />,
  ComboboxView: (props) => <TextField {...props} kind="combobox" />,
  IntTextView: (props) => <NumberField {...props} integer />,
  FloatTextView: (props) => <NumberField {...props} integer={false} />,
  CheckboxView,
  ToggleButtonView,
  ValidView,
  ButtonView,
  ColorPickerView,
  DatePickerView,
};
