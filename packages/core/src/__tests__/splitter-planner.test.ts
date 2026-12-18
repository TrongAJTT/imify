import { describe, expect, it } from "vitest"
import {
  DEFAULT_SPLITTER_SPLIT_SETTINGS,
  buildSplitterSplitPlan,
  computeSocialOverflowTargetSize,
  splitterNeedsPixelData,
  type SplitterImageDataLike,
  type SplitterSplitSettings,
} from "../splitter"

function makeSettings(
  patch: Partial<SplitterSplitSettings> = {},
): SplitterSplitSettings {
  return {
    ...DEFAULT_SPLITTER_SPLIT_SETTINGS,
    colorRules: DEFAULT_SPLITTER_SPLIT_SETTINGS.colorRules.map((r) => ({ ...r })),
    customGuides: DEFAULT_SPLITTER_SPLIT_SETTINGS.customGuides.map((g) => ({
      ...g,
    })),
    ...patch,
  }
}

function makeSolidImage(
  width: number,
  height: number,
  rgba: [number, number, number, number] = [0, 0, 0, 0],
): SplitterImageDataLike {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i += 1) {
    const o = i * 4
    data[o] = rgba[0]
    data[o + 1] = rgba[1]
    data[o + 2] = rgba[2]
    data[o + 3] = rgba[3]
  }
  return { width, height, data }
}

function paintRect(
  img: SplitterImageDataLike,
  x: number,
  y: number,
  w: number,
  h: number,
  rgba: [number, number, number, number],
) {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      if (px < 0 || py < 0 || px >= img.width || py >= img.height) continue
      const o = (py * img.width + px) * 4
      img.data[o] = rgba[0]
      img.data[o + 1] = rgba[1]
      img.data[o + 2] = rgba[2]
      img.data[o + 3] = rgba[3]
    }
  }
}

describe("splitterNeedsPixelData", () => {
  it("returns false for geometric modes and true only for pixel-scan modes", () => {
    expect(splitterNeedsPixelData(makeSettings({ mode: "basic" }))).toBe(false)
    expect(
      splitterNeedsPixelData(
        makeSettings({ mode: "advanced", advancedMethod: "pixel_pattern" }),
      ),
    ).toBe(false)
    expect(
      splitterNeedsPixelData(
        makeSettings({ mode: "advanced", advancedMethod: "social_carousel" }),
      ),
    ).toBe(false)
    expect(
      splitterNeedsPixelData(
        makeSettings({ mode: "advanced", advancedMethod: "gutter_margin_grid" }),
      ),
    ).toBe(false)
    expect(
      splitterNeedsPixelData(
        makeSettings({ mode: "advanced", advancedMethod: "color_match" }),
      ),
    ).toBe(true)
    expect(
      splitterNeedsPixelData(
        makeSettings({ mode: "advanced", advancedMethod: "auto_sprite" }),
      ),
    ).toBe(true)
  })
})

describe("buildSplitterSplitPlan — basic & patterns", () => {
  it("splits vertically by count", () => {
    const plan = buildSplitterSplitPlan({
      width: 900,
      height: 400,
      settings: makeSettings({
        mode: "basic",
        direction: "vertical",
        basicMethod: "count",
        countX: 3,
      }),
    })
    expect(plan.effectiveDirection).toBe("vertical")
    expect(plan.xCuts).toEqual([0, 300, 600, 900])
    expect(plan.rects).toHaveLength(3)
    expect(plan.rects[1]).toEqual({
      index: 1,
      x: 300,
      y: 0,
      width: 300,
      height: 400,
    })
  })

  it("splits horizontally by pixel step and respects reverse order", () => {
    const plan = buildSplitterSplitPlan({
      width: 200,
      height: 500,
      settings: makeSettings({
        mode: "basic",
        direction: "horizontal",
        basicMethod: "pixel",
        pixelY: 200,
        verticalOrder: "bottom_to_top",
      }),
    })
    expect(plan.yCuts).toEqual([0, 200, 400, 500])
    expect(plan.rects.map((r) => r.y)).toEqual([400, 200, 0])
  })

  it("splits by repeating pixel pattern and custom guides", () => {
    const patternPlan = buildSplitterSplitPlan({
      width: 1000,
      height: 300,
      settings: makeSettings({
        mode: "advanced",
        direction: "vertical",
        advancedMethod: "pixel_pattern",
        pixelPatternX: "200, 300",
      }),
    })
    expect(patternPlan.xCuts).toEqual([0, 200, 500, 700, 1000])

    const guidePlan = buildSplitterSplitPlan({
      width: 1000,
      height: 500,
      settings: makeSettings({
        mode: "advanced",
        direction: "vertical",
        advancedMethod: "custom_list",
        customGuides: [
          { id: "g1", value: 20, unit: "percent", edge: "left" },
          { id: "g2", value: 150, unit: "pixel", edge: "right" },
        ],
      }),
    })
    expect(guidePlan.xCuts).toEqual([0, 200, 850, 1000])
  })
})

