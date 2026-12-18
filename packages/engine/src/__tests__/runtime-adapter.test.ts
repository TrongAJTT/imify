import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  getEngineRuntimeAdapter,
  registerEngineRuntimeAdapter,
  resolveEngineWasmUrl,
  type EngineRuntimeAdapter,
} from "../converter/runtime-adapter"

describe("resolveEngineWasmUrl", () => {
  const originalLocationDescriptor = Object.getOwnPropertyDescriptor(globalThis, "location")
  let originalAdapter: EngineRuntimeAdapter | null = null

  beforeEach(() => {
    originalAdapter = getEngineRuntimeAdapter()
  })

  afterEach(() => {
    registerEngineRuntimeAdapter(originalAdapter ?? {})
    if (originalLocationDescriptor) {
      Object.defineProperty(globalThis, "location", originalLocationDescriptor)
    } else {
      delete (globalThis as { location?: Location }).location
    }
  })

  function setMockLocation(mock: Partial<Location>) {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      writable: true,
      value: mock,
    })
  }

  it("upgrades root-relative adapter paths to absolute http URLs when location.origin is valid", () => {
    setMockLocation({
      origin: "http://127.0.0.1:9245",
      href: "http://127.0.0.1:9245/batch",
    })
    registerEngineRuntimeAdapter({
      resolveWasmUrl: (fileName) => `/assets/wasm/${fileName}`,
    })

    expect(resolveEngineWasmUrl("squoosh_resize.js")).toBe(
      "http://127.0.0.1:9245/assets/wasm/squoosh_resize.js"
    )
  })

  it("resolves against wails:// href when location.origin is 'null'", () => {
    setMockLocation({
      origin: "null",
      href: "wails://wails.localhost/batch",
    })
    registerEngineRuntimeAdapter({
      resolveWasmUrl: (fileName) => `/assets/wasm/${fileName}`,
    })

    const resolved = resolveEngineWasmUrl("squoosh_resize.js")
    expect(resolved).toBe("wails://wails.localhost/assets/wasm/squoosh_resize.js")
    expect(resolved).not.toContain("null/assets")
  })

  it("strips blob: prefix when resolving from a worker under wails:// custom scheme", () => {
    setMockLocation({
      origin: "null",
      href: "blob:wails://wails.localhost/abc-123",
    })
    registerEngineRuntimeAdapter({})

    const resolved = resolveEngineWasmUrl("squoosh_resize.js")
    expect(resolved).toBe("wails://wails.localhost/assets/wasm/squoosh_resize.js")
    expect(resolved).not.toContain("null/assets")
  })

  it("uses location.origin cleanly for blob:http:// worker locations", () => {
    setMockLocation({
      origin: "http://127.0.0.1:9245",
      href: "blob:http://127.0.0.1:9245/abc-123",
    })
    registerEngineRuntimeAdapter({})

    expect(resolveEngineWasmUrl("squoosh_resize_bg.wasm")).toBe(
      "http://127.0.0.1:9245/assets/wasm/squoosh_resize_bg.wasm"
    )
  })

  it("preserves already-absolute adapter URLs (chrome-extension://, https://)", () => {
    setMockLocation({
      origin: "http://127.0.0.1:9245",
      href: "http://127.0.0.1:9245/",
    })

    registerEngineRuntimeAdapter({
      resolveWasmUrl: (fileName) => `chrome-extension://abcdef123456/assets/wasm/${fileName}`,
    })
    expect(resolveEngineWasmUrl("squoosh_resize.js")).toBe(
      "chrome-extension://abcdef123456/assets/wasm/squoosh_resize.js"
    )

    registerEngineRuntimeAdapter({
      resolveWasmUrl: (fileName) => `https://cdn.example.com/assets/wasm/${fileName}`,
    })
    expect(resolveEngineWasmUrl("squoosh_resize.js")).toBe(
      "https://cdn.example.com/assets/wasm/squoosh_resize.js"
    )
  })
})
