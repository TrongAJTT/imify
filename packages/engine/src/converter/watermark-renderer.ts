import { fontStorage, watermarkStorage } from "@imify/core/indexed-db"
import type { RasterWatermarkConfig, RasterWatermarkPosition } from "@imify/core/types"

interface ParsedGradientStop {
  color: string
  offset: number
}

interface ParsedLinearGradient {
  angleDeg: number
  stops: ParsedGradientStop[]
}

function parseLinearGradientColor(value: string): ParsedLinearGradient | null {
  const trimmed = value.trim()
  const match = trimmed.match(/^linear-gradient\(\s*([+-]?\d*\.?\d+)deg\s*,\s*(.+)\s*\)$/i)
  if (!match) return null

  const angleDeg = Number(match[1])
  if (!Number.isFinite(angleDeg)) return null

  const parts = match[2]
    .split(/,(?![^(]*\))/)
    .map((part) => part.trim())
    .filter(Boolean)

  if (parts.length < 2) return null

  const stops = parts.map((part, index) => {
    const stopMatch = part.match(/^(.*?)(?:\s+([+-]?\d*\.?\d+)%?)?$/)
    const color = stopMatch?.[1]?.trim() || part
    const parsedOffset = Number(stopMatch?.[2])
    const offsetFallback = (index / Math.max(1, parts.length - 1)) * 100

    return {
      color,
      offset:
        stopMatch?.[2] && Number.isFinite(parsedOffset)
          ? Math.max(0, Math.min(100, parsedOffset))
          : offsetFallback
    }
  })

  return {
    angleDeg,
    stops: stops.sort((a, b) => a.offset - b.offset)
  }
}

function resolveWatermarkPosition(
  position: RasterWatermarkPosition,
  canvasWidth: number,
  canvasHeight: number,
  drawWidth: number,
  drawHeight: number,
  padding: number
): { x: number; y: number } {
  const maxX = canvasWidth - drawWidth - padding
  const maxY = canvasHeight - drawHeight - padding

  const centerX = (canvasWidth - drawWidth) / 2
  const centerY = (canvasHeight - drawHeight) / 2

  switch (position) {
    case "top-left":
      return { x: padding, y: padding }
    case "top-center":
      return { x: centerX, y: padding }
    case "top-right":
      return { x: maxX, y: padding }
    case "middle-left":
      return { x: padding, y: centerY }
    case "center":
      return { x: centerX, y: centerY }
    case "middle-right":
      return { x: maxX, y: centerY }
    case "bottom-left":
      return { x: padding, y: maxY }
    case "bottom-center":
      return { x: centerX, y: maxY }
    case "bottom-right":
      return { x: maxX, y: maxY }
    default:
      return { x: maxX, y: maxY }
  }
}

function parseFontFamily(family?: string): string {
  if (family && family.trim()) {
    return `"${family}", Segoe UI, Arial, sans-serif`
  }
  return "Segoe UI, Arial, sans-serif"
}

const loadedWatermarkFontKeys = new Set<string>()
const loadingWatermarkFontPromises = new Map<string, Promise<void>>()

async function ensureCustomWatermarkFontLoaded(
  fontFamily?: string,
  fontBlob?: Blob | null
): Promise<void> {
  if (!fontFamily || !fontBlob) {
    return
  }
  const fontSet = (globalThis as unknown as { fonts?: FontFaceSet }).fonts
  if (!fontSet || typeof FontFace !== "function") {
    return
  }

  const key = `${fontFamily}:${fontBlob.size}`
  if (loadedWatermarkFontKeys.has(key)) {
    return
  }

  const pending = loadingWatermarkFontPromises.get(key)
  if (pending) {
    await pending
    return
  }

  const loadPromise = (async () => {
    try {
      const buffer = await fontBlob.arrayBuffer()
      const face = new FontFace(fontFamily, buffer)
      const loaded = await face.load()
      fontSet.add(loaded)
      loadedWatermarkFontKeys.add(key)
    } catch {
      // Fall back to system font stack when FontFace loading fails inside worker.
    } finally {
      loadingWatermarkFontPromises.delete(key)
    }
  })()

  loadingWatermarkFontPromises.set(key, loadPromise)
  await loadPromise
}

