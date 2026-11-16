/**
 * One display bundle, drawn with its richest MIME type. A widget view comes
 * first when the page has a widget manager.
 */

import { lazy, Suspense, useMemo } from "react";

import { WIDGET_VIEW_MIME, widgetViewModelId, type JsonObject, type MimeBundle } from "@molcrafts/playground-runtime";

import { useOptionalPlayground } from "../context.tsx";

import { AnsiText } from "./AnsiText.tsx";
import { JsonView } from "./JsonView.tsx";
import { renderLatex, renderMarkdown } from "./markdown.ts";
import { mimeText, preferredMimeType } from "./mime.ts";
import { sanitizeHtml, sanitizeSvg } from "./sanitize.ts";

function Html({ html, className }: { html: string; className: string }) {
  // Sanitized above; React needs the raw-HTML escape hatch to mount it.
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function imageSize(metadata: JsonObject, mime: string): { width?: number; height?: number } {
  const entry = metadata[mime];
  if (!entry || typeof entry !== "object") return {};
  const { width, height } = entry as Record<string, unknown>;
  return {
    width: typeof width === "number" ? width : undefined,
    height: typeof height === "number" ? height : undefined,
  };
}

const WidgetOutput = lazy(() => import("../widgets/WidgetOutput.tsx"));

/** The bundle without its widget view: what shows while, or instead of, the widget. */
function withoutWidget(bundle: MimeBundle): MimeBundle {
  const { [WIDGET_VIEW_MIME]: _view, ...rest } = bundle;
  return rest;
}

export function MimeView({ bundle, metadata = {} }: { bundle: MimeBundle; metadata?: JsonObject }) {
  const widgets = useOptionalPlayground()?.widgets;
  const modelId = widgets ? widgetViewModelId(bundle) : null;
  if (modelId) {
    const fallback = <StaticMimeView bundle={withoutWidget(bundle)} metadata={metadata} />;
    return (
      <Suspense fallback={fallback}>
        <WidgetOutput modelId={modelId} fallback={fallback} />
      </Suspense>
    );
  }
  return <StaticMimeView bundle={bundle} metadata={metadata} />;
}

function StaticMimeView({ bundle, metadata }: { bundle: MimeBundle; metadata: JsonObject }) {
  const mime = preferredMimeType(bundle);
  const value = mime ? bundle[mime] : undefined;
  const html = useMemo(() => {
    if (mime === "text/html") return sanitizeHtml(mimeText(value));
    if (mime === "text/markdown") return renderMarkdown(mimeText(value), { sanitize: sanitizeHtml });
    if (mime === "image/svg+xml") return sanitizeSvg(mimeText(value));
    if (mime === "text/latex") return renderLatex(mimeText(value));
    return null;
  }, [mime, value]);

  if (!mime) return <p className="mcnb-output-note">No renderer for {Object.keys(bundle).join(", ")}.</p>;
  if (html !== null) {
    const kind = mime === "text/markdown" ? "mcnb-markdown" : mime === "image/svg+xml" ? "mcnb-svg" : "mcnb-html";
    return <Html html={html} className={kind} />;
  }
  if (mime.startsWith("image/")) {
    const size = imageSize(metadata, mime);
    return <img className="mcnb-image" alt="" src={`data:${mime};base64,${mimeText(value).trim()}`} {...size} />;
  }
  if (mime === "application/json") return <JsonView value={value} />;
  return <AnsiText text={mimeText(value)} />;
}
