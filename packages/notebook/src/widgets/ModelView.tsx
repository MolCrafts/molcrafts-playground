/**
 * One widget, drawn by the view its `_view_name` names, inside an element
 * that carries its Layout and `_dom_classes`. A view that throws shows an
 * error in its place instead of taking the notebook down.
 */

import { Component, type ReactNode } from "react";

import { cn } from "@molcrafts/ui";
import type { WidgetModel } from "@molcrafts/playground-runtime";

import { useModelState, useRefState, useWidgetModel } from "./hooks.ts";
import { layoutStyle } from "./layout.ts";
import { ANYWIDGET_VIEWS } from "./views/anywidget.tsx";
import { Unsupported, type WidgetViewComponent } from "./views/common.tsx";
import { boxFrameClass, CONTAINER_VIEWS } from "./views/containers.tsx";
import { DISPLAY_VIEWS } from "./views/display.tsx";
import { INPUT_VIEWS } from "./views/inputs.tsx";
import { PLAY_VIEWS } from "./views/play.tsx";
import { SELECTION_VIEWS } from "./views/selection.tsx";
import { SLIDER_VIEWS } from "./views/sliders.tsx";

const VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  ...SLIDER_VIEWS,
  ...INPUT_VIEWS,
  ...SELECTION_VIEWS,
  ...DISPLAY_VIEWS,
  ...CONTAINER_VIEWS,
  ...PLAY_VIEWS,
};

/** Controls with a description: one row at Jupyter's inline width unless Layout says otherwise. */
const INLINE_VIEWS: ReadonlySet<string> = new Set([
  "IntSliderView",
  "FloatSliderView",
  "FloatLogSliderView",
  "IntRangeSliderView",
  "FloatRangeSliderView",
  "SelectionSliderView",
  "SelectionRangeSliderView",
  "ProgressView",
  "TextView",
  "PasswordView",
  "TextareaView",
  "ComboboxView",
  "IntTextView",
  "FloatTextView",
  "DropdownView",
  "SelectView",
  "SelectMultipleView",
  "ColorPickerView",
  "DatePickerView",
  "LabelView",
]);

function frameClass(model: WidgetModel): string | undefined {
  const name = model.viewName;
  return boxFrameClass(name, model.state) ?? (name && INLINE_VIEWS.has(name) ? "is-inline" : undefined);
}

function viewFor(model: WidgetModel): WidgetViewComponent | null {
  if (model.get("_view_module") === "anywidget") return ANYWIDGET_VIEWS.AnyView ?? null;
  const name = model.viewName;
  return name ? (VIEWS[name] ?? null) : null;
}

class ViewBoundary extends Component<{ name: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <p className="mcnb-output-note" role="alert">
        {this.props.name} failed to draw: {this.state.error}
      </p>
    );
  }
}

function BoundModelView({ model }: { model: WidgetModel }) {
  const state = useModelState(model);
  const layout = useRefState(state.layout);
  const View = viewFor(model);
  const classes = Array.isArray(state._dom_classes) ? state._dom_classes.filter((name) => typeof name === "string") : [];
  return (
    <div className={cn("mcnb-widget", frameClass(model), ...classes)} style={layoutStyle(layout)} data-widget={model.viewName ?? model.modelName}>
      <ViewBoundary name={model.modelName || "Widget"}>
        {View ? <View model={model} state={state} /> : <Unsupported model={model} />}
      </ViewBoundary>
    </div>
  );
}

/** The widget a reference names; nothing until its model arrives. */
export function ModelView({ modelRef }: { modelRef: string }) {
  const model = useWidgetModel(modelRef);
  return model ? <BoundModelView model={model} /> : null;
}

export { BoundModelView };
