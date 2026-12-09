/**
 * Sliders (int, float, log, range, selection) and progress bars.
 *
 * Every slider is the same control over a list of thumb positions; a spec
 * per model maps positions to traits and back. Log sliders slide over the
 * exponent; selection sliders over the option index.
 *
 * Range sliders: Fluent's Slider has one thumb and Fluent has no range
 * slider, so a range is two linked Fluent Sliders over the same full
 * `[min, max]` scale, stacked (side by side when vertical), "start" above
 * "end". Each keeps the order: the start cannot pass the end and the end
 * cannot pass the start; a drag past the other thumb stops there.
 */

import { useId, useRef, useState } from "react";

import { makeStyles, mergeClasses, ProgressBar, Slider, sliderCSSVars, Text, tokens, type ProgressBarProps } from "@fluentui/react-components";
import type { WidgetState } from "@molcrafts/playground-runtime";

import { formatNumber } from "../format.ts";
import { useRefState } from "../hooks.ts";
import { num, text } from "../layout.ts";
import { accessibleName, Described, toneOf, type ViewProps, type WidgetViewComponent } from "./common.tsx";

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

/** Positions after thumb `index` moved to `value`; a range keeps start ≤ end. */
function moved(positions: readonly number[], index: number, value: number): number[] {
  if (positions.length !== 2) return [value];
  const [low = value, high = value] = positions;
  return index === 0 ? [Math.min(value, high), high] : [low, Math.max(value, low)];
}

const VERTICAL_HEIGHT = "200px";

const useSliderStyles = makeStyles({
  control: { flex: "1 1 auto", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalM, minWidth: 0, width: "100%" },
  vertical: { flexDirection: "column", gap: tokens.spacingVerticalS, height: VERTICAL_HEIGHT, width: "auto" },
  thumbs: { flex: "1 1 auto", display: "flex", flexDirection: "column", minWidth: 0 },
  thumbsVertical: { flexDirection: "row", minHeight: 0, gap: tokens.spacingHorizontalS },
  slider: { flex: "1 1 auto", minWidth: 0 },
  sliderVertical: { minHeight: 0, height: "100%" },
  readout: {
    flex: "none",
    minWidth: "48px",
    fontFamily: tokens.fontFamilyMonospace,
    fontVariantNumeric: "tabular-nums",
    color: tokens.colorNeutralForeground3,
    whiteSpace: "nowrap",
  },
  readoutVertical: { minWidth: 0, textAlign: "center" },
});

function SliderControl({ model, state, spec }: ViewProps & { spec: SliderSpec }) {
  const styles = useSliderStyles();
  const firstId = useId();
  const [draft, setDraft] = useState<number[] | null>(null);
  // The latest uncommitted positions, for the commit that follows in the same gesture.
  const pending = useRef<number[] | null>(null);
  const style = useRefState(state.style);
  const continuous = state.continuous_update !== false;
  const vertical = state.orientation === "vertical";
  const positions = draft ?? spec.positions(state);
  const { min, max, step } = spec.bounds(state);
  const name = accessibleName(state, "Value");
  const handle = text(style.handle_color);
  const disabled = state.disabled === true;
  const isRange = positions.length === 2;
  const readout = spec.readout(positions, state);

  const change = (index: number, value: number) => {
    const next = moved(positions, index, value);
    if (continuous) {
      model.update(spec.toState(next, state));
      return;
    }
    pending.current = next;
    setDraft(next);
  };
  const commit = () => {
    const next = pending.current;
    if (next === null) return;
    pending.current = null;
    setDraft(null);
    model.update(spec.toState(next, state));
  };

  const thumb = (position: number, index: number) => (
    <Slider
      key={index}
      id={index === 0 ? firstId : undefined}
      size="small"
      className={mergeClasses(styles.slider, vertical && styles.sliderVertical)}
      value={position}
      min={min}
      max={Math.max(min, max)}
      step={step > 0 ? step : 1}
      vertical={vertical}
      disabled={disabled}
      aria-label={isRange ? `${name}, ${index === 0 ? "start" : "end"}` : name}
      aria-valuetext={isRange ? undefined : readout}
      style={handle && !disabled ? { [sliderCSSVars.sliderThumbColorVar]: handle } : undefined}
      onChange={(_, data) => change(index, data.value)}
      onPointerUp={commit}
      onKeyUp={commit}
      onBlur={commit}
    />
  );

  return (
    <Described state={state} vertical={vertical} labelFor={isRange ? firstId : undefined}>
      <div className={mergeClasses(styles.control, vertical && styles.vertical)}>
        {isRange ? (
          <div className={mergeClasses(styles.thumbs, vertical && styles.thumbsVertical)}>{positions.map(thumb)}</div>
        ) : (
          thumb(positions[0] ?? min, 0)
        )}
        {state.readout !== false ? (
          <Text size={200} className={mergeClasses(styles.readout, vertical && styles.readoutVertical)}>
            {readout}
          </Text>
        ) : null}
      </div>
    </Described>
  );
}

const sliderView =
  (spec: SliderSpec): WidgetViewComponent =>
  (props) => <SliderControl {...props} spec={spec} />;

/** `bar_style` on Fluent's ProgressBar colors; Fluent has no info color, so info is the brand bar like primary. */
const PROGRESS_COLORS: Readonly<Record<string, ProgressBarProps["color"]>> = {
  primary: "brand",
  info: "brand",
  success: "success",
  warning: "warning",
  danger: "error",
};

const PROGRESS_LENGTH = "160px";

const useProgressStyles = makeStyles({
  horizontal: { flex: "1 1 auto", minWidth: 0 },
  // Fluent's ProgressBar is horizontal only: a vertical bar is the same bar turned a quarter, filling upwards.
  verticalFrame: { position: "relative", flex: "none", width: "4px", height: PROGRESS_LENGTH },
  vertical: {
    position: "absolute",
    left: 0,
    top: "100%",
    width: PROGRESS_LENGTH,
    transformOrigin: "top left",
    transform: "rotate(-90deg)",
  },
});

function ProgressView({ state }: ViewProps) {
  const styles = useProgressStyles();
  const style = useRefState(state.style);
  const min = num(state.min, 0);
  const max = num(state.max, 100);
  const value = Math.min(max, Math.max(min, num(state.value, min)));
  const vertical = state.orientation === "vertical";
  const color = text(style.bar_color);
  const tone = toneOf(state.bar_style);
  const bar = (
    <ProgressBar
      thickness="large"
      className={vertical ? styles.vertical : styles.horizontal}
      value={max > min ? value - min : 0}
      max={max > min ? max - min : 1}
      color={tone ? PROGRESS_COLORS[tone] : undefined}
      bar={color ? { style: { backgroundColor: color } } : undefined}
      aria-label={accessibleName(state, "Progress")}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
    />
  );
  return (
    <Described state={state} vertical={vertical}>
      {vertical ? <div className={styles.verticalFrame}>{bar}</div> : bar}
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
