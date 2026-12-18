import {
  getCanonicalExtension,
  mapQuickExportToEngineConfig,
  type FormatCodecOptions,
  type ImageFormat,
  type QuickExportFormat,
} from "@imify/core"
import {
  buildSmartOutputFileName,
  reserveUniqueFileName,
} from "@imify/core/file-name-pattern"
import {
  buildSplitterSplitPlan,
  computeSocialOverflowTargetSize,
  splitterNeedsPixelData,
  type SplitterDirection,
  type SplitterSplitRect,
  type SplitterSplitSettings,
} from "@imify/core/splitter"
import {
  canNativeCodecHandleRasterConfig,
  decideRasterBackend,
  getFreshNativeCapabilities,
  resolveSafeBatchConcurrency,
  tryEncodeWithAdaptiveNativeBridge,
} from "../adaptive-router"
import { StreamingPdfWriter } from "../converter/streaming-pdf"
import { StreamingZip } from "../converter/streaming-zip"
import { encodeWebp } from "../converter/webp-encoder"
import { decodeFileToImageData } from "../image-pipeline/decode-image-data"

type DrawCanvas = OffscreenCanvas | HTMLCanvasElement
type DrawContext = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

export interface SplitterEncodedSlice {
  index: number
  rect: SplitterSplitRect
  width: number
  height: number
  blob: Blob
  /** Raw RGBA pixels populated only for non-JPEG PDF exports to avoid encode/decode roundtrips. */
  rgbaBytes?: Uint8Array
  extension: string
}

export interface SplitterExportProgressPayload {
  phase: "splitting" | "encoding" | "packaging"
  imageIndex: number
  imageCount: number
  fileName: string
  completedSlices: number
  totalSlices: number
  percent: number
}

export interface SplitterExportFileInput {
  id: string
  file: File
}

export interface SplitterExportSliceFile {
  name: string
  blob: Blob
  index: number
  totalEstimated: number
}

export type SplitterExportDownloadMode =
  | "zip"
  | "one_by_one"
  | "pdf"
  | "individual_pdf"

export interface SplitterExportBatchOptions {
  items: readonly SplitterExportFileInput[]
  splitSettings: SplitterSplitSettings
  quickExportFormat: QuickExportFormat
  fileNamePattern: string
  customInput?: string
  downloadMode: SplitterExportDownloadMode
  batchConcurrency?: "auto" | number
  signal?: AbortSignal
  onProgress?: (payload: SplitterExportProgressPayload) => void
  onWarning?: (warning: string) => void
  /** Called immediately as each slice finishes in `one_by_one` or `individual_pdf` mode. */
  onSliceReady?: (sliceFile: SplitterExportSliceFile) => Promise<void> | void
}

export interface SplitterExportBatchResult {
  zipBlob?: Blob
  pdfBlob?: Blob
  files?: SplitterExportSliceFile[]
  totalFiles: number
  warnings: string[]
}

function createAbortError(message = "Split export aborted"): Error {
  const error = new Error(message)
  error.name = "AbortError"
  return error
}

export function isSplitterAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError"
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError()
  }
}

function createDrawCanvas(width: number, height: number): DrawCanvas {
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(width, height)
  }

  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  return canvas
}

function releaseDrawCanvas(canvas: DrawCanvas): void {
  canvas.width = 0
  canvas.height = 0
}

function getMimeTypeForFormat(format: ImageFormat): string {
  switch (format) {
    case "jpg":
      return "image/jpeg"
    case "webp":
      return "image/webp"
    case "png":
    default:
      return "image/png"
  }
}

async function canvasToBlobDirect(
  canvas: DrawCanvas,
  type: string,
  quality?: number,
): Promise<Blob> {
  if (
    typeof OffscreenCanvas !== "undefined" &&
    canvas instanceof OffscreenCanvas
  ) {
    return quality === undefined
      ? canvas.convertToBlob({ type })
      : canvas.convertToBlob({ type, quality })
  }

  return new Promise<Blob>((resolve, reject) => {
    ;(canvas as HTMLCanvasElement).toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Unable to encode split slice canvas."))
          return
        }
        resolve(blob)
      },
      type,
      quality,
    )
  })
}

