import { zlibSync } from "fflate"
import { describe, expect, it } from "vitest"
import { extractColorProfile, parseIccProfileBytes } from "../color-profile"

function writeFourCC(buf: Uint8Array, offset: number, text: string): void {
  for (let i = 0; i < 4; i++) {
    buf[offset + i] = text.charCodeAt(i)
  }
}

function buildSyntheticIcc(options: {
  versionMajor: number
  versionMinor?: number
  profileClass?: string
  colorSpace?: string
  pcs?: string
  platform?: string
  intent?: number
  descText: string
  useMluc?: boolean
  copyrightText?: string
  paddingBytes?: number
}): Uint8Array {
  const descLen = options.useMluc
    ? 28 + options.descText.length * 2
    : 12 + options.descText.length + 1
  const cprtLen = options.copyrightText ? 8 + options.copyrightText.length + 1 : 0
  const tagCount = options.copyrightText ? 2 : 1
  const tableEnd = 132 + tagCount * 12
  const totalLen = tableEnd + descLen + cprtLen + (options.paddingBytes ?? 0)
  const buf = new Uint8Array(totalLen)
  const view = new DataView(buf.buffer)

  view.setUint32(0, totalLen, false)
  buf[8] = options.versionMajor
  buf[9] = ((options.versionMinor ?? 0) & 0x0f) << 4
  writeFourCC(buf, 12, options.profileClass ?? "mntr")
  writeFourCC(buf, 16, options.colorSpace ?? "RGB ")
  writeFourCC(buf, 20, options.pcs ?? "XYZ ")
  writeFourCC(buf, 36, "acsp")
  writeFourCC(buf, 40, options.platform ?? "APPL")
  view.setUint32(64, options.intent ?? 0, false)
  writeFourCC(buf, 80, "appl")

  view.setUint32(128, tagCount, false)

  // desc tag
  const descOffset = tableEnd
  writeFourCC(buf, 132, "desc")
  view.setUint32(136, descOffset, false)
  view.setUint32(140, descLen, false)

  if (options.useMluc) {
    writeFourCC(buf, descOffset, "mluc")
    view.setUint32(descOffset + 8, 1, false)
    view.setUint32(descOffset + 12, 12, false)
    buf[descOffset + 16] = "e".charCodeAt(0)
    buf[descOffset + 17] = "n".charCodeAt(0)
    buf[descOffset + 18] = "U".charCodeAt(0)
    buf[descOffset + 19] = "S".charCodeAt(0)
    view.setUint32(descOffset + 20, options.descText.length * 2, false)
    view.setUint32(descOffset + 24, 28, false)
    for (let i = 0; i < options.descText.length; i++) {
      view.setUint16(descOffset + 28 + i * 2, options.descText.charCodeAt(i), false)
    }
  } else {
    writeFourCC(buf, descOffset, "desc")
    view.setUint32(descOffset + 8, options.descText.length + 1, false)
    for (let i = 0; i < options.descText.length; i++) {
      buf[descOffset + 12 + i] = options.descText.charCodeAt(i)
    }
  }

  if (options.copyrightText) {
    const cprtOffset = tableEnd + descLen
    writeFourCC(buf, 144, "cprt")
    view.setUint32(148, cprtOffset, false)
    view.setUint32(152, cprtLen, false)
    writeFourCC(buf, cprtOffset, "text")
    for (let i = 0; i < options.copyrightText.length; i++) {
      buf[cprtOffset + 8 + i] = options.copyrightText.charCodeAt(i)
    }
  }

  return buf
}

function buildJpegWithIccChunks(chunks: Uint8Array[]): ArrayBuffer {
  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])]
  const total = chunks.length

  chunks.forEach((chunk, index) => {
    const header = new Uint8Array(18)
    header[0] = 0xff
    header[1] = 0xe2
    const segLen = 2 + 14 + chunk.byteLength
    header[2] = (segLen >> 8) & 0xff
    header[3] = segLen & 0xff
    const label = "ICC_PROFILE\0"
    for (let i = 0; i < label.length; i++) {
      header[4 + i] = label.charCodeAt(i)
    }
    header[16] = index + 1
    header[17] = total
    parts.push(header, chunk)
  })

  parts.push(new Uint8Array([0xff, 0xd9]))
  const totalLen = parts.reduce((acc, p) => acc + p.byteLength, 0)
  const out = new Uint8Array(totalLen)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.byteLength
  }
  return out.buffer
}

function buildPngChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.byteLength)
  const view = new DataView(chunk.buffer)
  view.setUint32(0, data.byteLength, false)
  writeFourCC(chunk, 4, type)
  chunk.set(data, 8)
  return chunk
}

function buildPngWithChunks(chunks: Uint8Array[]): ArrayBuffer {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = buildPngChunk("IHDR", new Uint8Array(13))
  const iend = buildPngChunk("IEND", new Uint8Array(0))
  const all = [sig, ihdr, ...chunks, iend]
  const out = new Uint8Array(all.reduce((sum, part) => sum + part.byteLength, 0))
  let offset = 0
  for (const part of all) {
    out.set(part, offset)
    offset += part.byteLength
  }
  return out.buffer
}

