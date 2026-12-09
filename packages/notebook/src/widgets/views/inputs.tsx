/**
 * Text and number fields, booleans, buttons and the date picker.
 *
 * Text fields send as you type unless `continuous_update=False`; number
 * fields send on Enter or blur, as in Jupyter, and clamp to `min`/`max`
 * when bounded. Enter in a `Text` also fires its `on_submit` callback.
 */

import {
  Button,
  Checkbox,
  Combobox,
  Input,
  makeStyles,
  mergeClasses,
  Option,
  SpinButton,
  Text,
  Textarea,
  ToggleButton,
  tokens,
} from "@fluentui/react-components";
import { CheckmarkCircleFilled, DismissCircleFilled } from "@fluentui/react-icons";

import { num, text } from "../layout.ts";
import { ColorPickerView } from "./color.tsx";
import {
  accessibleName,
  Described,
  keepKeys,
  LABEL_WIDTH,
  LABEL_WIDTH_NARROW,
  NARROW_SCREEN,
  tooltipOf,
  useButtonTone,
  useDraft,
  WithTooltip,
  type ViewProps,
  type WidgetViewComponent,
} from "./common.tsx";

const useInputStyles = makeStyles({
  field: { flex: "1 1 auto", minWidth: 0, width: "100%" },
  number: { fontFamily: tokens.fontFamilyMonospace, fontVariantNumeric: "tabular-nums" },
  indented: {
    paddingLeft: `calc(${LABEL_WIDTH} + ${tokens.spacingHorizontalM})`,
    [NARROW_SCREEN]: { paddingLeft: `calc(${LABEL_WIDTH_NARROW} + ${tokens.spacingHorizontalM})` },
  },
  button: { minWidth: 0, maxWidth: "100%" },
  valid: { display: "inline-flex", alignItems: "center", gap: tokens.spacingHorizontalXS },
  isValid: { color: tokens.colorStatusSuccessForeground1 },
  isInvalid: { color: tokens.colorStatusDangerForeground1 },
});

function TextField({ model, state, password }: ViewProps & { password: boolean }) {
  const styles = useInputStyles();
  const draft = useDraft(model, "value", text(state.value), state.continuous_update !== false);
  return (
    <Described state={state}>
      <Input
        appearance="underline"
        size="small"
        type={password ? "password" : "text"}
        className={styles.field}
        value={draft.value}
        placeholder={text(state.placeholder)}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Text")}
        onChange={(_, data) => draft.edit(data.value)}
        onBlur={() => {
          if (draft.editing) draft.commit();
        }}
        onKeyDown={(event) => {
          keepKeys(event);
          if (event.key !== "Enter") return;
          if (draft.editing) draft.commit();
          model.sendCustom({ event: "submit" });
        }}
      />
    </Described>
  );
}

function TextareaField({ model, state }: ViewProps) {
  const styles = useInputStyles();
  const draft = useDraft(model, "value", text(state.value), state.continuous_update !== false);
  const rows = num(state.rows, 0);
  return (
    <Described state={state}>
      <Textarea
        appearance="filled-darker"
        size="small"
        resize="vertical"
        className={styles.field}
        rows={rows > 0 ? rows : undefined}
        value={draft.value}
        placeholder={text(state.placeholder)}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Text")}
        onChange={(_, data) => draft.edit(data.value)}
        onBlur={() => {
          if (draft.editing) draft.commit();
        }}
        onKeyDown={keepKeys}
      />
    </Described>
  );
}

/** Free text with suggestions, like the browser's datalist: options containing the typed text, or all of them. */
function ComboboxField({ model, state }: ViewProps) {
  const styles = useInputStyles();
  const draft = useDraft(model, "value", text(state.value), state.continuous_update !== false);
  const options = Array.isArray(state.options) ? state.options.map(text) : [];
  const typed = draft.value.toLowerCase();
  const matching = options.filter((option) => option.toLowerCase().includes(typed));
  const shown = typed === "" || options.includes(draft.value) || matching.length === 0 ? options : matching;
  return (
    <Described state={state}>
      <Combobox
        freeform
        appearance="underline"
        size="small"
        className={styles.field}
        value={draft.value}
        selectedOptions={options.includes(draft.value) ? [draft.value] : []}
        placeholder={text(state.placeholder)}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Text")}
        onChange={(event) => draft.edit(event.target.value)}
        onOptionSelect={(_, data) => {
          if (data.optionText !== undefined) draft.commit(data.optionText);
        }}
        onBlur={() => {
          if (draft.editing) draft.commit();
        }}
        onKeyDown={(event) => {
          keepKeys(event);
          if (event.key !== "Enter") return;
          if (draft.editing) draft.commit();
          model.sendCustom({ event: "submit" });
        }}
      >
        {shown.map((option) => (
          <Option key={option} value={option} text={option}>
            {option}
          </Option>
        ))}
      </Combobox>
    </Described>
  );
}

/** Decimal places a value shows, so the spin button does not round it away. */
function decimalsOf(value: number): number {
  const [mantissa = "", exponent = "0"] = String(value).split("e");
  const fraction = mantissa.split(".")[1]?.length ?? 0;
  return Math.max(0, Math.min(20, fraction - Number(exponent)));
}

