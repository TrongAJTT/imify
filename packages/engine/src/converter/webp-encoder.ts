import { clampQuality } from "@imify/core/image-utils"
import type { WebpCodecOptions } from "@imify/core/types"
import { encodeWebpDirect } from "./wasm-direct-encoder"
import { shouldUseEngineWasmWorkers } from "./runtime-adapter"
import { encodeWithWasmWorker } from "./wasm-worker-pool"

export interface WebpEncodeOptions {
  quality?: number
  webp?: WebpCodecOptions
  /** Optional override for callers that explicitly want browser Canvas encoding. */
  preferCanvas?: boolean
}

interface WebpEffortProfile {
  method: number
  pass: number
  autofilter: number
  preprocessing: number
}

// Tuned libwebp compression presets mapped from UI effort scale (1-9).
const WEBP_EFFORT_PROFILES: Record<number, WebpEffortProfile> = {
  1: { method: 0, pass: 1, autofilter: 0, preprocessing: 0 },
  2: { method: 1, pass: 1, autofilter: 0, preprocessing: 0 },
  3: { method: 2, pass: 1, autofilter: 0, preprocessing: 0 },
  4: { method: 3, pass: 1, autofilter: 0, preprocessing: 0 },
  5: { method: 4, pass: 1, autofilter: 0, preprocessing: 0 },
  6: { method: 5, pass: 2, autofilter: 1, preprocessing: 0 },
  7: { method: 5, pass: 3, autofilter: 1, preprocessing: 0 },
  8: { method: 6, pass: 4, autofilter: 1, preprocessing: 0 },
  9: { method: 6, pass: 6, autofilter: 1, preprocessing: 2 }
}

const WEBP_DEFAULT_OPTIONS = {
  quality: 75,
  target_size: 0,
  target_PSNR: 0,
  method: 4,
  sns_strength: 50,
  filter_strength: 60,
  filter_sharpness: 0,
  filter_type: 1,
  partitions: 0,
  segments: 4,
  pass: 2,
  show_compressed: 0,
  preprocessing: 0,
  autofilter: 1,
  partition_limit: 0,
  alpha_compression: 1,
  alpha_filtering: 1,
  alpha_quality: 100,
  lossless: 0,
  exact: 0,
  image_hint: 0,
  emulate_jpeg_size: 0,
  thread_level: 0,
  low_memory: 0,
  near_lossless: 100,
  use_delta_palette: 0,
  use_sharp_yuv: 0
}

function toBinaryFlag(value: boolean): number {
  return value ? 1 : 0
}

function clampNearLossless(value?: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 100
  }

  return Math.max(0, Math.min(100, Math.round(value)))
}

function clampWebpEffort(value?: number): number {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return 5
  }

  return Math.max(1, Math.min(9, Math.round(value)))
}

function isImageDataFullyOpaque(imageData: ImageData): boolean {
  const { data } = imageData
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] !== 255) {
      return false
    }
  }
  return true
}

/**
 * Hybrid WebP routing:
 * - Default lossy export (effort === 5, no advanced flags) uses fast native OffscreenCanvas/canvas.toBlob
 *   which runs native C++ libwebp ~3x faster on high-res (12MP+) images with virtually identical size.
 * - Advanced options (lossless, nearLossless, sharpYuv, preserveExactAlpha, or custom effort != 5)
 *   route through libwebp WASM SIMD in a background worker.
 */
export function shouldUseWebpWasm(options?: WebpEncodeOptions): boolean {
  if (options?.preferCanvas) {
    return false
  }

  const webp = options?.webp
  if (!webp) {
    return false
  }

  const effort = clampWebpEffort(webp.effort)
  const nearLossless = clampNearLossless(webp.nearLossless)

  return Boolean(
    webp.lossless ||
      effort !== 5 ||
      webp.sharpYuv ||
      webp.preserveExactAlpha ||
      (webp.lossless && nearLossless !== 100)
  )
}

export function buildWebpEncodeOptions(
  imageData: ImageData,
  options?: WebpEncodeOptions
): Record<string, unknown> {
  const webpOptions = options?.webp
  const lossless = Boolean(webpOptions?.lossless)
  const nearLossless = clampNearLossless(webpOptions?.nearLossless)
  const effort = clampWebpEffort(webpOptions?.effort)
  const profile = WEBP_EFFORT_PROFILES[effort] ?? WEBP_EFFORT_PROFILES[5]
  const preserveExactAlpha = Boolean(webpOptions?.preserveExactAlpha)
  const hasTransparency = preserveExactAlpha || !isImageDataFullyOpaque(imageData)

  return {
    ...WEBP_DEFAULT_OPTIONS,
    quality: clampQuality(options?.quality),
    method: profile.method,
    pass: profile.pass,
    autofilter: profile.autofilter,
    preprocessing: profile.preprocessing,
    alpha_compression: hasTransparency ? 1 : 0,
    alpha_filtering: hasTransparency ? 1 : 0,
    alpha_quality: hasTransparency ? 100 : 0,
    lossless: toBinaryFlag(lossless),
    near_lossless: lossless ? nearLossless : 100,
    exact: toBinaryFlag(preserveExactAlpha),
    use_sharp_yuv: toBinaryFlag(Boolean(webpOptions?.sharpYuv))
  }
}

function isRunningInsideWorker(): boolean {
  return typeof document === "undefined"
}

export async function encodeWebp(
  imageData: ImageData,
  options?: WebpEncodeOptions
): Promise<Blob> {
  const encodeOptions = buildWebpEncodeOptions(imageData, options)
  const useWasmWorker =
    !isRunningInsideWorker() && typeof Worker === "function" && shouldUseEngineWasmWorkers()
  const encoded = useWasmWorker
    ? await encodeWithWasmWorker("webp", imageData, encodeOptions)
    : await encodeWebpDirect(imageData, encodeOptions)

  if (!encoded || encoded.byteLength === 0) {
    throw new Error("WebP encoding failed in the WASM encoder")
  }

  return new Blob([encoded as unknown as BlobPart], { type: "image/webp" })
}
