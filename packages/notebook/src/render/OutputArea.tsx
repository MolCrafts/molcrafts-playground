/**
 * The outputs under a code cell, and the `input()` field while Python
 * waits for it.
 */

import { Input, Link, makeStyles, tokens } from "@fluentui/react-components";
import { useId, useState, type KeyboardEvent } from "react";

import type { Output, PendingInput } from "@molcrafts/playground-runtime";

import { AnsiText } from "./AnsiText.tsx";
import { MimeView } from "./MimeView.tsx";
import { CODE_FONT_SIZE, useTextStyles } from "./styles.ts";

const useStyles = makeStyles({
  area: {
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalXS,
    paddingBlock: tokens.spacingVerticalXS,
    paddingInline: tokens.spacingHorizontalM,
    minWidth: 0,
  },
  stdin: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: tokens.spacingHorizontalS,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: CODE_FONT_SIZE,
  },
  field: { width: "min(260px, 100%)" },
});

function OutputItem({ output, stderr }: { output: Output; stderr: string }) {
  switch (output.output_type) {
    case "stream":
      return <AnsiText text={output.text} className={output.name === "stderr" ? stderr : undefined} />;
    case "error":
      return (
        <div role="alert">
          <AnsiText text={output.traceback.length > 0 ? output.traceback.join("\n") : `${output.ename}: ${output.evalue}`} />
        </div>
      );
    default:
      return <MimeView bundle={output.data} metadata={output.metadata} />;
  }
}

function StdinPrompt({ request, onSubmit }: { request: PendingInput; onSubmit: (value: string) => void }) {
  const styles = useStyles();
  const [value, setValue] = useState("");
  const id = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // The notebook's command keys must not see what is typed here.
    event.stopPropagation();
    if (event.key === "Enter") onSubmit(value);
  };
  return (
    <div className={styles.stdin}>
      <label htmlFor={id}>{request.prompt}</label>
      <Input
        id={id}
        className={styles.field}
        appearance="underline"
        size="small"
        type={request.password ? "password" : "text"}
        value={value}
        placeholder="Press Enter to submit"
        autoFocus
        aria-label={request.prompt || "Input requested by Python"}
        onChange={(_, data) => setValue(data.value)}
        onKeyDown={onKeyDown}
      />
    </div>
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
  const styles = useStyles();
  const text = useTextStyles();
  if (outputs.length === 0 && !pendingInput) return null;
  return (
    <div className={styles.area}>
      {hidden ? (
        <Link as="button" onClick={onToggle}>
          {`${outputs.length} output${outputs.length === 1 ? "" : "s"} hidden. Show`}
        </Link>
      ) : (
        outputs.map((output, index) => <OutputItem key={index} output={output} stderr={text.stderr} />)
      )}
      {pendingInput && onInput ? <StdinPrompt request={pendingInput} onSubmit={onInput} /> : null}
    </div>
  );
}
