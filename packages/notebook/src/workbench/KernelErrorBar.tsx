/**
 * Why the kernel stopped, once, above the documents. Recovery stays where
 * it always is: Restart kernel in the application bar, packages in
 * Settings.
 */

import { makeStyles, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";

import type { KernelFailure } from "@molcrafts/playground-runtime";

import { failureText } from "./kernelText.ts";

const useStyles = makeStyles({
  frame: { flexShrink: 0, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL} 0`, backgroundColor: tokens.colorNeutralBackground2 },
});

export function KernelErrorBar({ failure, onDismiss }: { failure: KernelFailure; onDismiss(): void }) {
  const styles = useStyles();
  const text = failureText(failure);
  return (
    <div className={styles.frame}>
      <ErrorBar sentence={text.sentence} explanation={text.explanation} detail={text.detail} dismiss={onDismiss} />
    </div>
  );
}
