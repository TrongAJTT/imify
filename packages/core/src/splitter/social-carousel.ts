import { buildUniformStepCuts, normalizeCuts } from "./basic-cuts"
import type {
  SplitterDirection,
  SplitterSocialOverflowMode,
  SplitterSplitRect,
} from "./types"

const SOCIAL_RATIO_MAP: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1, height: 1 },
  "4:5": { width: 4, height: 5 },
  "3:4": { width: 3, height: 4 },
  "2:3": { width: 2, height: 3 },
  "5:4": { width: 5, height: 4 },
  "16:9": { width: 16, height: 9 },
  "9:16": { width: 9, height: 16 },
}

export function parseSocialRatio(value: string): {
  width: number
  height: number
} {
  const mapped = SOCIAL_RATIO_MAP[value]
  if (mapped) {
    return mapped
  }

  const [rawWidth, rawHeight] = value.split(":")
  const width = Number(rawWidth)
  const height = Number(rawHeight)
  if (
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0
  ) {
    return { width, height }
  }

  return SOCIAL_RATIO_MAP["4:5"]
}

export function resolveSocialCarouselDirection(
  width: number,
  height: number,
): SplitterDirection {
  return width >= height ? "vertical" : "horizontal"
}

export function buildSocialCarouselCuts(args: {
  width: number
  height: number
  targetRatio: string
  overflowMode: SplitterSocialOverflowMode
}): { xCuts: number[]; yCuts: number[]; direction: SplitterDirection } {
  const direction = resolveSocialCarouselDirection(args.width, args.height)
  const ratio = parseSocialRatio(args.targetRatio)
  let xCuts: number[] = [0, args.width]
  let yCuts: number[] = [0, args.height]

  if (direction === "vertical") {
    const step = (args.height * ratio.width) / ratio.height
    if (!Number.isFinite(step) || step <= 0) {
      return { xCuts, yCuts, direction }
    }

    if (args.overflowMode === "crop") {
      const fullCount = Math.floor(args.width / step)
      if (fullCount >= 1) {
        const cuts = [0]
        for (let index = 1; index <= fullCount; index += 1) {
          cuts.push(Math.round(index * step))
        }
        xCuts = normalizeCuts(cuts, args.width, false)
      }
    } else {
      xCuts = buildUniformStepCuts(args.width, step)
    }
  } else {
    const step = (args.width * ratio.height) / ratio.width
    if (!Number.isFinite(step) || step <= 0) {
      return { xCuts, yCuts, direction }
    }

    if (args.overflowMode === "crop") {
      const fullCount = Math.floor(args.height / step)
      if (fullCount >= 1) {
        const cuts = [0]
        for (let index = 1; index <= fullCount; index += 1) {
          cuts.push(Math.round(index * step))
        }
        yCuts = normalizeCuts(cuts, args.height, false)
      }
    } else {
      yCuts = buildUniformStepCuts(args.height, step)
    }
  }

  return {
    xCuts,
    yCuts,
    direction,
  }
}

/**
 * Shared target-size helper for the trailing overflow slice of a social
 * carousel so export always follows `plan.effectiveDirection` rather than
 * stale user `settings.direction`.
 */
export function computeSocialOverflowTargetSize(args: {
  rect: Pick<SplitterSplitRect, "width" | "height">
  targetRatio: string
  effectiveDirection: SplitterDirection
}): { width: number; height: number } {
  const ratio = parseSocialRatio(args.targetRatio)
  const baseWidth = Math.max(1, Math.round(args.rect.width))
  const baseHeight = Math.max(1, Math.round(args.rect.height))

  if (args.effectiveDirection === "horizontal") {
    return {
      width: baseWidth,
      height: Math.max(1, Math.round((baseWidth * ratio.height) / ratio.width)),
    }
  }

  return {
    width: Math.max(1, Math.round((baseHeight * ratio.width) / ratio.height)),
    height: baseHeight,
  }
}
