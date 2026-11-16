/**
 * Light or dark, remembered per browser. The first visit follows the
 * system setting.
 */

import { useEffect, useState } from "react";

import type { ThemeMode } from "@molcrafts/ui";

const KEY = "molcrafts.playground.theme";

function initialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* storage blocked: fall back to the system setting */
  }
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function useTheme(): [ThemeMode, (theme: ThemeMode) => void] {
  const [theme, setTheme] = useState<ThemeMode>(initialTheme);
  useEffect(() => {
    document.documentElement.dataset.molTheme = theme;
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      /* the theme still applies for this visit */
    }
  }, [theme]);
  return [theme, setTheme];
}
