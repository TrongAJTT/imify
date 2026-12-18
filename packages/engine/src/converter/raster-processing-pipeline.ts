import {
  calculateContainPlacement,
  calculateCoverSourceRect,
  calculateDimensions,
  clampQuality
} from "@imify/core/image-utils"
import { normalizeResizeResamplingAlgorithm } from "@imify/core/resize-resampling"
import type { ImageFormat, RasterWatermarkConfig, ResizeConfig } from "@imify/core/types"
import { resizeImageDataWithAlgorithm } from "./advanced-resize"
import {
  decodeImageSourceForEncoding,
  getOffscreen2DContext
} from "./color-managed-pipeline"
import { renderWatermarkOnOffscreenContext } from "./watermark-renderer"

export type RasterPipelineFormat = Exclude<ImageFormat, "pdf" | "ico">
export type CanvasConvertibleFormat = Exclude<ImageFormat, "bmp" | "pdf" | "ico" | "tiff">

export const CANVAS_MIME_BY_FORMAT: Record<CanvasConvertibleFormat, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/avif",
  jxl: "image/jxl"
}

export interface RasterFrame {
  imageData: ImageData
  width: number
  height: number
}

interface ExtractRasterFrameParams {
  sourceBlob: Blob
  targetFormat: RasterPipelineFormat
  resize: ResizeConfig
  watermark?: RasterWatermarkConfig | null
  watermarkLogoBitmap?: ImageBitmap | null
  signal?: AbortSignal
}

interface ParsedLinearGradientBackground {
  angleDeg: number
  stops: Array<{
    color: string
    offset: number
  }>
}

function parseLinearGradientBackground(value: string): ParsedLinearGradientBackground | null {
  const match = value.trim().match(/^linear-gradient\(\s*([+-]?\d*\.?\d+)deg\s*,\s*(.+)\s*\)$/i)

  if (!match) {
    return null
  }

  const angleDeg = Number(match[1])
  if (!Number.isFinite(angleDeg)) {
    return null
  }

  const rawStops = match[2]
    .split(/,(?![^(]*\))/)
    .map((part) => part.trim())
    .filter(Boolean)

  if (rawStops.length < 2) {
    return null
  }

  const stops = rawStops.map((entry, index) => {
    const stopMatch = entry.match(/^(.*?)(?:\s+([+-]?\d*\.?\d+)%?)?$/)
    const color = stopMatch?.[1]?.trim() || entry
    const parsedOffset = Number(stopMatch?.[2])
    const fallbackOffset = (index / Math.max(1, rawStops.length - 1)) * 100

    return {
      color,
      offset:
        stopMatch?.[2] && Number.isFinite(parsedOffset)
          ? Math.max(0, Math.min(100, parsedOffset))
          : fallbackOffset
    }
  })

  return {
    angleDeg,
    stops: stops.sort((a, b) => a.offset - b.offset)
  }
}

function fillContainBackground(
  ctx: OffscreenCanvasRenderingContext2D,
  targetWidth: number,
  targetHeight: number,
  background: string
): void {
  const parsedGradient = parseLinearGradientBackground(background)

  if (!parsedGradient) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    return
  }

  const radians = ((parsedGradient.angleDeg - 90) * Math.PI) / 180
  const cx = targetWidth / 2
  const cy = targetHeight / 2
  const halfDiagonal = Math.sqrt(targetWidth * targetWidth + targetHeight * targetHeight) / 2
  const dx = Math.cos(radians) * halfDiagonal
  const dy = Math.sin(radians) * halfDiagonal
  const gradient = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy)
  for (const stop of parsedGradient.stops) {
    gradient.addColorStop(stop.offset / 100, stop.color)
  }
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, targetWidth, targetHeight)
}

function releaseOffscreenCanvas(canvas: OffscreenCanvas | null | undefined): void {
  if (!canvas) {
    return
  }
  try {
    canvas.width = 0
    canvas.height = 0
  } catch {
    // Ignore environments that restrict resizing detached OffscreenCanvas.
  }
}