describe("buildSplitterSplitPlan — social carousel & gutter grid", () => {
  it("resolves effectiveDirection from image orientation and computes trailing target size", () => {
    const portrait = buildSplitterSplitPlan({
      width: 1000,
      height: 2600,
      settings: makeSettings({
        mode: "advanced",
        direction: "vertical", // Intentionally stale vs portrait image
        advancedMethod: "social_carousel",
        socialTargetRatio: "1:1",
        socialOverflowMode: "pad",
      }),
    })
    expect(portrait.effectiveDirection).toBe("horizontal")
    expect(portrait.yCuts).toEqual([0, 1000, 2000, 2600])
    const lastRect = portrait.rects[portrait.rects.length - 1]
    expect(
      computeSocialOverflowTargetSize({
        rect: lastRect,
        targetRatio: "1:1",
        effectiveDirection: portrait.effectiveDirection,
      }),
    ).toEqual({ width: 1000, height: 1000 })
  })

  it("handles gutter/margin grid with distribute remainder mode", () => {
    const plan = buildSplitterSplitPlan({
      width: 101,
      height: 50,
      settings: makeSettings({
        mode: "advanced",
        advancedMethod: "gutter_margin_grid",
        gridColumns: 2,
        gridRows: 1,
        gridMarginX: 10,
        gridMarginY: 5,
        gridGutterX: 10,
        gridGutterY: 0,
        gridRemainderMode: "distribute",
      }),
    })
    expect(plan.effectiveDirection).toBe("grid")
    // Available width = 101 - 20 - 10 = 71 -> 36 and 35
    expect(plan.rects.map((r) => [r.x, r.width])).toEqual([
      [10, 36],
      [56, 35],
    ])
  })
})

describe("buildSplitterSplitPlan — color match & auto sprite", () => {
  it("detects horizontal separator band and honors skipBefore streak", () => {
    const img = makeSolidImage(20, 40, [0, 0, 0, 255])
    // Single white row at y=10 (should be skipped when skipBefore=1)
    paintRect(img, 0, 10, 20, 1, [255, 255, 255, 255])
    // Two consecutive white rows at y=25..26 (should trigger a cut)
    paintRect(img, 0, 25, 20, 2, [255, 255, 255, 255])

    const plan = buildSplitterSplitPlan({
      width: 20,
      height: 40,
      imageData: img,
      settings: makeSettings({
        mode: "advanced",
        direction: "horizontal",
        advancedMethod: "color_match",
        colorMatchTolerance: 5,
        colorMatchSkipBefore: 1,
        colorMatchSkipPixels: 5,
        colorMatchSafeZoneEnabled: true,
        colorMatchSafeVarianceThreshold: 100,
        colorMatchSafeSearchRadius: 2,
        colorRules: [
          { id: "w", color: "#ffffff", mode: "min", value: 90, errorMargin: 0 },
        ],
      }),
    })
    expect(plan.yCuts).toEqual([0, 26, 40])
  })

  it("extracts connected sprite islands with flat Int32Array DFS stack and respects connectivity", () => {
    const img = makeSolidImage(30, 30, [0, 0, 0, 0])
    // Sprite A: two diagonally touching 3x3 blocks (1 component in 8-way, 2 in 4-way)
    paintRect(img, 1, 1, 3, 3, [255, 0, 0, 255])
    paintRect(img, 4, 4, 3, 3, [255, 0, 0, 255])
    // Sprite B: separate island
    paintRect(img, 18, 15, 6, 8, [0, 255, 0, 255])

    const plan8 = buildSplitterSplitPlan({
      width: 30,
      height: 30,
      imageData: img,
      settings: makeSettings({
        mode: "advanced",
        advancedMethod: "auto_sprite",
        spriteAlphaThreshold: 10,
        spriteConnectivity: 8,
        spriteMinArea: 5,
        spritePadding: 1,
        spriteSortMode: "left_right",
      }),
    })
    expect(plan8.rects).toHaveLength(2)
    expect(plan8.rects[0]).toEqual({ index: 0, x: 0, y: 0, width: 8, height: 8 })
    expect(plan8.rects[1]).toEqual({
      index: 1,
      x: 17,
      y: 14,
      width: 8,
      height: 10,
    })

    const plan4 = buildSplitterSplitPlan({
      width: 30,
      height: 30,
      imageData: img,
      settings: makeSettings({
        mode: "advanced",
        advancedMethod: "auto_sprite",
        spriteAlphaThreshold: 10,
        spriteConnectivity: 4,
        spriteMinArea: 5,
        spritePadding: 0,
      }),
    })
    expect(plan4.rects).toHaveLength(3)
  })
})
