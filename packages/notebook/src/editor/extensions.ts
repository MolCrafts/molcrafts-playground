/**
 * CodeMirror pieces shared by cell editors and the text-file editor.
 *
 * Colors are Fluent tokens (`var(--colorNeutralForeground1)` and the
 * palette), so light and dark follow the provider, also inside a shadow
 * root. Syntax colors use the Fluent palette foregrounds.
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
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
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
import { tokens } from "@fluentui/react-components";
import { tags } from "@lezer/highlight";

import type { Kernel } from "@molcrafts/playground-runtime";

import { parseAnsi } from "../render/ansi.ts";
import { CODE_FONT_SIZE } from "../render/styles.ts";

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
  "&": { backgroundColor: "transparent", color: tokens.colorNeutralForeground1, fontSize: CODE_FONT_SIZE },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: tokens.fontFamilyMonospace, lineHeight: "1.5" },
  ".cm-content": { padding: `${tokens.spacingVerticalS} 0`, caretColor: tokens.colorNeutralForeground1 },
  ".cm-line": { padding: `0 ${tokens.spacingHorizontalM}` },
  ".cm-cursor, .cm-dropCursor": { borderLeftColor: tokens.colorNeutralForeground1 },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: tokens.colorBrandBackground2,
  },
  ".cm-activeLine": { backgroundColor: "transparent" },
  "&.cm-focused .cm-activeLine": { backgroundColor: tokens.colorSubtleBackgroundHover },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground4,
    border: "none",
    fontFamily: tokens.fontFamilyMonospace,
  },
  ".cm-matchingBracket": { backgroundColor: tokens.colorBrandBackground2, outline: "none" },
  ".cm-searchMatch": { backgroundColor: tokens.colorPaletteYellowBackground2 },
  ".cm-tooltip": {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground1,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorTransparentStroke}`,
    borderRadius: tokens.borderRadiusMedium,
    boxShadow: tokens.shadow16,
    overflow: "hidden",
  },
  ".cm-tooltip-autocomplete > ul": { fontFamily: tokens.fontFamilyMonospace, maxHeight: "16em" },
  ".cm-tooltip-autocomplete > ul > li": { padding: `${tokens.spacingVerticalXXS} ${tokens.spacingHorizontalS}` },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
    backgroundColor: tokens.colorSubtleBackgroundSelected,
    color: tokens.colorNeutralForeground1,
  },
  ".cm-completionIcon": { color: tokens.colorNeutralForeground3 },
  ".cm-placeholder": { color: tokens.colorNeutralForeground4 },
  ".cm-panels": { backgroundColor: tokens.colorNeutralBackground2, color: tokens.colorNeutralForeground1 },
  ".playground-inspect": { maxWidth: "min(640px, 90vw)", maxHeight: "40vh", overflow: "auto" },
  ".playground-inspect pre": {
    margin: 0,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: "pre-wrap",
  },
});

/** Python, Markdown and JSON colors from the Fluent palette. */
export const editorHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.operatorKeyword, tags.definitionKeyword, tags.moduleKeyword], color: tokens.colorPaletteBerryForeground1 },
  { tag: [tags.string, tags.special(tags.string), tags.regexp], color: tokens.colorPaletteRedForeground1 },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: tokens.colorPaletteGreenForeground1 },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: tokens.colorNeutralForeground3, fontStyle: "italic" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: tokens.colorPaletteMarigoldForeground1 },
  { tag: [tags.definition(tags.variableName), tags.definition(tags.function(tags.variableName))], color: tokens.colorPaletteBlueForeground2 },
  { tag: [tags.className, tags.typeName, tags.namespace], color: tokens.colorPaletteTealForeground2 },
  { tag: [tags.self, tags.special(tags.variableName)], color: tokens.colorPaletteBlueForeground2 },
  { tag: tags.heading, fontWeight: "600", color: tokens.colorNeutralForeground1 },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strong, fontWeight: "600" },
  { tag: [tags.link, tags.url], color: tokens.colorBrandForegroundLink },
  { tag: tags.propertyName, color: tokens.colorPaletteBlueForeground2 },
  { tag: tags.invalid, color: tokens.colorStatusDangerForeground1 },
]);

/** Everything but language, line numbers, wrapping and read-only, which are compartments. */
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
    syntaxHighlighting(editorHighlight),
    editorTheme,
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...completionKeymap]),
  ];
}

// ── kernel completion (Tab) ───────────────────────────────────────────────

/** The kernel calls the editor uses. */
export type KernelAssist = Pick<Kernel, "complete" | "inspect">;

function kernelCompletions(kernel: Pick<Kernel, "complete">) {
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
      dom.className = "playground-inspect";
      const pre = document.createElement("pre");
      pre.textContent = parseAnsi(text)
        .map((segment) => segment.text)
        .join("");
      dom.append(pre);
      return { dom };
    },
  };
}

function inspectCommand(kernel: Pick<Kernel, "inspect">) {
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
export function kernelAssist(kernel: KernelAssist): Extension {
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
