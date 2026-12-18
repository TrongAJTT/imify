import { describe, expect, it } from "vitest"
import {
  buildSmartOutputFileName,
  hasRenameInputTag,
  reserveUniqueFileName
} from "../file-name-pattern"

describe("file-name-pattern", () => {
  it("detects [Input] tag case-insensitively", () => {
    expect(hasRenameInputTag("[OriginalName]_[Input]")).toBe(true)
    expect(hasRenameInputTag("[input]_[Index]")).toBe(true)
    expect(hasRenameInputTag("[OriginalName]_[Index]")).toBe(false)
    expect(hasRenameInputTag("")).toBe(false)
    expect(hasRenameInputTag(null)).toBe(false)
  })

  it("substitutes tokens cleanly and strips unsafe path characters", () => {
    const out = buildSmartOutputFileName({
      pattern: "[OriginalName]_[Width]x[Height]_[PaddedIndex]",
      originalFileName: "my / photo:test.png",
      outputExtension: ".webp",
      index: 4,
      totalFiles: 120,
      dimensions: { width: 1920, height: 1080 },
      now: new Date("2026-01-15T08:09:10")
    })

    expect(out).toBe("my-photo-test_1920x1080_004.webp")
  })

  it("reserves unique filenames on collisions", () => {
    const used = new Set<string>()
    expect(reserveUniqueFileName("sample.webp", used)).toBe("sample.webp")
    expect(reserveUniqueFileName("sample.webp", used)).toBe("sample-2.webp")
    expect(reserveUniqueFileName("sample.webp", used)).toBe("sample-3.webp")
  })
})