function extractBitmapRegion(
  imageBitmap: CanvasImageSource,
  sourceX: number,
  sourceY: number,
  sourceWidth: number,
  sourceHeight: number
): ImageData {
  const safeWidth = Math.max(1, Math.round(sourceWidth))
  const safeHeight = Math.max(1, Math.round(sourceHeight))
  const sourceCanvas = new OffscreenCanvas(safeWidth, safeHeight)
  try {
    const sourceCtx = getOffscreen2DContext(sourceCanvas)

    if (!sourceCtx) {
      throw new Error("Cannot acquire 2D context for source extraction")
    }

    sourceCtx.drawImage(
      imageBitmap,
      Math.round(sourceX),
      Math.round(sourceY),
      safeWidth,
      safeHeight,
      0,
      0,
      safeWidth,
      safeHeight
    )

    return sourceCtx.getImageData(0, 0, safeWidth, safeHeight)
  } finally {
    releaseOffscreenCanvas(sourceCanvas)
  }
}

function drawImageDataWithCompositing(
  ctx: OffscreenCanvasRenderingContext2D,
  imageData: ImageData,
  offsetX = 0,
  offsetY = 0,
  drawWidth?: number,
  drawHeight?: number
): void {
  const tempCanvas = new OffscreenCanvas(imageData.width, imageData.height)
  try {
    const tempCtx = getOffscreen2DContext(tempCanvas)

    if (!tempCtx) {
      throw new Error("Cannot acquire 2D context for image composition")
    }

    tempCtx.putImageData(imageData, 0, 0)
    if (typeof drawWidth === "number" && typeof drawHeight === "number") {
      ctx.drawImage(
        tempCanvas,
        Math.round(offsetX),
        Math.round(offsetY),
        Math.round(drawWidth),
        Math.round(drawHeight)
      )
    } else {
      ctx.drawImage(tempCanvas, Math.round(offsetX), Math.round(offsetY))
    }
  } finally {
    releaseOffscreenCanvas(tempCanvas)
  }
}

interface ResampleGeometry {
  sourceX: number
  sourceY: number
  currentSourceWidth: number
  currentSourceHeight: number
  drawWidth: number
  drawHeight: number
  drawOffsetX: number
  drawOffsetY: number
}

function resolveResampleGeometry(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  resize: ResizeConfig
): ResampleGeometry {
  let sourceX = 0
  let sourceY = 0
  let currentSourceWidth = sourceWidth
  let currentSourceHeight = sourceHeight
  let drawWidth = targetWidth
  let drawHeight = targetHeight
  let drawOffsetX = 0
  let drawOffsetY = 0

  if ((resize.mode as any) === "page_size" || resize.mode === "paper_size") {
    const contain = calculateContainPlacement(
      sourceWidth,
      sourceHeight,
      targetWidth,
      targetHeight
    )

    drawWidth = contain.drawWidth
    drawHeight = contain.drawHeight
    drawOffsetX = contain.offsetX
    drawOffsetY = contain.offsetY
  } else if (resize.mode === "set_size") {
    const fitMode = resize.fitMode ?? "fill"

    if (fitMode === "cover") {
      const cover = calculateCoverSourceRect(
        sourceWidth,
        sourceHeight,
        targetWidth,
        targetHeight
      )

      sourceX = cover.sourceX
      sourceY = cover.sourceY
      currentSourceWidth = cover.sourceWidth
      currentSourceHeight = cover.sourceHeight
    } else if (fitMode === "contain") {
      const contain = calculateContainPlacement(
        sourceWidth,
        sourceHeight,
        targetWidth,
        targetHeight
      )

      drawWidth = contain.drawWidth
      drawHeight = contain.drawHeight
      drawOffsetX = contain.offsetX
      drawOffsetY = contain.offsetY
    }
  }

  return {
    sourceX,
    sourceY,
    currentSourceWidth,
    currentSourceHeight,
    drawWidth,
    drawHeight,
    drawOffsetX,
    drawOffsetY
  }
}

