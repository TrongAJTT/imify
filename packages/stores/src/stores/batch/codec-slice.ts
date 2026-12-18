import {
  mergeNormalizedAvifCodecOptions,
  mergeNormalizedBmpCodecOptions,
  mergeNormalizedIcoCodecOptions,
  mergeNormalizedPngCodecOptions,
  mergeNormalizedWebpCodecOptions,
} from "@imify/core/codec-options"
import { mergeNormalizedJxlCodecOptions } from "@imify/core/jxl-options"
import type { BmpColorDepth, TiffColorMode } from "@imify/core/types"
import type { BatchFormatOptions, BatchSetupState, BatchTargetFormat, SetupContext } from "../batch-types"
import { DEFAULT_BATCH_STATE, createDefaultContextConfigs } from "../batch-normalizer"
import { buildBatchContextFieldPatch, type BatchContextStoreBase } from "./context-helpers"

export interface CodecOptionsSliceState extends BatchContextStoreBase {
  targetFormat: BatchTargetFormat
  concurrency: number
  quality: number
  formatOptions: BatchFormatOptions
  stripExif: boolean
  fileNamePattern: string
}

export interface CodecOptionsSliceActions {
  setTargetFormat: (value: BatchTargetFormat, context?: SetupContext) => void
  setConcurrency: (value: number, context?: SetupContext) => void
  setQuality: (value: number, context?: SetupContext) => void
  setJxlEffort: (value: number, context?: SetupContext) => void
  setJxlLossless: (value: boolean, context?: SetupContext) => void
  setJxlProgressive: (value: boolean, context?: SetupContext) => void
  setJxlEpf: (value: 0 | 1 | 2 | 3, context?: SetupContext) => void
  setWebpLossless: (value: boolean, context?: SetupContext) => void
  setWebpNearLossless: (value: number, context?: SetupContext) => void
  setWebpEffort: (value: number, context?: SetupContext) => void
  setWebpSharpYuv: (value: boolean, context?: SetupContext) => void
  setWebpPreserveExactAlpha: (value: boolean, context?: SetupContext) => void
  setAvifSpeed: (value: number, context?: SetupContext) => void
  setAvifQualityAlpha: (value: number, context?: SetupContext) => void
  setAvifLossless: (value: boolean, context?: SetupContext) => void
  setAvifSubsample: (value: 1 | 2 | 3, context?: SetupContext) => void
  setAvifTune: (value: "auto" | "ssim" | "psnr", context?: SetupContext) => void
  setAvifHighAlphaQuality: (value: boolean, context?: SetupContext) => void
  setMozJpegProgressive: (value: boolean, context?: SetupContext) => void
  setMozJpegChromaSubsampling: (value: 0 | 1 | 2, context?: SetupContext) => void
  setIcoSizes: (value: number[], context?: SetupContext) => void
  setIcoGenerateWebIconKit: (value: boolean, context?: SetupContext) => void
  setIcoOptimizeInternalPngLayers: (value: boolean, context?: SetupContext) => void
  setPngTinyMode: (value: boolean, context?: SetupContext) => void
  setPngCleanTransparentPixels: (value: boolean, context?: SetupContext) => void
  setPngAutoGrayscale: (value: boolean, context?: SetupContext) => void
  setPngDitheringLevel: (value: number, context?: SetupContext) => void
  setPngProgressiveInterlaced: (value: boolean, context?: SetupContext) => void
  setPngOxiPngCompression: (value: boolean, context?: SetupContext) => void
  setBmpColorDepth: (value: BmpColorDepth, context?: SetupContext) => void
  setBmpDitheringLevel: (value: number, context?: SetupContext) => void
  setTiffColorMode: (value: TiffColorMode, context?: SetupContext) => void
  setStripExif: (value: boolean, context?: SetupContext) => void
  setFileNamePattern: (value: string, context?: SetupContext) => void
}

export type CodecOptionsSlice = CodecOptionsSliceState & CodecOptionsSliceActions

