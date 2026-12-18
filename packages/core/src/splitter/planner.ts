import { buildAutoSpritePlan } from "./auto-sprite"
import {
  buildCountCuts,
  buildCustomListCuts,
  buildPatternCuts,
  buildUniformStepCuts,
  normalizeCuts,
  parsePattern,
} from "./basic-cuts"
import { buildColorMatchCuts } from "./color-match"
import { buildGutterMarginGridPlan, buildRects } from "./grid-plan"
import { buildSocialCarouselCuts } from "./social-carousel"
import type {
  SplitterDirection,
  SplitterImageDataLike,
  SplitterSplitPlan,
  SplitterSplitSettings,
} from "./types"

export const COLOR_MATCH_GRID_FALLBACK_WARNING =
  "Color Match supports vertical or horizontal direction only. Grid was mapped to horizontal."

/**
 * Returns true only when the active split strategy inspects raw RGBA pixels
 * (color matching or connected-component sprite detection).
 */
export function splitterNeedsPixelData(
  settings: Pick<SplitterSplitSettings, "mode" | "advancedMethod">,
): boolean {
  return (
    settings.mode === "advanced" &&
    (settings.advancedMethod === "color_match" ||
      settings.advancedMethod === "auto_sprite")
  )
}

function buildAxisCuts(
  settings: SplitterSplitSettings,
  axis: "x" | "y",
  total: number,
  imageData?: SplitterImageDataLike,
): number[] {
  if (total <= 1) {
    return [0, total]
  }

  if (settings.mode === "basic") {
    if (settings.basicMethod === "count") {
      const count = axis === "x" ? settings.countX : settings.countY
      return buildCountCuts(total, count)
    }

    if (settings.basicMethod === "percent") {
      const percent = axis === "x" ? settings.percentX : settings.percentY
      const step = (Math.max(1, percent) / 100) * total
      return buildUniformStepCuts(total, step)
    }

    const pixels = axis === "x" ? settings.pixelX : settings.pixelY
    return buildUniformStepCuts(total, pixels)
  }

  if (settings.advancedMethod === "pixel_pattern") {
    const pattern = parsePattern(
      axis === "x" ? settings.pixelPatternX : settings.pixelPatternY,
    )
    return buildPatternCuts(total, pattern, false)
  }

  if (settings.advancedMethod === "percent_pattern") {
    const pattern = parsePattern(
      axis === "x" ? settings.percentPatternX : settings.percentPatternY,
    )
    return buildPatternCuts(total, pattern, true)
  }

  if (settings.advancedMethod === "color_match" && imageData) {
    return buildColorMatchCuts(imageData, axis, settings)
  }

  if (settings.advancedMethod === "custom_list") {
    return buildCustomListCuts(total, axis, settings)
  }

  if (settings.advancedMethod === "social_carousel") {
    return [0, total]
  }

  if (settings.advancedMethod === "auto_sprite") {
    return [0, total]
  }

  return [0, total]
}

export function buildSplitterSplitPlan(args: {
  width: number
  height: number
  settings: SplitterSplitSettings
  imageData?: SplitterImageDataLike
}): SplitterSplitPlan {
  const { width, height, settings, imageData } = args
  const warnings: string[] = []

  let effectiveDirection: SplitterDirection = settings.direction
  if (
    settings.mode === "advanced" &&
    settings.advancedMethod === "color_match" &&
    settings.direction === "grid"
  ) {
    effectiveDirection = "horizontal"
    warnings.push(COLOR_MATCH_GRID_FALLBACK_WARNING)
  }

  let xCuts: number[] = [0, width]
  let yCuts: number[] = [0, height]

  if (
    settings.mode === "advanced" &&
    settings.advancedMethod === "social_carousel"
  ) {
    const socialResult = buildSocialCarouselCuts({
      width,
      height,
      targetRatio: settings.socialTargetRatio,
      overflowMode: settings.socialOverflowMode,
    })
    effectiveDirection = socialResult.direction
    xCuts = socialResult.xCuts
    yCuts = socialResult.yCuts
  } else if (
    settings.mode === "advanced" &&
    settings.advancedMethod === "gutter_margin_grid"
  ) {
    effectiveDirection = "grid"
    const gutterPlan = buildGutterMarginGridPlan({ width, height, settings })
    warnings.push(...gutterPlan.warnings)
    return {
      xCuts: gutterPlan.xCuts,
      yCuts: gutterPlan.yCuts,
      rects: gutterPlan.rects,
      effectiveDirection,
      warnings,
    }
  } else if (
    settings.mode === "advanced" &&
    settings.advancedMethod === "auto_sprite"
  ) {
    if (!imageData) {
      warnings.push(
        "Auto Sprite Extractor requires image data. Preview was simplified.",
      )
      return {
        xCuts: [0, width],
        yCuts: [0, height],
        rects: [{ index: 0, x: 0, y: 0, width, height }],
        effectiveDirection,
        warnings,
      }
    }
    const spritePlan = buildAutoSpritePlan({
      width,
      height,
      imageData,
      settings,
    })
    warnings.push(...spritePlan.warnings)
    return {
      xCuts: spritePlan.xCuts,
      yCuts: spritePlan.yCuts,
      rects: spritePlan.rects,
      effectiveDirection,
      warnings,
    }
  } else if (effectiveDirection === "vertical") {
    if (
      settings.mode === "advanced" &&
      settings.advancedMethod === "color_match" &&
      !imageData
    ) {
      warnings.push("Color Match requires image data. Preview was simplified.")
    }
    xCuts = buildAxisCuts(settings, "x", width, imageData)
  } else if (effectiveDirection === "horizontal") {
    if (
      settings.mode === "advanced" &&
      settings.advancedMethod === "color_match" &&
      !imageData
    ) {
      warnings.push("Color Match requires image data. Preview was simplified.")
    }
    yCuts = buildAxisCuts(settings, "y", height, imageData)
  } else {
    xCuts = buildAxisCuts(settings, "x", width, imageData)
    yCuts = buildAxisCuts(settings, "y", height, imageData)
  }

  const isSocialCrop =
    settings.mode === "advanced" &&
    settings.advancedMethod === "social_carousel" &&
    settings.socialOverflowMode === "crop"
  xCuts = normalizeCuts(xCuts, width, !isSocialCrop)
  yCuts = normalizeCuts(yCuts, height, !isSocialCrop)

  const rects = buildRects(
    effectiveDirection,
    xCuts,
    yCuts,
    settings,
    width,
    height,
  )

  if (rects.length === 0) {
    warnings.push(
      "No valid slices generated. Check split settings and try again.",
    )
  }

  return {
    xCuts,
    yCuts,
    rects,
    effectiveDirection,
    warnings,
  }
}
