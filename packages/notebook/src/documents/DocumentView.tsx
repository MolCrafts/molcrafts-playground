/**
 * What an open tab shows: a notebook, a text editor (with a preview for
 * Markdown), an image, or a download for other binary files.
 */

import { Body1, Button, makeStyles, mergeClasses, Toolbar, tokens } from "@fluentui/react-components";
import { ArrowDownload20Regular, Edit20Regular, Eye20Regular } from "@fluentui/react-icons";
import { useMemo, useState } from "react";

import { usePlayground } from "../context.tsx";
import { CodeEditor } from "../editor/CodeEditor.tsx";
import { languageFor } from "../editor/extensions.ts";
import { downloadFile, imageUrl } from "../files/transfer.ts";
import { useEntry, useSettings, useStoreVersion } from "../hooks.ts";
import { NotebookView } from "../notebook/NotebookView.tsx";
import { renderMarkdown } from "../render/markdown.ts";
import { sanitizeHtml } from "../render/sanitize.ts";
import { useProseStyles } from "../render/styles.ts";
import { IconCommand } from "../workbench/controls.tsx";

const useStyles = makeStyles({
  center: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalL,
    textAlign: "center",
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground2,
  },
  file: { flex: 1, minHeight: 0, display: "flex", flexDirection: "column", backgroundColor: tokens.colorNeutralBackground1 },
  toolbar: { flexShrink: 0, borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`, paddingInline: tokens.spacingHorizontalS },
  editor: { flex: 1, minHeight: 0, overflow: "auto" },
  preview: { flex: 1, minHeight: 0, overflowY: "auto" },
  page: { boxSizing: "border-box", maxWidth: "920px", marginInline: "auto", padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}` },
  image: { flex: 1, minHeight: 0, overflow: "auto", display: "grid", placeItems: "center", padding: tokens.spacingHorizontalL, backgroundColor: tokens.colorNeutralBackground2 },
  img: { maxWidth: "100%", height: "auto" },
});

export function DocumentView({ path, active }: { path: string; active: boolean }) {
  const styles = useStyles();
  const entry = useEntry(path);
  if (!entry || entry.kind === "directory") {
    return (
      <div className={styles.center}>
        <Body1>{path} was renamed or deleted.</Body1>
      </div>
    );
  }
  if (entry.kind === "notebook") return <NotebookView path={path} active={active} />;
  if (entry.mimetype.startsWith("image/")) return <ImageView path={path} />;
  return <FileView path={path} />;
}

function ImageView({ path }: { path: string }) {
  const styles = useStyles();
  const { store } = usePlayground().workspace;
  const version = useStoreVersion();
  const src = useMemo(() => {
    void version;
    return imageUrl(store, path);
  }, [store, path, version]);
  return (
    <div className={styles.image}>
      <img className={styles.img} src={src} alt={path} />
    </div>
  );
}

function FileView({ path }: { path: string }) {
  const styles = useStyles();
  const prose = useProseStyles();
  const { workspace, kernel } = usePlayground();
  const { store } = workspace;
  const { wrapLines } = useSettings();
  const version = useStoreVersion();
  const [preview, setPreview] = useState(false);
  const file = useMemo(() => {
    void version;
    return store.stat(path) ? store.readFile(path) : null;
  }, [store, path, version]);
  const language = languageFor(path);

  if (!file) return null;
  if (file.format !== "text") {
    return (
      <div className={styles.center}>
        <Body1>{`${path.split("/").pop()} is a binary file. Python can read it from ${path}.`}</Body1>
        <Button size="small" appearance="primary" icon={<ArrowDownload20Regular />} onClick={() => downloadFile(store, path)}>
          Download
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.file}>
      {language === "markdown" ? (
        <Toolbar size="small" className={styles.toolbar} aria-label="Markdown file">
          <IconCommand
            label={preview ? "Edit the source" : "Show the preview"}
            icon={preview ? <Edit20Regular /> : <Eye20Regular />}
            onClick={() => setPreview((value) => !value)}
          />
        </Toolbar>
      ) : null}
      {preview ? (
        <div className={styles.preview}>
          <div
            className={mergeClasses(prose.prose, styles.page)}
            // Sanitized in `renderMarkdown`.
            dangerouslySetInnerHTML={{ __html: renderMarkdown(file.content, { sanitize: sanitizeHtml }) }}
          />
        </div>
      ) : (
        <CodeEditor
          className={styles.editor}
          value={file.content}
          language={language}
          lineNumbers
          wrap={wrapLines}
          kernel={language === "python" ? kernel : undefined}
          ariaLabel={`Contents of ${path}`}
          onChange={(text) => store.writeText(path, text)}
        />
      )}
    </div>
  );
}
