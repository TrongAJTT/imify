import type { FormatCodecOptions } from "@imify/core/types"

export type EngineExecutionPreference = "auto" | "native" | "wasm"
export type EngineBackendChoice = "native" | "wasm"

export interface NativeEngineCapabilities {
  available: boolean
  cpuCores: number
  nativeCodecs: readonly string[]
  nativeResizers?: readonly string[]
  nativeAiAvailable: boolean
  nativeAiProviders: readonly string[]
}

export interface EngineExecutionContext {
  mode?: "single" | "batch"
  fileCount?: number
  isLivePreview?: boolean
  widthHint?: number
  heightHint?: number
}

export interface NativeEncodeRequest {
  rgba: Uint8ClampedArray
  width: number
  height: number
  format: string
  quality: number
  effort?: number
  lossless?: boolean
  sharpYuv?: boolean
  preserveExactAlpha?: boolean
  nearLossless?: number
  progressive?: boolean
  chromaSubsampling?: number
  oxipngCompression?: boolean
  targetDpi?: number
  signal?: AbortSignal
}

export interface NativeResizeRequest {
  rgba: Uint8ClampedArray
  srcWidth: number
  srcHeight: number
  dstWidth: number
  dstHeight: number
  algorithm: "lanczos3" | "catrom"
  signal?: AbortSignal
}

export interface NativeBatchItemResult {
  inputPath: string
  outputPath?: string
  bytesWritten?: number
  error?: string
}

export interface NativeBatchEncodeRequest {
  inputs: string[]
  outputDir: string
  format: string
  quality: number
  effort?: number
  lossless?: boolean
}

export interface NativeEngineBridge {
  getCapabilities: () => Promise<NativeEngineCapabilities>
  encodeRaw?: (request: NativeEncodeRequest) => Promise<Blob>
  resizeRaw?: (request: NativeResizeRequest) => Promise<Uint8ClampedArray>
  encodeBatchPaths?: (request: NativeBatchEncodeRequest) => Promise<NativeBatchItemResult[]>
  createPreviewUrl?: (blob: Blob) => Promise<string>
  dispose?: () => void
}

export interface AdaptiveRoutingInput {
  format: string
  width: number
  height: number
  fileCount?: number
  isLivePreview?: boolean
  effort?: number
  formatOptions?: FormatCodecOptions
  tiffTargetDpi?: number
}

/**
 * Returns true when the Desktop Rust purego codec supports all enabled options
 * for the target format; returns false when specialized WASM/JS encoders are required.
 */
export function canNativeCodecHandleRasterConfig(
  format: string,
  formatOptions?: FormatCodecOptions,
  tiffTargetDpi?: number
): boolean {
  const normalized = format.toLowerCase()

  if (normalized === "jpg" || normalized === "jpeg") {
    return !formatOptions?.mozjpeg?.enabled
  }

  if (normalized === "png") {
    const png = formatOptions?.png
    if (!png) {
      return true
    }
    const hasDithering =
      typeof png.ditheringLevel === "number" ? png.ditheringLevel > 0 : Boolean(png.dithering)
    return !(
      png.tinyMode ||
      png.cleanTransparentPixels ||
      png.autoGrayscale ||
      hasDithering ||
      png.progressiveInterlaced
    )
  }

  if (normalized === "webp") {
    // Native Rust libwebp now supports full WebPConfig: Effort 1-9, SharpYUV, ExactAlpha, Lossless, and NearLossless.
    return true
  }

  if (normalized === "bmp") {
    const bmp = formatOptions?.bmp
    if (!bmp) {
      return true
    }
    const hasDithering =
      typeof bmp.ditheringLevel === "number" ? bmp.ditheringLevel > 0 : Boolean(bmp.dithering)
    return !(hasDithering || (bmp.colorDepth !== undefined && bmp.colorDepth !== 32))
  }

  if (normalized === "tiff") {
    const tiff = formatOptions?.tiff
    return !(tiff?.colorMode === "grayscale" || typeof tiffTargetDpi === "number")
  }

  return true
}

