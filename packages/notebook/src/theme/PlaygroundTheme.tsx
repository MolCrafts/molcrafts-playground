/**
 * The Fluent provider for a page of its own: the playground themes, light
 * or dark as the setting says, or following the system.
 *
 * The provider takes no className: Fluent copies it onto every portal node
 * (tooltips, menus, dialogs), so a size set there would cover the page.
 * Size the content inside it instead.
 */

import { FluentProvider } from "@fluentui/react-components";
import type { ReactNode } from "react";

import type { ThemePreference } from "../settings.ts";
import { useMediaQuery } from "../workbench/useMediaQuery.ts";
import { darkTheme, lightTheme } from "./brand.ts";

export function useDarkMode(preference: ThemePreference): boolean {
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  return preference === "dark" || (preference === "system" && systemDark);
}

export function PlaygroundTheme({ preference, children }: { preference: ThemePreference; children: ReactNode }) {
  const dark = useDarkMode(preference);
  return <FluentProvider theme={dark ? darkTheme : lightTheme}>{children}</FluentProvider>;
}