export function buildBatchContextFormatOptionsStatePatch<TState extends BatchContextStoreBase>(
  state: TState,
  nextFormatOptions: BatchSetupState["formatOptions"],
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextConfig = {
    ...currentConfig,
    formatOptions: nextFormatOptions
  }

  return {
    ...(setupContext === state.setupContext ? { formatOptions: nextFormatOptions } : {}),
    contextConfigs: {
      ...contextConfigs,
      [setupContext]: nextConfig
    }
  } as unknown as Partial<TState>
}

export type BatchJxlCodecPatch = Partial<BatchSetupState["formatOptions"]["jxl"]>

export function buildBatchContextJxlStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchJxlCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextJxlOptions = mergeNormalizedJxlCodecOptions(currentConfig.formatOptions.jxl, patch)

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    jxl: nextJxlOptions
  }, setupContext)
}

export type BatchWebpCodecPatch = Partial<BatchSetupState["formatOptions"]["webp"]>

export function buildBatchContextWebpStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchWebpCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextWebpOptions = mergeNormalizedWebpCodecOptions(currentConfig.formatOptions.webp, patch)

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    webp: nextWebpOptions
  }, setupContext)
}

export type BatchAvifCodecPatch = Partial<BatchSetupState["formatOptions"]["avif"]>

export function buildBatchContextAvifStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchAvifCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextAvifOptions = mergeNormalizedAvifCodecOptions(currentConfig.formatOptions.avif, patch)

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    avif: nextAvifOptions
  }, setupContext)
}

export type BatchPngCodecPatch = Partial<BatchSetupState["formatOptions"]["png"]>

export function buildBatchContextPngStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchPngCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextPngOptions = mergeNormalizedPngCodecOptions(currentConfig.formatOptions.png, patch)

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    png: nextPngOptions
  }, setupContext)
}

export type BatchBmpCodecPatch = Partial<BatchSetupState["formatOptions"]["bmp"]>

export function buildBatchContextBmpStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchBmpCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextBmpOptions = mergeNormalizedBmpCodecOptions(currentConfig.formatOptions.bmp, patch)

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    bmp: nextBmpOptions
  }, setupContext)
}

export type BatchIcoCodecPatch = Partial<BatchSetupState["formatOptions"]["ico"]>

export function buildBatchContextIcoStatePatch<TState extends BatchContextStoreBase & { formatOptions: BatchFormatOptions }>(
  state: TState,
  patch: BatchIcoCodecPatch,
  targetContext?: SetupContext
): Partial<TState> {
  const setupContext = targetContext ?? state.setupContext
  const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
  const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
  const nextIcoOptions = mergeNormalizedIcoCodecOptions(currentConfig.formatOptions.ico, patch, {
    defaultSizes: DEFAULT_BATCH_STATE.formatOptions.ico.sizes
  })

  return buildBatchContextFormatOptionsStatePatch(state, {
    ...currentConfig.formatOptions,
    ico: nextIcoOptions
  }, setupContext)
}

