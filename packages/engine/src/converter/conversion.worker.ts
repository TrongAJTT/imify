import { buildNormalizedAvifOptions } from "@imify/core/avif-options"
import { buildJxlEncodeOptions, buildNormalizedJxlWasmOptions } from "@imify/core/jxl-options"
import type {
  AvifCodecOptions,
  FormatConfig,
  ImageFormat,
  JxlCodecOptions,
  RasterWatermarkConfig,
} from "@imify/core/types"
import { encodeImageDataToBmp } from "./bmp-encoder"
import { convertSourceToIcoOutput } from "./ico-encoder"
import { encodeMozJpeg } from "./mozjpeg-encoder"
import { optimisePngWithOxi } from "./oxipng"
import { encodePngFromImageData } from "./png-tiny"
import { createRasterConversionFacade } from "./raster-conversion-facade"
import { createDefaultRasterAdapterRegistry } from "./raster-encode-adapters"
import {
  CANVAS_MIME_BY_FORMAT,
  encodeCanvasFormatFromImageData
} from "./raster-processing-pipeline"
import { encodeImageDataToTiff } from "./tiff-encoder"
import { encodeWebp } from "./webp-encoder"
import { applyWatermarkToImageBlob, hasActiveWatermark } from "./watermark-renderer"
import { ENGINE_WASM_VARIANTS, getCachedWasmEncoderModule } from "./wasm-module-loader"

interface ConvertRequestMessage {
  id: number
  type: "convert"
  sourceBlob: Blob
  config: FormatConfig
  watermark?: RasterWatermarkConfig | null
}

type RasterWorkerFormat = Exclude<ImageFormat, "pdf" | "ico">
type RasterWorkerConfig = Omit<FormatConfig, "format"> & { format: RasterWorkerFormat }

interface ConvertSuccessMessage {
  id: number
  type: "result"
  ok: true
  outputBuffer: ArrayBuffer
  mimeType: string
  format: ImageFormat
  outputExtension?: string
  width?: number
  height?: number
}

interface ConvertErrorMessage {
  id: number
  type: "result"
  ok: false
  error: string
}

type ConvertResponseMessage = ConvertSuccessMessage | ConvertErrorMessage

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

const workerPostMessage = globalThis as unknown as {
  postMessage: (message: ConvertResponseMessage, transfer?: Transferable[]) => void
}

async function encodeAvifInWorker(
  imageData: ImageData,
  options?: {
    quality?: number
    avif?: AvifCodecOptions
  }
): Promise<Blob> {
  const avifModule = await getCachedWasmEncoderModule("avif", ENGINE_WASM_VARIANTS.avif)
  const normalized = buildNormalizedAvifOptions(options ?? {})
  const encoded = avifModule.encode(
    imageData.data as unknown as Uint8Array,
    imageData.width,
    imageData.height,
    {
      ...AVIF_DEFAULT_OPTIONS,
      quality: normalized.quality,
      qualityAlpha: normalized.qualityAlpha,
      speed: normalized.speed,
      subsample: normalized.subsample,
      tune: normalized.tune,
      lossless: normalized.lossless
    }
  )

  if (!encoded || encoded.byteLength === 0) {
    throw new Error("AVIF encoding failed in the WASM encoder")
  }

  return new Blob([encoded as unknown as BlobPart], { type: "image/avif" })
}

async function encodeJxlInWorker(
  imageData: ImageData,
  options?: {
    quality?: number
    jxl?: JxlCodecOptions
  }
): Promise<Blob> {
  const encodeOptions = buildNormalizedJxlWasmOptions(
    buildJxlEncodeOptions(options?.quality, options?.jxl)
  )
  const jxlModule = await getCachedWasmEncoderModule("jxl", ENGINE_WASM_VARIANTS.jxl)
  const encoded = jxlModule.encode(
    imageData.data as unknown as Uint8Array,
    imageData.width,
    imageData.height,
    encodeOptions
  )

  if (!encoded || encoded.byteLength === 0) {
    throw new Error("JXL encoding failed in the WASM encoder")
  }

  return new Blob([encoded as unknown as BlobPart], { type: "image/jxl" })
}

const workerRasterConversionFacade = createRasterConversionFacade({
  adapterRegistry: createDefaultRasterAdapterRegistry(),
  adapterDependencies: {
    encodeBmp: encodeImageDataToBmp,
    encodeTiff: encodeImageDataToTiff,
    encodeAvif: encodeAvifInWorker,
    encodeJxl: encodeJxlInWorker,
    encodeMozJpeg,
    encodeWebp,
    encodePng: encodePngFromImageData,
    optimisePng: optimisePngWithOxi,
    convertImageDataToRasterBlob: encodeCanvasFormatFromImageData,
    mimeByFormat: CANVAS_MIME_BY_FORMAT
  }
})

async function convertRasterInWorker(
  sourceBlob: Blob,
  config: RasterWorkerConfig,
  watermark?: RasterWatermarkConfig | null
): Promise<{ blob: Blob; mimeType: string; width: number; height: number }> {
  const result = await workerRasterConversionFacade.convert(
    {
      sourceBlob,
      targetFormat: config.format,
      resize: config.resize,
      quality: config.quality,
      watermark,
      formatOptions: {
        avif: config.formatOptions?.avif,
        bmp: config.formatOptions?.bmp,
        jxl: config.formatOptions?.jxl,
        mozjpeg: config.formatOptions?.mozjpeg,
        png: config.formatOptions?.png,
        tiff: config.formatOptions?.tiff,
        webp: config.formatOptions?.webp
      }
    }
  )

  return {
    blob: result.outputBlob,
    mimeType: result.mimeType,
    width: result.width,
    height: result.height
  }
}

self.onmessage = async (event: MessageEvent<ConvertRequestMessage>) => {
  const message = event.data

  if (!message || message.type !== "convert") {
    return
  }

  try {
    if (message.config.format === "pdf") {
      throw new Error("PDF conversion is not supported in conversion worker")
    }

    if (message.config.format === "ico") {
      const icoSourceBlob = hasActiveWatermark(message.watermark)
        ? await applyWatermarkToImageBlob(message.sourceBlob, message.watermark)
        : message.sourceBlob
      const icoOutput = await convertSourceToIcoOutput(
        icoSourceBlob,
        message.config.formatOptions?.ico
      )
      const outputBuffer = await icoOutput.blob.arrayBuffer()

      workerPostMessage.postMessage(
        {
          id: message.id,
          type: "result",
          ok: true,
          outputBuffer,
          mimeType: icoOutput.blob.type || "image/x-icon",
          format: "ico",
          outputExtension: icoOutput.outputExtension
        },
        [outputBuffer]
      )
      return
    }

    const result = await convertRasterInWorker(
      message.sourceBlob,
      message.config as RasterWorkerConfig,
      message.watermark
    )
    const outputBuffer = await result.blob.arrayBuffer()

    workerPostMessage.postMessage(
      {
        id: message.id,
        type: "result",
        ok: true,
        outputBuffer,
        mimeType: result.mimeType,
        format: message.config.format,
        width: result.width,
        height: result.height
      },
      [outputBuffer]
    )
  } catch (error) {
    workerPostMessage.postMessage({
      id: message.id,
      type: "result",
      ok: false,
      error: error instanceof Error ? error.message : "Unknown conversion worker error"
    })
  }
}

export {}