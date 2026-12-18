import { unzipSync } from "fflate"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  DEFAULT_SPLITTER_SPLIT_SETTINGS,
  type SplitterSplitSettings,
} from "@imify/core/splitter"
import {
  invalidateNativeCapabilitiesCache,
  registerNativeEngineBridge,
} from "../adaptive-router"
import { exportSplitBatch, splitAndEncodeImage } from "../splitter/split-export"

const decodeFileToImageDataMock = vi.fn()
vi.mock("../image-pipeline/decode-image-data", () => ({
  decodeFileToImageData: (...args: unknown[]) =>
    decodeFileToImageDataMock(...args),
}))

const encodeWebpMock = vi.fn()
vi.mock("../converter/webp-encoder", () => ({
  encodeWebp: (...args: unknown[]) => encodeWebpMock(...args),
}))

function makeSettings(
  patch: Partial<SplitterSplitSettings> = {},
): SplitterSplitSettings {
  return {
    ...DEFAULT_SPLITTER_SPLIT_SETTINGS,
    colorRules: DEFAULT_SPLITTER_SPLIT_SETTINGS.colorRules.map((r) => ({ ...r })),
    customGuides: DEFAULT_SPLITTER_SPLIT_SETTINGS.customGuides.map((g) => ({
      ...g,
    })),
    ...patch,
  }
}

