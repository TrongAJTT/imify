export const PERFORMANCE_PREFERENCES_KEY = "imify_performance_preferences"

export type EngineExecutionMode = "auto" | "native" | "wasm"
export type BatchConcurrencyPreference = "auto" | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export const BATCH_CONCURRENCY_OPTIONS: readonly BatchConcurrencyPreference[] = [
  "auto",
  1,
  2,
  3,
  4,
  5,
  6,
  7,
  8
]

export interface PerformancePreferences {
  pdfStudioLazyPagination?: boolean
  engineExecutionMode?: EngineExecutionMode
  batchConcurrency?: BatchConcurrencyPreference
}

export const DEFAULT_PERFORMANCE_PREFERENCES: PerformancePreferences = {
  pdfStudioLazyPagination: undefined,
  engineExecutionMode: "auto",
  batchConcurrency: "auto"
}

export function normalizeBatchConcurrencyPreference(value: unknown): BatchConcurrencyPreference {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 8) {
    return value as BatchConcurrencyPreference
  }
  return "auto"
}

export function normalizePerformancePreferences(value: unknown): PerformancePreferences {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_PERFORMANCE_PREFERENCES }
  }

  const input = value as Partial<PerformancePreferences>
  const rawMode = input.engineExecutionMode
  const engineExecutionMode: EngineExecutionMode =
    rawMode === "auto" || rawMode === "native" || rawMode === "wasm"
      ? rawMode
      : "auto"

  return {
    pdfStudioLazyPagination:
      typeof input.pdfStudioLazyPagination === "boolean"
        ? input.pdfStudioLazyPagination
        : undefined,
    engineExecutionMode,
    batchConcurrency: normalizeBatchConcurrencyPreference(input.batchConcurrency)
  }
}

export function resolvePdfStudioLazyPagination(
  preferences?: PerformancePreferences | null,
  isMobile = false
): boolean {
  if (typeof preferences?.pdfStudioLazyPagination === "boolean") {
    return preferences.pdfStudioLazyPagination
  }
  return isMobile
}

export {
  resolveSafeBatchConcurrency,
  type BatchConcurrencyBudgetInput
} from "@imify/engine/adaptive-router"

/**
 * Automatically calculates safe and optimal concurrency based on available CPU hardware threads.
 * Keeps 50% CPU headroom for UI responsiveness, bounded between 1 and maxCap (default: 6).
 */
export function detectOptimalConcurrency(maxCap = 6): number {
  const hardwareThreads =
    typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4
  return Math.max(1, Math.min(maxCap, Math.floor(hardwareThreads / 2) || 2))
}
