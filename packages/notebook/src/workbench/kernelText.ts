/** What the status bar and the error bar say about the kernel. */

import { describeFailure, type KernelFailure, type KernelSnapshot } from "@molcrafts/playground-runtime";

import { parseAnsi } from "../render/ansi.ts";

const STEP: Readonly<Record<string, string>> = {
  pyodide: "Loading Pyodide",
  kernel: "Starting Python",
  startup: "Running start-up scripts",
};

/** What the kernel is doing while it starts. */
export function startingText(snapshot: KernelSnapshot): string {
  const progress = snapshot.progress;
  if (!progress) return "Starting";
  if (progress.step !== "packages") return STEP[progress.step] ?? "Starting";
  const index = snapshot.packages.findIndex((item) => item.status === "installing");
  if (index < 0) return "Installing packages";
  return `Installing ${snapshot.packages[index]!.requirement} (${index + 1} of ${snapshot.packages.length})`;
}

function plain(text: string): string {
  return parseAnsi(text)
    .map((segment) => segment.text)
    .join("");
}

/** The bar's three texts for a failure. */
export function failureText(failure: KernelFailure): { sentence: string; explanation: string; detail?: string } {
  switch (failure.kind) {
    case "package":
      return {
        sentence: "The kernel could not start.",
        explanation: `${failure.requirement} could not be installed. Remove or change it in Settings, Kernel, then restart the kernel.`,
        detail: failure.detail,
      };
    case "startup":
      return {
        sentence: "The kernel could not start.",
        explanation: `The start-up script ${failure.label} failed with ${failure.ename}.`,
        detail: plain(failure.traceback.join("\n")) || `${failure.ename}: ${failure.evalue}`,
      };
    case "pyodide":
      return { sentence: "The kernel could not start.", explanation: "Pyodide did not load. Check the connection, then restart the kernel.", detail: failure.detail };
    case "isolation":
      return { sentence: "The kernel could not start.", explanation: describeFailure(failure) };
    case "kernel":
      return { sentence: "The kernel could not start.", explanation: "Python loaded, but the kernel inside it did not. Restart the kernel to try again.", detail: failure.detail };
    case "worker":
      return { sentence: "The kernel stopped.", explanation: "Restart the kernel to go on. Variables are lost; files stay.", detail: failure.detail };
  }
}

