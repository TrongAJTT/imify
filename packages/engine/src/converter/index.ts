import type { FormatConfig, ImageFormat, RasterWatermarkConfig } from "@imify/core/types"
import {
  canNativeCodecHandleRasterConfig,
  shouldPreferNativeRasterEngine,
  type EngineExecutionContext
} from "../adaptive-router"
import { convertRasterImage } from "./canvas-engine"
import { convertSourceToIcoOutput } from "./ico-encoder"
import { convertImageToPdf } from "./pdf-engine"
import { convertImageWithWorker, isConversionWorkerSupported } from "./conversion-worker-pool"
import { shouldUseEngineWasmWorkers } from "./runtime-adapter"
import { applyWatermarkToImageBlob, hasActiveWatermark } from "./watermark-renderer"
import { shouldUseWebpWasm } from "./webp-encoder"
export { registerEngineRuntimeAdapter } from "./runtime-adapter"

export interface ConvertImageParams {
  sourceBlob: Blob
  config: FormatConfig
  /** Optional: If true, force usage of native browser encoder if available */
  preferNative?: boolean
  watermark?: RasterWatermarkConfig | null
  watermarkLogoBitmap?: ImageBitmap | null
  executionContext?: EngineExecutionContext
  signal?: AbortSignal
}

export interface ConvertImageResult {
  blob: Blob
  format: ImageFormat
  outputExtension?: string
  width?: number
  height?: number
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return
  }
  const error = new Error("Conversion task aborted")
  error.name = "AbortError"
  throw error
}

function hasHeavyPngOptions(config: FormatConfig): boolean {
  const pngOpts = config.formatOptions?.png
  if (!pngOpts) {
    return false
  }
  const hasDithering =
    typeof pngOpts.ditheringLevel === "number"
      ? pngOpts.ditheringLevel > 0
      : Boolean(pngOpts.dithering)

  return Boolean(
    pngOpts.tinyMode ||
      pngOpts.cleanTransparentPixels ||
      pngOpts.autoGrayscale ||
      hasDithering ||
      pngOpts.progressiveInterlaced ||
      pngOpts.oxipngCompression
  )
}

/**
 * Returns true when encoding or resampling involves CPU/WASM work heavy enough
 * that it should execute inside ConversionWorkerPool instead of the main thread.
 */
export function shouldRunConversionInWorker(config: FormatConfig): boolean {
  if (config.format === "pdf") {
    return false
  }
  if (!isConversionWorkerSupported()) {
    return false
  }

  const wasmWorkersAllowed = shouldUseEngineWasmWorkers()

  if (config.format === "ico") {
    return true
  }

  const resampling = config.resize.resamplingAlgorithm
  if (resampling && resampling !== "browser-default") {
    return wasmWorkersAllowed
  }

  if (config.format === "bmp" || config.format === "tiff") {
    return true
  }

  if (config.format === "avif" || config.format === "jxl") {
    return wasmWorkersAllowed
  }

  if (config.format === "jpg" && config.formatOptions?.mozjpeg?.enabled) {
    return wasmWorkersAllowed
  }

  if (
    config.format === "webp" &&
    shouldUseWebpWasm({ quality: config.quality, webp: config.formatOptions?.webp })
  ) {
    return wasmWorkersAllowed
  }

  if (config.format === "png" && hasHeavyPngOptions(config)) {
    return wasmWorkersAllowed
  }

  return false
}

/**
 * Checks whether the current runtime has an active Native Go/Rust backend that
 * should handle this conversion instead of spawning Web Workers.
 */
