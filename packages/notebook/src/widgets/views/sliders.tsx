/**
 * Sliders (int, float, log, range, selection) and progress bars.
 *
 * Every slider is the same control over a list of thumb positions; a spec
 * per model maps positions to traits and back. Log sliders slide over the
 * exponent; selection sliders over the option index.
 */

import { useState, type CSSProperties } from "react";

import { cn, Slider } from "@molcrafts/ui";
import type { WidgetState } from "@molcrafts/playground-runtime";

import { formatNumber } from "../format.ts";
import { useRefState } from "../hooks.ts";
import { num, text } from "../layout.ts";
import { accessibleName, Described, toneClass, type ViewProps, type WidgetViewComponent } from "./common.tsx";

interface SliderSpec {
  readonly positions: (state: WidgetState) => number[];
  readonly bounds: (state: WidgetState) => { min: number; max: number; step: number };
  readonly toState: (positions: readonly number[], state: WidgetState) => WidgetState;
  readonly readout: (positions: readonly number[], state: WidgetState) => string;
}

function pair(value: unknown, fallback: number): [number, number] {
  return Array.isArray(value) ? [num(value[0], fallback), num(value[1], fallback)] : [fallback, fallback];
}

function labelsOf(state: WidgetState): string[] {
  return Array.isArray(state._options_labels) ? state._options_labels.map(text) : [];
}

function format(state: WidgetState, fallback: string): (value: number) => string {
  const spec = typeof state.readout_format === "string" ? state.readout_format : fallback;
  return (value) => formatNumber(value, spec);
}

function numericBounds(integer: boolean) {
  return (state: WidgetState) => {
    const min = num(state.min, 0);
    const max = num(state.max, 100);
    // FloatSlider allows step=None: any value; slide in thousandths of the range.
    const step = num(state.step, integer ? 1 : (max - min) / 1000 || 0.01);
    return { min, max, step };
  };
}

const intOrFloat = (integer: boolean) => (value: number) => (integer ? Math.round(value) : value);

function single(integer: boolean): SliderSpec {
  const cast = intOrFloat(integer);
  return {
    positions: (state) => [num(state.value, 0)],
    bounds: numericBounds(integer),
    toState: ([value = 0]) => ({ value: cast(value) }),
    readout: ([value = 0], state) => format(state, integer ? "d" : ".2f")(value),
  };
}

function range(integer: boolean): SliderSpec {
  const cast = intOrFloat(integer);
  return {
    positions: (state) => pair(state.value, 0),
    bounds: numericBounds(integer),
    toState: ([low = 0, high = 0]) => ({ value: [cast(low), cast(high)] }),
    readout: ([low = 0, high = 0], state) => {
      const show = format(state, integer ? "d" : ".2f");
      return `${show(low)} – ${show(high)}`;
    },
  };
}

const logSlider: SliderSpec = {
  positions: (state) => {
    const value = num(state.value, 1);
    const base = num(state.base, 10);
    return [value > 0 ? Math.log(value) / Math.log(base) : num(state.min, 0)];
  },
  bounds: (state) => ({ min: num(state.min, 0), max: num(state.max, 4), step: num(state.step, 0.1) }),
  toState: ([exponent = 0], state) => ({ value: num(state.base, 10) ** exponent }),
  readout: ([exponent = 0], state) => format(state, ".3g")(num(state.base, 10) ** exponent),
};

const selectionSlider: SliderSpec = {
  positions: (state) => [num(state.index, 0)],
  bounds: (state) => ({ min: 0, max: Math.max(0, labelsOf(state).length - 1), step: 1 }),
  toState: ([index = 0]) => ({ index: Math.round(index) }),
  readout: ([index = 0], state) => labelsOf(state)[Math.round(index)] ?? "",
};

const selectionRangeSlider: SliderSpec = {
  positions: (state) => pair(state.index, 0),
  bounds: selectionSlider.bounds,
  toState: ([low = 0, high = 0]) => ({ index: [Math.round(low), Math.round(high)] }),
  readout: ([low = 0, high = 0], state) => {
    const labels = labelsOf(state);
    return `${labels[Math.round(low)] ?? ""} – ${labels[Math.round(high)] ?? ""}`;
  },
};

function SliderControl({ model, state, spec }: ViewProps & { spec: SliderSpec }) {
  const [draft, setDraft] = useState<number[] | null>(null);
  const style = useRefState(state.style);
  const continuous = state.continuous_update !== false;
  const vertical = state.orientation === "vertical";
  const positions = draft ?? spec.positions(state);
  const { min, max, step } = spec.bounds(state);
  const name = accessibleName(state, "Value");
  const handle = text(style.handle_color);
  return (
    <Described state={state} vertical={vertical}>
      <div className={cn("mcnb-w-slider", vertical && "is-vertical")}>
        <Slider
          value={positions}
          min={min}
          max={Math.max(min, max)}
          step={step > 0 ? step : 1}
          orientation={vertical ? "vertical" : "horizontal"}
          disabled={state.disabled === true}
          thumbLabels={positions.length === 2 ? [`${name}, start`, `${name}, end`] : [name]}
          style={handle ? ({ "--mcnb-w-handle": handle } as CSSProperties) : undefined}
          onValueChange={(next) => {
            if (continuous) model.update(spec.toState(next, state));
            else setDraft(next);
          }}
          onValueCommit={(next) => {
            setDraft(null);
            if (!continuous) model.update(spec.toState(next, state));
          }}
        />
        {state.readout !== false ? <output className="mcnb-w-readout">{spec.readout(positions, state)}</output> : null}
      </div>
    </Described>
  );
}

const sliderView =
  (spec: SliderSpec): WidgetViewComponent =>
  (props) => <SliderControl {...props} spec={spec} />;

function ProgressView({ state }: ViewProps) {
  const style = useRefState(state.style);
  const min = num(state.min, 0);
  const max = num(state.max, 100);
  const value = Math.min(max, Math.max(min, num(state.value, min)));
  const fraction = max > min ? (value - min) / (max - min) : 0;
  const vertical = state.orientation === "vertical";
  const color = text(style.bar_color);
  return (
    <Described state={state} vertical={vertical}>
      <div
        className={cn("mcnb-w-progress", vertical && "is-vertical", toneClass(state.bar_style))}
        role="progressbar"
        aria-label={accessibleName(state, "Progress")}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
      >
        <div
          className="mcnb-w-progress-bar"
          style={{ [vertical ? "height" : "width"]: `${fraction * 100}%`, ...(color ? { background: color } : {}) }}
        />
      </div>
    </Described>
  );
}

export const SLIDER_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  IntSliderView: sliderView(single(true)),
  FloatSliderView: sliderView(single(false)),
  FloatLogSliderView: sliderView(logSlider),
  IntRangeSliderView: sliderView(range(true)),
  FloatRangeSliderView: sliderView(range(false)),
  SelectionSliderView: sliderView(selectionSlider),
  SelectionRangeSliderView: sliderView(selectionRangeSlider),
  ProgressView,
};
