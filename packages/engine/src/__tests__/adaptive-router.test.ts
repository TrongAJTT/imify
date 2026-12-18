import { afterEach, describe, expect, it, vi } from "vitest"
import {
  decideRasterBackend,
  registerNativeEngineBridge,
  setEngineExecutionPreference,
  tryEncodeWithAdaptiveNativeBridge,
  type NativeEngineCapabilities
} from "../adaptive-router"

const FULL_NATIVE_CAPS: NativeEngineCapabilities = {
  available: true,
  cpuCores: 8,
  nativeCodecs: ["webp", "jpg", "png", "avif", "jxl"],
  nativeAiAvailable: true,
  nativeAiProviders: ["cpu"]
}

describe("adaptive-router", () => {
  afterEach(() => {
    registerNativeEngineBridge(null)
    setEngineExecutionPreference("auto")
  })

  it("keeps live previews < 4MP in WebView WASM while routing heavy exports to native", () => {
    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 1200,
        height: 800,
        isLivePreview: true,
        effort: 8
      })
    ).toBe("wasm")

    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 3000,
        height: 4000,
        effort: 5
      })
    ).toBe("native")

    expect(
      decideRasterBackend("auto", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 800,
        height: 600,
        fileCount: 5
      })
    ).toBe("native")

    expect(
      decideRasterBackend("wasm", FULL_NATIVE_CAPS, {
        format: "webp",
        width: 3000,
        height: 4000,
        effort: 9
      })
    ).toBe("wasm")
  })

  it("falls back cleanly to null (WASM path) when native encode fails", async () => {
    const encodeRaw = vi.fn(async () => {
      throw new Error("HTTP 501")
    })
    registerNativeEngineBridge({
      getCapabilities: async () => FULL_NATIVE_CAPS,
      encodeRaw
    })

    const out = await tryEncodeWithAdaptiveNativeBridge({
      rgba: new Uint8ClampedArray(16),
      width: 3000,
      height: 4000,
      format: "webp",
      quality: 88
    })

    expect(encodeRaw).toHaveBeenCalledTimes(1)
    expect(out).toBeNull()
  })
})
