import { buildNormalizedJxlWasmOptions, type JxlEncodeOptions } from "@imify/core/jxl-options"
import { ENGINE_WASM_VARIANTS, getCachedWasmEncoderModule } from "./wasm-module-loader"

const AVIF_DEFAULT_OPTIONS = {
  quality: 50,
  qualityAlpha: -1,
  denoiseLevel: 0,
  tileColsLog2: 0,
  tileRowsLog2: 0,
  speed: 6,
  subsample: 1,
  chromaDeltaQ: false,
  sharpness: 0,
  tune: 0,
  enableSharpYUV: false,
  bitDepth: 8,
  lossless: false
}

async function encodeImageDataWithVariant(
  variantKey: keyof typeof ENGINE_WASM_VARIANTS,
  imageData: ImageData,
  options: Record<string, unknown>,
  errorLabel: string
): Promise<Uint8Array> {
  const module = await getCachedWasmEncoderModule(variantKey, ENGINE_WASM_VARIANTS[variantKey])
  const encoded = module.encode(
    imageData.data as unknown as Uint8Array,
    imageData.width,
    imageData.height,
    options
  )

  if (!encoded || encoded.byteLength === 0) {
    throw new Error(`${errorLabel} encoding failed in the WASM encoder`)
  }

  return encoded
}

export async function encodeAvifDirect(
  imageData: ImageData,
  options?: Partial<typeof AVIF_DEFAULT_OPTIONS>
): Promise<Uint8Array> {
  return encodeImageDataWithVariant(
    "avif",
    imageData,
    {
      ...AVIF_DEFAULT_OPTIONS,
      ...(options ?? {})
    },
    "AVIF"
  )
}

export async function encodeJxlDirect(
  imageData: ImageData,
  options?: JxlEncodeOptions
): Promise<Uint8Array> {
  return encodeImageDataWithVariant(
    "jxl",
    imageData,
    buildNormalizedJxlWasmOptions(options),
    "JXL"
  )
}

export async function encodeWebpDirect(
  imageData: ImageData,
  options: Record<string, unknown>
): Promise<Uint8Array> {
  return encodeImageDataWithVariant("webp", imageData, options, "WebP")
}

export async function encodeMozJpegDirect(
  imageData: ImageData,
  options: Record<string, unknown>
): Promise<Uint8Array> {
  return encodeImageDataWithVariant("mozjpeg", imageData, options, "MozJPEG")
}
