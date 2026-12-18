import type { FormatCodecOptions, RasterWatermarkConfig, ResizeConfig } from "@imify/core/types"
import type { EngineExecutionContext } from "../adaptive-router"
import {
  encodeRasterWithAdapters,
  type RasterAdapterRegistry,
  type RasterEncodeDependencies,
  type RasterEncodeInput,
  type RasterEncodeResult
} from "./raster-encode-adapters"
import {
  extractRasterFrame,
  type RasterFrame,
  type RasterPipelineFormat
} from "./raster-processing-pipeline"

export interface RasterConversionParams {
  sourceBlob: Blob
  targetFormat: RasterPipelineFormat
  resize: ResizeConfig
  quality?: number
  formatOptions?: Pick<FormatCodecOptions, "avif" | "bmp" | "jxl" | "mozjpeg" | "png" | "tiff" | "webp">
  watermark?: RasterWatermarkConfig | null
  watermarkLogoBitmap?: ImageBitmap | null
  executionContext?: EngineExecutionContext
  signal?: AbortSignal
}

export interface RasterConversionResult {
  outputBlob: Blob
  width: number
  height: number
  mimeType: string
}

export interface RasterConversionFacade {
  convert: (params: RasterConversionParams) => Promise<RasterConversionResult>
}

interface ExtractFrameParams {
  sourceBlob: Blob
  targetFormat: RasterPipelineFormat
  resize: ResizeConfig
  watermark?: RasterWatermarkConfig | null
  watermarkLogoBitmap?: ImageBitmap | null
  signal?: AbortSignal
}

export interface RasterConversionFacadeDependencies {
  adapterRegistry: RasterAdapterRegistry
  adapterDependencies: RasterEncodeDependencies
  extractFrame?: (params: ExtractFrameParams) => Promise<RasterFrame>
  encodeWithAdapters?: (
    input: RasterEncodeInput,
    deps: RasterEncodeDependencies,
    registry: RasterAdapterRegistry
  ) => Promise<RasterEncodeResult>
}

export function createRasterConversionFacade(
  dependencies: RasterConversionFacadeDependencies
): RasterConversionFacade {
  const extractFrame = dependencies.extractFrame ?? extractRasterFrame
  const encodeWithAdapters = dependencies.encodeWithAdapters ?? encodeRasterWithAdapters

  return {
    async convert(params: RasterConversionParams): Promise<RasterConversionResult> {
      const frame = await extractFrame({
        sourceBlob: params.sourceBlob,
        targetFormat: params.targetFormat,
        resize: params.resize,
        watermark: params.watermark,
        watermarkLogoBitmap: params.watermarkLogoBitmap,
        signal: params.signal
      })

      const encoded = await encodeWithAdapters(
        {
          imageData: frame.imageData,
          targetFormat: params.targetFormat,
          quality: params.quality,
          formatOptions: params.formatOptions,
          tiffTargetDpi:
            typeof params.resize.dpi === "number" ? params.resize.dpi : undefined,
          executionContext: params.executionContext,
          signal: params.signal
        },
        dependencies.adapterDependencies,
        dependencies.adapterRegistry
      )

      return {
        outputBlob: encoded.blob,
        width: frame.width,
        height: frame.height,
        mimeType: encoded.mimeType
      }
    }
  }
}