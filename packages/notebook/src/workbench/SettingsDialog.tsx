/**
 * Settings: Appearance, Kernel and Storage, each a page of the dialog.
 * Appearance changes apply at once; the kernel's packages apply when saved.
 */

import {
  Body1,
  Body1Strong,
  Button,
  Caption1,
  Dialog,
  DialogSurface,
  DialogTitle,
  Field,
  makeStyles,
  Radio,
  RadioGroup,
  SpinButton,
  Switch,
  Tab,
  TabList,
  Textarea,
  tokens,
} from "@fluentui/react-components";
import { Dismiss20Regular } from "@fluentui/react-icons";
import { useEffect, useState } from "react";

import { PYODIDE_INDEX_URL, PYODIDE_VERSION } from "@molcrafts/playground-runtime";

import { useCommandRegistry } from "../commands.ts";
import { usePlayground } from "../context.tsx";
import { formatSize } from "../format.ts";
import { useAllEntries, useKernel, useSettings } from "../hooks.ts";
import { CODE_FONT_SIZES, parseRequirements, type ThemePreference } from "../settings.ts";
import { IconCommand } from "./controls.tsx";
import { NARROW, useMediaQuery } from "./useMediaQuery.ts";

export type SettingsPage = "appearance" | "kernel" | "storage";

