"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { type ThemePreference, themeStore } from "@/lib/stores/app-state";
import { usePersisted } from "./use-stores";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeSystem(listener: () => void) {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export function applyTheme(dark: boolean): void {
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.colorScheme = dark ? "dark" : "light";
}

/** Light / dark / system theme. The class on <html> is set before first paint by the script in layout.tsx. */
export function useTheme() {
  const preference = usePersisted(themeStore);
  const systemDark = useSyncExternalStore(
    subscribeSystem,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );
  const dark = preference === "dark" || (preference === "system" && systemDark);

  useEffect(() => {
    applyTheme(dark);
  }, [dark]);

  const setPreference = useCallback((next: ThemePreference) => themeStore.set(next), []);
  const toggle = useCallback(() => themeStore.set(dark ? "light" : "dark"), [dark]);

  return { preference, dark, setPreference, toggle };
}