const HEAVY_RASTER_PIXEL_THRESHOLD = 4_000_000 // >= 4 MP favors native CPU throughput

const DEFAULT_UNAVAILABLE_CAPABILITIES: NativeEngineCapabilities = {
  available: false,
  cpuCores: 1,
  nativeCodecs: [],
  nativeAiAvailable: false,
  nativeAiProviders: []
}

let activeBridge: NativeEngineBridge | null = null
let cachedCapabilitiesPromise: Promise<NativeEngineCapabilities> | null = null
let currentPreference: EngineExecutionPreference = "auto"

export function normalizeEngineExecutionPreference(value: unknown): EngineExecutionPreference {
  if (value === "auto" || value === "native" || value === "wasm") {
    return value
  }
  return "auto"
}

export function setEngineExecutionPreference(preference: EngineExecutionPreference): void {
  currentPreference = normalizeEngineExecutionPreference(preference)
}

export function getEngineExecutionPreference(): EngineExecutionPreference {
  return currentPreference
}

export function registerNativeEngineBridge(bridge: NativeEngineBridge | null): void {
  activeBridge?.dispose?.()
  activeBridge = bridge
  cachedCapabilitiesPromise = null
}

export function getNativeEngineBridge(): NativeEngineBridge | null {
  return activeBridge
}

export function invalidateNativeCapabilitiesCache(): void {
  cachedCapabilitiesPromise = null
}

export async function getCachedNativeCapabilities(): Promise<NativeEngineCapabilities> {
  if (!activeBridge) {
    return DEFAULT_UNAVAILABLE_CAPABILITIES
  }
  if (!cachedCapabilitiesPromise) {
    cachedCapabilitiesPromise = activeBridge.getCapabilities().catch(() => DEFAULT_UNAVAILABLE_CAPABILITIES)
  }
  return cachedCapabilitiesPromise
}

/**
 * Pure routing heuristic balancing interactive zero-IPC WebView speed against
 * high-throughput Go Native execution.
 */
export function decideRasterBackend(
  preference: EngineExecutionPreference,
  capabilities: NativeEngineCapabilities,
  input: AdaptiveRoutingInput
): EngineBackendChoice {
  if (preference === "wasm" || !capabilities.available) {
    return "wasm"
  }

  if (!capabilities.nativeCodecs.includes(input.format)) {
    return "wasm"
  }

  if (!canNativeCodecHandleRasterConfig(input.format, input.formatOptions, input.tiffTargetDpi)) {
    return "wasm"
  }

  const pixelCount = Math.max(0, input.width) * Math.max(0, input.height)
  if (input.isLivePreview && pixelCount < HEAVY_RASTER_PIXEL_THRESHOLD) {
    return "wasm"
  }

  if (preference === "native") {
    return "native"
  }

  if (
    (input.fileCount ?? 1) > 1 ||
    pixelCount >= HEAVY_RASTER_PIXEL_THRESHOLD ||
    input.format === "avif" ||
    input.format === "jxl" ||
    (typeof input.effort === "number" && input.effort >= 6)
  ) {
    return "native"
  }

  return "wasm"
}

export interface BatchConcurrencyBudgetInput {
  requestedConcurrency?: number
  prefersNative: boolean
  usesAdvancedWasmResampling: boolean
  usesWasmEncoder: boolean
  maxImagePixels?: number
  deviceMemoryGb?: number
  hardwareConcurrency?: number
}

/**
 * Computes a memory-safe batch worker concurrency bounded by WASM linear heap
 * retention (~350MB per squoosh_resize worker on 12MP images) and device RAM.
 */
