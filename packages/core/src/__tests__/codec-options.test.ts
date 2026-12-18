import { describe, expect, it } from "vitest"
import {
  buildNormalizedAvifOptions,
  clampAvifSpeed,
  mapAvifTuneToNumeric,
  normalizeAvifSubsample,
  resolveAvifQualityAlpha
} from "../avif-options"
import { normalizeJxlEffort, normalizeJxlEpf } from "../jxl-options"

describe("AVIF codec options normalization", () => {
  it("clamps speed, normalizes subsample and maps tune enum", () => {
    expect(clampAvifSpeed(-5)).toBe(0)
    expect(clampAvifSpeed(15)).toBe(10)
    expect(clampAvifSpeed(Number.NaN)).toBe(6)

    expect(normalizeAvifSubsample(2)).toBe(2)
    expect(normalizeAvifSubsample(99)).toBe(1)

    expect(mapAvifTuneToNumeric("auto")).toBe(0)
    expect(mapAvifTuneToNumeric("ssim")).toBe(1)
    expect(mapAvifTuneToNumeric("psnr")).toBe(2)
  })

  it("prioritizes highAlphaQuality over explicit qualityAlpha", () => {
    expect(resolveAvifQualityAlpha({ highAlphaQuality: true, qualityAlpha: 40 })).toBe(100)
    expect(resolveAvifQualityAlpha({ highAlphaQuality: false, qualityAlpha: 72 })).toBe(72)
    expect(resolveAvifQualityAlpha({ highAlphaQuality: false })).toBe(-1)
  })

  it("builds normalized AVIF options payload", () => {
    expect(
      buildNormalizedAvifOptions({
        quality: 85,
        avif: { speed: 4, subsample: 3, tune: "ssim", lossless: true, highAlphaQuality: false }
      })
    ).toEqual({
      quality: 85,
      qualityAlpha: -1,
      speed: 4,
      subsample: 3,
      tune: 1,
      lossless: true
    })
  })
})

describe("JXL codec options normalization", () => {
  it("clamps effort (1-9) and validates EPF (0-3)", () => {
    expect(normalizeJxlEffort(0)).toBe(1)
    expect(normalizeJxlEffort(12)).toBe(9)
    expect(normalizeJxlEffort(undefined)).toBe(7)

    expect(normalizeJxlEpf(3)).toBe(3)
    expect(normalizeJxlEpf(9 as never)).toBe(1)
  })
})
