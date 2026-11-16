/**
 * CodeMirror pieces shared by cell editors and the text-file editor.
 *
 * Colors come from the design tokens (`var(--…)`) and token classes
 * (`tok-*`) styled in notebook.css, so light and dark follow the page.
 */

import {
  acceptCompletion,
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  completionStatus,
  startCompletion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from "@codemirror/commands";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { EditorState, StateEffect, StateField, type Extension } from "@codemirror/state";
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightSpecialChars,
  keymap,
  showTooltip,
  type Tooltip,
} from "@codemirror/view";
import { classHighlighter } from "@lezer/highlight";

import type { NotebookKernel } from "../context.tsx";
import { parseAnsi } from "../render/ansi.ts";

export type EditorLanguage = "python" | "markdown" | "json" | "text";

export function languageFor(path: string): EditorLanguage {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "py") return "python";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (ext === "json" || ext === "ipynb") return "json";
  return "text";
}

export function languageExtension(language: EditorLanguage): Extension {
  switch (language) {
    case "python":
      return [python(), indentUnit.of("    ")];
    case "markdown":
      return markdown();
    case "json":
      return json();
    default:
      return [];
  }
}

export const editorTheme = EditorView.theme({
  "&": { backgroundColor: "transparent", color: "var(--foreground)", fontSize: "var(--text-body)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "20px" },
  ".cm-content": { padding: "8px 0", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0 12px" },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: "var(--foreground)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--primary-muted)",
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  "&.cm-focused .cm-activeLine": { backgroundColor: "color-mix(in srgb, var(--muted) 60%, transparent)" },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--subtle-foreground)",
    border: "none",
    fontFamily: "var(--font-mono)",
  },
  ".cm-matchingBracket": { backgroundColor: "var(--primary-muted)", outline: "none" },
  ".cm-tooltip": {
    backgroundColor: "var(--popover)",
    color: "var(--popover-foreground)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-control)",
    boxShadow: "var(--elevation-popup)",
  },
  ".cm-tooltip-autocomplete > ul": { fontFamily: "var(--font-mono)", maxHeight: "16em" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: "var(--primary-muted)",
    color: "var(--primary-muted-foreground)",
  },
  ".cm-placeholder": { color: "var(--subtle-foreground)" },
  ".cm-panels": { backgroundColor: "var(--surface)", color: "var(--foreground)" },
});

/** Everything but language, line numbers and read-only, which are compartments. */
export function baseExtensions(): Extension {
  return [
    highlightSpecialChars(),
    history(),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    syntaxHighlighting(classHighlighter),
    EditorView.lineWrapping,
    editorTheme,
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap]),
  ];
}

// ── kernel completion (Tab) ───────────────────────────────────────────────

function kernelCompletions(kernel: Pick<NotebookKernel, "complete">) {
  return async (context: CompletionContext): Promise<CompletionResult | null> => {
    if (!context.explicit) return null;
    const code = context.state.doc.toString();
    const reply = await kernel.complete(code, context.pos);
    if (reply.matches.length === 0) return null;
    return {
      from: reply.cursorStart,
      to: reply.cursorEnd,
      options: reply.matches.map((label, index) => ({ label, type: reply.types[index] ?? undefined })),
      validFor: /^[\w.]*$/,
    };
  };
}

/** Tab: accept an open completion, complete after code, indent at line start. */
function tabCommand(view: EditorView): boolean {
  if (completionStatus(view.state) === "active") return acceptCompletion(view);
  const { head, empty } = view.state.selection.main;
  if (!empty) return indentMore(view);
  const line = view.state.doc.lineAt(head);
  const before = line.text.slice(0, head - line.from);
  if (before.trim() === "") return indentMore(view);
  return startCompletion(view);
}

// ── inspection (Shift+Tab) ────────────────────────────────────────────────

const setInspection = StateEffect.define<Tooltip | null>();

const inspectionField = StateField.define<Tooltip | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) if (effect.is(setInspection)) return effect.value;
    return transaction.docChanged || transaction.selection ? null : value;
  },
  provide: (field) => showTooltip.from(field),
});

function inspectionTooltip(pos: number, text: string): Tooltip {
  return {
    pos,
    above: true,
    create: () => {
      const dom = document.createElement("div");
      dom.className = "mcnb-inspect";
      const pre = document.createElement("pre");
      pre.textContent = parseAnsi(text)
        .map((segment) => segment.text)
        .join("");
      dom.append(pre);
      return { dom };
    },
  };
}

function inspectCommand(kernel: Pick<NotebookKernel, "inspect">) {
  return (view: EditorView): boolean => {
    const { head, empty } = view.state.selection.main;
    if (!empty) return indentLess(view);
    void kernel.inspect(view.state.doc.toString(), head, 0).then((bundle) => {
      const text = bundle?.["text/plain"];
      if (typeof text !== "string" || view.state.selection.main.head !== head) return;
      view.dispatch({ effects: setInspection.of(inspectionTooltip(head, text)) });
    });
    return true;
  };
}

/** Close Shift+Tab help if it is open. Returns whether it was. */
export function closeInspection(view: EditorView): boolean {
  if (!view.state.field(inspectionField, false)) return false;
  view.dispatch({ effects: setInspection.of(null) });
  return true;
}

/** Tab completion and Shift+Tab help from the kernel (Python cells and files). */
export function kernelAssist(kernel: Pick<NotebookKernel, "complete" | "inspect">): Extension {
  return [
    autocompletion({ override: [kernelCompletions(kernel)], activateOnTyping: false, icons: true }),
    inspectionField,
    keymap.of([
      { key: "Escape", run: closeInspection },
      { key: "Tab", run: tabCommand },
      { key: "Shift-Tab", run: inspectCommand(kernel) },
    ]),
  ];
}

/** Tab indents when there is no kernel to ask. */
export const plainTab: Extension = keymap.of([
  { key: "Tab", run: indentMore },
  { key: "Shift-Tab", run: indentLess },
]);

// ── cursor helpers for notebook navigation ───────────────────────────────

export function cursorOffset(view: EditorView): number {
  return view.state.selection.main.head;
}

export function atFirstLine(view: EditorView): boolean {
  const { main } = view.state.selection;
  return main.empty && view.state.doc.lineAt(main.head).number === 1;
}

export function atLastLine(view: EditorView): boolean {
  const { main } = view.state.selection;
  return main.empty && view.state.doc.lineAt(main.head).number === view.state.doc.lines;
}
