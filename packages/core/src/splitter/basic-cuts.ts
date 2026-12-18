import type { SplitterSplitSettings } from "./types"

export const MAX_SCAN_GUARD = 20000

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min
  }

  return Math.max(min, Math.min(max, Math.round(value)))
}

export function parsePattern(raw: string): number[] {
  return raw
    .split(/[\s,;|]+/)
    .map((entry) => Number(entry.trim()))
    .filter((entry) => Number.isFinite(entry) && entry > 0)
}

export function normalizeCuts(
  rawCuts: number[],
  maxValue: number,
  forceIncludeMax: boolean = true,
): number[] {
  const next = Array.from(
    new Set(
      rawCuts
        .map((value) => clampInt(value, 0, maxValue))
        .filter((value) => value >= 0 && value <= maxValue),
    ),
  ).sort((a, b) => a - b)

  if (next.length === 0 || next[0] !== 0) {
    next.unshift(0)
  }

  if (forceIncludeMax && next[next.length - 1] !== maxValue) {
    next.push(maxValue)
  }

  const deduped: number[] = [next[0]]
  for (let index = 1; index < next.length; index += 1) {
    const value = next[index]
    if (value > deduped[deduped.length - 1]) {
      deduped.push(value)
    }
  }

  if (deduped.length < 2) {
    return [0, maxValue]
  }

  return deduped
}

export function buildCountCuts(total: number, count: number): number[] {
  const safeCount = clampInt(count, 1, 4096)
  if (safeCount <= 1) {
    return [0, total]
  }

  const cuts: number[] = [0]
  for (let index = 1; index < safeCount; index += 1) {
    cuts.push(Math.round((index * total) / safeCount))
  }
  cuts.push(total)

  return normalizeCuts(cuts, total)
}

export function buildUniformStepCuts(total: number, step: number): number[] {
  const safeStep = Math.max(0, step)
  if (safeStep <= 0 || safeStep >= total) {
    return [0, total]
  }

  const cuts: number[] = [0]
  let cursor = safeStep
  let guard = 0

  while (cursor < total && guard < MAX_SCAN_GUARD) {
    cuts.push(Math.round(cursor))
    cursor += safeStep
    guard += 1
  }

  cuts.push(total)
  return normalizeCuts(cuts, total)
}

export function buildPatternCuts(
  total: number,
  pattern: number[],
  isPercentPattern: boolean,
): number[] {
  if (pattern.length === 0) {
    return [0, total]
  }

  const cuts: number[] = [0]
  let cursor = 0
  let patternIndex = 0
  let guard = 0

  while (cursor < total && guard < MAX_SCAN_GUARD) {
    const rawStep = pattern[patternIndex % pattern.length]
    const step = isPercentPattern ? (rawStep / 100) * total : rawStep
    if (!Number.isFinite(step) || step <= 0) {
      patternIndex += 1
      guard += 1
      continue
    }

    cursor += step
    if (cursor >= total) {
      break
    }

    cuts.push(Math.round(cursor))
    patternIndex += 1
    guard += 1
  }

  cuts.push(total)
  return normalizeCuts(cuts, total)
}

export function buildCustomListCuts(
  total: number,
  axis: "x" | "y",
  settings: SplitterSplitSettings,
): number[] {
  const relevantGuides = settings.customGuides.filter((guide) =>
    axis === "x"
      ? guide.edge === "left" || guide.edge === "right"
      : guide.edge === "top" || guide.edge === "bottom",
  )

  if (relevantGuides.length === 0) {
    return [0, total]
  }

  const cuts: number[] = [0]
  for (const guide of relevantGuides) {
    const distance =
      guide.unit === "percent"
        ? (clampInt(guide.value, 1, 100) / 100) * total
        : clampInt(guide.value, 1, Math.max(1, total - 1))
    const fromFarEdge = guide.edge === "right" || guide.edge === "bottom"
    const rawCut = fromFarEdge ? total - distance : distance
    const cut = clampInt(rawCut, 1, Math.max(1, total - 1))
    cuts.push(cut)
  }

  cuts.push(total)
  return normalizeCuts(cuts, total)
}