function drawSocialOverflowAdjustedSegment(args: {
  context: DrawContext
  bitmap: ImageBitmap
  rect: SplitterSplitRect
  targetWidth: number
  targetHeight: number
  overflowMode: "crop" | "stretch" | "pad"
  padColor: string
}): void {
  const {
    context,
    bitmap,
    rect,
    targetWidth,
    targetHeight,
    overflowMode,
    padColor,
  } = args

  if (overflowMode === "stretch") {
    context.drawImage(
      bitmap,
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      0,
      0,
      targetWidth,
      targetHeight,
    )
    return
  }

  context.fillStyle = padColor
  context.fillRect(0, 0, targetWidth, targetHeight)
  const dx = Math.round((targetWidth - rect.width) / 2)
  const dy = Math.round((targetHeight - rect.height) / 2)
  context.drawImage(
    bitmap,
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    dx,
    dy,
    rect.width,
    rect.height,
  )
}

async function runWithBoundedConcurrency<TInput, TOutput>(
  items: readonly TInput[],
  concurrency: number,
  signal: AbortSignal | undefined,
  worker: (item: TInput, index: number) => Promise<TOutput>,
): Promise<TOutput[]> {
  if (items.length === 0) {
    return []
  }

  const results = new Array<TOutput>(items.length)
  const workerCount = Math.max(
    1,
    Math.min(Math.floor(concurrency) || 1, items.length),
  )
  let nextIndex = 0

  const runSlot = async () => {
    while (nextIndex < items.length) {
      throwIfAborted(signal)
      const current = nextIndex
      nextIndex += 1
      results[current] = await worker(items[current], current)
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => runSlot()))
  return results
}

function resolveSliceTargetSize(args: {
  rect: SplitterSplitRect
  isLastSegment: boolean
  splitSettings: SplitterSplitSettings
  effectiveDirection: SplitterDirection
}): { width: number; height: number; useSocialOverflowAdjust: boolean } {
  const { rect, isLastSegment, splitSettings, effectiveDirection } = args
  const useSocialOverflowAdjust =
    splitSettings.mode === "advanced" &&
    splitSettings.advancedMethod === "social_carousel" &&
    splitSettings.socialOverflowMode !== "crop" &&
    isLastSegment

  if (useSocialOverflowAdjust) {
    const adjusted = computeSocialOverflowTargetSize({
      rect,
      targetRatio: splitSettings.socialTargetRatio,
      effectiveDirection,
    })
    return {
      width: adjusted.width,
      height: adjusted.height,
      useSocialOverflowAdjust: true,
    }
  }

  return {
    width: Math.max(1, Math.round(rect.width)),
    height: Math.max(1, Math.round(rect.height)),
    useSocialOverflowAdjust: false,
  }
}

async function encodeSliceOnePass(args: {
  bitmap: ImageBitmap
  rect: SplitterSplitRect
  isLastSegment: boolean
  splitSettings: SplitterSplitSettings
  effectiveDirection: SplitterDirection
  quickExportFormat: QuickExportFormat
  targetFormat: ImageFormat
  quality: number
  codecOptions: Partial<FormatCodecOptions>
  prefersNative: boolean
  extension: string
  outputRawRgbaForPdf?: boolean
  signal?: AbortSignal
}): Promise<SplitterEncodedSlice> {
  const {
    bitmap,
    rect,
    isLastSegment,
    splitSettings,
    effectiveDirection,
    quickExportFormat,
    targetFormat,
    quality,
    codecOptions,
    prefersNative,
    extension,
    outputRawRgbaForPdf = false,
    signal,
  } = args

  throwIfAborted(signal)

  const { width, height, useSocialOverflowAdjust } = resolveSliceTargetSize({
    rect,
    isLastSegment,
    splitSettings,
    effectiveDirection,
  })

  const canvas = createDrawCanvas(width, height)
  try {
    const context = canvas.getContext("2d") as DrawContext | null
    if (!context) {
      throw new Error("Unable to get canvas context for split segment.")
    }

    if (useSocialOverflowAdjust) {
      drawSocialOverflowAdjustedSegment({
        context,
        bitmap,
        rect,
        targetWidth: width,
        targetHeight: height,
        overflowMode: splitSettings.socialOverflowMode,
        padColor: splitSettings.socialPadColor,
      })
    } else {
      context.drawImage(
        bitmap,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        width,
        height,
      )
    }

    throwIfAborted(signal)

    // 0. Non-JPEG PDF export fast-path: pass RGBA directly to StreamingPdfWriter
    //    to eliminate redundant PNG/WebP encode followed by bitmap decode.
    if (outputRawRgbaForPdf) {
      const imageData = context.getImageData(0, 0, width, height)
      const rgbaBytes = new Uint8Array(
        imageData.data.buffer,
        imageData.data.byteOffset,
        imageData.data.byteLength,
      )
      return {
        index: rect.index,
        rect,
        width,
        height,
        blob: new Blob([], { type: "application/octet-stream" }),
        rgbaBytes,
        extension: "pdf",
      }
    }

    // 1. Desktop Native Rust encoder when adaptive routing prefers native.
    if (prefersNative) {
      const imageData = context.getImageData(0, 0, width, height)
      const webpOpts = codecOptions.webp
      const nativeBlob = await tryEncodeWithAdaptiveNativeBridge({
        rgba: imageData.data,
        width,
        height,
        format: targetFormat,
        quality,
        effort: webpOpts?.effort,
        lossless: webpOpts?.lossless,
        sharpYuv: webpOpts?.sharpYuv,
        preserveExactAlpha: webpOpts?.preserveExactAlpha,
        nearLossless: webpOpts?.nearLossless,
        formatOptions: codecOptions as FormatCodecOptions,
        signal,
      })
      if (nativeBlob) {
        return {
          index: rect.index,
          rect,
          width,
          height,
          blob: nativeBlob,
          extension,
        }
      }
    }

    // 2. Web/Extension WebP HQ (lossless) via WasmWorkerPool.
    if (quickExportFormat === "webp-lossless") {
      const imageData = context.getImageData(0, 0, width, height)
      const blob = await encodeWebp(imageData, {
        quality,
        webp: codecOptions.webp,
      })
      return { index: rect.index, rect, width, height, blob, extension }
    }

    // 3. Direct 1-pass Canvas encode for PNG, JPG, and standard WebP (no intermediate PNG).
    const mimeType = getMimeTypeForFormat(targetFormat)
    const normalizedQuality =
      targetFormat === "png" ? undefined : Math.max(0.01, Math.min(1, quality / 100))
    const blob = await canvasToBlobDirect(canvas, mimeType, normalizedQuality)
    return { index: rect.index, rect, width, height, blob, extension }
  } finally {
    releaseDrawCanvas(canvas)
  }
}

