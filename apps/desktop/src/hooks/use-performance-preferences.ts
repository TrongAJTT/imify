import { useEffect, useState } from "react";
import { setEngineExecutionPreference } from "@imify/engine/adaptive-router";
import {
  DEFAULT_PERFORMANCE_PREFERENCES,
  PERFORMANCE_PREFERENCES_KEY,
  normalizePerformancePreferences,
  type PerformancePreferences,
} from "@imify/features/processor/performance-preferences";

const PERFORMANCE_PREFERENCES_EVENT = "imify:performance-preferences-changed";

function readPerformancePreferences(): PerformancePreferences {
  try {
    const raw = window.localStorage.getItem(PERFORMANCE_PREFERENCES_KEY);
    if (!raw) return DEFAULT_PERFORMANCE_PREFERENCES;
    return normalizePerformancePreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_PERFORMANCE_PREFERENCES;
  }
}

export function usePerformancePreferences(): PerformancePreferences {
  const [preferences, setPreferences] = useState<PerformancePreferences>(() => {
    const initial = readPerformancePreferences();
    setEngineExecutionPreference(initial.engineExecutionMode ?? "auto");
    return initial;
  });

  useEffect(() => {
    const update = () => {
      const next = readPerformancePreferences();
      setEngineExecutionPreference(next.engineExecutionMode ?? "auto");
      setPreferences(next);
    };
    update();
    window.addEventListener(PERFORMANCE_PREFERENCES_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(PERFORMANCE_PREFERENCES_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  return preferences;
}

export function persistPerformancePreferences(
  value: PerformancePreferences,
): void {
  const normalized = normalizePerformancePreferences(value);
  setEngineExecutionPreference(normalized.engineExecutionMode ?? "auto");
  try {
    window.localStorage.setItem(
      PERFORMANCE_PREFERENCES_KEY,
      JSON.stringify(normalized),
    );
  } catch {
    // Ignore persistence failures.
  }
  window.dispatchEvent(new Event(PERFORMANCE_PREFERENCES_EVENT));
}
