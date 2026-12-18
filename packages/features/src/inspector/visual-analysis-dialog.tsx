import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  Check,
  ChevronDown,
  Copy,
  Maximize2,
  Minimize2,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { toast } from "@imify/stores"
import { useInspectorStore } from "@imify/stores/stores/inspector-store"
import { useTranslation } from "@imify/i18n"
import type { ColorBlindMode, ColorDisplayFormat, PreviewChannelMode } from "./types"
import { rgbToHex, transformPixelForPreview } from "./visual-analysis"
import {
  computeFitScale,
  ensurePixelVisible,
  imagePixelToScreen,
  screenToImagePixel,
  stepPixel,
  zoomAtScreenPoint,
  type LightboxViewportState,
  type PixelPoint,
} from "./lightbox-viewport-math"

interface VisualAnalysisDialogProps {
  imageUrl: string
  alt: string
  bitmap?: ImageBitmap | null
}

interface PixelSample {
  x: number
  y: number
  r: number
  g: number
  b: number
  a: number
  hex: string
  rgb: string
  hsl: string
}

const LOUPE_CANVAS_SIZE = 132
const LOUPE_BASE_SPAN = 14
const DRAG_THRESHOLD_PX = 4

function rgbToHslString(r: number, g: number, b: number): string {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  let h = 0
  let s = 0

  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h /= 6
  }

  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`
}

function formatSampleValue(sample: PixelSample, format: ColorDisplayFormat): string {
  if (format === "rgb") return sample.rgb
  if (format === "hsl") return sample.hsl
  return sample.hex
}

export function VisualAnalysisDialog({
  imageUrl,
  alt,
  bitmap,
}: VisualAnalysisDialogProps) {
  const { t } = useTranslation("inspector")
  const isOpen = useInspectorStore((s) => s.visualAnalysisDialogOpen)
  const setOpen = useInspectorStore((s) => s.setVisualAnalysisDialogOpen)
  const colorFormat = useInspectorStore((s) => s.colorFormat)
  const previewChannelMode = useInspectorStore((s) => s.previewChannelMode)
  const setPreviewChannelMode = useInspectorStore((s) => s.setPreviewChannelMode)
  const colorBlindMode = useInspectorStore((s) => s.colorBlindMode)
  const setColorBlindMode = useInspectorStore((s) => s.setColorBlindMode)
  const loupeEnabled = useInspectorStore((s) => s.loupeEnabled)
  const setLoupeEnabled = useInspectorStore((s) => s.setLoupeEnabled)
  const loupeZoom = useInspectorStore((s) => s.loupeZoom)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const displayCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const rawPixelsRef = useRef<Uint8ClampedArray | null>(null)
  const transformedPixelsRef = useRef<Uint8ClampedArray | null>(null)

  const [imageSize, setImageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  })
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 800,
  })
  const [viewport, setViewport] = useState<LightboxViewportState>({
    scale: 1,
    panX: 0,
    panY: 0,
  })
  const [isReady, setIsReady] = useState(false)
  const [cursorPixel, setCursorPixel] = useState<PixelPoint | null>(null)
  const [pointerLocalPos, setPointerLocalPos] = useState<{ x: number; y: number } | null>(null)
  const [inputMode, setInputMode] = useState<"pointer" | "keyboard" | null>(null)
  const [spacePressed, setSpacePressed] = useState(false)
  const [isPanning, setIsPanning] = useState(false)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const dragStateRef = useRef<{
    active: boolean
    moved: boolean
    startX: number
    startY: number
    startPanX: number
    startPanY: number
  }>({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
  })

  // Lock body scroll while lightbox is open
  useEffect(() => {
    if (!isOpen || typeof document === "undefined") return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [isOpen])

  // Track viewport size with ResizeObserver
  useEffect(() => {
    if (!isOpen) return
    const el = viewportRef.current
    if (!el) return

    const update = () => {
      setViewportSize({
        width: el.clientWidth || window.innerWidth,
        height: el.clientHeight || window.innerHeight,
      })
    }
    update()

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update)
      return () => window.removeEventListener("resize", update)
    }

    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [isOpen])

  // Decode source once at full resolution when opened
  useEffect(() => {
    if (!isOpen) {
      setIsReady(false)
      rawPixelsRef.current = null
      transformedPixelsRef.current = null
      setCursorPixel(null)
      setInputMode(null)
      return
    }

    let cancelled = false

    const applySourcePixels = (
      width: number,
      height: number,
      drawFn: (ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => void,
    ) => {
      if (cancelled || width <= 0 || height <= 0) return
      const offscreen = new OffscreenCanvas(width, height)
      const ctx = offscreen.getContext("2d", { willReadFrequently: true })
      if (!ctx) return
      drawFn(ctx)
      const imageData = ctx.getImageData(0, 0, width, height)
      rawPixelsRef.current = new Uint8ClampedArray(imageData.data)

      const vw = viewportRef.current?.clientWidth || window.innerWidth
      const vh = viewportRef.current?.clientHeight || window.innerHeight
      const fit = computeFitScale(vw, vh, width, height, 68)

      setImageSize({ width, height })
      setViewport({ scale: fit, panX: 0, panY: 0 })
      setCursorPixel({ x: Math.floor(width / 2), y: Math.floor(height / 2) })
      setInputMode(null)
      setIsReady(true)
    }

    if (bitmap && bitmap.width > 0 && bitmap.height > 0) {
      applySourcePixels(bitmap.width, bitmap.height, (ctx) => {
        ctx.drawImage(bitmap, 0, 0)
      })
      return () => {
        cancelled = true
      }
    }

    const img = new Image()
    img.decoding = "async"
    img.onload = () => {
      applySourcePixels(img.naturalWidth || img.width, img.naturalHeight || img.height, (ctx) => {
        ctx.drawImage(img, 0, 0)
      })
    }
    img.onerror = () => {
      if (!cancelled) setIsReady(false)
    }
    img.src = imageUrl

    return () => {
      cancelled = true
    }
  }, [isOpen, imageUrl, bitmap])

  // Render transformed display canvas whenever source or channel/color-blind mode changes
  useEffect(() => {
    if (!isOpen || !isReady || imageSize.width <= 0 || imageSize.height <= 0) return
    const raw = rawPixelsRef.current
    const canvas = displayCanvasRef.current
    if (!raw || !canvas) return

    canvas.width = imageSize.width
    canvas.height = imageSize.height
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    let output: Uint8ClampedArray
    if (previewChannelMode === "all" && colorBlindMode === "none") {
      output = new Uint8ClampedArray(raw)
    } else {
      output = new Uint8ClampedArray(raw.length)
      for (let i = 0; i < raw.length; i += 4) {
        const [r, g, b, a] = transformPixelForPreview(
          raw[i],
          raw[i + 1],
          raw[i + 2],
          raw[i + 3],
          previewChannelMode,
          colorBlindMode,
        )
        output[i] = r
        output[i + 1] = g
        output[i + 2] = b
        output[i + 3] = a
      }
    }

    transformedPixelsRef.current = output
    const imgData = new ImageData(new Uint8ClampedArray(output), imageSize.width, imageSize.height)
    ctx.putImageData(imgData, 0, 0)
  }, [isOpen, isReady, imageSize, previewChannelMode, colorBlindMode])

  // Current sampled pixel data
  const sample: PixelSample | null = useMemo(() => {
    if (!isReady || !cursorPixel || imageSize.width <= 0) return null
    const pixels = transformedPixelsRef.current ?? rawPixelsRef.current
    if (!pixels) return null
    const x = Math.max(0, Math.min(imageSize.width - 1, cursorPixel.x))
    const y = Math.max(0, Math.min(imageSize.height - 1, cursorPixel.y))
    const idx = (y * imageSize.width + x) * 4
    const r = pixels[idx] ?? 0
    const g = pixels[idx + 1] ?? 0
    const b = pixels[idx + 2] ?? 0
    const a = pixels[idx + 3] ?? 255
    return {
      x,
      y,
      r,
      g,
      b,
      a,
      hex: rgbToHex(r, g, b),
      rgb: `rgb(${r}, ${g}, ${b})`,
      hsl: rgbToHslString(r, g, b),
    }
  }, [isReady, cursorPixel, imageSize, previewChannelMode, colorBlindMode])

  // Draw loupe directly from cached displayCanvas (60fps, zero allocation)
  useEffect(() => {
    if (!isOpen || !isReady || !loupeEnabled || !sample || !inputMode) return
    const displayCanvas = displayCanvasRef.current
    const loupeCanvas = loupeCanvasRef.current
    if (!displayCanvas || !loupeCanvas) return

    loupeCanvas.width = LOUPE_CANVAS_SIZE
    loupeCanvas.height = LOUPE_CANVAS_SIZE
    const ctx = loupeCanvas.getContext("2d")
    if (!ctx) return

    // Odd span guarantees the sampled pixel sits squarely in the center cell
    const rawSpan = Math.max(5, Math.round((LOUPE_BASE_SPAN * 8) / Math.max(2, loupeZoom)))
    const span = rawSpan % 2 === 0 ? rawSpan + 1 : rawSpan
    const half = Math.floor(span / 2)

    ctx.clearRect(0, 0, LOUPE_CANVAS_SIZE, LOUPE_CANVAS_SIZE)
    ctx.fillStyle = "#090d16"
    ctx.fillRect(0, 0, LOUPE_CANVAS_SIZE, LOUPE_CANVAS_SIZE)

    const cellSize = LOUPE_CANVAS_SIZE / span
    const sx = sample.x - half
    const sy = sample.y - half
    const srcX = Math.max(0, sx)
    const srcY = Math.max(0, sy)
    const srcRight = Math.min(displayCanvas.width, sx + span)
    const srcBottom = Math.min(displayCanvas.height, sy + span)
    const srcW = srcRight - srcX
    const srcH = srcBottom - srcY

    if (srcW > 0 && srcH > 0) {
      ctx.imageSmoothingEnabled = false
      const dstX = (srcX - sx) * cellSize
      const dstY = (srcY - sy) * cellSize
      ctx.drawImage(
        displayCanvas,
        srcX,
        srcY,
        srcW,
        srcH,
        dstX,
        dstY,
        srcW * cellSize,
        srcH * cellSize,
      )
    }

    // Center pixel reticle
    const centerPos = half * cellSize
    ctx.strokeStyle = "rgba(0,0,0,0.85)"
    ctx.lineWidth = 2
    ctx.strokeRect(centerPos, centerPos, cellSize, cellSize)
    ctx.strokeStyle = "rgba(255,255,255,0.95)"
    ctx.lineWidth = 1
    ctx.strokeRect(centerPos + 0.5, centerPos + 0.5, Math.max(1, cellSize - 1), Math.max(1, cellSize - 1))
  }, [isOpen, isReady, loupeEnabled, loupeZoom, sample, inputMode])

  const fitScale = useMemo(
    () => computeFitScale(viewportSize.width, viewportSize.height, imageSize.width, imageSize.height, 68),
    [viewportSize.width, viewportSize.height, imageSize.width, imageSize.height],
  )

  const handleCopyText = useCallback(async (value: string, key = "default") => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400)
      toast.colorCopied(value, 1800)
    } catch {
      toast.copyFailed("Clipboard access was denied.", 2000)
    }
  }, [])

  const applyZoomFactor = useCallback(
    (factor: number) => {
      setViewport((prev) =>
        zoomAtScreenPoint(
          prev,
          prev.scale * factor,
          viewportSize.width / 2,
          viewportSize.height / 2,
          viewportSize.width,
          viewportSize.height,
        ),
      )
    },
    [viewportSize.height, viewportSize.width],
  )

  const resetToFit = useCallback(() => {
    setViewport({ scale: fitScale, panX: 0, panY: 0 })
  }, [fitScale])

  const setActualSize = useCallback(() => {
    setViewport((prev) =>
      zoomAtScreenPoint(
        prev,
        1,
        viewportSize.width / 2,
        viewportSize.height / 2,
        viewportSize.width,
        viewportSize.height,
      ),
    )
  }, [viewportSize.height, viewportSize.width])

  // Keyboard navigation: Esc, 4 arrows (±1px / Shift ±10px), +/-/0/1, L, Enter/C, Space
  useEffect(() => {
    if (!isOpen) return

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      const isFormEl =
        target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA")

      if (e.key === "Escape") {
        e.preventDefault()
        setOpen(false)
        return
      }

      if (isFormEl) return

      if (e.code === "Space") {
        e.preventDefault()
        setSpacePressed(true)
        return
      }

      if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        if (!isReady || imageSize.width <= 0 || imageSize.height <= 0) return
        e.preventDefault()
        const delta = e.shiftKey ? 10 : 1
        const dx = e.key === "ArrowLeft" ? -delta : e.key === "ArrowRight" ? delta : 0
        const dy = e.key === "ArrowUp" ? -delta : e.key === "ArrowDown" ? delta : 0

        setInputMode("keyboard")
        setCursorPixel((prev) => {
          const next = stepPixel(prev, dx, dy, imageSize.width, imageSize.height)
          setViewport((vp) =>
            ensurePixelVisible(
              next.x,
              next.y,
              viewportSize.width,
              viewportSize.height,
              vp,
              imageSize.width,
              imageSize.height,
            ),
          )
          return next
        })
        return
      }

      if (e.key === "+" || e.key === "=") {
        e.preventDefault()
        applyZoomFactor(1.25)
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault()
        applyZoomFactor(0.8)
      } else if (e.key === "0") {
        e.preventDefault()
        resetToFit()
      } else if (e.key === "1") {
        e.preventDefault()
        setActualSize()
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault()
        setLoupeEnabled(!loupeEnabled)
      } else if ((e.key === "Enter" || e.key === "c" || e.key === "C") && sample) {
        e.preventDefault()
        void handleCopyText(formatSampleValue(sample, colorFormat), colorFormat)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpacePressed(false)
      }
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
    }
  }, [
    isOpen,
    isReady,
    imageSize.width,
    imageSize.height,
    viewportSize.width,
    viewportSize.height,
    loupeEnabled,
    sample,
    colorFormat,
    applyZoomFactor,
    resetToFit,
    setActualSize,
    setLoupeEnabled,
    handleCopyText,
    setOpen,
  ])

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isReady) return
    e.preventDefault()
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const pointerX = e.clientX - rect.left
    const pointerY = e.clientY - rect.top
    const zoomFactor = e.deltaY < 0 ? 1.18 : 1 / 1.18

    setViewport((prev) =>
      zoomAtScreenPoint(
        prev,
        prev.scale * zoomFactor,
        pointerX,
        pointerY,
        viewportSize.width,
        viewportSize.height,
      ),
    )
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: viewport.panX,
      startPanY: viewport.panY,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top

    if (dragStateRef.current.active) {
      const dx = e.clientX - dragStateRef.current.startX
      const dy = e.clientY - dragStateRef.current.startY
      if (!dragStateRef.current.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
        dragStateRef.current.moved = true
        setIsPanning(true)
      }
      if (dragStateRef.current.moved) {
        setViewport((prev) => ({
          ...prev,
          panX: dragStateRef.current.startPanX + dx,
          panY: dragStateRef.current.startPanY + dy,
        }))
        return
      }
    }

    if (!isReady || spacePressed) return
    const hit = screenToImagePixel(
      localX,
      localY,
      viewportSize.width,
      viewportSize.height,
      viewport,
      imageSize.width,
      imageSize.height,
    )

    if (hit) {
      setInputMode("pointer")
      setPointerLocalPos({ x: localX, y: localY })
      setCursorPixel(hit)
    } else if (inputMode === "pointer") {
      setInputMode(null)
      setPointerLocalPos(null)
    }
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return
    const wasDragged = dragStateRef.current.moved
    dragStateRef.current.active = false
    dragStateRef.current.moved = false
    setIsPanning(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }

    if (wasDragged || spacePressed || e.button === 1) return

    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const localX = e.clientX - rect.left
    const localY = e.clientY - rect.top

    const hit = screenToImagePixel(
      localX,
      localY,
      viewportSize.width,
      viewportSize.height,
      viewport,
      imageSize.width,
      imageSize.height,
    )

    if (!hit) {
      // Click on dark backdrop outside the image closes lightbox
      setOpen(false)
      return
    }

    setCursorPixel(hit)
    const pixels = transformedPixelsRef.current ?? rawPixelsRef.current
    if (!pixels || imageSize.width <= 0) return
    const idx = (hit.y * imageSize.width + hit.x) * 4
    const r = pixels[idx] ?? 0
    const g = pixels[idx + 1] ?? 0
    const b = pixels[idx + 2] ?? 0
    const hex = rgbToHex(r, g, b)
    const value =
      colorFormat === "rgb"
        ? `rgb(${r}, ${g}, ${b})`
        : colorFormat === "hsl"
          ? rgbToHslString(r, g, b)
          : hex
    void handleCopyText(value, colorFormat)
  }

  const reticleScreen = useMemo(() => {
    if (!isReady || !cursorPixel || imageSize.width <= 0) return null
    return imagePixelToScreen(
      cursorPixel.x,
      cursorPixel.y,
      viewportSize.width,
      viewportSize.height,
      viewport,
      imageSize.width,
      imageSize.height,
    )
  }, [isReady, cursorPixel, viewportSize.width, viewportSize.height, viewport, imageSize.width, imageSize.height])

  const loupeStyle = useMemo((): React.CSSProperties => {
    if (!loupeEnabled || !isReady || !sample || !inputMode || isPanning || spacePressed) {
      return { display: "none" }
    }
    const anchor = inputMode === "pointer" && pointerLocalPos ? pointerLocalPos : reticleScreen
    if (!anchor) return { display: "none" }

    const cardW = 164
    const cardH = 216
    const offset = 18
    let left = anchor.x + offset
    let top = anchor.y + offset
    if (left + cardW > viewportSize.width - 12) left = anchor.x - cardW - offset
    if (top + cardH > viewportSize.height - 64) top = anchor.y - cardH - offset
    left = Math.max(12, Math.min(viewportSize.width - cardW - 12, left))
    top = Math.max(60, Math.min(viewportSize.height - cardH - 12, top))
    return { left, top }
  }, [
    loupeEnabled,
    isReady,
    sample,
    inputMode,
    isPanning,
    spacePressed,
    pointerLocalPos,
    reticleScreen,
    viewportSize.width,
    viewportSize.height,
  ])

  if (!isOpen || typeof document === "undefined") return null

  const zoomPercent = Math.round(viewport.scale * 100)

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      className="fixed inset-0 z-[100] select-none bg-slate-950/90 backdrop-blur-md"
    >
      {/* Interactive Full-Viewport Stage */}
      <div
        ref={viewportRef}
        className={`relative h-full w-full overflow-hidden ${
          isPanning
            ? "cursor-grabbing"
            : spacePressed
              ? "cursor-grab"
              : "cursor-crosshair"
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (inputMode === "pointer") setInputMode(null)
        }}
      >
        {/* Centered Transformed Canvas */}
        <canvas
          ref={displayCanvasRef}
          aria-label={alt}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: imageSize.width,
            height: imageSize.height,
            transform: `translate(-50%, -50%) translate(${viewport.panX}px, ${viewport.panY}px) scale(${viewport.scale})`,
            transformOrigin: "center center",
            imageRendering: viewport.scale >= 2 ? "pixelated" : "auto",
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.65)",
          }}
        />

        {/* Loading indicator */}
        {!isReady ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="rounded-md border border-white/10 bg-slate-900/80 px-3.5 py-2 text-xs text-slate-200 backdrop-blur-md">
              {t("lightbox.loading")}
            </div>
          </div>
        ) : null}

        {/* 1px Reticle Overlay */}
        {isReady && reticleScreen && (inputMode !== null || viewport.scale >= 2) ? (
          <div
            className="pointer-events-none absolute z-10"
            style={{
              left: reticleScreen.x,
              top: reticleScreen.y,
              transform: "translate(-50%, -50%)",
            }}
          >
            {viewport.scale >= 4 ? (
              <div
                style={{
                  width: Math.max(4, viewport.scale),
                  height: Math.max(4, viewport.scale),
                }}
                className="border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.9)]"
              />
            ) : (
              <div className="relative h-4 w-4">
                <span className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white shadow-[0_0_2px_rgba(0,0,0,0.95)]" />
                <span className="absolute left-0 top-1/2 h-px w-full -translate-y-1/2 bg-white shadow-[0_0_2px_rgba(0,0,0,0.95)]" />
              </div>
            )}
          </div>
        ) : null}

        {/* Floating Glass Loupe */}
        {sample ? (
          <div
            className="pointer-events-none absolute z-20 w-[164px] overflow-hidden rounded-lg border border-white/15 bg-slate-900/90 shadow-2xl backdrop-blur-md"
            style={loupeStyle}
          >
            <div className="relative bg-black/40">
              <canvas
                ref={loupeCanvasRef}
                style={{
                  imageRendering: "pixelated",
                  width: "100%",
                  height: 132,
                  display: "block",
                }}
              />
              <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white/90">
                {loupeZoom}&times;
              </span>
            </div>
            <div className="space-y-1.5 px-2.5 py-2 text-white">
              <div className="flex items-center gap-2">
                <div
                  className="h-5 w-5 shrink-0 rounded border border-white/25"
                  style={{ backgroundColor: sample.hex }}
                />
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold">{sample.hex}</div>
                  <div className="font-mono text-[10px] text-slate-300">
                    {sample.r}, {sample.g}, {sample.b}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/10 pt-1 font-mono text-[10px] text-slate-300">
                <span>
                  X {sample.x}, Y {sample.y}
                </span>
                <span>A {sample.a}</span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Top Floating HUD */}
      <div
        className="pointer-events-auto absolute left-3 right-3 top-3 z-30 flex flex-wrap items-center justify-between gap-2"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* File name & dimensions */}
        <div className="flex items-center gap-2.5 rounded-md border border-white/10 bg-slate-900/75 px-3 py-1.5 text-xs text-slate-100 backdrop-blur-md">
          <span className="max-w-[220px] truncate font-medium">{alt}</span>
          {imageSize.width > 0 ? (
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {imageSize.width} &times; {imageSize.height}
            </span>
          ) : null}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-white/10 bg-slate-900/85 p-1 text-xs text-slate-200 backdrop-blur-md">
          <div className="relative">
            <select
              aria-label={t("previewChannel")}
              value={previewChannelMode}
              onChange={(e) => setPreviewChannelMode(e.target.value as PreviewChannelMode)}
              className="h-7 cursor-pointer appearance-none rounded border border-white/10 bg-slate-800 pl-2.5 pr-7 text-[11px] font-medium text-slate-100 outline-none transition-colors hover:bg-slate-700 [color-scheme:dark]"
            >
              <option value="all" className="bg-slate-900 text-slate-100">{t("channelAll")}</option>
              <option value="red" className="bg-slate-900 text-slate-100">{t("channelRed")}</option>
              <option value="green" className="bg-slate-900 text-slate-100">{t("channelGreen")}</option>
              <option value="blue" className="bg-slate-900 text-slate-100">{t("channelBlue")}</option>
              <option value="alpha" className="bg-slate-900 text-slate-100">{t("channelAlpha")}</option>
            </select>
            <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>

          <div className="relative">
            <select
              aria-label={t("colorBlindSim")}
              value={colorBlindMode}
              onChange={(e) => setColorBlindMode(e.target.value as ColorBlindMode)}
              className="h-7 cursor-pointer appearance-none rounded border border-white/10 bg-slate-800 pl-2.5 pr-7 text-[11px] font-medium text-slate-100 outline-none transition-colors hover:bg-slate-700 [color-scheme:dark]"
            >
              <option value="none" className="bg-slate-900 text-slate-100">{t("normalVision")}</option>
              <option value="protanopia" className="bg-slate-900 text-slate-100">{t("protanopia")}</option>
              <option value="deuteranopia" className="bg-slate-900 text-slate-100">{t("deuteranopia")}</option>
              <option value="tritanopia" className="bg-slate-900 text-slate-100">{t("tritanopia")}</option>
            </select>
            <ChevronDown size={12} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" />
          </div>

          <div className="mx-0.5 h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => applyZoomFactor(0.8)}
            title={t("lightbox.zoomOut")}
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/10"
          >
            <ZoomOut size={14} />
          </button>
          <span className="min-w-[46px] text-center font-mono text-[11px] tabular-nums text-slate-200">
            {zoomPercent}%
          </span>
          <button
            type="button"
            onClick={() => applyZoomFactor(1.25)}
            title={t("lightbox.zoomIn")}
            className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-white/10"
          >
            <ZoomIn size={14} />
          </button>
          <button
            type="button"
            onClick={resetToFit}
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] hover:bg-white/10"
            title={t("lightbox.fit")}
          >
            <Minimize2 size={12} />
            <span>{t("lightbox.fit")}</span>
          </button>
          <button
            type="button"
            onClick={setActualSize}
            className="inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] hover:bg-white/10"
            title={t("lightbox.actualSize")}
          >
            <Maximize2 size={12} />
            <span>100%</span>
          </button>

          <div className="mx-0.5 h-4 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => setLoupeEnabled(!loupeEnabled)}
            title={t("lightbox.toggleLoupe")}
            className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[11px] transition-colors ${
              loupeEnabled
                ? "bg-sky-500/25 text-sky-300"
                : "text-slate-300 hover:bg-white/10"
            }`}
          >
            <Search size={12} />
          </button>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t("lightbox.close")}
            title={t("lightbox.close")}
            className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-300 hover:bg-white/15 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Bottom Floating HUD */}
      <div
        className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-md border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-100 backdrop-blur-md"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {sample ? (
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="h-4 w-4 shrink-0 rounded-sm border border-white/30"
              style={{ backgroundColor: sample.hex }}
            />
            {(
              [
                { key: "hex", label: sample.hex },
                { key: "rgb", label: sample.rgb },
                { key: "hsl", label: sample.hsl },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => void handleCopyText(item.label, item.key)}
                title={t("lightbox.copyColor", { value: item.label })}
                className="inline-flex items-center gap-1 rounded border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-slate-100 transition-colors hover:bg-white/15"
              >
                <span>{item.label}</span>
                {copiedKey === item.key ? (
                  <Check size={11} className="text-emerald-400" />
                ) : (
                  <Copy size={10} className="text-slate-400" />
                )}
              </button>
            ))}
            <span
              data-testid="lightbox-pixel-coords"
              className="font-mono text-[11px] tabular-nums text-slate-300"
            >
              ({sample.x}, {sample.y})
            </span>
          </div>
        ) : null}

        <span className="hidden text-[11px] text-slate-400 lg:inline">
          {t("lightbox.hints")}
        </span>
      </div>
    </div>,
    document.body,
  )
}
