import { describe, expect, it } from "vitest"
import {
  DESKTOP_CAPABILITIES,
  EXTENSION_CAPABILITIES,
  WEB_CAPABILITIES,
  getPlatformCapabilities,
  isToolEnabledOnPlatform,
  registerPlatformCapabilities
} from "../platform-capabilities"

describe("platform-capabilities", () => {
  it("disables heavy local AI tools in EXTENSION_CAPABILITIES", () => {
    registerPlatformCapabilities(EXTENSION_CAPABILITIES)
    expect(getPlatformCapabilities().supportsLocalAi).toBe(false)
    expect(getPlatformCapabilities().supportsNativeEngine).toBe(false)
    expect(isToolEnabledOnPlatform("background-remover")).toBe(false)
    expect(isToolEnabledOnPlatform("upscaler")).toBe(false)
    expect(isToolEnabledOnPlatform("single-processor")).toBe(true)
  })

  it("enables local AI and Cloud BYOK in WEB_CAPABILITIES and native engine in DESKTOP_CAPABILITIES", () => {
    registerPlatformCapabilities(WEB_CAPABILITIES)
    expect(getPlatformCapabilities().supportsLocalAi).toBe(true)
    expect(getPlatformCapabilities().supportsCloudAiByok).toBe(true)
    expect(isToolEnabledOnPlatform("background-remover")).toBe(true)

    registerPlatformCapabilities(DESKTOP_CAPABILITIES)
    expect(getPlatformCapabilities().supportsNativeEngine).toBe(true)
    expect(isToolEnabledOnPlatform("upscaler")).toBe(true)
  })
})
