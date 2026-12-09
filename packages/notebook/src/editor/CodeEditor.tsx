/**
 * A CodeMirror 6 editor as a controlled React component.
 *
 * The view is created once; language, line numbers, wrapping, read-only,
 * extra key bindings and kernel assist live in compartments and are
 * swapped in place. An outside change to `value` (undo of a cell split, a file
 * rewritten by Python) replaces the document without losing focus.
 */

import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap, lineNumbers as lineNumberGutter, placeholder as placeholderText, type KeyBinding } from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import type { Kernel } from "@molcrafts/playground-runtime";

import { baseExtensions, kernelAssist, languageExtension, plainTab, type EditorLanguage } from "./extensions.ts";

/** Line and column of the cursor, both from 1. */
export interface CursorPosition {
  readonly line: number;
  readonly column: number;
}

export interface CodeEditorHandle {
  focus(): void;
  view(): EditorView | null;
}

export interface CodeEditorProps {
  value: string;
  language: EditorLanguage;
  onChange?: (value: string) => void;
  onFocus?: () => void;
  readOnly?: boolean;
  lineNumbers?: boolean;
  /** Wrap long lines instead of scrolling. */
  wrap?: boolean;
  placeholder?: string;
  /** Bindings that win over the editor's own (run keys, cell navigation). */
  keys?: readonly KeyBinding[];
  /** Tab completion and Shift+Tab help. Omit for plain indentation. */
  kernel?: Pick<Kernel, "complete" | "inspect">;
  /** The cursor moved or the editor gained focus. */
  onCursor?: (position: CursorPosition) => void;
  ariaLabel: string;
  className?: string;
  ref?: Ref<CodeEditorHandle>;
}

export function CodeEditor({
  value,
  language,
  onChange,
  onFocus,
  readOnly = false,
  lineNumbers = false,
  wrap = true,
  placeholder,
  keys,
  kernel,
  onCursor,
  ariaLabel,
  className,
  ref,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const compartments = useRef({
    language: new Compartment(),
    readOnly: new Compartment(),
    gutter: new Compartment(),
    wrap: new Compartment(),
    keys: new Compartment(),
    assist: new Compartment(),
    placeholder: new Compartment(),
  }).current;
  const callbacks = useRef({ onChange, onFocus, onCursor });
  callbacks.current = { onChange, onFocus, onCursor };

  useImperativeHandle(ref, () => ({ focus: () => viewRef.current?.focus(), view: () => viewRef.current }), []);

  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          compartments.keys.of(Prec.highest(keymap.of(keys ?? []))),
          compartments.assist.of(kernel ? kernelAssist(kernel) : plainTab),
          baseExtensions(),
          compartments.language.of(languageExtension(language)),
          compartments.readOnly.of(EditorState.readOnly.of(readOnly)),
          compartments.gutter.of(lineNumbers ? lineNumberGutter() : []),
          compartments.wrap.of(wrap ? EditorView.lineWrapping : []),
          compartments.placeholder.of(placeholder ? placeholderText(placeholder) : []),
          EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
            if (update.focusChanged && update.view.hasFocus) callbacks.current.onFocus?.();
            if ((update.selectionSet || update.focusChanged) && update.view.hasFocus) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              callbacks.current.onCursor?.({ line: line.number, column: head - line.from + 1 });
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The view is built once; later prop changes go through compartments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    const head = Math.min(view.state.selection.main.head, value.length);
    view.dispatch({ changes: { from: 0, to: current.length, insert: value }, selection: { anchor: head } });
  }, [value]);

  useReconfigure(viewRef, compartments.language, () => languageExtension(language), [language]);
  useReconfigure(viewRef, compartments.readOnly, () => EditorState.readOnly.of(readOnly), [readOnly]);
  useReconfigure(viewRef, compartments.gutter, () => (lineNumbers ? lineNumberGutter() : []), [lineNumbers]);
  useReconfigure(viewRef, compartments.wrap, () => (wrap ? EditorView.lineWrapping : []), [wrap]);
  useReconfigure(viewRef, compartments.keys, () => Prec.highest(keymap.of(keys ?? [])), [keys]);
  useReconfigure(viewRef, compartments.assist, () => (kernel ? kernelAssist(kernel) : plainTab), [kernel]);
  useReconfigure(viewRef, compartments.placeholder, () => (placeholder ? placeholderText(placeholder) : []), [placeholder]);

  return <div ref={host} className={className} />;
}

function useReconfigure(
  viewRef: { current: EditorView | null },
  compartment: Compartment,
  build: () => Parameters<Compartment["reconfigure"]>[0],
  deps: readonly unknown[],
) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    viewRef.current?.dispatch({ effects: compartment.reconfigure(build()) });
    // `build` closes over the deps listed by the caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
