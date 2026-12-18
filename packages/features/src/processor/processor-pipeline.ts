import { buildSmartOutputFileName, readImageDimensions } from "@imify/core/file-name-pattern"
import type { FormatConfig, ImageFormat, RasterWatermarkConfig } from "@imify/core/types"
import type { EngineExecutionContext } from "@imify/engine/adaptive-router"
import { convertImage } from "@imify/engine/converter"
import { applyExifPolicy } from "@imify/engine/converter/exif"
import {
  hasActiveWatermark,
  resolveWatermarkFontBlob,
  resolveWatermarkLogoBlob
} from "@imify/engine/converter/watermark-renderer"
import type { BatchSetupState, SetupContext } from "@imify/stores/stores/batch-types"
import { withBatchResize } from "./processor-utils"
import { applyQuickEditsToImageBlob } from "./quick-edit/render-quick-edits"
import type { QuickEditSnapshot } from "./quick-edit/types"
import { buildActiveCodecOptionsForTarget } from "./target-format-state"

export type ProcessorExecutionStage = "prepare" | "convert" | "finalize"

export interface WatermarkExecutionContext {
  watermark: RasterWatermarkConfig
  logoBitmap: ImageBitmap | null
  dispose: () => void
}

export interface ExecuteProcessorItemParams {
  sourceFile: File
  config: FormatConfig
  watermark?: RasterWatermarkConfig | null
  watermarkContext?: WatermarkExecutionContext | null
  stripExif: boolean
  fileNamePattern: string
  itemIndex: number
  totalFiles: number
  inputValue?: string
  requireDimensions?: boolean
  quickEdit?: {
    present: QuickEditSnapshot
    sourceMeta: { width: number; height: number } | null
  }
  executionContext?: EngineExecutionContext
  signal?: AbortSignal
  onStage?: (stage: ProcessorExecutionStage, percent: number) => void
}

export interface ExecuteProcessorItemResult {
  outputBlob: Blob
  outputFileName: string
  outputExtension: string
  dimensions: { width: number; height: number } | null
  quickEditWidth?: number
  quickEditHeight?: number
  compareSourceBlob: Blob | null
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) {
    return
  }
  const error = new Error("Processing aborted")
  error.name = "AbortError"
  throw error
}

function toOutputFilenameWithExtension(nameOrBase: string, extension: string): string {
  const base = nameOrBase.replace(/\.[^.]+$/, "") || "image"
  return `${base}.${extension}`
}

function needsDimensionsInPattern(pattern: string): boolean {
  return pattern.includes("[Width]") || pattern.includes("[Height]")
}

/**
 * Shared builder producing a normalized FormatConfig for both Single and Batch Processor.
 */
export function buildEffectiveProcessorConfig(
  context: SetupContext,
  setup: Pick<
    BatchSetupState,
    | "targetFormat"
    | "quality"
    | "formatOptions"
    | "resizeMode"
    | "resizeValue"
    | "resizeApplyTo"
    | "resizeWidth"
    | "resizeHeight"
    | "resizeAspectMode"
    | "resizeAspectRatio"
    | "resizeAnchor"
    | "resizeFitMode"
    | "resizeContainBackground"
    | "resizeResamplingAlgorithm"
    | "paperSize"
    | "dpi"
  >
): FormatConfig {
  const resolvedFormat: ImageFormat = setup.targetFormat === "mozjpeg" ? "jpg" : setup.targetFormat
  const isMozJpegTarget = setup.targetFormat === "mozjpeg"
  const prefix = context === "single" ? "Single" : "Batch"
  const baseConfig: FormatConfig = {
    id: `${context}_${setup.targetFormat}`,
    name: `${prefix} ${isMozJpegTarget ? "MOZJPEG" : setup.targetFormat.toUpperCase()}`,
    format: resolvedFormat,
    enabled: true,
    quality: setup.quality,
    formatOptions: buildActiveCodecOptionsForTarget(setup.targetFormat, setup.formatOptions),
    resize: { mode: "inherit" }
  }

  return withBatchResize(
    baseConfig,
    setup.resizeMode,
    setup.quality,
    setup.formatOptions,
    setup.resizeValue,
    setup.resizeApplyTo,
    setup.resizeWidth,
    setup.resizeHeight,
    setup.resizeAspectMode,
    setup.resizeAspectRatio,
    setup.resizeAnchor,
    setup.resizeFitMode,
    setup.resizeContainBackground,
    setup.resizeResamplingAlgorithm,
    setup.paperSize,
    setup.dpi
  )
}

