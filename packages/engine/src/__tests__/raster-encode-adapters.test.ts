import { describe, expect, it, vi } from "vitest"
import {
  createDefaultRasterAdapterRegistry,
  encodeRasterWithAdapters,
  type RasterEncodeDependencies
} from "../converter/raster-encode-adapters"

function makeStubDeps(): RasterEncodeDependencies {
  const dummyBlob = new Blob(["stub"], { type: "application/octet-stream" })
  return {
    encodeBmp: vi.fn(() => dummyBlob),
    encodeTiff: vi.fn(() => dummyBlob),
    encodeAvif: vi.fn(async () => new Blob(["avif"], { type: "image/avif" })),
    encodeJxl: vi.fn(async () => new Blob(["jxl"], { type: "image/jxl" })),
    encodePng: vi.fn(() => new Blob(["png"], { type: "image/png" })),
    encodeMozJpeg: vi.fn(async () => new Blob(["jpg"], { type: "image/jpeg" })),
    encodeWebp: vi.fn(async () => new Blob(["webp-wasm"], { type: "image/webp" })),
    optimisePng: vi.fn(async (b) => b),
    convertImageDataToRasterBlob: vi.fn(async (_img, fmt) => new Blob([`canvas-${fmt}`])),
    mimeByFormat: {
      jpg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      avif: "image/avif",
      jxl: "image/jxl"
    }
  }
}

describe("raster-encode-adapters registry", () => {
  const fakeImageData = {
    data: new Uint8ClampedArray(16),
    width: 2,
    height: 2,
    colorSpace: "srgb"
  } as ImageData

  it("routes default WebP through canvas fast-path and advanced WebP through WASM", async () => {
    const registry = createDefaultRasterAdapterRegistry()
    const deps = makeStubDeps()

    await encodeRasterWithAdapters(
      {
        imageData: fakeImageData,
        targetFormat: "webp",
        quality: 88
      },
      deps,
      registry
    )
    expect(deps.convertImageDataToRasterBlob).toHaveBeenCalledWith(fakeImageData, "webp", 88)
    expect(deps.encodeWebp).not.toHaveBeenCalled()

    await encodeRasterWithAdapters(
      {
        imageData: fakeImageData,
        targetFormat: "webp",
        quality: 88,
        formatOptions: {
          webp: {
            lossless: false,
            nearLossless: 100,
            effort: 7,
            sharpYuv: false,
            preserveExactAlpha: false
          }
        }
      },
      deps,
      registry
    )
    expect(deps.encodeWebp).toHaveBeenCalledTimes(1)
  })

  it("routes AVIF, JXL, and MozJPEG when enabled", async () => {
    const registry = createDefaultRasterAdapterRegistry()
    const deps = makeStubDeps()

    await encodeRasterWithAdapters({ imageData: fakeImageData, targetFormat: "avif" }, deps, registry)
    await encodeRasterWithAdapters({ imageData: fakeImageData, targetFormat: "jxl" }, deps, registry)
    await encodeRasterWithAdapters(
      {
        imageData: fakeImageData,
        targetFormat: "jpg",
        formatOptions: { mozjpeg: { enabled: true, progressive: true, chromaSubsampling: 2 } }
      },
      deps,
      registry
    )

    expect(deps.encodeAvif).toHaveBeenCalledTimes(1)
    expect(deps.encodeJxl).toHaveBeenCalledTimes(1)
    expect(deps.encodeMozJpeg).toHaveBeenCalledTimes(1)
  })
})