export function hasActiveWatermark(watermark?: RasterWatermarkConfig | null): watermark is RasterWatermarkConfig {
  if (!watermark || watermark.type === "none") {
    return false
  }
  if (watermark.type === "text") {
    return watermark.text.trim().length > 0
  }
  return Boolean(watermark.resolvedLogoBlob || watermark.logoDataUrl || watermark.logoBlobId)
}

export async function resolveWatermarkLogoBlob(
  watermark?: RasterWatermarkConfig | null
): Promise<Blob | null> {
  if (!watermark || watermark.type !== "logo") {
    return null
  }

  if (watermark.resolvedLogoBlob) {
    return watermark.resolvedLogoBlob
  }

  let logoBlob: Blob | null = null
  if (watermark.logoDataUrl) {
    try {
      logoBlob = await (await fetch(watermark.logoDataUrl)).blob()
    } catch {
      // Fall back to IndexedDB logo storage below
    }
  }

  if (!logoBlob && watermark.logoBlobId) {
    try {
      logoBlob = await watermarkStorage.get(watermark.logoBlobId)
    } catch {
      logoBlob = null
    }
  }

  return logoBlob
}

export async function resolveWatermarkFontBlob(
  watermark?: RasterWatermarkConfig | null
): Promise<Blob | null> {
  if (!watermark || watermark.type !== "text") {
    return null
  }
  if (watermark.resolvedFontBlob) {
    return watermark.resolvedFontBlob
  }
  const family = watermark.fontFamily?.trim()
  if (!family || family === "sans-serif") {
    return null
  }
  try {
    const entries = await fontStorage.getAll()
    const matched = entries.find((entry) => entry.name === family)
    return matched ? new Blob([matched.data], { type: "font/woff2" }) : null
  } catch {
    return null
  }
}

export interface RenderWatermarkParams {
  ctx: OffscreenCanvasRenderingContext2D
  width: number
  height: number
  watermark?: RasterWatermarkConfig | null
  logoBitmap?: ImageBitmap | null
  resolvedLogoBlob?: Blob | null
}

/**
 * Draws text or logo watermark directly onto a target OffscreenCanvas 2D context.
 * Intended to run inside extractRasterFrame right after resizing so images undergo
 * a single decode/encode pass.
 */
