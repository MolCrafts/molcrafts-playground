/**
 * Single and multiple selection: dropdown, radio buttons, list box, toggle
 * buttons. ipywidgets syncs the option labels and an `index` (a tuple of
 * indices for `SelectMultiple`); Python maps the index back to the value.
 */

import { useId } from "react";

import { Button, cn, NativeSelect } from "@molcrafts/ui";
import type { WidgetState } from "@molcrafts/playground-runtime";

import { num, text } from "../layout.ts";
import { accessibleName, buttonTone, Described, type ViewProps, type WidgetViewComponent } from "./common.tsx";

function labelsOf(state: WidgetState): string[] {
  return Array.isArray(state._options_labels) ? state._options_labels.map(text) : [];
}

/** The selected index, or -1 for none (`index=None`). */
function indexOf(state: WidgetState): number {
  return typeof state.index === "number" ? state.index : -1;
}

function DropdownView({ model, state }: ViewProps) {
  const id = useId();
  const index = indexOf(state);
  return (
    <Described state={state} htmlFor={id}>
      <NativeSelect
        id={id}
        className="mcnb-w-select"
        value={String(index)}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Choice")}
        onChange={(event) => {
          const next = Number(event.target.value);
          model.update({ index: next < 0 ? null : next });
        }}
      >
        {index < 0 ? <option value="-1" /> : null}
        {labelsOf(state).map((label, option) => (
          <option key={option} value={option}>
            {label}
          </option>
        ))}
      </NativeSelect>
    </Described>
  );
}

function RadioButtonsView({ model, state }: ViewProps) {
  const name = useId();
  const index = indexOf(state);
  return (
    <Described state={state}>
      <div className="mcnb-w-radios" role="radiogroup" aria-label={accessibleName(state, "Choice")}>
        {labelsOf(state).map((label, option) => (
          <label key={option} className="mcnb-w-radio">
            <input
              type="radio"
              className="mol-focus"
              name={name}
              checked={option === index}
              disabled={state.disabled === true}
              onChange={() => model.update({ index: option })}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </Described>
  );
}

function ListBox({ model, state, multiple }: ViewProps & { multiple: boolean }) {
  const id = useId();
  const labels = labelsOf(state);
  const selected = multiple
    ? (Array.isArray(state.index) ? state.index : []).map(String)
    : [String(indexOf(state))];
  return (
    <Described state={state} htmlFor={id}>
      <select
        id={id}
        className="mcnb-w-listbox mol-focus"
        multiple={multiple}
        size={Math.max(2, num(state.rows, 5))}
        value={multiple ? selected : selected[0]}
        disabled={state.disabled === true}
        aria-label={accessibleName(state, "Choice")}
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => {
          const chosen = [...event.target.selectedOptions].map((option) => Number(option.value));
          model.update({ index: multiple ? chosen : (chosen[0] ?? null) });
        }}
      >
        {labels.map((label, option) => (
          <option key={option} value={option}>
            {label}
          </option>
        ))}
      </select>
    </Described>
  );
}

function ToggleButtonsView({ model, state }: ViewProps) {
  const index = indexOf(state);
  const tooltips = Array.isArray(state.tooltips) ? state.tooltips.map(text) : [];
  return (
    <Described state={state}>
      <div className="mcnb-w-toggles" role="radiogroup" aria-label={accessibleName(state, "Choice")}>
        {labelsOf(state).map((label, option) => (
          <Button
            key={option}
            role="radio"
            aria-checked={option === index}
            variant={option === index ? "default" : "secondary"}
            className={cn("mcnb-w-button", option !== index && buttonTone(state.button_style).className)}
            title={tooltips[option] || undefined}
            disabled={state.disabled === true}
            onClick={() => model.update({ index: option })}
          >
            {label}
          </Button>
        ))}
      </div>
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
