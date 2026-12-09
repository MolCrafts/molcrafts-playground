/**
 * Read-only widgets: Label, HTML, HTMLMath, and Image / Audio / Video.
 * HTML is sanitized like any HTML output. Media bytes arrive as binary
 * buffers and are shown through object URLs.
 */

import { useEffect, useMemo, useState } from "react";

import { makeStyles, mergeClasses, Text } from "@fluentui/react-components";

import { renderHtmlMath } from "../../render/markdown.ts";
import { sanitizeHtml } from "../../render/sanitize.ts";
import { useProseStyles } from "../../render/styles.ts";
import { cssLength, text } from "../layout.ts";
import { Described, type ViewProps, type WidgetViewComponent } from "./common.tsx";

const useDisplayStyles = makeStyles({
  label: { minWidth: 0 },
  html: { minWidth: 0 },
  media: { display: "block", maxWidth: "100%" },
  image: { height: "auto" },
});

function LabelView({ state }: ViewProps) {
  const styles = useDisplayStyles();
  return (
    <Described state={state}>
      <Text block truncate wrap={false} className={styles.label}>
        {text(state.value)}
      </Text>
    </Described>
  );
}

function HtmlView({ state, math }: ViewProps & { math: boolean }) {
  const styles = useDisplayStyles();
  const prose = useProseStyles();
  const source = text(state.value);
  const html = useMemo(() => (math ? renderHtmlMath(source, sanitizeHtml) : sanitizeHtml(source)), [source, math]);
  return (
    <Described state={state}>
      {/* Sanitized above; React needs the raw-HTML escape hatch to mount it. */}
      <div className={mergeClasses(prose.prose, styles.html)} dangerouslySetInnerHTML={{ __html: html }} />
    </Described>
  );
}

const MEDIA_TYPE: Readonly<Record<string, string>> = { svg: "image/svg+xml", jpg: "image/jpeg", mp3: "audio/mpeg" };

/** An object URL for the widget's bytes, or the URL itself for `format="url"`. */
function useMediaUrl(kind: "image" | "audio" | "video", value: unknown, format: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!(value instanceof DataView) || value.byteLength === 0) {
      setUrl(null);
      return undefined;
    }
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (format === "url") {
      setUrl(new TextDecoder().decode(bytes));
      return undefined;
    }
    const type = MEDIA_TYPE[format] ?? `${kind}/${format || (kind === "image" ? "png" : "mp4")}`;
    // A copy: Blob refuses a view of a SharedArrayBuffer.
    const href = URL.createObjectURL(new Blob([bytes.slice()], { type }));
    setUrl(href);
    return () => URL.revokeObjectURL(href);
  }, [kind, value, format]);
  return url;
}

function MediaView({ state, kind }: ViewProps & { kind: "image" | "audio" | "video" }) {
  const styles = useDisplayStyles();
  const src = useMediaUrl(kind, state.value, text(state.format));
  if (!src) return null;
  const size = { width: cssLength(state.width), height: cssLength(state.height) };
  if (kind === "image") return <img className={mergeClasses(styles.media, styles.image)} alt="" src={src} style={size} />;
  const flags = {
    autoPlay: state.autoplay === true,
    loop: state.loop === true,
    controls: state.controls !== false,
  };
  if (kind === "audio") return <audio className={styles.media} src={src} {...flags} />;
  return <video className={styles.media} src={src} style={size} {...flags} />;
}

export const DISPLAY_VIEWS: Readonly<Record<string, WidgetViewComponent>> = {
  LabelView,
  HTMLView: (props) => <HtmlView {...props} math={false} />,
  HTMLMathView: (props) => <HtmlView {...props} math />,
  ImageView: (props) => <MediaView {...props} kind="image" />,
  AudioView: (props) => <MediaView {...props} kind="audio" />,
  VideoView: (props) => <MediaView {...props} kind="video" />,
};
