export type EngineExecutionPreference = "auto" | "native" | "wasm"
export type EngineBackendChoice = "native" | "wasm"

export interface NativeEngineCapabilities {
  available: boolean
  cpuCores: number
  nativeCodecs: readonly string[]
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
  progressive?: boolean
  chromaSubsampling?: number
  oxipngCompression?: boolean
  targetDpi?: number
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

export async function shouldPreferNativeRasterEngine(
  input: AdaptiveRoutingInput
): Promise<boolean> {
  if (!activeBridge?.encodeRaw) {
    return false
  }
  const capabilities = await getCachedNativeCapabilities()
  return decideRasterBackend(currentPreference, capabilities, input) === "native"
}

export async function tryEncodeWithAdaptiveNativeBridge(
  request: NativeEncodeRequest & { fileCount?: number; isLivePreview?: boolean }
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
    effort: request.effort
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
