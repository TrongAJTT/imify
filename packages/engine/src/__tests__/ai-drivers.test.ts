import { afterEach, describe, expect, it, vi } from "vitest"
import {
  clearAiDrivers,
  createCloudByokBackgroundRemovalDriver,
  getBackgroundRemovalDriver,
  getUpscalerDriver,
  registerAiDrivers,
  type BackgroundRemovalDriver,
  type UpscalerDriver
} from "../ai"

describe("AI engine driver registry", () => {
  afterEach(() => {
    clearAiDrivers()
  })

  it("registers, disposes on replacement, and clears drivers", () => {
    const disposeBg = vi.fn()
    const bgDriver: BackgroundRemovalDriver = {
      id: "mock-native-bg",
      kind: "native-desktop",
      run: async () => "ok",
      dispose: disposeBg
    }
    const upscaleDriver: UpscalerDriver = {
      id: "mock-native-up",
      kind: "native-desktop",
      run: async () => ({ width: 1, height: 1, data: new Uint8ClampedArray(4), colorSpace: "srgb" }) as ImageData
    }

    registerAiDrivers({ backgroundRemoval: bgDriver, upscaler: upscaleDriver })
    expect(getBackgroundRemovalDriver()?.id).toBe("mock-native-bg")
    expect(getUpscalerDriver()?.id).toBe("mock-native-up")

    clearAiDrivers()
    expect(disposeBg).toHaveBeenCalledTimes(1)
    expect(getBackgroundRemovalDriver()).toBeNull()
    expect(getUpscalerDriver()).toBeNull()
  })

  it("enforces explicit opt-in consent in Cloud BYOK driver", async () => {
    const driver = createCloudByokBackgroundRemovalDriver(() => ({
      enabled: true,
      endpointUrl: "https://example.com/ai",
      apiKey: "secret",
      userConsented: false
    }))

    await expect(
      driver.run({ image: "data:image/png;base64,AAAA", modelId: "m1" })
    ).rejects.toThrow(/explicit user opt-in consent/i)
  })
})
