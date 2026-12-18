import { afterEach, describe, expect, it, vi } from "vitest"
import {
  canNativeCodecHandleRasterConfig,
  decideRasterBackend,
  registerNativeEngineBridge,
  resolveSafeBatchConcurrency,
  setEngineExecutionPreference,
  shouldPreferNativeRasterEngine,
  tryEncodeWithAdaptiveNativeBridge,
  type NativeEngineCapabilities
} from "../adaptive-router"
import { resolvePreferNativeConversion } from "../converter"

const FULL_NATIVE_CAPS: NativeEngineCapabilities = {
  available: true,
  cpuCores: 8,
  nativeCodecs: ["webp", "jpg", "png", "avif", "jxl"],
  nativeAiAvailable: true,
  nativeAiProviders: ["cpu"]
}

describe("adaptive-router", () => {
  afterEach(() => {
    registerNativeEngineBridge(null)
    setEngineExecutionPreference("auto")
  })

  it("keeps live previews < 4MP in WebView WASM while routing heavy exports to native", () => {
    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 1200,
        height: 800,
        isLivePreview: true,
        effort: 8
      })
    ).toBe("wasm")

    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 3000,
        height: 4000,
        effort: 5
      })
    ).toBe("native")

    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 800,
        height: 600,
        fileCount: 5
      })
    ).toBe("native")

    expect(
      decideRasterBackend("wasm", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 3000,
        height: 4000,
        effort: 9
      })
    ).toBe("wasm")
  })

  it("falls back cleanly to null (WASM path) when native encode fails", async () => {
    const encodeRaw = vi.fn(async () => {
      throw new Error("HTTP 501")
    })
    registerNativeEngineBridge({
      getCapabilities: async () => FULL_NATIVE_CAPS,
      encodeRaw
    })

    const out = await tryEncodeWithAdaptiveNativeBridge({
      rgba: new Uint8ClampedArray(16),
      width: 3000,
      height: 4000,
      format: "webp",
      quality: 88
    })

    expect(encodeRaw).toHaveBeenCalledTimes(1)
    expect(out).toBeNull()
  })

  it("prefers native backend for batch runs when native codec is supported", async () => {
    registerNativeEngineBridge({
      getCapabilities: async () => FULL_NATIVE_CAPS,
      encodeRaw: async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" })
    })

    const batchResult = await resolvePreferNativeConversion(
      {
        id: "batch_webp",
        name: "Batch WEBP",
        format: "webp",
        enabled: true,
        quality: 88,
        resize: { mode: "inherit" }
      },
      { mode: "batch", fileCount: 10, isLivePreview: false }
    )
    expect(batchResult).toBe(true)

    const previewResult = await shouldPreferNativeRasterEngine({
      format: "webp",
      width: 800,
      height: 600,
      isLivePreview: true
    })
    expect(previewResult).toBe(false)
  })

  it("bypasses native backend when advanced codec options are enabled", async () => {
    registerNativeEngineBridge({
      getCapabilities: async () => FULL_NATIVE_CAPS,
      encodeRaw: async () => new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" })
    })

    expect(
      canNativeCodecHandleRasterConfig("jpg", { mozjpeg: { enabled: true } })
    ).toBe(false)
    expect(
      canNativeCodecHandleRasterConfig("png", { png: { tinyMode: true } })
    ).toBe(false)
    expect(
      canNativeCodecHandleRasterConfig("png", { png: { oxipngCompression: true } })
    ).toBe(true)
    expect(
      canNativeCodecHandleRasterConfig("webp", { webp: { sharpYuv: true } })
    ).toBe(false)
    expect(
      canNativeCodecHandleRasterConfig("bmp", { bmp: { colorDepth: 1, ditheringLevel: 50 } })
    ).toBe(false)
    expect(
      canNativeCodecHandleRasterConfig("tiff", { tiff: { colorMode: "grayscale" } })
    ).toBe(false)
    expect(canNativeCodecHandleRasterConfig("tiff", undefined, 300)).toBe(false)

    expect(
      await resolvePreferNativeConversion(
        {
          id: "batch_mozjpeg",
          name: "Batch MozJPEG",
          format: "jpg",
          enabled: true,
          quality: 85,
          formatOptions: { mozjpeg: { enabled: true, progressive: true, chromaSubsampling: 2 } },
          resize: { mode: "inherit" }
        },
        { mode: "batch", fileCount: 10, isLivePreview: false }
      )
    ).toBe(false)

    expect(
      await resolvePreferNativeConversion(
        {
          id: "batch_png_oxi",
          name: "Batch PNG OxiPNG",
          format: "png",
          enabled: true,
          formatOptions: { png: { oxipngCompression: true } },
          resize: { mode: "inherit" }
        },
        { mode: "batch", fileCount: 10, isLivePreview: false }
      )
    ).toBe(true)
  })

  it("caps batch concurrency based on WASM resampling memory footprint and device RAM", () => {
    expect(
      resolveSafeBatchConcurrency({
        requestedConcurrency: 6,
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        maxImagePixels: 12_000_000,
        deviceMemoryGb: 16,
        hardwareConcurrency: 12
      })
    ).toBe(2)

    expect(
      resolveSafeBatchConcurrency({
        requestedConcurrency: 6,
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        maxImagePixels: 24_000_000,
        deviceMemoryGb: 16,
        hardwareConcurrency: 12
      })
    ).toBe(1)

    expect(
      resolveSafeBatchConcurrency({
        requestedConcurrency: 6,
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        maxImagePixels: 4_000_000,
        deviceMemoryGb: 4,
        hardwareConcurrency: 8
      })
    ).toBe(1)

    expect(
      resolveSafeBatchConcurrency({
        requestedConcurrency: 6,
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: false,
        maxImagePixels: 2_000_000,
        deviceMemoryGb: 16,
        hardwareConcurrency: 12
      })
    ).toBe(3)

    expect(
      resolveSafeBatchConcurrency({
        requestedConcurrency: 6,
        prefersNative: true,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: false,
        maxImagePixels: 12_000_000,
        deviceMemoryGb: 16,
        hardwareConcurrency: 12
      })
    ).toBe(4)
  })
})
