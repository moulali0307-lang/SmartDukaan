import { useSyncExternalStore } from "react";

export type Theme = "Light" | "Dark" | "System";

const KEY = "smart-dukaan-theme";
const EVENT = "smart-dukaan-theme-change";

const media = window.matchMedia(
  "(prefers-color-scheme: dark)"
);

export function getTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);

    if (value === "Light" || value === "Dark") {
      return value;
    }
  } catch {
    // Storage may be unavailable.
  }

  return "System";
}

export function applyTheme() {
  const theme = getTheme();

  const dark =
    theme === "Dark" ||
    (theme === "System" && media.matches);

  document.documentElement.dataset.theme =
    dark ? "dark" : "light";

  document.documentElement.style.colorScheme =
    dark ? "dark" : "light";
}

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  applyTheme();
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(callback: () => void) {
  window.addEventListener(EVENT, callback);
  window.addEventListener("storage", callback);

  return () => {
    window.removeEventListener(EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme);
}

media.addEventListener("change", applyTheme);
window.addEventListener("storage", applyTheme);

applyTheme();
