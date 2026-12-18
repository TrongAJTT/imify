export type PlatformShell = "web" | "extension" | "desktop"

export interface PlatformCapabilities {
  shell: PlatformShell
  supportsLocalAi: boolean
  supportsCloudAiByok: boolean
  supportsNativeEngine: boolean
  disabledTools: readonly string[]
}

export const EXTENSION_CAPABILITIES: PlatformCapabilities = {
  shell: "extension",
  supportsLocalAi: false,
  supportsCloudAiByok: false,
  supportsNativeEngine: false,
  disabledTools: ["background-remover", "upscaler"]
}

export const WEB_CAPABILITIES: PlatformCapabilities = {
  shell: "web",
  supportsLocalAi: true,
  supportsCloudAiByok: true,
  supportsNativeEngine: false,
  disabledTools: []
}

export const DESKTOP_CAPABILITIES: PlatformCapabilities = {
  shell: "desktop",
  supportsLocalAi: true,
  supportsCloudAiByok: false,
  supportsNativeEngine: true,
  disabledTools: []
}

let activePlatformCapabilities: PlatformCapabilities = WEB_CAPABILITIES

export function registerPlatformCapabilities(capabilities: PlatformCapabilities): void {
  activePlatformCapabilities = capabilities
}

export function getPlatformCapabilities(): PlatformCapabilities {
  return activePlatformCapabilities
}

export function isToolEnabledOnPlatform(
  toolId: string,
  capabilities: PlatformCapabilities = activePlatformCapabilities
): boolean {
  return !capabilities.disabledTools.includes(toolId)
}
