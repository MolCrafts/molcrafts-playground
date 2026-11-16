import { useEffect, useState } from "react";

import { PlaygroundProvider, PlaygroundWorkbench } from "@molcrafts/playground-notebook";
import { EmptyState, ProgressSpinner } from "@molcrafts/ui";

import { createPlayground, type Playground } from "./services";
import { useTheme } from "./theme";

type Boot = { state: "loading" } | { state: "ready"; playground: Playground } | { state: "failed"; message: string };

export function App() {
  const [theme, setTheme] = useTheme();
  const [boot, setBoot] = useState<Boot>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    createPlayground((error) => console.error("[playground] autosave failed", error))
      .then((playground) => {
        if (cancelled) return;
        setBoot({ state: "ready", playground });
        void playground.services.kernel.start().catch(() => {
          /* the kernel status in the header shows the reason */
        });
      })
      .catch((err: unknown) => {
        if (!cancelled) setBoot({ state: "failed", message: err instanceof Error ? err.message : String(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (boot.state !== "ready") return;
    const flush = () => void boot.playground.autosave.flush();
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [boot]);

  if (boot.state === "loading") {
    return (
      <div className="site-center">
        <div className="site-loading">
          <ProgressSpinner />
          <span>Opening your files…</span>
        </div>
      </div>
    );
  }
  if (boot.state === "failed") {
    return (
      <div className="site-center">
        <EmptyState title="The playground could not start" description={boot.message} />
      </div>
    );
  }
  const { services, autosave, restoreError } = boot.playground;
  return (
    <PlaygroundProvider services={services}>
      <PlaygroundWorkbench
        theme={theme}
        onThemeChange={setTheme}
        onSave={() => autosave.flush()}
        startupNotice={restoreError ? `Your last session could not be restored: ${restoreError}` : undefined}
      />
    </PlaygroundProvider>
  );
}
