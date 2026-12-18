import { describe, expect, it } from "vitest"
import {
  estimatePixelsFromFileSize,
  parseImageDimensionsFromHeader
} from "../image-dimensions"

function writeU32BE(buf: Uint8Array, offset: number, value: number) {
  buf[offset] = (value >>> 24) & 0xff
  buf[offset + 1] = (value >>> 16) & 0xff
  buf[offset + 2] = (value >>> 8) & 0xff
  buf[offset + 3] = value & 0xff
}

function writeU32LE(buf: Uint8Array, offset: number, value: number) {
  buf[offset] = value & 0xff
  buf[offset + 1] = (value >>> 8) & 0xff
  buf[offset + 2] = (value >>> 16) & 0xff
  buf[offset + 3] = (value >>> 24) & 0xff
}

describe("image-dimensions", () => {
  it("parses PNG IHDR dimensions", () => {
    const png = new Uint8Array(24)
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
    writeU32BE(png, 8, 13)
    png.set([0x49, 0x48, 0x44, 0x52], 12)
    writeU32BE(png, 16, 3000)
    writeU32BE(png, 20, 4000)
    expect(parseImageDimensionsFromHeader(png)).toEqual({ width: 3000, height: 4000 })
  })

  it("parses JPEG SOF0 and swaps dimensions for EXIF orientation 6", () => {
    const jpegPlain = new Uint8Array([
      0xff, 0xd8,
      0xff, 0xc0, 0x00, 0x11, 0x08,
      0x0f, 0xa0, // height 4000
      0x0b, 0xb8, // width 3000
      0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01
    ])
    expect(parseImageDimensionsFromHeader(jpegPlain)).toEqual({ width: 3000, height: 4000 })

    // APP1 EXIF (little-endian TIFF, Orientation = 6) followed by SOF0 (width=4000, height=3000)
    const app1Payload = new Uint8Array([
      0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // "Exif\0\0"
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // LE TIFF, IFD0 @ 8
      0x01, 0x00, // 1 entry
      0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, // Orientation = 6
      0x00, 0x00, 0x00, 0x00
    ])
    const jpegRotated = new Uint8Array(2 + 4 + app1Payload.length + 19)
    let p = 0
    jpegRotated.set([0xff, 0xd8, 0xff, 0xe1], p)
    p += 4
    const segLen = app1Payload.length + 2
    jpegRotated[p++] = (segLen >> 8) & 0xff
    jpegRotated[p++] = segLen & 0xff
    jpegRotated.set(app1Payload, p)
    p += app1Payload.length
    jpegRotated.set(
      [
        0xff, 0xc0, 0x00, 0x11, 0x08,
        0x0b, 0xb8, // height 3000
        0x0f, 0xa0, // width 4000
        0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01
      ],
      p
    )
    expect(parseImageDimensionsFromHeader(jpegRotated)).toEqual({ width: 3000, height: 4000 })
  })

  it("parses WebP VP8X, VP8L, and VP8 headers", () => {
    const vp8x = new Uint8Array(30)
    vp8x.set([0x52, 0x49, 0x46, 0x46], 0) // RIFF
    vp8x.set([0x57, 0x45, 0x42, 0x50], 8) // WEBP
    vp8x.set([0x56, 0x50, 0x38, 0x58], 12) // VP8X
    // width - 1 = 1919 = 0x00077f, height - 1 = 1079 = 0x000437
    vp8x[24] = 0x7f
    vp8x[25] = 0x07
    vp8x[26] = 0x00
    vp8x[27] = 0x37
    vp8x[28] = 0x04
    vp8x[29] = 0x00
    expect(parseImageDimensionsFromHeader(vp8x)).toEqual({ width: 1920, height: 1080 })

    const vp8l = new Uint8Array(30)
    vp8l.set([0x52, 0x49, 0x46, 0x46], 0)
    vp8l.set([0x57, 0x45, 0x42, 0x50], 8)
    vp8l.set([0x56, 0x50, 0x38, 0x4c], 12) // VP8L
    vp8l[20] = 0x2f
    const wMinus1 = 1279
    const hMinus1 = 719
    const packed = (wMinus1 & 0x3fff) | ((hMinus1 & 0x3fff) << 14)
    writeU32LE(vp8l, 21, packed >>> 0)
    expect(parseImageDimensionsFromHeader(vp8l)).toEqual({ width: 1280, height: 720 })

    const vp8 = new Uint8Array(30)
    vp8.set([0x52, 0x49, 0x46, 0x46], 0)
    vp8.set([0x57, 0x45, 0x42, 0x50], 8)
    vp8.set([0x56, 0x50, 0x38, 0x20], 12) // VP8 
    vp8[23] = 0x9d
    vp8[24] = 0x01
    vp8[25] = 0x2a
    vp8[26] = 800 & 0xff
    vp8[27] = (800 >> 8) & 0xff
    vp8[28] = 600 & 0xff
    vp8[29] = (600 >> 8) & 0xff
    expect(parseImageDimensionsFromHeader(vp8)).toEqual({ width: 800, height: 600 })
  })

  it("parses GIF, BMP, and AVIF ispe headers and handles truncated buffers", () => {
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00])
    expect(parseImageDimensionsFromHeader(gif)).toEqual({ width: 320, height: 240 })

    const bmp = new Uint8Array(26)
    bmp[0] = 0x42
    bmp[1] = 0x4d
    writeU32LE(bmp, 14, 40)
    writeU32LE(bmp, 18, 1024)
    writeU32LE(bmp, 22, (-768) >>> 0)
    expect(parseImageDimensionsFromHeader(bmp)).toEqual({ width: 1024, height: 768 })

    // AVIF ftyp (16) + meta (4+8+ispe(20)=32) -> total 48 bytes
    const avif = new Uint8Array(64)
    writeU32BE(avif, 0, 16)
    avif.set([0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66], 4) // ftyp + avif
    // meta box (8 header + 4 version/flags + iprp(8) + ipco(8) + ispe(20) = 48)
    writeU32BE(avif, 16, 48)
    avif.set([0x6d, 0x65, 0x74, 0x61], 20) // meta
    writeU32BE(avif, 28, 36)
    avif.set([0x69, 0x70, 0x72, 0x70], 32) // iprp
    writeU32BE(avif, 36, 28)
    avif.set([0x69, 0x70, 0x63, 0x6f], 40) // ipco
    writeU32BE(avif, 44, 20)
    avif.set([0x69, 0x73, 0x70, 0x65], 48) // ispe
    writeU32BE(avif, 56, 2560)
    writeU32BE(avif, 60, 1440)
    expect(parseImageDimensionsFromHeader(avif)).toEqual({ width: 2560, height: 1440 })

    expect(parseImageDimensionsFromHeader(new Uint8Array([1, 2, 3]))).toBeNull()
  })

  it("estimates conservative pixel counts from file size", () => {
    expect(estimatePixelsFromFileSize(4_000_000, "image/jpeg")).toBe(10_000_000)
    expect(estimatePixelsFromFileSize(500_000, "image/avif")).toBe(3_000_000)
    expect(estimatePixelsFromFileSize(10_000, "image/png")).toBe(500_000)
    expect(estimatePixelsFromFileSize(50_000_000, "image/jxl")).toBe(36_000_000)
  })
})
