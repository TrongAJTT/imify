import type { BatchWatermarkConfig, BatchWatermarkPosition } from "@imify/stores/stores/batch-types"
export { applyWatermarkToImageBlob, resolveWatermarkLogoBlob } from "@imify/engine/converter/watermark-renderer"

const PREVIEW_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="45%" stop-color="#0369a1"/>
      <stop offset="100%" stop-color="#22c55e"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="800" fill="url(#g)"/>
  <circle cx="980" cy="180" r="160" fill="white" fill-opacity="0.12"/>
  <circle cx="160" cy="640" r="180" fill="white" fill-opacity="0.08"/>
</svg>`

export const WATERMARK_PREVIEW_DATA_URL = `data:image/svg+xml;base64,${btoa(PREVIEW_SVG)}`

export const WATERMARK_POSITION_OPTIONS: Array<{ value: BatchWatermarkPosition; label: string }> = [
  { value: "top-left", label: "Top-Left" },
  { value: "top-center", label: "Top-Center" },
  { value: "top-right", label: "Top-Right" },
  { value: "middle-left", label: "Middle-Left" },
  { value: "center", label: "Center" },
  { value: "middle-right", label: "Middle-Right" },
  { value: "bottom-left", label: "Bottom-Left" },
  { value: "bottom-center", label: "Bottom-Center" },
  { value: "bottom-right", label: "Bottom-Right" }
]

export const DEFAULT_BATCH_WATERMARK: BatchWatermarkConfig = {
  type: "none",
  position: "bottom-right",
  opacity: 70,
  paddingPx: 24,
  text: "imify",
  textColor: "#FFFFFF",
  textScalePercent: 5,
  textRotationDeg: 0,
  logoScalePercent: 16,
  logoRotationDeg: 0
}

export async function toDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Cannot read image file"))
    reader.onload = () => resolve(String(reader.result || ""))
    reader.readAsDataURL(file)
  })
}
