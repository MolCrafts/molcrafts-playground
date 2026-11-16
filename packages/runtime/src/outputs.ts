/**
 * Kernel output messages folded into nbformat outputs.
 *
 * One pure reducer, so the live notebook, a replayed run and the tests all
 * agree on what a cell shows. Stream text is collapsed the way a terminal
 * would draw it: `\r` returns to the start of the line, `\b` erases one
 * character. A trailing `\r` is kept, so the next chunk overwrites the line.
 */

import type { JsonObject, MimeBundle, Output } from "./nbformat.ts";

/** The iopub messages that change what a cell shows. */
export type IopubEvent =
  | { readonly type: "stream"; readonly name: "stdout" | "stderr"; readonly text: string }
  | {
      readonly type: "display_data";
      readonly data: MimeBundle;
      readonly metadata: JsonObject;
      readonly transient?: { readonly display_id?: string };
    }
  | {
      readonly type: "update_display_data";
      readonly data: MimeBundle;
      readonly metadata: JsonObject;
      readonly transient?: { readonly display_id?: string };
    }
  | {
      readonly type: "execute_result";
      readonly execution_count: number | null;
      readonly data: MimeBundle;
      readonly metadata: JsonObject;
      readonly transient?: { readonly display_id?: string };
    }
  | {
      readonly type: "error";
      readonly ename: string;
      readonly evalue: string;
      readonly traceback: readonly string[];
    }
  | { readonly type: "clear_output"; readonly wait: boolean };

export interface OutputArea {
  readonly outputs: readonly Output[];
  /** `clear_output(wait=True)` arrived; clear when the next output does. */
  readonly clearPending: boolean;
}

export function emptyOutputArea(outputs: readonly Output[] = []): OutputArea {
  return { outputs, clearPending: false };
}

export function reduceOutputs(area: OutputArea, event: IopubEvent): OutputArea {
  switch (event.type) {
    case "clear_output":
      return event.wait ? { ...area, clearPending: true } : emptyOutputArea();
    case "update_display_data": {
      const id = event.transient?.display_id;
      if (!id) return area;
      const outputs = updateDisplay(area.outputs, id, event.data, event.metadata);
      return outputs === area.outputs ? area : { ...area, outputs };
    }
    default: {
      const base = area.clearPending ? [] : area.outputs;
      return { outputs: appendOutput(base, toOutput(event)), clearPending: false };
    }
  }
}

/**
 * Outputs with `display_id` replaced by the new bundle. Returns the same
 * array when nothing matched, so callers can skip a write.
 */
export function updateDisplay(
  outputs: readonly Output[],
  displayId: string,
  data: MimeBundle,
  metadata: JsonObject,
): readonly Output[] {
  let changed = false;
  const next = outputs.map((output) => {
    if (output.output_type !== "display_data" && output.output_type !== "execute_result") return output;
    if (output.transient?.display_id !== displayId) return output;
    changed = true;
    return { ...output, data, metadata };
  });
  return changed ? next : outputs;
}

/** Terminal view of stream text: `\r` and `\b` applied per line. */
export function collapseStreamText(text: string): string {
  if (!/[\r\b]/.test(text)) return text;
  return text.replaceAll("\r\n", "\n").split("\n").map(collapseLine).join("\n");
}

function collapseLine(line: string): string {
  const pending = line.endsWith("\r");
  let drawn = "";
  for (const segment of line.split("\r")) {
    const typed = eraseBackspaces(segment);
    drawn = typed + drawn.slice(typed.length);
  }
  return pending ? `${drawn}\r` : drawn;
}

function eraseBackspaces(segment: string): string {
  if (!segment.includes("\b")) return segment;
  const chars: string[] = [];
  for (const char of segment) {
    if (char === "\b") chars.pop();
    else chars.push(char);
  }
  return chars.join("");
}

type AppendableEvent = Exclude<IopubEvent, { type: "clear_output" } | { type: "update_display_data" }>;

function toOutput(event: AppendableEvent): Output {
  switch (event.type) {
    case "stream":
      // Raw: a leading `\r` must reach the previous chunk before collapsing.
      return { output_type: "stream", name: event.name, text: event.text };
    case "display_data":
      return withTransient({ output_type: "display_data", data: event.data, metadata: event.metadata }, event.transient);
    case "execute_result":
      return withTransient(
        {
          output_type: "execute_result",
          execution_count: event.execution_count,
          data: event.data,
          metadata: event.metadata,
        },
        event.transient,
      );
    case "error":
      return { output_type: "error", ename: event.ename, evalue: event.evalue, traceback: event.traceback };
  }
}

function withTransient<T extends Output>(output: T, transient?: { readonly display_id?: string }): T {
  return transient?.display_id ? { ...output, transient: { display_id: transient.display_id } } : output;
}

function appendOutput(outputs: readonly Output[], output: Output): readonly Output[] {
  const last = outputs.at(-1);
  if (output.output_type !== "stream") return [...outputs, output];
  if (last?.output_type === "stream" && last.name === output.name) {
    const cut = last.text.lastIndexOf("\n") + 1;
    const text = last.text.slice(0, cut) + collapseStreamText(last.text.slice(cut) + output.text);
    return [...outputs.slice(0, -1), { ...last, text }];
  }
  return [...outputs, { ...output, text: collapseStreamText(output.text) }];
}