describe("splitter 1-pass export pipeline", () => {
  const createdCanvases: Array<{
    width: number
    height: number
    convertedTypes: string[]
  }> = []
  let bitmapClosedCount = 0
  let createImageBitmapMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    createdCanvases.length = 0
    bitmapClosedCount = 0
    decodeFileToImageDataMock.mockReset()
    encodeWebpMock.mockReset()
    invalidateNativeCapabilitiesCache()
    registerNativeEngineBridge(null)

    createImageBitmapMock = vi.fn(async () => ({
      width: 1000,
      height: 2600,
      close: () => {
        bitmapClosedCount += 1
      },
    }))
    vi.stubGlobal("createImageBitmap", createImageBitmapMock)

    class MockOffscreenCanvas {
      width: number
      height: number
      convertedTypes: string[] = []
      constructor(width: number, height: number) {
        this.width = width
        this.height = height
        createdCanvases.push(this)
      }
      getContext() {
        return {
          drawImage: vi.fn(),
          fillRect: vi.fn(),
          fillStyle: "",
          getImageData: (_x: number, _y: number, w: number, h: number) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
        }
      }
      async convertToBlob(options?: { type?: string }) {
        const type = options?.type ?? "image/png"
        this.convertedTypes.push(type)
        return new Blob([`slice:${type}:${this.width}x${this.height}`], {
          type,
        })
      }
    }

    vi.stubGlobal("OffscreenCanvas", MockOffscreenCanvas)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    registerNativeEngineBridge(null)
    invalidateNativeCapabilitiesCache()
  })

  it("skips decodeFileToImageData for geometric modes and releases canvases + bitmap", async () => {
    const file = new File(["dummy"], "sample.png", { type: "image/png" })
    const result = await splitAndEncodeImage({
      file,
      splitSettings: makeSettings({
        mode: "basic",
        direction: "vertical",
        basicMethod: "count",
        countX: 2,
      }),
      quickExportFormat: "png",
    })

    expect(decodeFileToImageDataMock).not.toHaveBeenCalled()
    expect(createImageBitmapMock).toHaveBeenCalledTimes(1)
    expect(result.slices).toHaveLength(2)
    expect(result.slices[0].blob.type).toBe("image/png")
    expect(bitmapClosedCount).toBe(1)
    // Every slice canvas must be released (width=0, height=0)
    expect(createdCanvases.every((c) => c.width === 0 && c.height === 0)).toBe(
      true,
    )
    expect(createdCanvases.every((c) => c.convertedTypes[0] === "image/png")).toBe(
      true,
    )
  })

  it("pads portrait social carousel trailing slice using effectiveDirection instead of stale settings.direction", async () => {
    const file = new File(["dummy"], "portrait.jpg", { type: "image/jpeg" })
    const result = await splitAndEncodeImage({
      file,
      splitSettings: makeSettings({
        mode: "advanced",
        direction: "vertical", // stale opposite direction
        advancedMethod: "social_carousel",
        socialTargetRatio: "1:1",
        socialOverflowMode: "pad",
      }),
      quickExportFormat: "jpg",
    })

    expect(result.effectiveDirection).toBe("horizontal")
    expect(result.slices).toHaveLength(3)
    // 1000x2600 -> 1000x1000, 1000x1000, trailing 1000x600 padded to 1000x1000
    expect(result.slices.map((s) => [s.width, s.height])).toEqual([
      [1000, 1000],
      [1000, 1000],
      [1000, 1000],
    ])
    expect(result.slices[0].blob.type).toBe("image/jpeg")
  })

  it("streams ZIP archive at level 0 (STORE) and unpacks intact via unzipSync", async () => {
    const file = new File(["dummy"], "sheet.png", { type: "image/png" })
    const batch = await exportSplitBatch({
      items: [{ id: "1", file }],
      splitSettings: makeSettings({
        mode: "basic",
        direction: "vertical",
        basicMethod: "count",
        countX: 2,
      }),
      quickExportFormat: "png",
      fileNamePattern: "slice-[Index]",
      downloadMode: "zip",
    })

    expect(batch.totalFiles).toBe(2)
    expect(batch.zipBlob).toBeInstanceOf(Blob)
    const archiveBytes = new Uint8Array(await batch.zipBlob!.arrayBuffer())
    const extracted = unzipSync(archiveBytes)
    expect(Object.keys(extracted)).toHaveLength(2)
    expect(new TextDecoder().decode(extracted["slice-1.png"])).toBe(
      "slice:image/png:500x2600",
    )
  })

  it("aborts immediately when AbortSignal is triggered", async () => {
    const controller = new AbortController()
    controller.abort()
    const file = new File(["dummy"], "abort.png", { type: "image/png" })

    await expect(
      exportSplitBatch({
        items: [{ id: "1", file }],
        splitSettings: makeSettings(),
        quickExportFormat: "png",
        fileNamePattern: "slice-[Index]",
        downloadMode: "zip",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" })
  })

  it("merges slices into a single PDF using 1-pass raw RGBA for non-JPEG format", async () => {
    const file = new File(["dummy"], "comic.png", { type: "image/png" })
    const batch = await exportSplitBatch({
      items: [{ id: "1", file }],
      splitSettings: makeSettings({
        mode: "basic",
        direction: "vertical",
        basicMethod: "count",
        countX: 2,
      }),
      quickExportFormat: "png",
      fileNamePattern: "slice-[Index]",
      downloadMode: "pdf",
    })

    expect(batch.totalFiles).toBe(2)
    expect(batch.pdfBlob).toBeInstanceOf(Blob)
    expect(batch.pdfBlob!.type).toBe("application/pdf")
    // Raw RGBA fast-path skips PNG encoding completely
    expect(createdCanvases.every((c) => c.convertedTypes.length === 0)).toBe(
      true,
    )
    const pdfText = new TextDecoder().decode(await batch.pdfBlob!.arrayBuffer())
    expect(pdfText.startsWith("%PDF-")).toBe(true)
    expect(pdfText).toContain("/Count 2")
  })

  it("exports one PDF per slice in individual_pdf mode", async () => {
    const file = new File(["dummy"], "pages.png", { type: "image/png" })
    const batch = await exportSplitBatch({
      items: [{ id: "1", file }],
      splitSettings: makeSettings({
        mode: "basic",
        direction: "vertical",
        basicMethod: "count",
        countX: 2,
      }),
      quickExportFormat: "png",
      fileNamePattern: "slice-[Index]",
      downloadMode: "individual_pdf",
    })

    expect(batch.totalFiles).toBe(2)
    expect(batch.files).toHaveLength(2)
    expect(batch.files!.map((f) => f.name)).toEqual([
      "slice-1.pdf",
      "slice-2.pdf",
    ])
    for (const f of batch.files!) {
      expect(f.blob.type).toBe("application/pdf")
      const header = new TextDecoder().decode(
        (await f.blob.arrayBuffer()).slice(0, 5),
      )
      expect(header).toBe("%PDF-")
    }
  })
})
