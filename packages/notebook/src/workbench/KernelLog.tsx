/**
 * The kernel's start-up and system messages, in the workbench dock.
 *
 * Collapsed (the default), the dock is one status line, as in Colab: the
 * kernel state and its newest message, each new message rolling in over the
 * last. Clicking the line or the toggle opens the full log, which follows the
 * newest line unless the reader has scrolled up.
 */

import { ChevronDownRegular, ChevronUpRegular, CheckmarkRegular, ErrorCircleRegular } from "@fluentui/react-icons";
import { ConsolePane, cn, ProgressSpinner, ToolButton, useWorkbenchDock } from "@molcrafts/ui";
import { useLayoutEffect, useRef } from "react";

import type { KernelLogLine, KernelStatus } from "@molcrafts/playground-runtime";

import { useKernelLogs, useKernelStatus } from "../hooks.ts";

const STREAM = { info: "info", warning: "stderr", error: "stderr" } as const;
const NEAR_BOTTOM_PX = 24;
const STATE_WORD: Record<KernelStatus, string> = {
  unstarted: "Kernel not started",
  starting: "Starting kernel",
  idle: "Kernel ready",
  busy: "Running",
  dead: "Kernel failed",
};

/** The last non-empty line of a log entry; pip and tracebacks log several at once. */
function lastLine(text: string): string {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.at(-1) ?? "";
}

function StateIcon({ status }: { status: KernelStatus }) {
  if (status === "starting" || status === "busy") return <ProgressSpinner label={STATE_WORD[status]} />;
  if (status === "dead") return <ErrorCircleRegular className="mcnb-status-icon is-error" aria-label={STATE_WORD.dead} />;
  if (status === "idle") return <CheckmarkRegular className="mcnb-status-icon is-ok" aria-label={STATE_WORD.idle} />;
  return null;
}

function StatusLine({ latest, expanded, onToggle }: { latest: KernelLogLine | undefined; expanded: boolean; onToggle: () => void }) {
  const { status, error } = useKernelStatus();
  const text = (status === "dead" && error) || (latest ? lastLine(latest.text) : "") || STATE_WORD[status];
  const level = status === "dead" ? "error" : (latest?.level ?? "info");
  return (
    <div className="mcnb-status-line">
      <button
        type="button"
        className="mcnb-status-text mol-focus"
        aria-expanded={expanded}
        title={text}
        onClick={onToggle}
      >
        <StateIcon status={status} />
        <span role="status" aria-live="polite" className="mcnb-status-message">
          {/* A new key per message: it rolls in over the previous one. */}
          <span key={latest?.id ?? status} className={cn("mcnb-status-roll", `is-${level}`)}>
            {text}
          </span>
        </span>
      </button>
      <ToolButton label={expanded ? "Hide kernel log" : "Show kernel log"} tooltipSide="top" onClick={onToggle}>
        {expanded ? <ChevronDownRegular /> : <ChevronUpRegular />}
      </ToolButton>
    </div>
  );
}

function FullLog({ logs }: { logs: readonly KernelLogLine[] }) {
  const host = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useLayoutEffect(() => {
    const log = host.current?.querySelector<HTMLElement>("[role=log]");
    if (!log) return;
    if (following.current) log.scrollTop = log.scrollHeight;
    const onScroll = () => {
      following.current = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;
    };
    log.addEventListener("scroll", onScroll);
    return () => log.removeEventListener("scroll", onScroll);
  }, [logs]);

  return (
    <div ref={host} className="mcnb-kernel-log-lines">
      <ConsolePane label="Kernel messages" lines={logs.map((line) => ({ id: line.id, stream: STREAM[line.level], text: line.text }))} />
    </div>
  );
}

export function KernelLog() {
  const logs = useKernelLogs();
  const { collapsed, toggle } = useWorkbenchDock();
  return (
    <div className="mcnb-kernel-log">
      <StatusLine latest={logs.at(-1)} expanded={!collapsed} onToggle={toggle} />
      {collapsed ? null : <FullLog logs={logs} />}
    </div>
  );
}