/**
 * Creates an uncompressed (STORE / level 0) ZIP archive via StreamingZip so
 * pre-compressed images (PNG/JPG/WebP) are packaged instantaneously without
 * blocking CPU on redundant DEFLATE compression.
 */
export async function createZipBlob(
  files: Array<{ name: string; blob: Blob }>,
  signal?: AbortSignal,
): Promise<Blob> {
  const streamingZip = new StreamingZip({ level: 0 })
  try {
    for (const file of files) {
      throwIfAborted(signal)
      await streamingZip.addFile(file.name, file.blob)
    }
    throwIfAborted(signal)
    return await streamingZip.finalize()
  } catch (error) {
    streamingZip.abort()
    throw error
  }
}

/**
 * Single-pass, adaptive, abortable split & encode pipeline for one image.
 * - Only decodes raw ImageData when the split method requires pixel inspection.
 * - Never encodes through an intermediate PNG before converting to target format.
 * - Releases OffscreenCanvas surfaces per slice and closes ImageBitmap on exit.
 */
export async function splitAndEncodeImage(args: {
  file: File
  splitSettings: SplitterSplitSettings
  quickExportFormat: QuickExportFormat
  batchConcurrency?: "auto" | number
  outputRawRgbaForPdf?: boolean
  signal?: AbortSignal
  onSliceProgress?: (completed: number, total: number) => void
}): Promise<{
  slices: SplitterEncodedSlice[]
  warnings: string[]
  effectiveDirection: SplitterDirection
}> {
  const {
    file,
    splitSettings,
    quickExportFormat,
    batchConcurrency = "auto",
    outputRawRgbaForPdf = false,
    signal,
    onSliceProgress,
  } = args

  throwIfAborted(signal)

  const engineConfig = mapQuickExportToEngineConfig(quickExportFormat)
  const targetFormat = engineConfig.targetFormat as ImageFormat
  const extension = getCanonicalExtension(targetFormat)
  const needsPixels = splitterNeedsPixelData(splitSettings)

  let bitmap: ImageBitmap | null = null
  let planWidth = 0
  let planHeight = 0
  let plan: ReturnType<typeof buildSplitterSplitPlan>

  if (needsPixels) {
    const decoded = await decodeFileToImageData(file)
    throwIfAborted(signal)

    planWidth = decoded.width
    planHeight = decoded.height
    plan = buildSplitterSplitPlan({
      width: decoded.width,
      height: decoded.height,
      imageData: decoded.imageData,
      settings: splitSettings,
    })

    // Use decoded pixels directly for TIFF fallback; otherwise decode native bitmap.
    bitmap =
      decoded.backend === "utif"
        ? await createImageBitmap(decoded.imageData)
        : await createImageBitmap(file)
  } else {
    bitmap = await createImageBitmap(file)
    throwIfAborted(signal)

    planWidth = bitmap.width
    planHeight = bitmap.height
    plan = buildSplitterSplitPlan({
      width: bitmap.width,
      height: bitmap.height,
      settings: splitSettings,
    })
  }

  try {
    const capabilities = await getFreshNativeCapabilities()
    const formatOptions = engineConfig.codecOptions as FormatCodecOptions
    const canNative = canNativeCodecHandleRasterConfig(
      targetFormat,
      formatOptions,
    )
    const prefersNative =
      canNative &&
      decideRasterBackend("auto", capabilities, {
        format: targetFormat,
        width: planWidth,
        height: planHeight,
        formatOptions,
        effort: formatOptions.webp?.effort,
      }) === "native"

    const usesWasmEncoder =
      !outputRawRgbaForPdf &&
      quickExportFormat === "webp-lossless" &&
      !prefersNative
    const requestedConcurrency =
      typeof batchConcurrency === "number" && Number.isFinite(batchConcurrency)
        ? Math.max(1, Math.min(8, Math.floor(batchConcurrency)))
        : undefined
    const concurrency =
      requestedConcurrency ??
      resolveSafeBatchConcurrency({
        prefersNative,
        usesAdvancedWasmResampling: false,
        usesWasmEncoder,
        wasmEncoderWeight: "standard",
        maxImagePixels: Math.max(1, planWidth * planHeight),
        totalMemoryMb: capabilities.totalMemoryMb,
        availableMemoryMb: capabilities.availableMemoryMb,
        hardwareConcurrency: capabilities.cpuCores,
      })

    let completed = 0
    const activeBitmap = bitmap
    const slices = await runWithBoundedConcurrency(
      plan.rects,
      concurrency,
      signal,
      async (rect, rectIndex) => {
        const encoded = await encodeSliceOnePass({
          bitmap: activeBitmap,
          rect,
          isLastSegment: rectIndex === plan.rects.length - 1,
          splitSettings,
          effectiveDirection: plan.effectiveDirection,
          quickExportFormat,
          targetFormat,
          quality: engineConfig.quality,
          codecOptions: engineConfig.codecOptions,
          prefersNative,
          extension,
          outputRawRgbaForPdf,
          signal,
        })
        completed += 1
        onSliceProgress?.(completed, plan.rects.length)
        return encoded
      },
    )

    return {
      slices,
      warnings: plan.warnings,
      effectiveDirection: plan.effectiveDirection,
    }
  } finally {
    bitmap?.close()
  }
}

