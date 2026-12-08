/**
 * A widget-view output. Loaded on demand, so pages that never show a
 * widget do not download the views.
 *
 * Without its model (the page reloaded or the kernel restarted) the
 * output shows its text form; a widget Python closed shows nothing.
 */

import type { ReactNode } from "react";

import { useWidgetManager, useWidgetModel } from "./hooks.ts";
import { BoundModelView } from "./ModelView.tsx";
import { Note } from "./views/common.tsx";

export default function WidgetOutput({ modelId, fallback }: { modelId: string; fallback: ReactNode }) {
  const manager = useWidgetManager();
  const model = useWidgetModel(modelId);
  if (model) return <BoundModelView model={model} />;
  if (manager?.wasClosed(modelId)) return null;
  return (
    <>
      {fallback}
      <Note>Widget not connected. Run the cell to bring it back.</Note>
    </>
  );
}
