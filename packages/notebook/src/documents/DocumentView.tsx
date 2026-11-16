/**
 * What an open tab shows: a notebook, a text editor, an image, or a
 * download prompt for other binary files.
 */

import { ArrowDownloadRegular, EyeRegular, EditRegular } from "@fluentui/react-icons";
import { Button, EmptyState, ToolButton } from "@molcrafts/ui";
import { useMemo, useState } from "react";

import { usePlayground } from "../context.tsx";
import { CodeEditor } from "../editor/CodeEditor.tsx";
import { languageFor } from "../editor/extensions.ts";
import { downloadFile, imageUrl } from "../files/transfer.ts";
import { useEntry, useStoreVersion } from "../hooks.ts";
import { NotebookView } from "../notebook/NotebookView.tsx";
import { renderMarkdown } from "../render/markdown.ts";
import { sanitizeHtml } from "../render/sanitize.ts";

export interface DocumentViewProps {
  path: string;
  active?: boolean;
  onSave?: () => void;
  onCommandPalette?: () => void;
}

export function DocumentView({ path, active = false, onSave, onCommandPalette }: DocumentViewProps) {
  const entry = useEntry(path);
  if (!entry || entry.kind === "directory") {
    return <EmptyState title="Nothing to show" description={`${path} is no longer in the session.`} />;
  }
  if (entry.kind === "notebook") return <NotebookView path={path} active={active} onSave={onSave} onCommandPalette={onCommandPalette} />;
  if (entry.mimetype.startsWith("image/")) return <ImageView path={path} />;
  return <FileView path={path} onSave={onSave} />;
}

function ImageView({ path }: { path: string }) {
  const { store } = usePlayground().session;
  const version = useStoreVersion();
  const src = useMemo(() => {
    void version;
    return imageUrl(store, path);
  }, [store, path, version]);
  return (
    <div className="mcnb-image-view">
      <img src={src} alt={path} />
    </div>
  );
}

function FileView({ path, onSave }: { path: string; onSave?: () => void }) {
  const { session, kernel } = usePlayground();
  const { store } = session;
  const version = useStoreVersion();
  const [preview, setPreview] = useState(false);
  const file = useMemo(() => {
    void version;
    return store.stat(path) ? store.readFile(path) : null;
  }, [store, path, version]);
  const language = languageFor(path);
  const keys = useMemo(
    () => [{ key: "Mod-s", preventDefault: true, run: () => (onSave?.(), true) }],
    [onSave],
  );

  if (!file) return null;
  if (file.format !== "text") {
    return (
      <EmptyState
        title="Binary file"
        description={`${file.mimetype} cannot be shown here. Python can read it from ${path}.`}
        action={
          <Button variant="secondary" onClick={() => downloadFile(store, path)}>
            <ArrowDownloadRegular /> Download
          </Button>
        }
      />
    );
  }

  return (
    <div className="mcnb-file-view">
      {language === "markdown" ? (
        <div className="mcnb-toolbar" role="toolbar" aria-label="Markdown file">
          <ToolButton label={preview ? "Edit the source" : "Show the preview"} onClick={() => setPreview((value) => !value)}>
            {preview ? <EditRegular /> : <EyeRegular />}
          </ToolButton>
        </div>
      ) : null}
      {preview ? (
        <div
          className="mcnb-markdown mcnb-markdown-page"
          dangerouslySetInnerHTML={{ __html: renderMarkdown(file.content, { sanitize: sanitizeHtml }) }}
        />
      ) : (
        <CodeEditor
          className="mcnb-file-editor"
          value={file.content}
          language={language}
          lineNumbers
          keys={keys}
          kernel={language === "python" ? kernel : undefined}
          ariaLabel={`Contents of ${path}`}
          onChange={(text) => store.writeText(path, text)}
        />
      )}
    </div>
  );
}
