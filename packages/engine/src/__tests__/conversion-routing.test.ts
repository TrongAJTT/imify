import { afterEach, describe, expect, it } from "vitest"
import type { FormatConfig } from "@imify/core/types"
import { registerEngineRuntimeAdapter, shouldRunConversionInWorker } from "../converter"
import { hasActiveWatermark } from "../converter/watermark-renderer"

const origWorker = globalThis.Worker

function makeConfig(overrides: Partial<FormatConfig> = {}): FormatConfig {
  return {
    id: "test",
    name: "Test",
    format: "jpg",
    enabled: true,
    quality: 88,
    resize: { mode: "inherit" },
    ...overrides
  }
}

describe("shouldRunConversionInWorker", () => {
  afterEach(() => {
    registerEngineRuntimeAdapter({ useWasmWorkers: true })
    globalThis.Worker = origWorker
  })

  it("keeps lightweight browser-native formats on fast main-thread path", () => {
    globalThis.Worker = class MockWorker {} as unknown as typeof Worker
    registerEngineRuntimeAdapter({ useWasmWorkers: true })

    expect(shouldRunConversionInWorker(makeConfig({ format: "jpg" }))).toBe(false)
    expect(shouldRunConversionInWorker(makeConfig({ format: "png" }))).toBe(false)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "webp",
          formatOptions: {
            webp: { lossless: false, nearLossless: 100, effort: 5, sharpYuv: false, preserveExactAlpha: false }
          }
        })
      )
    ).toBe(false)
    expect(shouldRunConversionInWorker(makeConfig({ format: "pdf" }))).toBe(false)
  })

  it("routes heavy codecs and advanced resampling to ConversionWorkerPool when workers are supported", () => {
    globalThis.Worker = class MockWorker {} as unknown as typeof Worker
    registerEngineRuntimeAdapter({ useWasmWorkers: true })

    expect(shouldRunConversionInWorker(makeConfig({ format: "avif" }))).toBe(true)
    expect(shouldRunConversionInWorker(makeConfig({ format: "jxl" }))).toBe(true)
    expect(shouldRunConversionInWorker(makeConfig({ format: "bmp" }))).toBe(true)
    expect(shouldRunConversionInWorker(makeConfig({ format: "tiff" }))).toBe(true)
    expect(shouldRunConversionInWorker(makeConfig({ format: "ico" }))).toBe(true)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "jpg",
          formatOptions: { mozjpeg: { enabled: true, progressive: true, chromaSubsampling: 2 } }
        })
      )
    ).toBe(true)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "webp",
          formatOptions: {
            webp: { lossless: false, nearLossless: 100, effort: 7, sharpYuv: false, preserveExactAlpha: false }
          }
        })
      )
    ).toBe(true)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "png",
          formatOptions: { png: { tinyMode: true } }
        })
      )
    ).toBe(true)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "jpg",
          resize: { mode: "scale", value: 50, resamplingAlgorithm: "lanczos3" }
        })
      )
    ).toBe(true)
  })

  it("respects useWasmWorkers = false for WASM codecs (extension runtime)", () => {
    globalThis.Worker = class MockWorker {} as unknown as typeof Worker
    registerEngineRuntimeAdapter({ useWasmWorkers: false })

    expect(shouldRunConversionInWorker(makeConfig({ format: "avif" }))).toBe(false)
    expect(shouldRunConversionInWorker(makeConfig({ format: "jxl" }))).toBe(false)
    expect(
      shouldRunConversionInWorker(
        makeConfig({
          format: "jpg",
          formatOptions: { mozjpeg: { enabled: true } }
        })
      )
    ).toBe(false)
    expect(shouldRunConversionInWorker(makeConfig({ format: "bmp" }))).toBe(true)
  })
})

describe("hasActiveWatermark", () => {
  it("validates none, empty text, and active text/logo watermarks", () => {
    expect(hasActiveWatermark(undefined)).toBe(false)
    expect(
      hasActiveWatermark({
        type: "none",
        position: "bottom-right",
        opacity: 70,
        paddingPx: 24,
        text: "imify",
        textColor: "#fff",
        textScalePercent: 5,
        logoScalePercent: 16
      })
    ).toBe(false)
    expect(
      hasActiveWatermark({
        type: "text",
        position: "bottom-right",
        opacity: 70,
        paddingPx: 24,
        text: "   ",
        textColor: "#fff",
        textScalePercent: 5,
        logoScalePercent: 16
      })
    ).toBe(false)
    expect(
      hasActiveWatermark({
        type: "text",
        position: "bottom-right",
        opacity: 70,
        paddingPx: 24,
        text: "Imify",
        textColor: "#fff",
        textScalePercent: 5,
        logoScalePercent: 16
      })
    ).toBe(true)
    expect(
      hasActiveWatermark({
        type: "logo",
        position: "bottom-right",
        opacity: 70,
        paddingPx: 24,
        text: "",
        textColor: "#fff",
        textScalePercent: 5,
        logoScalePercent: 16,
        logoBlobId: "logo-1"
      })
    ).toBe(true)
  })
})