const useStyles = makeStyles({
  surface: { width: "min(760px, calc(100vw - 32px))", maxWidth: "unset", padding: 0 },
  title: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  body: {
    display: "grid",
    gridTemplateColumns: "200px minmax(0, 1fr)",
    height: "min(460px, calc(100dvh - 120px))",
    "@media (max-width: 639px)": { gridTemplateColumns: "minmax(0, 1fr)", gridTemplateRows: "auto minmax(0, 1fr)" },
  },
  nav: {
    backgroundColor: tokens.colorNeutralBackground2,
    padding: tokens.spacingHorizontalS,
    borderBottomLeftRadius: tokens.borderRadiusXLarge,
    "@media (max-width: 639px)": { borderBottomLeftRadius: 0, overflowX: "auto" },
  },
  page: {
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalL}`,
    display: "flex",
    flexDirection: "column",
    gap: tokens.spacingVerticalL,
    overflowY: "auto",
  },
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: tokens.spacingHorizontalM },
  size: { width: "120px" },
  requirements: { fontFamily: tokens.fontFamilyMonospace },
  actions: { display: "flex", gap: tokens.spacingHorizontalS },
  note: { color: tokens.colorNeutralForeground3 },
});

export interface SettingsDialogProps {
  open: boolean;
  page: SettingsPage;
  onPageChange(page: SettingsPage): void;
  onClose(): void;
  /** Reset the workspace to the examples; asks first. Without it, Storage offers no reset. */
  onReset?: () => void;
  /** Offer the theme choice; false where the host page owns the theme. */
  themeControls?: boolean;
}

export function SettingsDialog({ open, page, onPageChange, onClose, onReset, themeControls = true }: SettingsDialogProps) {
  const styles = useStyles();
  const narrowTabs = useMediaQuery(NARROW);
  return (
    <Dialog open={open} onOpenChange={(_, data) => (data.open ? undefined : onClose())}>
      <DialogSurface className={styles.surface} aria-label="Settings">
        <div className={styles.title}>
          <DialogTitle>Settings</DialogTitle>
          <IconCommand label="Close" icon={<Dismiss20Regular />} onClick={onClose} size="medium" />
        </div>
        <div className={styles.body}>
          <div className={styles.nav}>
            <TabList
              vertical={!narrowTabs}
              size="small"
              selectedValue={page}
              onTabSelect={(_, data) => onPageChange(data.value as SettingsPage)}
            >
              <Tab value="appearance">Appearance</Tab>
              <Tab value="kernel">Kernel</Tab>
              <Tab value="storage">Storage</Tab>
            </TabList>
          </div>
          {page === "appearance" ? <AppearancePage themeControls={themeControls} /> : page === "kernel" ? <KernelPage /> : <StoragePage onReset={onReset} />}
        </div>
      </DialogSurface>
    </Dialog>
  );
}

function AppearancePage({ themeControls }: { themeControls: boolean }) {
  const styles = useStyles();
  const { settings } = usePlayground();
  const value = useSettings();
  return (
    <div className={styles.page}>
      <Body1Strong as="h3">Appearance</Body1Strong>
      {themeControls ? (
        <Field label="Theme">
          <RadioGroup
            layout="horizontal"
            value={value.theme}
            onChange={(_, data) => settings.update({ theme: data.value as ThemePreference })}
          >
            <Radio value="system" label="System" />
            <Radio value="light" label="Light" />
            <Radio value="dark" label="Dark" />
          </RadioGroup>
        </Field>
      ) : null}
      <Field label="Code font size">
        <SpinButton
          className={styles.size}
          appearance="underline"
          min={CODE_FONT_SIZES.min}
          max={CODE_FONT_SIZES.max}
          value={value.codeFontSize}
          onChange={(_, data) => {
            const next = data.value ?? Number(data.displayValue);
            if (Number.isInteger(next)) settings.update({ codeFontSize: next as number });
          }}
        />
      </Field>
      <div className={styles.row}>
        <Body1>Line numbers</Body1>
        <Switch aria-label="Line numbers" checked={value.lineNumbers} onChange={(_, data) => settings.update({ lineNumbers: data.checked })} />
      </div>
      <div className={styles.row}>
        <Body1>Wrap long lines</Body1>
        <Switch aria-label="Wrap long lines" checked={value.wrapLines} onChange={(_, data) => settings.update({ wrapLines: data.checked })} />
      </div>
    </div>
  );
}

function KernelPage() {
  const styles = useStyles();
  const { settings, kernel } = usePlayground();
  const registry = useCommandRegistry();
  const value = useSettings();
  const snapshot = useKernel();
  const saved = value.requirements.join("\n");
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved]);
  const changed = parseRequirements(text).join("\n") !== saved;
  const host = new URL(PYODIDE_INDEX_URL).host;
  const save = () => {
    const requirements = parseRequirements(text);
    settings.update({ requirements });
    kernel.setRequirements(requirements);
    // The workbench's restart: it asks first and stops a run waiting on input().
    if (value.restartOnPackageChange) registry?.execute("kernel:restart");
  };
  return (
    <div className={styles.page}>
      <Body1Strong as="h3">Kernel</Body1Strong>
      <Field label="Pyodide">
        <Body1>
          {`${PYODIDE_VERSION} · Python ${snapshot.versions?.python ?? "3.14"} · from ${host}`}
        </Body1>
      </Field>
      <Field label="Packages installed at start" hint="One requirement per line, as for pip.">
        <Textarea
          className={styles.requirements}
          appearance="filled-darker"
          resize="vertical"
          rows={5}
          value={text}
          onChange={(_, data) => setText(data.value)}
        />
      </Field>
      <div className={styles.row}>
        <Body1>Restart the kernel when packages change</Body1>
        <Switch
          aria-label="Restart the kernel when packages change"
          checked={value.restartOnPackageChange}
          onChange={(_, data) => settings.update({ restartOnPackageChange: data.checked })}
        />
      </div>
      <div className={styles.actions}>
        <Button appearance="primary" size="small" disabled={!changed} onClick={save}>
          Save packages
        </Button>
        <Button appearance="secondary" size="small" disabled={!changed} onClick={() => setText(saved)}>
          Discard
        </Button>
      </div>
    </div>
  );
}

function StoragePage({ onReset }: { onReset?: () => void }) {
  const styles = useStyles();
  const entries = useAllEntries();
  const files = entries.filter((entry) => entry.kind !== "directory");
  const bytes = files.reduce((sum, entry) => sum + entry.size, 0);
  return (
    <div className={styles.page}>
      <Body1Strong as="h3">Storage</Body1Strong>
      <Field label="Files in this browser">
        <Body1>{`${files.length} ${files.length === 1 ? "file" : "files"} · ${formatSize(bytes)}`}</Body1>
      </Field>
      {onReset ? (
        <div className={styles.row}>
          <div>
            <Body1 block>Reset the playground</Body1>
            <Caption1 className={styles.note}>Deletes every file and restores the examples.</Caption1>
          </div>
          <Button appearance="secondary" size="small" onClick={onReset}>
            Reset…
          </Button>
        </div>
      ) : null}
    </div>
  );
}