function prepareFrameBackground(
  ctx: OffscreenCanvasRenderingContext2D,
  targetWidth: number,
  targetHeight: number,
  resize: ResizeConfig,
  targetFormat: RasterPipelineFormat
): void {
  const requiresWhiteBackground =
    targetFormat === "jpg" || (resize.mode as any) === "page_size" || resize.mode === "paper_size"

  if (requiresWhiteBackground) {
    ctx.fillStyle = "#FFFFFF"
    ctx.fillRect(0, 0, targetWidth, targetHeight)
  }

  const fitMode = resize.fitMode ?? "fill"
  if (resize.mode === "set_size" && fitMode === "contain") {
    const background = resize.containBackground || "#FFFFFF"
    if (targetFormat === "jpg") {
      fillContainBackground(ctx, targetWidth, targetHeight, background)
    } else if (resize.containBackground) {
      fillContainBackground(ctx, targetWidth, targetHeight, resize.containBackground)
    }
  }
}

function drawSourceImage(
  ctx: OffscreenCanvasRenderingContext2D,
  imageBitmap: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  resize: ResizeConfig,
  targetFormat: RasterPipelineFormat
): void {
  prepareFrameBackground(ctx, targetWidth, targetHeight, resize, targetFormat)

  const fitMode = resize.fitMode ?? "fill"

  if ((resize.mode as any) === "page_size" || resize.mode === "paper_size") {
    const contain = calculateContainPlacement(
      sourceWidth,
      sourceHeight,
      targetWidth,
      targetHeight
    )

    ctx.drawImage(
      imageBitmap,
      contain.offsetX,
      contain.offsetY,
      contain.drawWidth,
      contain.drawHeight
    )

    return
  }

  if (resize.mode === "set_size") {
    if (fitMode === "cover") {
      const cover = calculateCoverSourceRect(
        sourceWidth,
        sourceHeight,
        targetWidth,
        targetHeight
      )

      ctx.drawImage(
        imageBitmap,
        cover.sourceX,
        cover.sourceY,
        cover.sourceWidth,
        cover.sourceHeight,
        0,
        0,
        targetWidth,
        targetHeight
      )

      return
    }

    if (fitMode === "contain") {
      const contain = calculateContainPlacement(
        sourceWidth,
        sourceHeight,
        targetWidth,
        targetHeight
      )

      ctx.drawImage(
        imageBitmap,
        contain.offsetX,
        contain.offsetY,
        contain.drawWidth,
        contain.drawHeight
      )

      return
    }
  }

  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight)
}

