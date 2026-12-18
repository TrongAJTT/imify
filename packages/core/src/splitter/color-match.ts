import { clampInt, normalizeCuts } from "./basic-cuts"
import type {
  SplitterColorRule,
  SplitterImageDataLike,
  SplitterSplitSettings,
} from "./types"

interface RgbColor {
  r: number
  g: number
  b: number
}

interface ParsedColorRule {
  rule: SplitterColorRule
  rgb: RgbColor
}

function parseHexToRgb(color: string): RgbColor | null {
  const hex = color.trim().replace("#", "")

  if (hex.length === 3) {
    return {
      r: parseInt(hex[0] + hex[0], 16),
      g: parseInt(hex[1] + hex[1], 16),
      b: parseInt(hex[2] + hex[2], 16),
    }
  }

  if (hex.length === 6) {
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16),
    }
  }

  return null
}

function matchesColor(
  r: number,
  g: number,
  b: number,
  rgb: RgbColor,
  toleranceSquared: number,
): boolean {
  const dr = r - rgb.r
  const dg = g - rgb.g
  const db = b - rgb.b
  return dr * dr + dg * dg + db * db <= toleranceSquared
}

function isRuleSatisfied(rule: SplitterColorRule, ratio: number): boolean {
  switch (rule.mode) {
    case "exist":
      return ratio > 0
    case "min":
      return ratio >= rule.value
    case "max":
      return ratio <= rule.value
    case "exact":
      return Math.abs(ratio - rule.value) <= 0.0001
    case "error":
      return Math.abs(ratio - rule.value) <= Math.max(0, rule.errorMargin)
  }
}

function computeLineVariance(args: {
  data: Uint8ClampedArray
  axis: "x" | "y"
  width: number
  lineIndex: number
  lineSize: number
}): number {
  const { data, axis, width, lineIndex, lineSize } = args
  let mean = 0
  let m2 = 0
  let count = 0

  for (let i = 0; i < lineSize; i += 1) {
    const pixelIndex =
      axis === "x"
        ? (i * width + lineIndex) * 4
        : (lineIndex * width + i) * 4
    const r = data[pixelIndex]
    const g = data[pixelIndex + 1]
    const b = data[pixelIndex + 2]
    const luma = 0.299 * r + 0.587 * g + 0.114 * b

    count += 1
    const delta = luma - mean
    mean += delta / count
    const delta2 = luma - mean
    m2 += delta * delta2
  }

  return count > 0 ? m2 / count : 0
}

function findSafeZoneCut(args: {
  data: Uint8ClampedArray
  axis: "x" | "y"
  width: number
  scanSize: number
  lineSize: number
  baseCut: number
  threshold: number
  radius: number
  step: number
  mode: "nearest" | "lowest_variance"
  varianceCache: Float64Array
}): number {
  const maxCut = Math.max(1, args.scanSize - 1)
  const safeBaseCut = clampInt(args.baseCut, 1, maxCut)
  const safeStep = Math.max(1, args.step)

  let bestCut = safeBaseCut
  let bestVariance = Infinity
  let bestDistance = Infinity
  let found = false

  for (let delta = -args.radius; delta <= args.radius; delta += safeStep) {
    const candidateCut = clampInt(safeBaseCut + delta, 1, maxCut)
    let variance = args.varianceCache[candidateCut]
    if (variance < 0) {
      variance = computeLineVariance({
        data: args.data,
        axis: args.axis,
        width: args.width,
        lineIndex: candidateCut,
        lineSize: args.lineSize,
      })
      args.varianceCache[candidateCut] = variance
    }

    if (variance > args.threshold) {
      continue
    }

    const distance = Math.abs(delta)
    if (!found) {
      found = true
      bestCut = candidateCut
      bestVariance = variance
      bestDistance = distance
      continue
    }

    if (args.mode === "lowest_variance") {
      if (
        variance < bestVariance ||
        (variance === bestVariance && distance < bestDistance)
      ) {
        bestCut = candidateCut
        bestVariance = variance
        bestDistance = distance
      }
    } else if (
      distance < bestDistance ||
      (distance === bestDistance && variance < bestVariance)
    ) {
      bestCut = candidateCut
      bestVariance = variance
      bestDistance = distance
    }
  }

  return found ? bestCut : safeBaseCut
}

