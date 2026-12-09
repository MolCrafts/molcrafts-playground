/**
 * The MolCrafts playground notebook in React, on Fluent UI.
 *
 * A page of its own renders `<PlaygroundTheme>` around a
 * `<PlaygroundProvider>` and `<Workbench>`. A host with its own Fluent
 * provider (the MolVis plugin) renders `<NotebookView>` or `<Workbench>`
 * inside it. No stylesheet is needed: every style is Griffel.
 */

export { PlaygroundProvider, usePlayground, useOptionalPlayground } from "./context.tsx";
export type { PlaygroundServices } from "./context.tsx";
export { SettingsStore, parseRequirements, readSettings, CODE_FONT_SIZES } from "./settings.ts";
export type { Settings, SettingsStorage, ThemePreference } from "./settings.ts";
export { darkTheme, lightTheme, teal } from "./theme/brand.ts";
export { PlaygroundTheme, useDarkMode } from "./theme/PlaygroundTheme.tsx";
export { Workbench } from "./workbench/Workbench.tsx";
export type { WorkbenchProps } from "./workbench/Workbench.tsx";
export { CommandRegistry, CommandsContext, useCommandRegistry, useCommands } from "./commands.ts";
export type { Command, CommandCategory } from "./commands.ts";
export { NotebookView } from "./notebook/NotebookView.tsx";
export type { NotebookViewProps } from "./notebook/NotebookView.tsx";
export { CellClipboard, NotebookActions } from "./notebook/actions.ts";
export type { ViewState } from "./notebook/actions.ts";
export { notebookToScript } from "./notebook/export.ts";
export { DocumentView } from "./documents/DocumentView.tsx";
export { downloadFile, uploadFile } from "./files/transfer.ts";
export { CodeEditor } from "./editor/CodeEditor.tsx";
export type { CodeEditorHandle, CodeEditorProps, CursorPosition } from "./editor/CodeEditor.tsx";
export type { EditorLanguage } from "./editor/extensions.ts";
export { OutputArea } from "./render/OutputArea.tsx";
export { MimeView } from "./render/MimeView.tsx";
export { renderMarkdown } from "./render/markdown.ts";
export { useKernel, useLayout, useNotebook, useSettings } from "./hooks.ts";
