/**
 * Short messages about an action the user took (an upload that failed, a
 * name that is taken), as Fluent toasts. One toaster per workbench.
 */

import { Toast, ToastBody, Toaster, ToastTitle, useId, useToastController } from "@fluentui/react-components";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

export type Notify = (title: string, detail?: string, intent?: "error" | "info" | "success") => void;

const NotifyContext = createContext<Notify>(() => {});

export function useNotify(): Notify {
  return useContext(NotifyContext);
}

export function NotifyProvider({ children }: { children: ReactNode }) {
  const toasterId = useId("toaster");
  const { dispatchToast } = useToastController(toasterId);
  const notify = useCallback<Notify>(
    (title, detail, intent = "error") =>
      dispatchToast(
        <Toast>
          <ToastTitle>{title}</ToastTitle>
          {detail ? <ToastBody>{detail}</ToastBody> : null}
        </Toast>,
        { intent, timeout: intent === "error" ? 8000 : 4000 },
      ),
    [dispatchToast],
  );
  const value = useMemo(() => notify, [notify]);
  return (
    <NotifyContext.Provider value={value}>
      {children}
      <Toaster toasterId={toasterId} position="bottom-end" />
    </NotifyContext.Provider>
  );
}

/** The message of a thrown value, for a toast. */
export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
