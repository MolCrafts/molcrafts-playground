/**
 * A CodeMirror 6 editor as a controlled React component.
 *
 * The view is created once; language, line numbers, read-only, extra key
 * bindings and kernel assist live in compartments and are swapped in
 * place. An outside change to `value` (undo of a cell split, a file
 * rewritten by Python) replaces the document without losing focus.
 */

import { Compartment, EditorState, Prec } from "@codemirror/state";
import { EditorView, keymap, lineNumbers as lineNumberGutter, placeholder as placeholderText, type KeyBinding } from "@codemirror/view";
import { useEffect, useImperativeHandle, useRef, type Ref } from "react";

import type { NotebookKernel } from "../context.tsx";
import { baseExtensions, kernelAssist, languageExtension, plainTab, type EditorLanguage } from "./extensions.ts";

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
  placeholder?: string;
  /** Bindings that win over the editor's own (run keys, cell navigation). */
  keys?: readonly KeyBinding[];
  /** Tab completion and Shift+Tab help. Omit for plain indentation. */
  kernel?: Pick<NotebookKernel, "complete" | "inspect">;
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
  placeholder,
  keys,
  kernel,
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
    keys: new Compartment(),
    assist: new Compartment(),
    placeholder: new Compartment(),
  }).current;
  const callbacks = useRef({ onChange, onFocus });
  callbacks.current = { onChange, onFocus };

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
          compartments.placeholder.of(placeholder ? placeholderText(placeholder) : []),
          EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
            if (update.focusChanged && update.view.hasFocus) callbacks.current.onFocus?.();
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
  useReconfigure(viewRef, compartments.keys, () => Prec.highest(keymap.of(keys ?? [])), [keys]);
  useReconfigure(viewRef, compartments.assist, () => (kernel ? kernelAssist(kernel) : plainTab), [kernel]);
  useReconfigure(viewRef, compartments.placeholder, () => (placeholder ? placeholderText(placeholder) : []), [placeholder]);

  return <div ref={host} className={className ? `mcnb-editor ${className}` : "mcnb-editor"} />;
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
