import { unzipSync } from "fflate"
import { describe, expect, it } from "vitest"
import { StreamingZip } from "../converter/streaming-zip"

describe("StreamingZip", () => {
  it("writes lossless store archives when level is 0", async () => {
    const zip = new StreamingZip({ level: 0 })
    const payload = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])

    await zip.addFile("sample.jpg", payload)
    const blob = await zip.finalize()

    const archiveBytes = new Uint8Array(await blob.arrayBuffer())
    const extracted = unzipSync(archiveBytes)

    expect(Object.keys(extracted)).toEqual(["sample.jpg"])
    expect(extracted["sample.jpg"]).toEqual(payload)
  })

  it("writes compressed archives when level is greater than 0", async () => {
    const zip = new StreamingZip({ level: 6 })
    const repeated = new Uint8Array(256).fill(65)
    const expected = new Uint8Array(repeated)

    await zip.addFile("repeated.txt", repeated)
    const blob = await zip.finalize()

    const archiveBytes = new Uint8Array(await blob.arrayBuffer())
    const extracted = unzipSync(archiveBytes)

    expect(extracted["repeated.txt"]).toEqual(expected)
    expect(archiveBytes.byteLength).toBeLessThan(expected.byteLength)
  })
})