export function buildColorMatchCuts(
  imageData: SplitterImageDataLike,
  axis: "x" | "y",
  settings: SplitterSplitSettings,
): number[] {
  const { width, height, data } = imageData
  const scanSize = axis === "x" ? width : height
  const lineSize = axis === "x" ? height : width

  const parsedRules: ParsedColorRule[] = settings.colorRules
    .map((rule) => ({
      rule,
      rgb: parseHexToRgb(rule.color),
    }))
    .filter((entry): entry is ParsedColorRule => Boolean(entry.rgb))

  if (parsedRules.length === 0) {
    return [0, scanSize]
  }

  const tolerance = clampInt(settings.colorMatchTolerance, 0, 255)
  const toleranceSquared = tolerance * tolerance
  const skipPixels = clampInt(
    settings.colorMatchSkipPixels,
    0,
    Math.max(0, scanSize - 1),
  )
  const skipBefore = clampInt(
    settings.colorMatchSkipBefore,
    0,
    Math.max(0, scanSize - 1),
  )
  const offset = Math.round(settings.colorMatchOffset)
  const safeZoneEnabled = settings.colorMatchSafeZoneEnabled
  const safeVarianceThreshold = Math.max(
    0,
    settings.colorMatchSafeVarianceThreshold,
  )
  const safeSearchRadius = clampInt(
    settings.colorMatchSafeSearchRadius,
    0,
    Math.max(0, scanSize - 1),
  )
  const safeSearchStep = clampInt(settings.colorMatchSafeSearchStep, 1, 128)
  const safeSelectionMode = settings.colorMatchSafeSelectionMode

  // Reuse hit count buffer and memoize line variance across overlapping searches.
  const hitCounts = new Int32Array(parsedRules.length)
  const varianceCache = safeZoneEnabled
    ? new Float64Array(scanSize).fill(-1)
    : null

  const cuts: number[] = [0]
  let position = 0
  let guard = 0
  let consecutiveMatches = 0

  while (position < scanSize && guard < scanSize * 2) {
    hitCounts.fill(0)

    for (let lineIndex = 0; lineIndex < lineSize; lineIndex += 1) {
      const pixelIndex =
        axis === "x"
          ? (lineIndex * width + position) * 4
          : (position * width + lineIndex) * 4

      const r = data[pixelIndex]
      const g = data[pixelIndex + 1]
      const b = data[pixelIndex + 2]

      for (let ruleIndex = 0; ruleIndex < parsedRules.length; ruleIndex += 1) {
        if (matchesColor(r, g, b, parsedRules[ruleIndex].rgb, toleranceSquared)) {
          hitCounts[ruleIndex] += 1
        }
      }
    }

    const isMatch = parsedRules.every((parsedRule, ruleIndex) => {
      const ratio = lineSize > 0 ? (hitCounts[ruleIndex] / lineSize) * 100 : 0
      return isRuleSatisfied(parsedRule.rule, ratio)
    })

    if (isMatch) {
      consecutiveMatches += 1
      const reachedRequiredStreak = consecutiveMatches >= skipBefore + 1

      // Only compute safe-zone variance once the streak requirement is met.
      if (reachedRequiredStreak) {
        const baseCut = clampInt(
          position + offset,
          1,
          Math.max(1, scanSize - 1),
        )
        const nextCut =
          safeZoneEnabled && varianceCache
            ? findSafeZoneCut({
                data,
                axis,
                width,
                scanSize,
                lineSize,
                baseCut,
                threshold: safeVarianceThreshold,
                radius: safeSearchRadius,
                step: safeSearchStep,
                mode: safeSelectionMode,
                varianceCache,
              })
            : baseCut

        if (nextCut > cuts[cuts.length - 1] && nextCut < scanSize) {
          cuts.push(nextCut)
          consecutiveMatches = 0
          position += Math.max(1, skipPixels)
        } else {
          position += 1
        }
      } else {
        position += 1
      }
    } else {
      consecutiveMatches = 0
      position += 1
    }

    guard += 1
  }

  cuts.push(scanSize)
  return normalizeCuts(cuts, scanSize)
}
