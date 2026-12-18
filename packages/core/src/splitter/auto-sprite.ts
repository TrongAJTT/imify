import { clampInt } from "./basic-cuts"
import type {
  SplitterImageDataLike,
  SplitterSplitRect,
  SplitterSplitSettings,
} from "./types"

const NEIGHBORS_4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

const NEIGHBORS_8: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
]

/**
 * Connected-component bounding box extractor backed by a flat, dynamically
 * growing Int32Array DFS stack to avoid millions of short-lived {x, y} objects.
 */
export function buildAutoSpritePlan(args: {
  width: number
  height: number
  imageData: SplitterImageDataLike
  settings: SplitterSplitSettings
}): {
  xCuts: number[]
  yCuts: number[]
  rects: SplitterSplitRect[]
  warnings: string[]
} {
  const { width, height, imageData, settings } = args
  const totalPixels = width * height
  const data = imageData.data
  const warnings: string[] = []
  const alphaThreshold = clampInt(settings.spriteAlphaThreshold, 0, 255)
  const minArea = clampInt(settings.spriteMinArea, 1, Math.max(1, totalPixels))
  const padding = clampInt(settings.spritePadding, 0, Math.max(width, height))
  const neighbors = settings.spriteConnectivity === 8 ? NEIGHBORS_8 : NEIGHBORS_4
  const visited = new Uint8Array(totalPixels)
  const rects: SplitterSplitRect[] = []

  let stack = new Int32Array(Math.min(Math.max(1, totalPixels), 4096))

  const pushIndex = (top: number, index: number): number => {
    if (top >= stack.length) {
      const nextCapacity = Math.min(totalPixels, stack.length * 2)
      const expanded = new Int32Array(nextCapacity)
      expanded.set(stack)
      stack = expanded
    }
    stack[top] = index
    return top + 1
  }

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * width
    for (let x = 0; x < width; x += 1) {
      const seedIndex = rowOffset + x
      if (visited[seedIndex] || data[seedIndex * 4 + 3] <= alphaThreshold) {
        continue
      }

      let minX = x
      let maxX = x
      let minY = y
      let maxY = y
      let area = 0
      let stackTop = 0
      visited[seedIndex] = 1
      stackTop = pushIndex(stackTop, seedIndex)

      while (stackTop > 0) {
        stackTop -= 1
        const currentIndex = stack[stackTop]
        const cy = Math.floor(currentIndex / width)
        const cx = currentIndex - cy * width

        area += 1
        if (cx < minX) minX = cx
        if (cx > maxX) maxX = cx
        if (cy < minY) minY = cy
        if (cy > maxY) maxY = cy

        for (let n = 0; n < neighbors.length; n += 1) {
          const nextX = cx + neighbors[n][0]
          const nextY = cy + neighbors[n][1]
          if (nextX < 0 || nextY < 0 || nextX >= width || nextY >= height) {
            continue
          }
          const nextIndex = nextY * width + nextX
          if (visited[nextIndex] || data[nextIndex * 4 + 3] <= alphaThreshold) {
            continue
          }
          visited[nextIndex] = 1
          stackTop = pushIndex(stackTop, nextIndex)
        }
      }

      if (area < minArea) continue

      const left = clampInt(minX - padding, 0, width - 1)
      const right = clampInt(maxX + padding, 0, width - 1)
      const top = clampInt(minY - padding, 0, height - 1)
      const bottom = clampInt(maxY + padding, 0, height - 1)

      rects.push({
        index: rects.length,
        x: left,
        y: top,
        width: right - left + 1,
        height: bottom - top + 1,
      })
    }
  }

  if (settings.spriteSortMode === "size_desc") {
    rects.sort((a, b) => b.width * b.height - a.width * a.height)
  } else if (settings.spriteSortMode === "left_right") {
    rects.sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  } else {
    rects.sort((a, b) => (a.y === b.y ? a.x - b.x : a.y - b.y))
  }

  for (let index = 0; index < rects.length; index += 1) {
    rects[index].index = index
  }

  if (rects.length === 0) {
    warnings.push(
      "No sprite islands detected. Lower alpha threshold or min area.",
    )
    return {
      xCuts: [0, width],
      yCuts: [0, height],
      rects: [{ index: 0, x: 0, y: 0, width, height }],
      warnings,
    }
  }

  return { xCuts: [0, width], yCuts: [0, height], rects, warnings }
}
