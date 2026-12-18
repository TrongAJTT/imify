import { describe, expect, it } from "vitest"
import {
  getSaveDirectoryLabel,
  registerBrowserDirectoryHandleForTest,
  saveBlobToDirectory
} from "../download-utils"

describe("download-utils directory helpers", () => {
  it("resolves human-readable directory names for FSA handles and native OS paths", () => {
    const fsaKey = registerBrowserDirectoryHandleForTest(
      {
        name: "My Exports",
        getFileHandle: async () => {
          throw new Error("not found")
        }
      },
      "My Exports"
    )

    expect(getSaveDirectoryLabel(fsaKey)).toBe("My Exports")
    expect(getSaveDirectoryLabel("/home/user/Pictures/Exports/")).toBe("Exports")
    expect(getSaveDirectoryLabel("C:\\Users\\Demo\\Desktop\\Output")).toBe("Output")
    expect(getSaveDirectoryLabel(null)).toBeNull()
  })

  it("serializes duplicate filename reservations during concurrent FSA directory writes", async () => {
    const files = new Set<string>()
    const dirKey = registerBrowserDirectoryHandleForTest({
      name: "ConcurrentOut",
      getFileHandle: async (name, options) => {
        // Yield microtask to mimic async FSA disk checks that would race without a lock
        await Promise.resolve()
        if (!options?.create) {
          if (!files.has(name)) {
            throw new Error("NotFoundError")
          }
        } else {
          if (files.has(name)) {
            throw new Error("Already exists race!")
          }
          files.add(name)
        }
        return {
          createWritable: async () => ({
            write: async () => {},
            close: async () => {}
          })
        }
      }
    })

    const blob = new Blob(["ok"], { type: "text/plain" })
    const results = await Promise.all([
      saveBlobToDirectory(dirKey, "photo.webp", blob),
      saveBlobToDirectory(dirKey, "photo.webp", blob),
      saveBlobToDirectory(dirKey, "photo.webp", blob),
      saveBlobToDirectory(dirKey, "photo.webp", blob)
    ])

    expect(results.map((r) => r.fileName)).toEqual([
      "photo.webp",
      "photo_2.webp",
      "photo_3.webp",
      "photo_4.webp"
    ])
  })
})