/**
 * Resolves logo Blob/ImageBitmap once before executing a batch or single export run
 * so per-item pipelines skip repeated IndexedDB lookups and bitmap decodes.
 */
export async function prepareWatermarkExecutionContext(
  watermark: RasterWatermarkConfig
): Promise<WatermarkExecutionContext> {
  if (!hasActiveWatermark(watermark)) {
    return {
      watermark,
      logoBitmap: null,
      dispose: () => {}
    }
  }

  let resolvedLogoBlob = watermark.resolvedLogoBlob ?? null
  let resolvedFontBlob = watermark.resolvedFontBlob ?? null
  let logoBitmap: ImageBitmap | null = null

  if (watermark.type === "logo") {
    resolvedLogoBlob = await resolveWatermarkLogoBlob(watermark)
    if (resolvedLogoBlob) {
      try {
        logoBitmap = await createImageBitmap(resolvedLogoBlob)
      } catch {
        logoBitmap = null
      }
    }
  } else if (watermark.type === "text") {
    resolvedFontBlob = await resolveWatermarkFontBlob(watermark)
  }

  const enrichedWatermark: RasterWatermarkConfig = {
    ...watermark,
    ...(resolvedLogoBlob ? { resolvedLogoBlob } : {}),
    ...(resolvedFontBlob ? { resolvedFontBlob } : {})
  }

  return {
    watermark: enrichedWatermark,
    logoBitmap,
    dispose: () => {
      logoBitmap?.close()
      logoBitmap = null
    }
  }
}

/**
 * Shared single-pass execution pipeline consumed by both Single Processor and Batch Processor.
 */
export async function executeProcessorItem(
  params: ExecuteProcessorItemParams
): Promise<ExecuteProcessorItemResult> {
  const {
    sourceFile,
    config,
    watermark,
    watermarkContext,
    stripExif,
    fileNamePattern,
    itemIndex,
    totalFiles,
    inputValue,
    requireDimensions = false,
    quickEdit,
    executionContext,
    signal,
    onStage
  } = params

  throwIfAborted(signal)
  onStage?.("prepare", 20)

  let pipelineSource: Blob = sourceFile
  let quickEditWidth: number | undefined
  let quickEditHeight: number | undefined
  let compareSourceBlob: Blob | null = null

  if (quickEdit) {
    const quickEdited = await applyQuickEditsToImageBlob(
      sourceFile,
      quickEdit.present,
      quickEdit.sourceMeta
    )
    throwIfAborted(signal)
    pipelineSource = quickEdited.editedBlob
    quickEditWidth = quickEdited.width
    quickEditHeight = quickEdited.height
    compareSourceBlob = quickEdited.croppedOriginalBlob ?? null
  }

  const effectiveWatermark = watermarkContext?.watermark ?? watermark
  onStage?.("convert", 55)

  const converted = await convertImage({
    sourceBlob: pipelineSource,
    config,
    watermark: effectiveWatermark,
    watermarkLogoBitmap: watermarkContext?.logoBitmap ?? null,
    executionContext,
    signal
  })

  throwIfAborted(signal)
  onStage?.("finalize", 85)

  const normalizedBlob = await applyExifPolicy({
    sourceBlob: sourceFile,
    outputBlob: converted.blob,
    stripExif
  })

  throwIfAborted(signal)

  let dimensions: { width: number; height: number } | null =
    typeof converted.width === "number" &&
    typeof converted.height === "number" &&
    converted.width > 0 &&
    converted.height > 0
      ? { width: converted.width, height: converted.height }
      : null

  if (!dimensions && (needsDimensionsInPattern(fileNamePattern) || (requireDimensions && normalizedBlob.type.startsWith("image/")))) {
    dimensions =
      (await readImageDimensions(normalizedBlob)) ||
      (await readImageDimensions(sourceFile))
  }

  const outputExtension = converted.outputExtension ?? config.format
  const smartName = buildSmartOutputFileName({
    pattern: fileNamePattern,
    originalFileName: sourceFile.name,
    outputExtension,
    index: itemIndex,
    totalFiles,
    dimensions,
    now: new Date(),
    input: inputValue
  })

  const outputFileName =
    outputExtension === "zip"
      ? smartName || "favicon_kit.zip"
      : smartName || toOutputFilenameWithExtension(sourceFile.name, outputExtension)

  return {
    outputBlob: normalizedBlob,
    outputFileName,
    outputExtension,
    dimensions,
    quickEditWidth,
    quickEditHeight,
    compareSourceBlob
  }
}
