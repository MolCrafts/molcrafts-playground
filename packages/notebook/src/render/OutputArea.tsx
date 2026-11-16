/**
 * The outputs under a code cell, and the `input()` box while Python waits.
 */

import { useState, type KeyboardEvent } from "react";

import type { Output, PendingInput } from "@molcrafts/playground-runtime";

import { AnsiText } from "./AnsiText.tsx";
import { MimeView } from "./MimeView.tsx";

function OutputItem({ output }: { output: Output }) {
  switch (output.output_type) {
    case "stream":
      return <AnsiText text={output.text} className={output.name === "stderr" ? "mcnb-stderr" : undefined} />;
    case "error":
      return (
        <div className="mcnb-error" role="alert">
          <AnsiText text={output.traceback.length > 0 ? output.traceback.join("\n") : `${output.ename}: ${output.evalue}`} />
        </div>
      );
    default:
      return <MimeView bundle={output.data} metadata={output.metadata} />;
  }
}

function InputBox({ request, onSubmit }: { request: PendingInput; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState("");
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === "Enter") onSubmit(value);
  };
  return (
    <label className="mcnb-stdin">
      <span className="mcnb-stdin-prompt">{request.prompt}</span>
      <input
        className="mcnb-stdin-field"
        type={request.password ? "password" : "text"}
        value={value}
        autoFocus
        aria-label={request.prompt || "Input requested by Python"}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

export interface OutputAreaProps {
  outputs: readonly Output[];
  hidden?: boolean;
  pendingInput?: PendingInput | null;
  onInput?: (value: string) => void;
  onToggle?: () => void;
}

export function OutputArea({ outputs, hidden = false, pendingInput, onInput, onToggle }: OutputAreaProps) {
  if (outputs.length === 0 && !pendingInput) return null;
  return (
    <div className="mcnb-outputs">
      {hidden ? (
        <button type="button" className="mcnb-outputs-hidden" onClick={onToggle}>
          {outputs.length} output{outputs.length === 1 ? "" : "s"} hidden · Show
        </button>
      ) : (
        outputs.map((output, index) => (
          <div key={index} className="mcnb-output">
            <div className="mcnb-prompt mcnb-prompt-out" aria-hidden="true">
              {output.output_type === "execute_result" && output.execution_count !== null ? `[${output.execution_count}]:` : ""}
            </div>
            <div className="mcnb-output-body">
              <OutputItem output={output} />
            </div>
          </div>
        ))
      )}
      {pendingInput && onInput ? (
        <div className="mcnb-output">
          <div className="mcnb-prompt" aria-hidden="true" />
          <div className="mcnb-output-body">
            <InputBox request={pendingInput} onSubmit={onInput} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
