/**
 * The page: open the workspace, start the kernel, and show the workbench
 * in the theme the settings ask for. Problems with this browser's storage
 * show above the workbench.
 */

import { FluentProvider, makeStyles, Spinner, tokens } from "@fluentui/react-components";
import { ErrorBar } from "@molcrafts/ui/react-error";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Autosave } from "@molcrafts/playground-runtime";

import { lightTheme, PlaygroundProvider, PlaygroundTheme, Workbench, type SettingsStore } from "@molcrafts/playground-notebook";

import { createPlayground, type Playground } from "./services";

const useStyles = makeStyles({
  page: { height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden" },
  notice: { flexShrink: 0, padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}` },
  workbench: { flex: 1, minHeight: 0 },
  center: {
    height: "100dvh",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: tokens.spacingVerticalM,
    padding: tokens.spacingHorizontalL,
    boxSizing: "border-box",
  },
  boot: { width: "min(560px, 100%)" },
});

type Boot = { state: "loading" } | { state: "ready"; playground: Playground } | { state: "failed"; message: string };

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function App() {
  const [boot, setBoot] = useState<Boot>({ state: "loading" });
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    createPlayground((err) => setSaveError(message(err)))
      .then((playground) => {
        if (cancelled) return;
        setBoot({ state: "ready", playground });
        // A failed start shows in the status bar and the error bar.
        void playground.services.kernel.start().catch(() => undefined);
      })
      .catch((err: unknown) => {
        if (!cancelled) setBoot({ state: "failed", message: message(err) });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (boot.state !== "ready") {
    return (
      <FluentProvider theme={lightTheme}>
        <BootScreen boot={boot} />
      </FluentProvider>
    );
  }
  return <ReadyPage playground={boot.playground} saveError={saveError} onSaveError={setSaveError} />;
}

function BootScreen({ boot }: { boot: Exclude<Boot, { state: "ready" }> }) {
  const styles = useStyles();
  return (
    <div className={styles.center}>
      {boot.state === "loading" ? (
        <Spinner size="small" label="Opening your files…" />
      ) : (
        <div className={styles.boot}>
          <ErrorBar
            sentence="The playground could not start."
            explanation="Reload the page. If it keeps failing, this browser may block storage for this site."
            detail={boot.message}
          />
        </div>
      )}
    </div>
  );
}

function useThemePreference(settings: SettingsStore) {
  return useSyncExternalStore(
    (listener) => settings.subscribe(listener),
    () => settings.get().theme,
    () => settings.get().theme,
  );
}

interface ReadyPageProps {
  playground: Playground;
  saveError: string | null;
  onSaveError(message: string | null): void;
}

function ReadyPage({ playground, saveError, onSaveError }: ReadyPageProps) {
  const styles = useStyles();
  const { services, storage, startAutosave, restoreError } = playground;
  const theme = useThemePreference(services.settings);
  const [restoreShown, setRestoreShown] = useState(restoreError !== null);

  // Saving runs unless the saved workspace could not be read (it stays as it is).
  const autosave = useRef<Autosave | null>(null);
  useEffect(() => {
    if (restoreError !== null) return undefined;
    const saver = startAutosave();
    autosave.current = saver;
    const flush = () => void saver.flush();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      void saver.dispose();
      autosave.current = null;
    };
  }, [startAutosave, restoreError]);

  const save = useCallback(() => void autosave.current?.flush(), []);
  const reset = useCallback(() => {
    void (async () => {
      const saver = autosave.current;
      autosave.current = null;
      await saver?.dispose();
      try {
        await storage.clear();
      } catch (err) {
        // Nothing was deleted: keep saving this workspace, and say why.
        autosave.current = startAutosave();
        onSaveError(`The playground could not be reset: ${message(err)}`);
        return;
      }
      location.reload();
    })();
  }, [storage, startAutosave, onSaveError]);

  return (
    <PlaygroundTheme preference={theme}>
      <div className={styles.page}>
        {restoreShown && restoreError ? (
          <div className={styles.notice}>
            <ErrorBar
              sentence="Your last session could not be restored."
              explanation="The playground started with no files, and saves nothing, so the saved files stay in this browser. Reset the playground in Settings to start over."
              detail={restoreError}
              dismiss={() => setRestoreShown(false)}
            />
          </div>
        ) : null}
        {saveError ? (
          <div className={styles.notice}>
            <ErrorBar
              sentence="Your changes could not be saved in this browser."
              explanation="Download the files you need before closing the page."
              detail={saveError}
              dismiss={() => onSaveError(null)}
            />
          </div>
        ) : null}
        <div className={styles.workbench}>
          <PlaygroundProvider services={services}>
            <Workbench onSave={restoreError === null ? save : undefined} onReset={reset} />
          </PlaygroundProvider>
        </div>
      </div>
    </PlaygroundTheme>
  );
}
