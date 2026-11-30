"use client";

import { useSyncExternalStore } from "react";

export type GameThemeMode = "light" | "dark";

const preferenceKey = "nhip-doi:game-theme";
const preferenceEvent = "nhip-doi:game-theme-change";
const defaultTheme = (): GameThemeMode => "light";
let memoryPreference: GameThemeMode = "light";

export function getGameTheme(): GameThemeMode {
  if (typeof window === "undefined") return memoryPreference;
  try {
    const value = window.localStorage.getItem(preferenceKey);
    return value === "dark" ? "dark" : value === "light" ? "light" : memoryPreference;
  } catch {
    return memoryPreference;
  }
}

export function setGameTheme(mode: GameThemeMode) {
  memoryPreference = mode;
  try {
    window.localStorage.setItem(preferenceKey, mode);
  } catch {
    // In-memory preference is enough when storage is blocked.
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(preferenceEvent));
  }
}

function subscribe(notify: () => void) {
  function changed(event: Event) {
    if (event instanceof StorageEvent && event.key !== null && event.key !== preferenceKey) return;
    notify();
  }
  window.addEventListener("storage", changed);
  window.addEventListener(preferenceEvent, changed);
  return () => {
    window.removeEventListener("storage", changed);
    window.removeEventListener(preferenceEvent, changed);
  };
}

function toggle() {
  setGameTheme(getGameTheme() === "dark" ? "light" : "dark");
}

export function useGameTheme() {
  const theme = useSyncExternalStore(subscribe, getGameTheme, defaultTheme);
  return { theme, isDark: theme === "dark", toggle, setTheme: setGameTheme };
}