export function resolveSafeBatchConcurrency(
  input: BatchConcurrencyBudgetInput
): number {
  const hardwareThreads =
    input.hardwareConcurrency ??
    (typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4)
  const deviceMemoryGb =
    input.deviceMemoryGb ??
    (typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined)
  const baseDefault = Math.max(1, Math.min(6, Math.floor(hardwareThreads / 2) || 2))
  const requested =
    typeof input.requestedConcurrency === "number" && Number.isFinite(input.requestedConcurrency)
      ? Math.max(1, Math.floor(input.requestedConcurrency))
      : baseDefault

  const maxPixels = Math.max(0, input.maxImagePixels ?? 0)
  const isLowMemory = typeof deviceMemoryGb === "number" && deviceMemoryGb > 0 && deviceMemoryGb <= 4

  if (input.usesAdvancedWasmResampling) {
    if (maxPixels >= 20_000_000 || isLowMemory) {
      return 1
    }
    if (maxPixels === 0 || maxPixels >= 6_000_000) {
      return Math.min(requested, 2)
    }
    return Math.min(requested, 3)
  }

  if (input.usesWasmEncoder && !input.prefersNative) {
    if (maxPixels >= 12_000_000 || isLowMemory) {
      return Math.min(requested, 2)
    }
    return Math.min(requested, 4)
  }

  if (input.prefersNative) {
    if (maxPixels >= 8_000_000) {
      return Math.min(requested, 4)
    }
    return requested
  }

  return requested
}

export async function shouldPreferNativeRasterEngine(
  input: AdaptiveRoutingInput
): Promise<boolean> {
  if (!activeBridge?.encodeRaw) {
    return false
  }
  const capabilities = await getCachedNativeCapabilities()
  return decideRasterBackend(currentPreference, capabilities, input) === "native"
}

export async function canUseNativeResizer(
  algorithm: string | undefined
): Promise<boolean> {
  if (!algorithm || currentPreference === "wasm" || !activeBridge?.resizeRaw) {
    return false
  }
  const normalized = algorithm.toLowerCase()
  if (normalized !== "lanczos3" && normalized !== "catrom") {
    return false
  }
  const capabilities = await getCachedNativeCapabilities()
  if (!capabilities.available || !capabilities.nativeResizers?.length) {
    return false
  }
  return capabilities.nativeResizers.includes(normalized)
}

export async function tryResizeWithAdaptiveNativeBridge(
  request: NativeResizeRequest
): Promise<Uint8ClampedArray | null> {
  const bridge = activeBridge
  if (!bridge?.resizeRaw || currentPreference === "wasm") {
    return null
  }
  if (request.signal?.aborted) {
    const abortError = new Error("Native resize aborted")
    abortError.name = "AbortError"
    throw abortError
  }

  const capabilities = await getCachedNativeCapabilities()
  if (!capabilities.available || !capabilities.nativeResizers?.includes(request.algorithm)) {
    return null
  }

  try {
    const resized = await bridge.resizeRaw(request)
    const expectedLen = request.dstWidth * request.dstHeight * 4
    return resized.byteLength === expectedLen ? resized : null
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError" || request.signal?.aborted) {
      throw error
    }
    return null
  }
}

export async function tryEncodeWithAdaptiveNativeBridge(
  request: NativeEncodeRequest & {
    fileCount?: number
    isLivePreview?: boolean
    formatOptions?: FormatCodecOptions
  }
): Promise<Blob | null> {
  const bridge = activeBridge
  if (!bridge?.encodeRaw) {
    return null
  }
  if (request.signal?.aborted) {
    const abortError = new Error("Native encoding aborted")
    abortError.name = "AbortError"
    throw abortError
  }

  const capabilities = await getCachedNativeCapabilities()
  const backend = decideRasterBackend(currentPreference, capabilities, {
    format: request.format,
    width: request.width,
    height: request.height,
    fileCount: request.fileCount,
    isLivePreview: request.isLivePreview,
    effort: request.effort,
    formatOptions: request.formatOptions,
    tiffTargetDpi: request.targetDpi
  })

  if (backend !== "native") {
    return null
  }

  try {
    const blob = await bridge.encodeRaw(request)
    return blob.size > 0 ? blob : null
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError" || request.signal?.aborted) {
      throw error
    }
    return null
  }
}
