/**
 * Widgets that hold widgets: boxes, grid, tabs, accordion and stack, and
 * the Output widget, whose outputs render like a cell's.
 */

import { useId, useMemo } from "react";

import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  makeStyles,
  mergeClasses,
  shorthands,
  Tab,
  TabList,
  tokens,
} from "@fluentui/react-components";
import { outputsOf, type WidgetState } from "@molcrafts/playground-runtime";

import { OutputArea } from "../../render/OutputArea.tsx";
import { num, text } from "../layout.ts";
import { ModelView } from "../ModelView.tsx";
import { toneOf, useBorderTone, type ViewProps, type WidgetViewComponent } from "./common.tsx";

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

type BoxDirection = "row" | "column" | "grid";

const BOX_DIRECTIONS: Readonly<Record<string, BoxDirection>> = {
  BoxView: "row",
  HBoxView: "row",
  VBoxView: "column",
  GridBoxView: "grid",
};

const useBoxStyles = makeStyles({
  // Widgets in a row keep their width; the output scrolls sideways, as in Jupyter. Layout `flex` overrides this.
  row: { display: "flex", flexFlow: "row nowrap", alignItems: "stretch", gap: tokens.spacingHorizontalS, "> *": { flexShrink: 0 } },
  column: { display: "flex", flexFlow: "column nowrap", alignItems: "flex-start", gap: tokens.spacingVerticalS },
  grid: { display: "grid", gap: tokens.spacingVerticalS },
  toned: {
    padding: tokens.spacingHorizontalS,
    ...shorthands.borderWidth(tokens.strokeWidthThin),
    ...shorthands.borderStyle("solid"),
    borderRadius: tokens.borderRadiusMedium,
  },
});

/**
 * Boxes lay out in the widget's own element, so Layout traits such as
 * `flex_flow` and `grid_template_columns` apply to the box itself. Null
 * for a widget that is not a box.
 */
export function useBoxFrameClass(viewName: string | null, state: WidgetState): string | null {
  const styles = useBoxStyles();
  const tone = useBorderTone(state.box_style);
  const direction = viewName ? BOX_DIRECTIONS[viewName] : undefined;
  if (!direction) return null;
  return mergeClasses(styles[direction], toneOf(state.box_style) !== null && styles.toned, tone);
}

const useContainerStyles = makeStyles({
  full: { width: "100%", minWidth: 0 },
  panel: { paddingTop: tokens.spacingVerticalS },
  accordion: { borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
});

function Box({ state }: ViewProps) {
  return childRefs(state).map((ref, index) => <ModelView key={`${ref}-${index}`} modelRef={ref} />);
}

/** Fluent's TabList has no panels: the selected child is drawn beneath it. */
function TabView({ model, state }: ViewProps) {
  const styles = useContainerStyles();
  const tabId = useId();
  const children = childRefs(state);
  const titles = titlesOf(state, children.length);
  const selected = selectedKey(state);
  const ref = selected === "" ? undefined : children[Number(selected)];
  return (
    <div className={styles.full}>
      <TabList size="small" selectedValue={selected} onTabSelect={(_, data) => model.update({ selected_index: Number(data.value) })}>
        {titles.map((title, index) => (
          <Tab key={index} id={`${tabId}-${index}`} value={String(index)}>
            {title}
          </Tab>
        ))}
      </TabList>
      {ref ? (
        <div className={styles.panel} role="tabpanel" aria-labelledby={`${tabId}-${selected}`}>
          <ModelView key={`${ref}-${selected}`} modelRef={ref} />
        </div>
      ) : null}
    </div>
  );
}

function AccordionView({ model, state }: ViewProps) {
  const styles = useContainerStyles();
  const children = childRefs(state);
  const titles = titlesOf(state, children.length);
  const selected = selectedKey(state);
  return (
    <Accordion
      collapsible
      className={mergeClasses(styles.full, styles.accordion)}
      openItems={selected === "" ? [] : [selected]}
      onToggle={(_, data) => {
        const open = data.openItems[0];
        model.update({ selected_index: open === undefined ? null : Number(open) });
      }}
    >
      {children.map((ref, index) => (
        <AccordionItem key={`${ref}-${index}`} value={String(index)}>
          <AccordionHeader size="small">{titles[index]}</AccordionHeader>
          <AccordionPanel>
            <ModelView modelRef={ref} />
          </AccordionPanel>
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
  const styles = useContainerStyles();
  // `outputsOf` parses on every call; parse once per `outputs` snapshot.
  const outputs = useMemo(() => outputsOf(model), [model, state.outputs]);
  return (
    <div className={styles.full}>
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
