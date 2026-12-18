export interface LightboxViewportState {
  scale: number
  panX: number
  panY: number
}

export interface PixelPoint {
  x: number
  y: number
}

export const LIGHTBOX_MIN_SCALE = 0.05
export const LIGHTBOX_MAX_SCALE = 32

export function clampScale(scale: number, minScale = LIGHTBOX_MIN_SCALE): number {
  return Math.max(minScale, Math.min(LIGHTBOX_MAX_SCALE, scale))
}

export function computeFitScale(
  viewportW: number,
  viewportH: number,
  imageW: number,
  imageH: number,
  padding = 56,
): number {
  if (viewportW <= 0 || viewportH <= 0 || imageW <= 0 || imageH <= 0) {
    return 1
  }
  const availW = Math.max(64, viewportW - padding * 2)
  const availH = Math.max(64, viewportH - padding * 2)
  return Math.max(LIGHTBOX_MIN_SCALE, Math.min(availW / imageW, availH / imageH, 4))
}

export function zoomAtScreenPoint(
  state: LightboxViewportState,
  nextScaleRaw: number,
  pointerX: number,
  pointerY: number,
  viewportW: number,
  viewportH: number,
  minScale = LIGHTBOX_MIN_SCALE,
): LightboxViewportState {
  const nextScale = clampScale(nextScaleRaw, minScale)
  const imgRelX = (pointerX - viewportW / 2 - state.panX) / state.scale
  const imgRelY = (pointerY - viewportH / 2 - state.panY) / state.scale

  return {
    scale: nextScale,
    panX: pointerX - viewportW / 2 - imgRelX * nextScale,
    panY: pointerY - viewportH / 2 - imgRelY * nextScale,
  }
}

export function screenToImagePixel(
  localX: number,
  localY: number,
  viewportW: number,
  viewportH: number,
  state: LightboxViewportState,
  imageW: number,
  imageH: number,
): PixelPoint | null {
  if (imageW <= 0 || imageH <= 0 || state.scale <= 0) return null
  const imgX = (localX - viewportW / 2 - state.panX) / state.scale + imageW / 2
  const imgY = (localY - viewportH / 2 - state.panY) / state.scale + imageH / 2

  if (imgX < 0 || imgY < 0 || imgX >= imageW || imgY >= imageH) {
    return null
  }

  return {
    x: Math.max(0, Math.min(imageW - 1, Math.floor(imgX))),
    y: Math.max(0, Math.min(imageH - 1, Math.floor(imgY))),
  }
}

export function imagePixelToScreen(
  px: number,
  py: number,
  viewportW: number,
  viewportH: number,
  state: LightboxViewportState,
  imageW: number,
  imageH: number,
): { x: number; y: number } {
  return {
    x: viewportW / 2 + state.panX + (px + 0.5 - imageW / 2) * state.scale,
    y: viewportH / 2 + state.panY + (py + 0.5 - imageH / 2) * state.scale,
  }
}

export function stepPixel(
  current: PixelPoint | null,
  dx: number,
  dy: number,
  imageW: number,
  imageH: number,
): PixelPoint {
  const baseX = current ? current.x : Math.floor(imageW / 2)
  const baseY = current ? current.y : Math.floor(imageH / 2)
  return {
    x: Math.max(0, Math.min(imageW - 1, baseX + dx)),
    y: Math.max(0, Math.min(imageH - 1, baseY + dy)),
  }
}

export function ensurePixelVisible(
  px: number,
  py: number,
  viewportW: number,
  viewportH: number,
  state: LightboxViewportState,
  imageW: number,
  imageH: number,
  margin = 84,
): LightboxViewportState {
  const screen = imagePixelToScreen(px, py, viewportW, viewportH, state, imageW, imageH)
  let nextPanX = state.panX
  let nextPanY = state.panY

  if (screen.x < margin) {
    nextPanX += margin - screen.x
  } else if (screen.x > viewportW - margin) {
    nextPanX -= screen.x - (viewportW - margin)
  }

  if (screen.y < margin) {
    nextPanY += margin - screen.y
  } else if (screen.y > viewportH - margin) {
    nextPanY -= screen.y - (viewportH - margin)
  }

  if (nextPanX === state.panX && nextPanY === state.panY) {
    return state
  }

  return {
    ...state,
    panX: nextPanX,
    panY: nextPanY,
  }
}
