import { afterEach, describe, expect, it, vi } from "vitest"
import {
  canNativeCodecHandleRasterConfig,
  canUseNativeResizer,
  decideRasterBackend,
  registerNativeEngineBridge,
  resolveSafeBatchConcurrency,
  setEngineExecutionPreference,
  shouldPreferNativeRasterEngine,
  tryEncodeWithAdaptiveNativeBridge,
  tryResizeWithAdaptiveNativeBridge,
  type NativeEngineCapabilities
} from "../adaptive-router"
import { resolvePreferNativeConversion } from "../converter"

const FULL_NATIVE_CAPS: NativeEngineCapabilities = {
  available: true,
  cpuCores: 8,
  nativeCodecs: ["webp", "jpg", "png", "avif", "jxl"],
  nativeResizers: ["lanczos3", "catrom"],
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
      canNativeCodecHandleRasterConfig("webp", {
        webp: { sharpYuv: true, preserveExactAlpha: true, effort: 7, lossless: true, nearLossless: 60 }
      })
    ).toBe(true)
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

  it("scales batch concurrency dynamically from RAM budget and per-worker memory cost", () => {
    // Desktop 16 GB RAM (8 GB free), 12 threads: 12 MP & 16 MP Native Rust -> 7 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: true,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: false,
        maxImagePixels: 12_000_000,
        totalMemoryMb: 16_384,
        availableMemoryMb: 8_192,
        hardwareConcurrency: 12
      })
    ).toBe(7)

    expect(
      resolveSafeBatchConcurrency({
        prefersNative: true,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: false,
        maxImagePixels: 16_000_000,
        totalMemoryMb: 16_384,
        availableMemoryMb: 8_192,
        hardwareConcurrency: 12
      })
    ).toBe(7)

    // Desktop 16 GB RAM (8 GB free), 12 threads: 16 MP heavy WASM encoder without squoosh_resize -> 6 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: true,
        wasmEncoderWeight: "heavy",
        maxImagePixels: 16_000_000,
        totalMemoryMb: 16_384,
        availableMemoryMb: 8_192,
        hardwareConcurrency: 12
      })
    ).toBe(6)

    // Desktop 16 GB RAM (8 GB free), 12 threads: 16 MP heavy WASM encoder + squoosh_resize -> 3 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        wasmEncoderWeight: "heavy",
        maxImagePixels: 16_000_000,
        totalMemoryMb: 16_384,
        availableMemoryMb: 8_192,
        hardwareConcurrency: 12
      })
    ).toBe(3)

    // Desktop low available RAM (1.8 GB free) throttles Native Rust down to 1 worker to prevent swap
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: true,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: false,
        maxImagePixels: 12_000_000,
        totalMemoryMb: 16_384,
        availableMemoryMb: 1_800,
        hardwareConcurrency: 12
      })
    ).toBe(1)

    // macOS (totalMemoryMb only, availableMemoryMb omitted): 16 GB Native Rust -> 7 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: true,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder: false,
        maxImagePixels: 12_000_000,
        totalMemoryMb: 16_384,
        hardwareConcurrency: 12
      })
    ).toBe(7)

    // Web Chrome 16 GB (deviceMemory capped at 8 GB), 12 threads: 12 MP WebP WASM + Lanczos3 -> 3 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        wasmEncoderWeight: "standard",
        maxImagePixels: 12_000_000,
        deviceMemoryGb: 8,
        hardwareConcurrency: 12
      })
    ).toBe(3)

    // Web Firefox (deviceMemory undefined), 12 threads: 12 MP WebP WASM + Lanczos3 -> 2 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        wasmEncoderWeight: "standard",
        maxImagePixels: 12_000_000,
        deviceMemoryGb: undefined,
        hardwareConcurrency: 12
      })
    ).toBe(2)

    // Web 4 GB RAM, 8 threads: 2 MP WebP WASM + Lanczos3 -> 3 workers
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        wasmEncoderWeight: "standard",
        maxImagePixels: 2_000_000,
        deviceMemoryGb: 4,
        hardwareConcurrency: 8
      })
    ).toBe(3)

    // Huge 24 MP image with Web 4 GB RAM + squoosh_resize -> 1 worker
    expect(
      resolveSafeBatchConcurrency({
        prefersNative: false,
        usesAdvancedWasmResampling: true,
        usesWasmEncoder: true,
        wasmEncoderWeight: "heavy",
        maxImagePixels: 24_000_000,
        deviceMemoryGb: 4,
        hardwareConcurrency: 8
      })
    ).toBe(1)
  })

  it("routes lanczos3/catrom resize to native bridge and honors wasm preference override", async () => {
    const resizeRaw = vi.fn(
      async ({ dstWidth, dstHeight }: { dstWidth: number; dstHeight: number }) =>
        new Uint8ClampedArray(dstWidth * dstHeight * 4)
    )
    registerNativeEngineBridge({
      getCapabilities: async () => FULL_NATIVE_CAPS,
      resizeRaw
    })

    expect(await canUseNativeResizer("lanczos3")).toBe(true)
    expect(await canUseNativeResizer("magic-kernel")).toBe(false)

    const resized = await tryResizeWithAdaptiveNativeBridge({
      rgba: new Uint8ClampedArray(4 * 4 * 4),
      srcWidth: 4,
      srcHeight: 4,
      dstWidth: 2,
      dstHeight: 2,
      algorithm: "lanczos3"
    })
    expect(resized).not.toBeNull()
    expect(resized?.byteLength).toBe(2 * 2 * 4)
    expect(resizeRaw).toHaveBeenCalledTimes(1)

    setEngineExecutionPreference("wasm")
    expect(await canUseNativeResizer("lanczos3")).toBe(false)
    expect(
      await tryResizeWithAdaptiveNativeBridge({
        rgba: new Uint8ClampedArray(4 * 4 * 4),
        srcWidth: 4,
        srcHeight: 4,
        dstWidth: 2,
        dstHeight: 2,
        algorithm: "lanczos3"
      })
    ).toBeNull()
  })
})
