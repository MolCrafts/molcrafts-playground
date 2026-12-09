/**
 * An anywidget view: a host element the module's `render` draws into.
 * A new `_esm` (hot reload, or a re-run cell) renders again from scratch.
 */

import { useEffect, useRef, useState } from "react";

import { makeStyles } from "@fluentui/react-components";

import { initializeOnce, loadModule, runCleanup, scopedModel } from "../anywidget.ts";
import { useWidgetManager } from "../hooks.ts";
import { text } from "../layout.ts";
import { Note, type ViewProps, type WidgetViewComponent } from "./common.tsx";

const useAnyStyles = makeStyles({
  host: { minWidth: 0 },
});

/** `_css` as a stylesheet in the document while the view is mounted. */
function useWidgetCss(css: string): void {
  useEffect(() => {
    if (!css.trim()) return undefined;
    const isUrl = /^(https?:)?\/\//.test(css.trim());
    const node = isUrl ? Object.assign(document.createElement("link"), { rel: "stylesheet", href: css.trim() }) : document.createElement("style");
    if (!isUrl) node.textContent = css;
    document.head.append(node);
    return () => node.remove();
  }, [css]);
}

function AnyView({ model, state }: ViewProps) {
  const styles = useAnyStyles();
  const manager = useWidgetManager();
  const host = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const esm = text(state._esm);
  useWidgetCss(text(state._css));

  useEffect(() => {
    const el = host.current;
    if (!el || !esm) return undefined;
    let cancelled = false;
    let cleanup: unknown;
    const scope = scopedModel(model, manager);
    setError(null);
    (async () => {
      const module = await loadModule(esm);
      await initializeOnce(model, esm, module, manager);
      if (cancelled || !module.render) return;
      cleanup = await module.render({ model: scope.model, el, experimental: {} });
      // Unmounted while render was still running.
      if (cancelled) await runCleanup(cleanup);
    })().catch((err: unknown) => {
      if (!cancelled) setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
      scope.dispose();
      void runCleanup(cleanup);
      el.replaceChildren();
    };
  }, [model, manager, esm]);

  return (
    <>
      <div ref={host} className={styles.host} />
      {error ? <Note error>anywidget failed: {error}</Note> : null}
    </>
  );
}

export const ANYWIDGET_VIEWS: Readonly<Record<string, WidgetViewComponent>> = { AnyView };