describe("color-profile extraction and ICC header parsing", () => {
  it("parses ICC v4 mluc descriptions and classifies Display P3", () => {
    const icc = buildSyntheticIcc({
      versionMajor: 4,
      versionMinor: 3,
      intent: 1,
      descText: "Display P3",
      useMluc: true,
      copyrightText: "Copyright Apple Inc.",
    })
    const parsed = parseIccProfileBytes(icc, "jpeg-app2")
    expect(parsed).not.toBeNull()
    expect(parsed?.name).toBe("Display P3")
    expect(parsed?.version).toBe("4.3.0")
    expect(parsed?.renderingIntent).toBe("Relative Colorimetric")
    expect(parsed?.platform).toBe("Apple")
    expect(parsed?.copyright).toBe("Copyright Apple Inc.")
    expect(parsed?.gamut).toBe("display-p3")
    expect(parsed?.warningCode).toBe("display-p3")
  })

  it("extracts and reassembles multi-chunk JPEG APP2 ICC profiles", () => {
    const icc = buildSyntheticIcc({
      versionMajor: 2,
      versionMinor: 1,
      colorSpace: "CMYK",
      profileClass: "prtr",
      descText: "U.S. Web Coated (SWOP) v2",
      paddingBytes: 120,
    })
    const split = Math.floor(icc.byteLength / 2)
    const jpeg = buildJpegWithIccChunks([icc.subarray(0, split), icc.subarray(split)])
    const result = extractColorProfile(jpeg, "image/jpeg")

    expect(result.format).toBe("jpeg")
    expect(result.iccProfile?.source).toBe("jpeg-app2")
    expect(result.iccProfile?.colorSpace).toBe("CMYK")
    expect(result.iccProfile?.gamut).toBe("cmyk")
    expect(result.iccProfile?.warningCode).toBe("cmyk")
    expect(result.iccProfile?.rawBytes?.byteLength).toBe(icc.byteLength)
  })

  it("decompresses PNG iCCP chunk with zlib inflate", () => {
    const icc = buildSyntheticIcc({
      versionMajor: 4,
      descText: "Adobe RGB (1998)",
      useMluc: true,
    })
    const profileName = new TextEncoder().encode("AdobeRGB")
    const compressed = zlibSync(icc)
    const payload = new Uint8Array(profileName.byteLength + 2 + compressed.byteLength)
    payload.set(profileName, 0)
    payload[profileName.byteLength] = 0
    payload[profileName.byteLength + 1] = 0
    payload.set(compressed, profileName.byteLength + 2)

    const png = buildPngWithChunks([buildPngChunk("iCCP", payload)])
    const result = extractColorProfile(png, "image/png")

    expect(result.format).toBe("png")
    expect(result.iccProfile?.source).toBe("png-iccp")
    expect(result.iccProfile?.name).toBe("Adobe RGB (1998)")
    expect(result.iccProfile?.gamut).toBe("adobe-rgb")
    expect(result.iccProfile?.warningCode).toBe("adobe-rgb")
    expect(result.iccProfile?.rawBytes?.byteLength).toBe(icc.byteLength)
  })

  it("detects PNG cICP Display P3 signal when iCCP is absent", () => {
    const png = buildPngWithChunks([buildPngChunk("cICP", new Uint8Array([12, 13, 0, 1]))])
    const result = extractColorProfile(png, "image/png")

    expect(result.iccProfile?.source).toBe("png-cicp")
    expect(result.iccProfile?.gamut).toBe("display-p3")
    expect(result.iccProfile?.warningCode).toBe("display-p3")
  })

  it("extracts WebP ICCP RIFF chunk", () => {
    const icc = buildSyntheticIcc({ versionMajor: 2, descText: "sRGB IEC61966-2.1" })
    const totalSize = 12 + 8 + icc.byteLength + (icc.byteLength % 2)
    const webp = new Uint8Array(totalSize)
    const view = new DataView(webp.buffer)
    writeFourCC(webp, 0, "RIFF")
    view.setUint32(4, totalSize - 8, true)
    writeFourCC(webp, 8, "WEBP")
    writeFourCC(webp, 12, "ICCP")
    view.setUint32(16, icc.byteLength, true)
    webp.set(icc, 20)

    const result = extractColorProfile(webp.buffer, "image/webp")
    expect(result.format).toBe("webp")
    expect(result.iccProfile?.source).toBe("webp-iccp")
    expect(result.iccProfile?.gamut).toBe("srgb")
    expect(result.iccProfile?.warningCode).toBeNull()
  })

  it("extracts AVIF colr prof box inside meta/iprp/ipco", () => {
    const icc = buildSyntheticIcc({ versionMajor: 4, descText: "Display P3", useMluc: true })
    const colrPayloadLen = 4 + icc.byteLength
    const colrSize = 8 + colrPayloadLen
    const ipcoSize = 8 + colrSize
    const iprpSize = 8 + ipcoSize
    const metaSize = 12 + iprpSize
    const ftypSize = 16
    const avif = new Uint8Array(ftypSize + metaSize)
    const view = new DataView(avif.buffer)

    view.setUint32(0, ftypSize, false)
    writeFourCC(avif, 4, "ftyp")
    writeFourCC(avif, 8, "avif")

    let off = ftypSize
    view.setUint32(off, metaSize, false)
    writeFourCC(avif, off + 4, "meta")
    off += 12 // skip FullBox version+flags

    view.setUint32(off, iprpSize, false)
    writeFourCC(avif, off + 4, "iprp")
    off += 8

    view.setUint32(off, ipcoSize, false)
    writeFourCC(avif, off + 4, "ipco")
    off += 8

    view.setUint32(off, colrSize, false)
    writeFourCC(avif, off + 4, "colr")
    writeFourCC(avif, off + 8, "prof")
    avif.set(icc, off + 12)

    const result = extractColorProfile(avif.buffer, "image/avif")
    expect(result.format).toBe("avif")
    expect(result.iccProfile?.source).toBe("avif-colr-prof")
    expect(result.iccProfile?.gamut).toBe("display-p3")
  })

  it("returns null iccProfile gracefully for empty or corrupt buffers", () => {
    const result = extractColorProfile(new Uint8Array([1, 2, 3, 4]).buffer)
    expect(result.format).toBe("unknown")
    expect(result.iccProfile).toBeNull()
  })
})
