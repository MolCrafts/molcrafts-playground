/**
 * Widgets that hold widgets: boxes, grid, tabs, accordion and stack, and
 * the Output widget, whose outputs render like a cell's.
 */

import { useMemo } from "react";

import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, cn, Tabs, TabsContent, TabsList, TabsTrigger } from "@molcrafts/ui";
import { outputsOf, type WidgetState } from "@molcrafts/playground-runtime";

import { OutputArea } from "../../render/OutputArea.tsx";
import { num, text } from "../layout.ts";
import { ModelView } from "../ModelView.tsx";
import { toneClass, type ViewProps, type WidgetViewComponent } from "./common.tsx";

function childRefs(state: WidgetState): string[] {
  return Array.isArray(state.children) ? state.children.filter((child): child is string => typeof child === "string") : [];
}

function titlesOf(state: WidgetState, count: number): string[] {
  const titles = Array.isArray(state.titles) ? state.titles.map(text) : [];
  return Array.from({ length: count }, (_, index) => titles[index] || `Page ${index + 1}`);
}

/** `selected_index` as a string key, or "" for none. */
function selectedKey(state: WidgetState): string {
  return typeof state.selected_index === "number" ? String(state.selected_index) : "";
}

const BOX_DIRECTIONS: Readonly<Record<string, string>> = {
  BoxView: "row",
  HBoxView: "row",
  VBoxView: "column",
  GridBoxView: "grid",
};

/**
 * Boxes lay out in the widget's own element, so Layout traits such as
 * `flex_flow` and `grid_template_columns` apply to the box itself.
 */
export function boxFrameClass(viewName: string | null, state: WidgetState): string | null {
  const direction = viewName ? BOX_DIRECTIONS[viewName] : undefined;
  return direction ? cn("mcnb-w-box", `is-${direction}`, toneClass(state.box_style)) : null;
}

function Box({ state }: ViewProps) {
  return childRefs(state).map((ref, index) => <ModelView key={`${ref}-${index}`} modelRef={ref} />);
}

function TabView({ model, state }: ViewProps) {
  const children = childRefs(state);
  const titles = titlesOf(state, children.length);
  const selected = selectedKey(state);
  return (
    <Tabs
      className="mcnb-w-tabs"
      value={selected}
      onValueChange={(value) => model.update({ selected_index: Number(value) })}
    >
      <TabsList>
        {titles.map((title, index) => (
          <TabsTrigger key={index} value={String(index)}>
            {title}
          </TabsTrigger>
        ))}
      </TabsList>
      {children.map((ref, index) => (
        <TabsContent key={`${ref}-${index}`} value={String(index)}>
          <ModelView modelRef={ref} />
        </TabsContent>
      ))}
    </Tabs>
  );
}

function AccordionView({ model, state }: ViewProps) {
  const children = childRefs(state);
  const titles = titlesOf(state, children.length);
  return (
    <Accordion
      type="single"
      collapsible
      className="mcnb-w-accordion"
      value={selectedKey(state)}
      onValueChange={(value) => model.update({ selected_index: value === "" ? null : Number(value) })}
    >
      {children.map((ref, index) => (
        <AccordionItem key={`${ref}-${index}`} value={String(index)}>
          <AccordionTrigger>{titles[index]}</AccordionTrigger>
          <AccordionContent>
            <ModelView modelRef={ref} />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function StackView({ state }: ViewProps) {
  const ref = childRefs(state)[num(state.selected_index, -1)];
  return ref ? <ModelView modelRef={ref} /> : null;
}

function OutputView({ model, state }: ViewProps) {
  // `outputsOf` parses on every call; parse once per `outputs` snapshot.
  const outputs = useMemo(() => outputsOf(model), [model, state.outputs]);
  return (
    <div className="mcnb-w-output">
      <OutputArea outputs={outputs} />
    </div>
  );
}

export const CONTAINER_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  BoxView: Box,
  HBoxView: Box,
  VBoxView: Box,
  GridBoxView: Box,
  TabView,
  AccordionView,
  StackView,
  OutputView,
};
