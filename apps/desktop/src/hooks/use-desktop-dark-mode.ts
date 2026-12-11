import { useCallback, useEffect, useState } from "react";
import { applyThemeClass, parseDarkModeValue } from "@imify/ui/hooks/theme-mode";

const DESKTOP_DARK_MODE_KEY = "imify_desktop_dark_mode";

function readStoredMode(): boolean {
  try {
    return parseDarkModeValue(window.localStorage.getItem(DESKTOP_DARK_MODE_KEY));
  } catch {
    return false;
  }
}

/** Dark mode for the desktop shell, persisted in WebView localStorage. */
export function useDesktopDarkMode() {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const initialMode = readStoredMode();
    setIsDark(initialMode);
    applyThemeClass(initialMode);
  }, []);

  const toggleDarkMode = useCallback(() => {
    setIsDark((previous) => {
      const next = !previous;
      applyThemeClass(next);
      try {
        window.localStorage.setItem(DESKTOP_DARK_MODE_KEY, String(next));
      } catch {
        // Ignore persistence failures (private mode / quota).
      }
      return next;
    });
  }, []);

  return { isDark, toggleDarkMode };
}