export async function renderWatermarkOnOffscreenContext(params: RenderWatermarkParams): Promise<void> {
  const { ctx, width, height, watermark } = params
  if (!hasActiveWatermark(watermark) || width <= 0 || height <= 0) {
    return
  }

  if (watermark.type === "text") {
    const fontBlob =
      watermark.resolvedFontBlob ??
      (typeof document === "undefined" ? await resolveWatermarkFontBlob(watermark) : null)
    await ensureCustomWatermarkFontLoaded(watermark.fontFamily, fontBlob)
    const shortestEdge = Math.min(width, height)
    const fontSize = Math.max(14, Math.round(shortestEdge * (watermark.textScalePercent / 100)))
    const text = watermark.text.trim()
    const textRotationDeg = Number.isFinite(watermark.textRotationDeg)
      ? Number(watermark.textRotationDeg)
      : 0

    ctx.save()
    try {
      ctx.font = `700 ${fontSize}px ${parseFontFamily(watermark.fontFamily)}`
      ctx.textBaseline = "top"

      const textMetrics = ctx.measureText(text)
      const drawWidth = Math.ceil(textMetrics.width)
      const drawHeight = fontSize
      const padding = Math.max(0, Math.round(watermark.paddingPx))
      const point = resolveWatermarkPosition(
        watermark.position,
        width,
        height,
        drawWidth,
        drawHeight,
        padding
      )
      const centerX = point.x + drawWidth / 2
      const centerY = point.y + drawHeight / 2
      const gradient = parseLinearGradientColor(watermark.textColor || "")

      ctx.globalAlpha = 1
      ctx.translate(centerX, centerY)
      ctx.rotate((textRotationDeg * Math.PI) / 180)

      if (gradient) {
        const radians = ((gradient.angleDeg - 90) * Math.PI) / 180
        const halfLength = Math.max(1, Math.hypot(drawWidth, drawHeight) / 2)
        const dx = Math.cos(radians) * halfLength
        const dy = Math.sin(radians) * halfLength
        const canvasGradient = ctx.createLinearGradient(-dx, -dy, dx, dy)

        for (const stop of gradient.stops) {
          canvasGradient.addColorStop(stop.offset / 100, stop.color)
        }

        ctx.fillStyle = canvasGradient
      } else {
        ctx.fillStyle = watermark.textColor || "#FFFFFF"
      }

      ctx.fillText(text, -drawWidth / 2, -drawHeight / 2)
    } finally {
      ctx.restore()
    }
    return
  }

  let ownedBitmap: ImageBitmap | null = null
  let activeBitmap = params.logoBitmap ?? null

  if (!activeBitmap) {
    const logoBlob = params.resolvedLogoBlob ?? (await resolveWatermarkLogoBlob(watermark))
    if (!logoBlob) {
      return
    }
    ownedBitmap = await createImageBitmap(logoBlob)
    activeBitmap = ownedBitmap
  }

  ctx.save()
  try {
    const targetWidth = Math.max(
      24,
      Math.round(width * (Math.max(2, watermark.logoScalePercent) / 100))
    )
    const ratio = activeBitmap.height / Math.max(1, activeBitmap.width)
    const targetHeight = Math.max(24, Math.round(targetWidth * ratio))
    const padding = Math.max(0, Math.round(watermark.paddingPx))
    const point = resolveWatermarkPosition(
      watermark.position,
      width,
      height,
      targetWidth,
      targetHeight,
      padding
    )
    const logoRotationDeg = Number.isFinite(watermark.logoRotationDeg)
      ? Number(watermark.logoRotationDeg)
      : 0

    ctx.globalAlpha = Math.max(0.05, Math.min(1, watermark.opacity / 100))
    ctx.translate(point.x + targetWidth / 2, point.y + targetHeight / 2)
    ctx.rotate((logoRotationDeg * Math.PI) / 180)
    ctx.drawImage(activeBitmap, -targetWidth / 2, -targetHeight / 2, targetWidth, targetHeight)
  } finally {
    ctx.restore()
    ownedBitmap?.close()
  }
}

export async function applyWatermarkToImageBlob(
  sourceBlob: Blob,
  watermark: RasterWatermarkConfig
): Promise<Blob> {
  if (!hasActiveWatermark(watermark)) {
    return sourceBlob
  }

  const resolvedLogoBlob =
    watermark.type === "logo" ? await resolveWatermarkLogoBlob(watermark) : null
  if (watermark.type === "logo" && !resolvedLogoBlob) {
    return sourceBlob
  }

  let sourceBitmap: ImageBitmap
  try {
    sourceBitmap = await createImageBitmap(sourceBlob)
  } catch {
    return sourceBlob
  }

  try {
    const canvas = new OffscreenCanvas(sourceBitmap.width, sourceBitmap.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) {
      throw new Error("Cannot acquire 2D context from OffscreenCanvas")
    }

    ctx.drawImage(sourceBitmap, 0, 0)
    await renderWatermarkOnOffscreenContext({
      ctx,
      width: sourceBitmap.width,
      height: sourceBitmap.height,
      watermark,
      resolvedLogoBlob
    })

    const outputType =
      sourceBlob.type === "image/jpeg" ||
      sourceBlob.type === "image/png" ||
      sourceBlob.type === "image/webp"
        ? sourceBlob.type
        : "image/png"

    return await canvas.convertToBlob({ type: outputType })
  } finally {
    sourceBitmap.close()
  }
}