export async function extractRasterFrame(
  params: ExtractRasterFrameParams
): Promise<RasterFrame> {
  const {
    sourceBlob,
    targetFormat,
    resize,
    watermark,
    watermarkLogoBitmap,
    signal
  } = params

  const imageSource = await decodeImageSourceForEncoding(sourceBlob)
  let imageSourceClosed = false
  const closeImageSource = () => {
    if (!imageSourceClosed) {
      imageSourceClosed = true
      imageSource.close()
    }
  }

  try {
    const { targetWidth, targetHeight } = calculateDimensions(
      imageSource.width,
      imageSource.height,
      resize
    )

    const algorithm = normalizeResizeResamplingAlgorithm(resize.resamplingAlgorithm)
    const shouldUseAdvancedResampling =
      algorithm !== "browser-default" &&
      (resize.mode as any) !== "none" &&
      resize.mode !== "inherit"

    if (shouldUseAdvancedResampling) {
      const geometry = resolveResampleGeometry(
        imageSource.width,
        imageSource.height,
        targetWidth,
        targetHeight,
        resize
      )
      // Extract RGBA and drop the 48MB+ ImageBitmap immediately before Lanczos3/WASM allocates memory.
      const sourceImageData = extractBitmapRegion(
        imageSource.image,
        geometry.sourceX,
        geometry.sourceY,
        geometry.currentSourceWidth,
        geometry.currentSourceHeight
      )
      closeImageSource()

      const resizedImageData = await resizeImageDataWithAlgorithm(
        sourceImageData,
        geometry.drawWidth,
        geometry.drawHeight,
        algorithm,
        signal
      )

      const hasWatermark = Boolean(watermark && watermark.type !== "none")
      const requiresWhiteBackground =
        targetFormat === "jpg" ||
        (resize.mode as any) === "page_size" ||
        resize.mode === "paper_size"
      const hasContainBackground =
        resize.mode === "set_size" &&
        (resize.fitMode ?? "fill") === "contain" &&
        (targetFormat === "jpg" || Boolean(resize.containBackground))

      if (
        resizedImageData &&
        !hasWatermark &&
        !requiresWhiteBackground &&
        !hasContainBackground &&
        geometry.drawOffsetX === 0 &&
        geometry.drawOffsetY === 0 &&
        resizedImageData.width === targetWidth &&
        resizedImageData.height === targetHeight
      ) {
        return {
          imageData: resizedImageData,
          width: targetWidth,
          height: targetHeight
        }
      }

      const canvas = new OffscreenCanvas(targetWidth, targetHeight)
      try {
        const ctx = getOffscreen2DContext(canvas)
        if (!ctx) {
          throw new Error("Cannot acquire 2D context from OffscreenCanvas")
        }

        prepareFrameBackground(ctx, targetWidth, targetHeight, resize, targetFormat)

        if (resizedImageData) {
          drawImageDataWithCompositing(
            ctx,
            resizedImageData,
            geometry.drawOffsetX,
            geometry.drawOffsetY
          )
        } else {
          drawImageDataWithCompositing(
            ctx,
            sourceImageData,
            geometry.drawOffsetX,
            geometry.drawOffsetY,
            geometry.drawWidth,
            geometry.drawHeight
          )
        }

        if (hasWatermark && watermark) {
          await renderWatermarkOnOffscreenContext({
            ctx,
            width: targetWidth,
            height: targetHeight,
            watermark,
            logoBitmap: watermarkLogoBitmap
          })
        }

        return {
          imageData: ctx.getImageData(0, 0, targetWidth, targetHeight),
          width: targetWidth,
          height: targetHeight
        }
      } finally {
        releaseOffscreenCanvas(canvas)
      }
    }

    const canvas = new OffscreenCanvas(targetWidth, targetHeight)
    try {
      const ctx = getOffscreen2DContext(canvas)

      if (!ctx) {
        throw new Error("Cannot acquire 2D context from OffscreenCanvas")
      }

      drawSourceImage(
        ctx,
        imageSource.image,
        imageSource.width,
        imageSource.height,
        targetWidth,
        targetHeight,
        resize,
        targetFormat
      )
      closeImageSource()

      if (watermark && watermark.type !== "none") {
        await renderWatermarkOnOffscreenContext({
          ctx,
          width: targetWidth,
          height: targetHeight,
          watermark,
          logoBitmap: watermarkLogoBitmap
        })
      }

      return {
        imageData: ctx.getImageData(0, 0, targetWidth, targetHeight),
        width: targetWidth,
        height: targetHeight
      }
    } finally {
      releaseOffscreenCanvas(canvas)
    }
  } finally {
    closeImageSource()
  }
}

export async function encodeCanvasFormatFromImageData(
  imageData: ImageData,
  targetFormat: CanvasConvertibleFormat,
  quality?: number,
  mimeByFormat: Record<CanvasConvertibleFormat, string> = CANVAS_MIME_BY_FORMAT
): Promise<Blob> {
  const canvas = new OffscreenCanvas(imageData.width, imageData.height)
  try {
    const ctx = getOffscreen2DContext(canvas)

    if (!ctx) {
      throw new Error("Cannot acquire 2D context from OffscreenCanvas")
    }

    ctx.putImageData(imageData, 0, 0)

    const mimeType = mimeByFormat[targetFormat]

    if (targetFormat === "png") {
      return await canvas.convertToBlob({ type: mimeType })
    }

    const outputBlob = await canvas.convertToBlob({
      type: mimeType,
      quality: clampQuality(quality) / 100
    })

    const normalizedType = outputBlob.type.toLowerCase()

    if (targetFormat === "webp" && normalizedType !== "image/webp") {
      throw new Error(
        "WebP encoding is not supported in this browser environment. Please choose JPG/PNG."
      )
    }

    return outputBlob
  } finally {
    releaseOffscreenCanvas(canvas)
  }
}