export function createCodecOptionsSlice<TState extends CodecOptionsSlice>(
  set: (fn: (state: TState) => Partial<TState> | TState) => void
): CodecOptionsSliceActions {
  return {
    setTargetFormat: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "targetFormat", value, context)),
    setConcurrency: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "concurrency", value, context)),
    setQuality: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "quality", value, context)),
    setJxlEffort: (value, context) =>
      set((state) => buildBatchContextJxlStatePatch(state, { effort: value }, context)),
    setJxlLossless: (value, context) =>
      set((state) => buildBatchContextJxlStatePatch(state, { lossless: value }, context)),
    setJxlProgressive: (value, context) =>
      set((state) => buildBatchContextJxlStatePatch(state, { progressive: value }, context)),
    setJxlEpf: (value, context) =>
      set((state) => buildBatchContextJxlStatePatch(state, { epf: value }, context)),
    setWebpLossless: (value, context) =>
      set((state) => buildBatchContextWebpStatePatch(state, { lossless: value }, context)),
    setWebpNearLossless: (value, context) =>
      set((state) => buildBatchContextWebpStatePatch(state, { nearLossless: value }, context)),
    setWebpEffort: (value, context) =>
      set((state) => buildBatchContextWebpStatePatch(state, { effort: value }, context)),
    setWebpSharpYuv: (value, context) =>
      set((state) => buildBatchContextWebpStatePatch(state, { sharpYuv: value }, context)),
    setWebpPreserveExactAlpha: (value, context) =>
      set((state) => buildBatchContextWebpStatePatch(state, { preserveExactAlpha: value }, context)),
    setAvifSpeed: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { speed: value }, context)),
    setAvifQualityAlpha: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { qualityAlpha: value }, context)),
    setAvifLossless: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { lossless: value }, context)),
    setAvifSubsample: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { subsample: value }, context)),
    setAvifTune: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { tune: value }, context)),
    setAvifHighAlphaQuality: (value, context) =>
      set((state) => buildBatchContextAvifStatePatch(state, { highAlphaQuality: value }, context)),
    setMozJpegProgressive: (value, context) =>
      set((state) => {
        const setupContext = context ?? state.setupContext
        const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
        const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
        return buildBatchContextFormatOptionsStatePatch(state, {
          ...currentConfig.formatOptions,
          mozjpeg: {
            ...currentConfig.formatOptions.mozjpeg,
            progressive: value
          }
        }, setupContext)
      }),
    setMozJpegChromaSubsampling: (value, context) =>
      set((state) => {
        const setupContext = context ?? state.setupContext
        const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
        const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
        return buildBatchContextFormatOptionsStatePatch(state, {
          ...currentConfig.formatOptions,
          mozjpeg: {
            ...currentConfig.formatOptions.mozjpeg,
            chromaSubsampling: value
          }
        }, setupContext)
      }),
    setIcoSizes: (value, context) =>
      set((state) => buildBatchContextIcoStatePatch(state, { sizes: value }, context)),
    setIcoGenerateWebIconKit: (value, context) =>
      set((state) => buildBatchContextIcoStatePatch(state, { generateWebIconKit: value }, context)),
    setIcoOptimizeInternalPngLayers: (value, context) =>
      set((state) => buildBatchContextIcoStatePatch(state, { optimizeInternalPngLayers: value }, context)),
    setPngTinyMode: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { tinyMode: value }, context)),
    setPngCleanTransparentPixels: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { cleanTransparentPixels: value }, context)),
    setPngAutoGrayscale: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { autoGrayscale: value }, context)),
    setPngDitheringLevel: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { ditheringLevel: value }, context)),
    setPngProgressiveInterlaced: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { progressiveInterlaced: value }, context)),
    setPngOxiPngCompression: (value, context) =>
      set((state) => buildBatchContextPngStatePatch(state, { oxipngCompression: value }, context)),
    setBmpColorDepth: (value, context) =>
      set((state) => buildBatchContextBmpStatePatch(state, { colorDepth: value }, context)),
    setBmpDitheringLevel: (value, context) =>
      set((state) => buildBatchContextBmpStatePatch(state, { ditheringLevel: value }, context)),
    setTiffColorMode: (value, context) =>
      set((state) => {
        const setupContext = context ?? state.setupContext
        const contextConfigs = (state as any).contextConfigs ?? createDefaultContextConfigs()
        const currentConfig = contextConfigs[setupContext] ?? DEFAULT_BATCH_STATE
        return buildBatchContextFormatOptionsStatePatch(state, {
          ...currentConfig.formatOptions,
          tiff: {
            ...currentConfig.formatOptions.tiff,
            colorMode: value
          }
        }, setupContext)
      }),
    setStripExif: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "stripExif", value, context)),
    setFileNamePattern: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "fileNamePattern", value, context)),
  }
}
