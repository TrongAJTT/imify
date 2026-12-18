import { describe, expect, it } from "vitest"
import { buildWebpEncodeOptions, shouldUseWebpWasm } from "../converter/webp-encoder"

function makeFakeImageData(width: number, height: number, alpha: number): ImageData {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 100
    data[i + 1] = 150
    data[i + 2] = 200
    data[i + 3] = alpha
  }
  return { data, width, height, colorSpace: "srgb" } as ImageData
}

describe("webp-encoder routing and options", () => {
  it("routes default lossy settings to native fast-path and advanced settings to WASM", () => {
    expect(shouldUseWebpWasm(undefined)).toBe(false)
    expect(
      shouldUseWebpWasm({
        quality: 88,
        webp: {
          lossless: false,
          nearLossless: 100,
          effort: 5,
          sharpYuv: false,
          preserveExactAlpha: false
        }
      })
    ).toBe(false)

    expect(
      shouldUseWebpWasm({
        quality: 88,
        webp: {
          lossless: false,
          nearLossless: 100,
          effort: 6,
          sharpYuv: false,
          preserveExactAlpha: false
        }
      })
    ).toBe(true)

    expect(
      shouldUseWebpWasm({
        quality: 88,
        webp: {
          lossless: false,
          nearLossless: 100,
          effort: 5,
          sharpYuv: true,
          preserveExactAlpha: false
        }
      })
    ).toBe(true)

    expect(
      shouldUseWebpWasm({
        preferCanvas: true,
        webp: {
          lossless: true,
          nearLossless: 80,
          effort: 9,
          sharpYuv: true,
          preserveExactAlpha: true
        }
      })
    ).toBe(false)
  })

  it("maps effort scale (1-9) and strips alpha overhead for fully opaque frames", () => {
    const opaqueFrame = makeFakeImageData(8, 8, 255)
    const transparentFrame = makeFakeImageData(8, 8, 128)

    const defaultOpaque = buildWebpEncodeOptions(opaqueFrame, {
      quality: 88,
      webp: {
        lossless: false,
        nearLossless: 100,
        effort: 5,
        sharpYuv: false,
        preserveExactAlpha: false
      }
    })
    expect(defaultOpaque.quality).toBe(88)
    expect(defaultOpaque.method).toBe(4)
    expect(defaultOpaque.pass).toBe(1)
    expect(defaultOpaque.alpha_compression).toBe(0)

    const highEffortTransparent = buildWebpEncodeOptions(transparentFrame, {
      quality: 90,
      webp: {
        lossless: false,
        nearLossless: 100,
        effort: 8,
        sharpYuv: true,
        preserveExactAlpha: false
      }
    })
    expect(highEffortTransparent.method).toBe(6)
    expect(highEffortTransparent.pass).toBe(4)
    expect(highEffortTransparent.autofilter).toBe(1)
    expect(highEffortTransparent.use_sharp_yuv).toBe(1)
    expect(highEffortTransparent.alpha_compression).toBe(1)
  })
})
