import type { FormatCodecOptions } from "@imify/core/types"

export type EngineExecutionPreference = "auto" | "native" | "wasm"
export type EngineBackendChoice = "native" | "wasm"

export interface NativeEngineCapabilities {
  available: boolean
  cpuCores: number
  totalMemoryMb?: number
  availableMemoryMb?: number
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
 * Fetches fresh native capabilities (including live availableMemoryMb) once per batch run
 * and updates the shared cache for subsequent hot-path lookups.
 */
export async function getFreshNativeCapabilities(): Promise<NativeEngineCapabilities> {
  if (!activeBridge) {
    return DEFAULT_UNAVAILABLE_CAPABILITIES
  }
  const freshPromise = activeBridge.getCapabilities().catch(() => DEFAULT_UNAVAILABLE_CAPABILITIES)
  cachedCapabilitiesPromise = freshPromise
  return freshPromise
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

export type WasmEncoderWeight = "standard" | "heavy"

export interface BatchConcurrencyBudgetInput {
  requestedConcurrency?: number
  prefersNative: boolean
  usesAdvancedWasmResampling: boolean
  usesWasmEncoder: boolean
  wasmEncoderWeight?: WasmEncoderWeight
  maxImagePixels?: number
  totalMemoryMb?: number
  availableMemoryMb?: number
  deviceMemoryGb?: number
  hardwareConcurrency?: number
}

const DEFAULT_UNKNOWN_IMAGE_PIXELS = 4_000_000
const DESKTOP_OS_RESERVE_MB = 1024
const DESKTOP_WEBVIEW_WASM_BUDGET_CAP_MB = 2048
const WEB_RAM_BUDGET_CAP_MB = 1536

export function estimateBatchRamBudgetMb(
  input: Pick<
    BatchConcurrencyBudgetInput,
    | "prefersNative"
    | "usesAdvancedWasmResampling"
    | "usesWasmEncoder"
    | "totalMemoryMb"
    | "availableMemoryMb"
    | "deviceMemoryGb"
    | "hardwareConcurrency"
  >
): number {
  const hardwareThreads =
    input.hardwareConcurrency ??
    (typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4)
  const usesWasmMemory =
    input.usesAdvancedWasmResampling || (input.usesWasmEncoder && !input.prefersNative)

  if (typeof input.totalMemoryMb === "number" && input.totalMemoryMb > 0) {
    let budgetMb: number
    if (typeof input.availableMemoryMb === "number" && input.availableMemoryMb > 0) {
      const usableAvailableMb = Math.max(256, (input.availableMemoryMb - DESKTOP_OS_RESERVE_MB) * 0.45)
      budgetMb = Math.max(256, Math.min(input.totalMemoryMb * 0.28, usableAvailableMb))
    } else {
      budgetMb = Math.max(256, input.totalMemoryMb * 0.22)
    }
    return usesWasmMemory ? Math.min(budgetMb, DESKTOP_WEBVIEW_WASM_BUDGET_CAP_MB) : budgetMb
  }

  const deviceMemoryGb =
    input.deviceMemoryGb ??
    (typeof navigator !== "undefined"
      ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory
      : undefined)

  if (typeof deviceMemoryGb === "number" && deviceMemoryGb > 0) {
    return Math.min(WEB_RAM_BUDGET_CAP_MB, Math.max(384, Math.round(deviceMemoryGb * 192)))
  }

  if (hardwareThreads >= 8) {
    return 1280
  }
  if (hardwareThreads >= 4) {
    return 896
  }
  return 512
}

export function estimateWorkerMemoryCostMb(
  input: Pick<
    BatchConcurrencyBudgetInput,
    "prefersNative" | "usesAdvancedWasmResampling" | "usesWasmEncoder" | "wasmEncoderWeight" | "maxImagePixels"
  >
): number {
  const effectivePixels =
    typeof input.maxImagePixels === "number" && input.maxImagePixels > 0
      ? input.maxImagePixels
      : DEFAULT_UNKNOWN_IMAGE_PIXELS
  const mp = Math.max(0.5, effectivePixels / 1_000_000)
  const isHeavyEncoder = input.wasmEncoderWeight === "heavy"

  if (input.usesAdvancedWasmResampling) {
    const encoderOverheadMb =
      input.usesWasmEncoder && !input.prefersNative ? (isHeavyEncoder ? 130 : 100) : 24
    return 64 + mp * 26 + encoderOverheadMb
  }

  if (input.prefersNative) {
    return 48 + mp * 12
  }

  if (input.usesWasmEncoder) {
    return isHeavyEncoder ? 135 + mp * 12 : 110 + mp * 10
  }

  return 32 + mp * 10
}

/**
 * Computes a memory-safe batch worker concurrency dynamically from available RAM budget
 * divided by estimated per-worker peak cost (Native Rust vs WASM encoder vs squoosh_resize).
 */
export function resolveSafeBatchConcurrency(
  input: BatchConcurrencyBudgetInput
): number {
  const hardwareThreads =
    input.hardwareConcurrency ??
    (typeof navigator !== "undefined" && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4)
  const isPureNative = input.prefersNative && !input.usesAdvancedWasmResampling
  const autoCpuCap = isPureNative
    ? Math.max(1, Math.min(8, Math.floor(hardwareThreads * 0.65) || 2))
    : Math.max(1, Math.min(6, Math.floor(hardwareThreads / 2) || 2))
  const upperCap =
    typeof input.requestedConcurrency === "number" && Number.isFinite(input.requestedConcurrency)
      ? Math.max(1, Math.floor(input.requestedConcurrency))
      : autoCpuCap

  const ramBudgetMb = estimateBatchRamBudgetMb({
    ...input,
    hardwareConcurrency: hardwareThreads
  })
  const costPerWorkerMb = estimateWorkerMemoryCostMb(input)
  const memoryBound = Math.max(1, Math.floor(ramBudgetMb / costPerWorkerMb))

  return Math.max(1, Math.min(upperCap, memoryBound))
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
