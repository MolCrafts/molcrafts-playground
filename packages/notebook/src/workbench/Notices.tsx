/**
 * Short-lived notices ("Saved", a failed upload). Errors stay until
 * dismissed; everything else fades after a few seconds.
 */

import { DismissRegular } from "@fluentui/react-icons";
import { ToolButton } from "@molcrafts/ui";
import { useCallback, useRef, useState } from "react";

export interface Notice {
  readonly id: number;
  readonly text: string;
  readonly tone: "info" | "error";
}

const INFO_MS = 3000;

export function useNotices() {
  const [notices, setNotices] = useState<readonly Notice[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setNotices((current) => current.filter((notice) => notice.id !== id)), []);
  const notify = useCallback(
    (text: string, tone: Notice["tone"] = "info") => {
      const id = ++seq.current;
      setNotices((current) => [...current.slice(-3), { id, text, tone }]);
      if (tone === "info") setTimeout(() => dismiss(id), INFO_MS);
    },
    [dismiss],
  );
  return { notices, notify, dismiss };
}

export function NoticeStack({ notices, onDismiss }: { notices: readonly Notice[]; onDismiss: (id: number) => void }) {
  return (
    <div className="mcnb-notices" role="status" aria-live="polite">
      {notices.map((notice) => (
        <div key={notice.id} className={`mcnb-notice is-${notice.tone}`} role={notice.tone === "error" ? "alert" : undefined}>
          <span>{notice.text}</span>
          {notice.tone === "error" ? (
            <ToolButton label="Dismiss" onClick={() => onDismiss(notice.id)}>
              <DismissRegular />
            </ToolButton>
          ) : null}
        </div>
      ))}
    </div>
  );
}
