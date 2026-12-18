import { clampQuality } from "@imify/core/image-utils"
import type { MozJpegCodecOptions } from "@imify/core/types"
import { shouldUseEngineWasmWorkers } from "./runtime-adapter"
import { encodeMozJpegDirect } from "./wasm-direct-encoder"
import { encodeWithWasmWorker } from "./wasm-worker-pool"

export interface MozJpegEncodeOptions {
  quality?: number
  mozjpeg?: MozJpegCodecOptions
}

const MOZJPEG_DEFAULT_OPTIONS = {
  quality: 75,
  baseline: false,
  arithmetic: false,
  progressive: true,
  optimize_coding: true,
  smoothing: 0,
  color_space: 3,
  quant_table: 3,
  trellis_multipass: false,
  trellis_opt_zero: false,
  trellis_opt_table: false,
  trellis_loops: 1,
  auto_subsample: true,
  chroma_subsample: 2,
  separate_chroma_quality: false,
  chroma_quality: 75
}

function buildMozJpegEncodeOptions(options?: MozJpegEncodeOptions): Record<string, unknown> {
  const progressive = options?.mozjpeg?.progressive ?? true
  const chromaSubsampling = options?.mozjpeg?.chromaSubsampling ?? 2

  return {
    ...MOZJPEG_DEFAULT_OPTIONS,
    quality: clampQuality(options?.quality),
    progressive,
    baseline: !progressive,
    auto_subsample: true,
    chroma_subsample: chromaSubsampling
  }
}

function isRunningInsideWorker(): boolean {
  return typeof document === "undefined"
}

export async function encodeMozJpeg(
  imageData: ImageData,
  options?: MozJpegEncodeOptions
): Promise<Blob> {
  const encodeOptions = buildMozJpegEncodeOptions(options)
  const useWasmWorker =
    !isRunningInsideWorker() && typeof Worker === "function" && shouldUseEngineWasmWorkers()
  const encoded = useWasmWorker
    ? await encodeWithWasmWorker("mozjpeg", imageData, encodeOptions)
    : await encodeMozJpegDirect(imageData, encodeOptions)

  if (!encoded || encoded.byteLength === 0) {
    throw new Error("MozJPEG encoding failed in the WASM encoder")
  }

  return new Blob([encoded as unknown as BlobPart], { type: "image/jpeg" })
}
