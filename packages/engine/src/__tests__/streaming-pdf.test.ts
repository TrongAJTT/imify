import { unzlibSync } from "fflate"
import { describe, expect, it } from "vitest"
import { StreamingPdfWriter } from "../converter/streaming-pdf"

function extractStreams(pdfBytes: Uint8Array): Array<{ header: string; payload: Uint8Array }> {
  const decoder = new TextDecoder("latin1")
  const text = decoder.decode(pdfBytes)
  const results: Array<{ header: string; payload: Uint8Array }> = []
  const streamToken = "\nstream\n"
  const endToken = "\nendstream\n"

  let searchFrom = 0
  while (true) {
    const streamIdx = text.indexOf(streamToken, searchFrom)
    if (streamIdx === -1) break
    const payloadStart = streamIdx + streamToken.length
    const endIdx = text.indexOf(endToken, payloadStart)
    if (endIdx === -1) break
    const objStart = text.lastIndexOf("<<", streamIdx)
    const header = objStart >= 0 ? text.slice(objStart, streamIdx) : ""
    results.push({
      header,
      payload: pdfBytes.slice(payloadStart, endIdx)
    })
    searchFrom = endIdx + endToken.length
  }

  return results
}

describe("StreamingPdfWriter", () => {
  it("encodes opaque RGBA images as valid PDF FlateDecode DeviceRGB streams without SMask", async () => {
    const writer = new StreamingPdfWriter()
    // 2x1 opaque pixels: red (255,0,0,255) and sky blue (56,189,248,255)
    const rgba = new Uint8Array([255, 0, 0, 255, 56, 189, 248, 255])

    await writer.addPage({
      rgbaBytes: rgba,
      imageWidth: 2,
      imageHeight: 1
    })

    const pdfBlob = await writer.finalize()
    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer())
    const text = new TextDecoder("latin1").decode(pdfBytes)

    expect(text.startsWith("%PDF-1.7")).toBe(true)
    expect(text).toContain("/Filter /FlateDecode")
    expect(text).not.toContain("/SMask")

    const streams = extractStreams(pdfBytes)
    const imageStream = streams.find((s) => s.header.includes("/Subtype /Image"))
    expect(imageStream).toBeDefined()

    const rawRgb = unzlibSync(imageStream!.payload)
    expect(Array.from(rawRgb)).toEqual([255, 0, 0, 56, 189, 248])
  })

  it("emits a DeviceGray SMask XObject when RGBA image contains transparency", async () => {
    const writer = new StreamingPdfWriter()
    // 2x1 pixels: semi-transparent green (0,255,0,128) and fully transparent (0,0,0,0)
    const rgba = new Uint8Array([0, 255, 0, 128, 0, 0, 0, 0])

    await writer.addPage({
      rgbaBytes: rgba,
      imageWidth: 2,
      imageHeight: 1
    })

    const pdfBlob = await writer.finalize()
    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer())
    const streams = extractStreams(pdfBytes)

    const rgbStream = streams.find(
      (s) => s.header.includes("/ColorSpace /DeviceRGB") && s.header.includes("/SMask")
    )
    const maskStream = streams.find((s) => s.header.includes("/ColorSpace /DeviceGray"))

    expect(rgbStream).toBeDefined()
    expect(maskStream).toBeDefined()
    expect(Array.from(unzlibSync(rgbStream!.payload))).toEqual([0, 255, 0, 0, 0, 0])
    expect(Array.from(unzlibSync(maskStream!.payload))).toEqual([128, 0])
  })

  it("keeps DCTDecode passthrough for JPEG imageBytes", async () => {
    const writer = new StreamingPdfWriter()
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])

    await writer.addPage({
      imageBytes: fakeJpeg,
      kind: "jpg",
      imageWidth: 100,
      imageHeight: 50
    })

    const pdfBlob = await writer.finalize()
    const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer())
    const text = new TextDecoder("latin1").decode(pdfBytes)

    expect(text).toContain("/Filter /DCTDecode")
    expect(text).toContain("/Width 100 /Height 50")
  })
})