/**
 * Full batch export pipeline: iterates images sequentially to bound peak RAM,
 * encodes slices within each image using adaptive concurrency, and streams ZIP
 * output directly through StreamingZip level 0 (STORE).
 */
export async function exportSplitBatch(
  options: SplitterExportBatchOptions,
): Promise<SplitterExportBatchResult> {
  const {
    items,
    splitSettings,
    quickExportFormat,
    fileNamePattern,
    customInput,
    downloadMode,
    batchConcurrency = "auto",
    signal,
    onProgress,
    onWarning,
    onSliceReady,
  } = options

  const usedNames = new Set<string>()
  const collectedWarnings: string[] = []
  const oneByOneFiles: SplitterExportSliceFile[] = []
  const isPdfMode = downloadMode === "pdf" || downloadMode === "individual_pdf"
  const outputRawRgbaForPdf = isPdfMode && quickExportFormat !== "jpg"
  const streamingZip =
    downloadMode === "zip" ? new StreamingZip({ level: 0 }) : null
  const streamingPdf =
    downloadMode === "pdf" ? new StreamingPdfWriter() : null
  let globalIndex = 1

  try {
    for (let imageIndex = 0; imageIndex < items.length; imageIndex += 1) {
      throwIfAborted(signal)
      const item = items[imageIndex]

      onProgress?.({
        phase: "splitting",
        imageIndex,
        imageCount: items.length,
        fileName: item.file.name,
        completedSlices: 0,
        totalSlices: 1,
        percent: Math.min(
          85,
          5 + Math.round((imageIndex / Math.max(1, items.length)) * 80),
        ),
      })

      const { slices, warnings } = await splitAndEncodeImage({
        file: item.file,
        splitSettings,
        quickExportFormat,
        batchConcurrency,
        outputRawRgbaForPdf,
        signal,
        onSliceProgress: (completedSlices, totalSlices) => {
          const imageBase = (imageIndex / Math.max(1, items.length)) * 80
          const imageStep =
            (completedSlices / Math.max(1, totalSlices)) *
            (80 / Math.max(1, items.length))
          onProgress?.({
            phase: "encoding",
            imageIndex,
            imageCount: items.length,
            fileName: item.file.name,
            completedSlices,
            totalSlices,
            percent: Math.min(88, 5 + Math.round(imageBase + imageStep)),
          })
        },
      })

      if (warnings.length > 0) {
        collectedWarnings.push(...warnings)
        onWarning?.(warnings.join(" "))
      }

      for (const slice of slices) {
        throwIfAborted(signal)
        const targetExt =
          downloadMode === "individual_pdf" ? "pdf" : slice.extension
        const rawFileName = buildSmartOutputFileName({
          pattern: fileNamePattern,
          originalFileName: item.file.name,
          outputExtension: targetExt,
          index: globalIndex,
          dimensions: {
            width: slice.width,
            height: slice.height,
          },
          now: new Date(),
          input: customInput,
        })

        const uniqueName = reserveUniqueFileName(rawFileName, usedNames)

        if (streamingZip) {
          await streamingZip.addFile(uniqueName, slice.blob)
        } else if (streamingPdf) {
          if (slice.rgbaBytes) {
            await streamingPdf.addPage({
              rgbaBytes: slice.rgbaBytes,
              imageWidth: slice.width,
              imageHeight: slice.height,
              kind: "png",
            })
            // Drop reference immediately so GC can reclaim slice RGBA bytes.
            slice.rgbaBytes = undefined
          } else {
            await streamingPdf.addPage({
              imageBlob: slice.blob,
              imageWidth: slice.width,
              imageHeight: slice.height,
              kind: "jpg",
            })
          }
        } else if (downloadMode === "individual_pdf") {
          const pageWriter = new StreamingPdfWriter()
          try {
            if (slice.rgbaBytes) {
              await pageWriter.addPage({
                rgbaBytes: slice.rgbaBytes,
                imageWidth: slice.width,
                imageHeight: slice.height,
                kind: "png",
              })
              slice.rgbaBytes = undefined
            } else {
              await pageWriter.addPage({
                imageBlob: slice.blob,
                imageWidth: slice.width,
                imageHeight: slice.height,
                kind: "jpg",
              })
            }
            const pdfBlob = await pageWriter.finalize()
            const sliceFile: SplitterExportSliceFile = {
              name: uniqueName,
              blob: pdfBlob,
              index: globalIndex,
              totalEstimated: Math.max(globalIndex, items.length * slices.length),
            }
            if (onSliceReady) {
              await onSliceReady(sliceFile)
            } else {
              oneByOneFiles.push(sliceFile)
            }
          } catch (pageError) {
            pageWriter.abort()
            throw pageError
          }
        } else {
          const sliceFile: SplitterExportSliceFile = {
            name: uniqueName,
            blob: slice.blob,
            index: globalIndex,
            totalEstimated: Math.max(globalIndex, items.length * slices.length),
          }
          if (onSliceReady) {
            await onSliceReady(sliceFile)
          } else {
            oneByOneFiles.push(sliceFile)
          }
        }

        globalIndex += 1
      }
    }

    const totalFiles = globalIndex - 1
    if (streamingZip) {
      throwIfAborted(signal)
      onProgress?.({
        phase: "packaging",
        imageIndex: items.length,
        imageCount: items.length,
        fileName: "",
        completedSlices: totalFiles,
        totalSlices: totalFiles,
        percent: 94,
      })
      const zipBlob = await streamingZip.finalize()
      return { zipBlob, totalFiles, warnings: collectedWarnings }
    }

    if (streamingPdf) {
      throwIfAborted(signal)
      onProgress?.({
        phase: "packaging",
        imageIndex: items.length,
        imageCount: items.length,
        fileName: "",
        completedSlices: totalFiles,
        totalSlices: totalFiles,
        percent: 94,
      })
      const pdfBlob = await streamingPdf.finalize()
      return { pdfBlob, totalFiles, warnings: collectedWarnings }
    }

    return {
      files: onSliceReady ? undefined : oneByOneFiles,
      totalFiles,
      warnings: collectedWarnings,
    }
  } catch (error) {
    streamingZip?.abort()
    streamingPdf?.abort()
    throw error
  }
}