function NumberField({ model, state, integer }: ViewProps & { integer: boolean }) {
  const styles = useInputStyles();
  const current = num(state.value, 0);
  const min = typeof state.min === "number" ? state.min : undefined;
  const max = typeof state.max === "number" ? state.max : undefined;
  const step = typeof state.step === "number" && state.step > 0 ? state.step : 1;
  const bounded = (value: number): number => {
    const whole = integer ? Math.round(value) : value;
    return Math.min(max ?? whole, Math.max(min ?? whole, whole));
  };
  /** Typed text as a value for Python, or null when it is not a number. */
  const parse = (typed: string): number | null => {
    const parsed = Number(typed);
    return typed.trim() === "" || !Number.isFinite(parsed) ? null : bounded(parsed);
  };
  return (
    <Described state={state}>
      <SpinButton
        appearance="underline"
        size="small"
        className={mergeClasses(styles.field, styles.number)}
        value={current}
        displayValue={String(current)}
        min={min}
        max={max}
        step={step}
        precision={integer ? 0 : Math.max(decimalsOf(step), decimalsOf(current))}
        inputMode={integer ? "numeric" : "decimal"}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Number")}
        // Arrows and the step buttons give a value; Enter and blur give the typed text. Unreadable text reverts.
        onChange={(_, data) => {
          const value = typeof data.value === "number" ? bounded(data.value) : parse(data.displayValue ?? "");
          if (value !== null && value !== current) model.update({ value });
        }}
        onInput={(event) => {
          if (state.continuous_update !== true) return;
          const value = parse(event.currentTarget.value);
          if (value !== null) model.update({ value });
        }}
        onKeyDown={keepKeys}
      />
    </Described>
  );
}

function CheckboxView({ model, state }: ViewProps) {
  const styles = useInputStyles();
  const description = text(state.description);
  return (
    <WithTooltip content={tooltipOf(state)}>
      <div className={state.indent !== false ? styles.indented : undefined}>
        <Checkbox
          checked={state.value === true}
          disabled={state.disabled === true}
          label={description || undefined}
          aria-label={description ? undefined : "Checkbox"}
          onChange={(_, data) => model.update({ value: data.checked === true })}
        />
      </div>
    </WithTooltip>
  );
}

function ToggleButtonView({ model, state }: ViewProps) {
  const styles = useInputStyles();
  const tone = useButtonTone(state.button_style);
  const pressed = state.value === true;
  return (
    <WithTooltip content={tooltipOf(state)}>
      <ToggleButton
        size="small"
        appearance={tone.appearance}
        className={mergeClasses(styles.button, !pressed && tone.className)}
        checked={pressed}
        disabled={state.disabled === true}
        onClick={() => model.update({ value: !pressed })}
      >
        {text(state.description) || "Toggle"}
      </ToggleButton>
    </WithTooltip>
  );
}

function ValidView({ state }: ViewProps) {
  const styles = useInputStyles();
  const valid = state.value === true;
  const Icon = valid ? CheckmarkCircleFilled : DismissCircleFilled;
  return (
    <Described state={state}>
      <Text weight="semibold" role="status" className={mergeClasses(styles.valid, valid ? styles.isValid : styles.isInvalid)}>
        <Icon role="img" aria-label={valid ? "Valid" : "Invalid"} />
        {valid ? null : text(state.readout)}
      </Text>
    </Described>
  );
}

function ButtonView({ model, state }: ViewProps) {
  const styles = useInputStyles();
  const tone = useButtonTone(state.button_style);
  const label = text(state.description);
  const tooltip = tooltipOf(state);
  return (
    <WithTooltip content={tooltip}>
      <Button
        size="small"
        appearance={tone.appearance}
        className={mergeClasses(styles.button, tone.className)}
        aria-label={label || tooltip || "Button"}
        disabled={state.disabled === true}
        onClick={() => model.sendCustom({ event: "click" })}
      >
        {label || " "}
      </Button>
    </WithTooltip>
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

/** Fluent's Input with the browser's date field: Fluent's DatePicker is not part of react-components. */
function DatePickerView({ model, state }: ViewProps) {
  const styles = useInputStyles();
  return (
    <Described state={state}>
      <Input
        appearance="underline"
        size="small"
        type="date"
        className={styles.field}
        value={toIsoDate(state.value)}
        min={toIsoDate(state.min) || undefined}
        max={toIsoDate(state.max) || undefined}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Date")}
        onKeyDown={keepKeys}
        onChange={(_, data) => model.update({ value: fromIsoDate(data.value) })}
      />
    </Described>
  );
}

export const INPUT_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  TextView: (props) => <TextField {...props} password={false} />,
  PasswordView: (props) => <TextField {...props} password />,
  TextareaView: TextareaField,
  ComboboxView: ComboboxField,
  IntTextView: (props) => <NumberField {...props} integer />,
  FloatTextView: (props) => <NumberField {...props} integer={false} />,
  CheckboxView,
  ToggleButtonView,
  ValidView,
  ButtonView,
  ColorPickerView,
  DatePickerView,
};
