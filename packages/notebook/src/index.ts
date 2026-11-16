/**
 * The MolCrafts playground notebook in React.
 *
 * Mount `<PlaygroundWorkbench>` for the whole app, or `<NotebookView>` /
 * `<DocumentView>` for one document, inside a `<PlaygroundProvider>`.
 * Import `@molcrafts/playground-notebook/styles.css` once, after
 * `@molcrafts/ui/styles.css`.
 */

export { PlaygroundProvider, usePlayground } from "./context.tsx";
export type { NotebookKernel, PlaygroundServices } from "./context.tsx";
export { CommandRegistry, CommandsContext, useCommandRegistry, useCommands } from "./commands.ts";
export type { Command, CommandCategory } from "./commands.ts";
export { PlaygroundWorkbench } from "./workbench/PlaygroundWorkbench.tsx";
export type { PlaygroundWorkbenchProps } from "./workbench/PlaygroundWorkbench.tsx";
export { DocumentView } from "./documents/DocumentView.tsx";
export type { DocumentViewProps } from "./documents/DocumentView.tsx";
export { NotebookView } from "./notebook/NotebookView.tsx";
export type { NotebookViewProps } from "./notebook/NotebookView.tsx";
export { CellClipboard, NotebookActions } from "./notebook/actions.ts";
export type { ViewState } from "./notebook/actions.ts";
export { notebookToScript } from "./notebook/export.ts";
export { FileBrowser } from "./files/FileBrowser.tsx";
export { downloadFile, uploadFile } from "./files/transfer.ts";
export { CodeEditor } from "./editor/CodeEditor.tsx";
export type { CodeEditorHandle, CodeEditorProps } from "./editor/CodeEditor.tsx";
export type { EditorLanguage } from "./editor/extensions.ts";
export { OutputArea } from "./render/OutputArea.tsx";
export { MimeView } from "./render/MimeView.tsx";
export { renderMarkdown } from "./render/markdown.ts";
export { useKernelStatus, useLayout, useNotebook } from "./hooks.ts";