export async function resolvePreferNativeConversion(
  config: FormatConfig,
  executionContext?: EngineExecutionContext
): Promise<boolean> {
  if (config.format === "pdf" || config.format === "ico") {
    return false
  }
  const tiffTargetDpi = typeof config.resize.dpi === "number" ? config.resize.dpi : undefined
  if (!canNativeCodecHandleRasterConfig(config.format, config.formatOptions, tiffTargetDpi)) {
    return false
  }
  return shouldPreferNativeRasterEngine({
    format: config.format,
    width: executionContext?.widthHint ?? 2000,
    height: executionContext?.heightHint ?? 2000,
    fileCount:
      executionContext?.fileCount ?? (executionContext?.mode === "batch" ? 2 : 1),
    isLivePreview: executionContext?.isLivePreview,
    effort: config.formatOptions?.webp?.effort ?? config.formatOptions?.jxl?.effort,
    formatOptions: config.formatOptions,
    tiffTargetDpi
  })
}

export async function convertImage(
  params: ConvertImageParams
): Promise<ConvertImageResult> {
  const {
    sourceBlob,
    config,
    watermark,
    watermarkLogoBitmap,
    executionContext,
    signal
  } = params
  throwIfAborted(signal)

  if (config.format === "pdf") {
    const pdfSourceBlob = hasActiveWatermark(watermark)
      ? await applyWatermarkToImageBlob(sourceBlob, watermark)
      : sourceBlob
    throwIfAborted(signal)
    const blob = await convertImageToPdf({
      sourceBlob: pdfSourceBlob,
      resize: config.resize
    })

    return {
      blob,
      format: "pdf"
    }
  }

  if (config.format === "ico") {
    if (!shouldRunConversionInWorker(config)) {
      const icoSourceBlob = hasActiveWatermark(watermark)
        ? await applyWatermarkToImageBlob(sourceBlob, watermark)
        : sourceBlob
      throwIfAborted(signal)
      const icoOutput = await convertSourceToIcoOutput(icoSourceBlob, config.formatOptions?.ico)

      return {
        blob: icoOutput.blob,
        format: "ico",
        outputExtension: icoOutput.outputExtension
      }
    }

    try {
      return await convertImageWithWorker(sourceBlob, config, signal, watermark)
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError" || signal?.aborted) {
        throwIfAborted(signal)
      }
      const icoSourceBlob = hasActiveWatermark(watermark)
        ? await applyWatermarkToImageBlob(sourceBlob, watermark)
        : sourceBlob
      const icoOutput = await convertSourceToIcoOutput(icoSourceBlob, config.formatOptions?.ico)

      return {
        blob: icoOutput.blob,
        format: "ico",
        outputExtension: icoOutput.outputExtension
      }
    }
  }

  const preferNative = await resolvePreferNativeConversion(config, executionContext)
  throwIfAborted(signal)

  if (preferNative || !shouldRunConversionInWorker(config)) {
    const raster = await convertRasterImage({
      sourceBlob,
      targetFormat: config.format,
      resize: config.resize,
      quality: config.quality,
      formatOptions: config.formatOptions,
      watermark,
      watermarkLogoBitmap,
      executionContext,
      signal
    })

    return {
      blob: raster.outputBlob,
      format: config.format,
      width: raster.width,
      height: raster.height
    }
  }

  try {
    return await convertImageWithWorker(sourceBlob, config, signal, watermark)
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError" || signal?.aborted) {
      throwIfAborted(signal)
    }
    const raster = await convertRasterImage({
      sourceBlob,
      targetFormat: config.format,
      resize: config.resize,
      quality: config.quality,
      watermark,
      watermarkLogoBitmap,
      executionContext,
      signal,
      formatOptions: {
        avif: config.formatOptions?.avif,
        bmp: config.formatOptions?.bmp,
        jxl: config.formatOptions?.jxl,
        mozjpeg: config.formatOptions?.mozjpeg,
        png: config.formatOptions?.png,
        tiff: config.formatOptions?.tiff,
        webp: config.formatOptions?.webp
      }
    })

    return {
      blob: raster.outputBlob,
      format: config.format,
      width: raster.width,
      height: raster.height
    }
  }
}

export * from "./pdf-engine"
export * from "./pdf-reader"
export * from "./streaming-zip"
export * from "./streaming-pdf"
export * from "./watermark-renderer"

