/**
 * Single and multiple selection: dropdown, radio buttons, list box, toggle
 * buttons. ipywidgets syncs the option labels and an `index` (a tuple of
 * indices for `SelectMultiple`); Python maps the index back to the value.
 * Fluent options carry the index as their value.
 */

import {
  Dropdown,
  Listbox,
  makeStyles,
  mergeClasses,
  Option,
  Radio,
  RadioGroup,
  shorthands,
  tokens,
  Toolbar,
  ToolbarRadioButton,
  ToolbarRadioGroup,
  Tooltip,
} from "@fluentui/react-components";
import type { WidgetState } from "@molcrafts/playground-runtime";

import { num, text } from "../layout.ts";
import { accessibleName, Described, keepKeys, useButtonTone, type ViewProps, type WidgetViewComponent } from "./common.tsx";

function labelsOf(state: WidgetState): string[] {
  return Array.isArray(state._options_labels) ? state._options_labels.map(text) : [];
}

/** The selected index, or -1 for none (`index=None`). */
function indexOf(state: WidgetState): number {
  return typeof state.index === "number" ? state.index : -1;
}

/** Height of one Fluent option row, for the list box's `rows`. */
const OPTION_ROW_HEIGHT = "32px";

const useSelectionStyles = makeStyles({
  field: { flex: "1 1 auto", minWidth: 0, width: "100%" },
  listbox: {
    flex: "1 1 auto",
    minWidth: 0,
    overflowY: "auto",
    boxSizing: "border-box",
    padding: tokens.spacingHorizontalXS,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderBottomColor: tokens.colorNeutralStrokeAccessible,
    borderRadius: tokens.borderRadiusMedium,
  },
  listboxDisabled: { ...shorthands.borderColor(tokens.colorNeutralStrokeDisabled) },
  toggles: { flexWrap: "wrap", gap: tokens.spacingHorizontalXS, padding: 0 },
});

function DropdownView({ model, state }: ViewProps) {
  const styles = useSelectionStyles();
  const index = indexOf(state);
  const labels = labelsOf(state);
  return (
    <Described state={state}>
      <Dropdown
        appearance="underline"
        size="small"
        className={styles.field}
        value={labels[index] ?? ""}
        selectedOptions={index < 0 ? [] : [String(index)]}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Choice")}
        onOptionSelect={(_, data) => {
          if (data.optionValue !== undefined) model.update({ index: Number(data.optionValue) });
        }}
      >
        {labels.map((label, option) => (
          <Option key={option} value={String(option)} text={label}>
            {label}
          </Option>
        ))}
      </Dropdown>
    </Described>
  );
}

function RadioButtonsView({ model, state }: ViewProps) {
  const index = indexOf(state);
  return (
    <Described state={state}>
      <RadioGroup
        value={index < 0 ? "" : String(index)}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Choice")}
        onChange={(_, data) => model.update({ index: Number(data.value) })}
      >
        {labelsOf(state).map((label, option) => (
          <Radio key={option} value={String(option)} label={label} />
        ))}
      </RadioGroup>
    </Described>
  );
}

/**
 * `Select` and `SelectMultiple` on Fluent's standalone Listbox. Listbox has
 * no disabled state of its own, so a disabled widget disables every option.
 */
function ListBox({ model, state, multiple }: ViewProps & { multiple: boolean }) {
  const styles = useSelectionStyles();
  const disabled = state.disabled === true;
  const selected = multiple ? (Array.isArray(state.index) ? state.index : []).map(String) : indexOf(state) < 0 ? [] : [String(indexOf(state))];
  const rows = Math.max(2, num(state.rows, 5));
  return (
    <Described state={state}>
      <Listbox
        multiselect={multiple}
        className={mergeClasses(styles.listbox, disabled && styles.listboxDisabled)}
        style={{ maxHeight: `calc(${rows} * ${OPTION_ROW_HEIGHT} + 2 * ${tokens.spacingHorizontalXS})` }}
        selectedOptions={selected}
        aria-label={accessibleName(state, "Choice")}
        aria-disabled={disabled || undefined}
        onKeyDown={keepKeys}
        onOptionSelect={(_, data) => {
          const chosen = data.selectedOptions.map(Number);
          model.update({ index: multiple ? chosen : (chosen[0] ?? null) });
        }}
      >
        {labelsOf(state).map((label, option) => (
          <Option key={option} value={String(option)} text={label} disabled={disabled}>
            {label}
          </Option>
        ))}
      </Listbox>
    </Described>
  );
}

/**
 * Exclusive toggle buttons: a Fluent Toolbar radio group, so arrow keys move
 * between options. The chosen option is a primary (filled) toggle; the rest
 * are subtle, tinted by `button_style`.
 */
function ToggleButtonsView({ model, state }: ViewProps) {
  const styles = useSelectionStyles();
  const tone = useButtonTone(state.button_style);
  const index = indexOf(state);
  const tooltips = Array.isArray(state.tooltips) ? state.tooltips.map(text) : [];
  const name = accessibleName(state, "Choice");
  return (
    <Described state={state}>
      <Toolbar
        size="small"
        className={styles.toggles}
        aria-label={name}
        checkedValues={{ choice: index < 0 ? [] : [String(index)] }}
        onCheckedValueChange={(_, data) => {
          const chosen = data.checkedItems[0];
          if (chosen !== undefined) model.update({ index: Number(chosen) });
        }}
      >
        <ToolbarRadioGroup aria-label={name}>
          {labelsOf(state).map((label, option) => {
            const button = (
              <ToolbarRadioButton
                key={option}
                name="choice"
                value={String(option)}
                appearance={option === index ? "primary" : "subtle"}
                className={option === index ? undefined : tone.className}
                disabled={state.disabled === true}
              >
                {label}
              </ToolbarRadioButton>
            );
            const tooltip = tooltips[option];
            return tooltip ? (
              <Tooltip key={option} content={tooltip} relationship="description">
                {button}
              </Tooltip>
            ) : (
              button
            );
          })}
        </ToolbarRadioGroup>
      </Toolbar>
    </Described>
  );
}

export const SELECTION_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  DropdownView,
  RadioButtonsView,
  SelectView: (props) => <ListBox {...props} multiple={false} />,
  SelectMultipleView: (props) => <ListBox {...props} multiple />,
  ToggleButtonsView,
};
