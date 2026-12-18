export interface ImageDimensions {
  width: number
  height: number
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1]
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8)
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16)
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  )
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] +
    (bytes[offset + 1] << 8) +
    (bytes[offset + 2] << 16) +
    ((bytes[offset + 3] << 24) >>> 0)
  )
}

function readI32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  )
}

function matchAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) {
    return false
  }
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) {
      return false
    }
  }
  return true
}

function sanitizeDimensions(width: number, height: number): ImageDimensions | null {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    width > 200_000 ||
    height > 200_000
  ) {
    return null
  }
  return { width: Math.round(width), height: Math.round(height) }
}

function parsePngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (
    bytes.length < 24 ||
    bytes[0] !== 0x89 ||
    bytes[1] !== 0x50 ||
    bytes[2] !== 0x4e ||
    bytes[3] !== 0x47 ||
    bytes[4] !== 0x0d ||
    bytes[5] !== 0x0a ||
    bytes[6] !== 0x1a ||
    bytes[7] !== 0x0a
  ) {
    return null
  }
  if (!matchAscii(bytes, 12, "IHDR")) {
    return null
  }
  return sanitizeDimensions(readU32BE(bytes, 16), readU32BE(bytes, 20))
}

function parseGifDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) {
    return null
  }
  if (!matchAscii(bytes, 0, "GIF87a") && !matchAscii(bytes, 0, "GIF89a")) {
    return null
  }
  return sanitizeDimensions(readU16LE(bytes, 6), readU16LE(bytes, 8))
}

function parseBmpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 26 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) {
    return null
  }
  const dibHeaderSize = readU32LE(bytes, 14)
  if (dibHeaderSize === 12) {
    // BITMAPCOREHEADER (OS/2)
    return sanitizeDimensions(readU16LE(bytes, 18), readU16LE(bytes, 20))
  }
  if (dibHeaderSize >= 40) {
    const width = readI32LE(bytes, 18)
    const height = Math.abs(readI32LE(bytes, 22))
    return sanitizeDimensions(width, height)
  }
  return null
}

function parseWebpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30 || !matchAscii(bytes, 0, "RIFF") || !matchAscii(bytes, 8, "WEBP")) {
    return null
  }

  const chunkTypeOffset = 12
  if (matchAscii(bytes, chunkTypeOffset, "VP8X")) {
    const width = readU24LE(bytes, 24) + 1
    const height = readU24LE(bytes, 27) + 1
    return sanitizeDimensions(width, height)
  }

  if (matchAscii(bytes, chunkTypeOffset, "VP8L")) {
    if (bytes[20] !== 0x2f) {
      return null
    }
    const b0 = bytes[21]
    const b1 = bytes[22]
    const b2 = bytes[23]
    const b3 = bytes[24]
    const width = 1 + (((b1 & 0x3f) << 8) | b0)
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6))
    return sanitizeDimensions(width, height)
  }

  if (matchAscii(bytes, chunkTypeOffset, "VP8 ")) {
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null
    }
    const width = readU16LE(bytes, 26) & 0x3fff
    const height = readU16LE(bytes, 28) & 0x3fff
    return sanitizeDimensions(width, height)
  }

  return null
}

function parseExifOrientation(bytes: Uint8Array, start: number, length: number): number | null {
  const end = Math.min(bytes.length, start + length)
  if (start + 14 > end || !matchAscii(bytes, start, "Exif\0\0")) {
    return null
  }
  const tiffStart = start + 6
  const isLittleEndian = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49
  const isBigEndian = bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d
  if (!isLittleEndian && !isBigEndian) {
    return null
  }
  const u16 = (offset: number) =>
    isLittleEndian ? readU16LE(bytes, offset) : readU16BE(bytes, offset)
  const u32 = (offset: number) =>
    isLittleEndian ? readU32LE(bytes, offset) : readU32BE(bytes, offset)

  if (u16(tiffStart + 2) !== 0x002a) {
    return null
  }
  const ifd0Offset = tiffStart + u32(tiffStart + 4)
  if (ifd0Offset + 2 > end) {
    return null
  }
  const entryCount = u16(ifd0Offset)
  for (let i = 0; i < entryCount; i += 1) {
    const entryOffset = ifd0Offset + 2 + i * 12
    if (entryOffset + 12 > end) {
      break
    }
    const tag = u16(entryOffset)
    if (tag === 0x0112) {
      return u16(entryOffset + 8)
    }
  }
  return null
}

function isJpegSofMarker(marker: number): boolean {
  return (
    marker >= 0xc0 &&
    marker <= 0xcf &&
    marker !== 0xc4 &&
    marker !== 0xc8 &&
    marker !== 0xcc
  )
}

function parseJpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null
  }

  let offset = 2
  let orientation: number | null = null

  while (offset < bytes.length - 1) {
    if (bytes[offset] !== 0xff) {
      offset += 1
      continue
    }
    while (offset < bytes.length && bytes[offset] === 0xff) {
      offset += 1
    }
    if (offset >= bytes.length) {
      break
    }
    const marker = bytes[offset]
    offset += 1

    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue
    }
    if (marker === 0xd9 || marker === 0xda) {
      break
    }
    if (offset + 2 > bytes.length) {
      break
    }
    const segmentLength = readU16BE(bytes, offset)
    if (segmentLength < 2) {
      break
    }
    const payloadStart = offset + 2
    const payloadLength = segmentLength - 2

    if (marker === 0xe1 && orientation === null && payloadStart + payloadLength <= bytes.length) {
      orientation = parseExifOrientation(bytes, payloadStart, payloadLength)
    } else if (isJpegSofMarker(marker)) {
      if (payloadStart + 5 > bytes.length) {
        return null
      }
      const height = readU16BE(bytes, payloadStart + 1)
      const width = readU16BE(bytes, payloadStart + 3)
      const dims = sanitizeDimensions(width, height)
      if (!dims) {
        return null
      }
      if (orientation === 5 || orientation === 6 || orientation === 7 || orientation === 8) {
        return { width: dims.height, height: dims.width }
      }
      return dims
    }

    offset += segmentLength
  }

  return null
}

function parseIsoBmffDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 16 || !matchAscii(bytes, 4, "ftyp")) {
    return null
  }
  const majorBrandOffset = 8
  const isImageBrand =
    matchAscii(bytes, majorBrandOffset, "avif") ||
    matchAscii(bytes, majorBrandOffset, "avis") ||
    matchAscii(bytes, majorBrandOffset, "heic") ||
    matchAscii(bytes, majorBrandOffset, "heix") ||
    matchAscii(bytes, majorBrandOffset, "heif") ||
    matchAscii(bytes, majorBrandOffset, "mif1") ||
    matchAscii(bytes, majorBrandOffset, "msf1")
  if (!isImageBrand) {
    return null
  }

  let bestWidth = 0
  let bestHeight = 0
  let rotationQuarterTurns = 0

  // Scan nested container boxes for 'ispe' (Image Spatial Extents) and 'irot' (Image Rotation).
  const walkBoxes = (start: number, end: number) => {
    let offset = start
    while (offset + 8 <= end) {
      let boxSize = readU32BE(bytes, offset)
      const boxType =
        String.fromCharCode(bytes[offset + 4]) +
        String.fromCharCode(bytes[offset + 5]) +
        String.fromCharCode(bytes[offset + 6]) +
        String.fromCharCode(bytes[offset + 7])
      let headerSize = 8

      if (boxSize === 1) {
        if (offset + 16 > end) break
        const hi = readU32BE(bytes, offset + 8)
        const lo = readU32BE(bytes, offset + 12)
        if (hi > 0) break
        boxSize = lo
        headerSize = 16
      } else if (boxSize === 0) {
        boxSize = end - offset
      }

      if (boxSize < headerSize || offset + boxSize > end) {
        break
      }

      const contentStart = offset + headerSize
      const contentEnd = offset + boxSize

      if (boxType === "ispe" && contentStart + 12 <= contentEnd) {
        const w = readU32BE(bytes, contentStart + 4)
        const h = readU32BE(bytes, contentStart + 8)
        if (w * h > bestWidth * bestHeight) {
          bestWidth = w
          bestHeight = h
        }
      } else if (boxType === "irot" && contentStart + 1 <= contentEnd) {
        rotationQuarterTurns = bytes[contentStart] & 0x03
      } else if (boxType === "meta") {
        walkBoxes(contentStart + 4, contentEnd)
      } else if (boxType === "iprp" || boxType === "ipco") {
        walkBoxes(contentStart, contentEnd)
      }

      offset = contentEnd
    }
  }

  walkBoxes(0, bytes.length)
  const dims = sanitizeDimensions(bestWidth, bestHeight)
  if (!dims) {
    return null
  }
  if (rotationQuarterTurns === 1 || rotationQuarterTurns === 3) {
    return { width: dims.height, height: dims.width }
  }
  return dims
}

/**
 * Parses image dimensions directly from encoded binary headers without decoding pixel data.
 * Supports PNG, JPEG (with EXIF orientation swap), WebP (VP8/VP8L/VP8X), GIF, BMP, and AVIF/HEIF.
 */
export function parseImageDimensionsFromHeader(bytes: Uint8Array): ImageDimensions | null {
  return (
    parsePngDimensions(bytes) ??
    parseJpegDimensions(bytes) ??
    parseWebpDimensions(bytes) ??
    parseGifDimensions(bytes) ??
    parseBmpDimensions(bytes) ??
    parseIsoBmffDimensions(bytes)
  )
}

const HEADER_PROBE_INITIAL_BYTES = 64 * 1024
const HEADER_PROBE_EXTENDED_BYTES = 256 * 1024

/**
 * Reads only the leading header bytes of an image Blob to extract dimensions with zero pixel decoding.
 */
export async function readImageDimensionsFromHeader(
  sourceBlob: Blob
): Promise<ImageDimensions | null> {
  if (!sourceBlob || sourceBlob.size < 10) {
    return null
  }

  try {
    const initialSize = Math.min(sourceBlob.size, HEADER_PROBE_INITIAL_BYTES)
    const initialBytes = new Uint8Array(await sourceBlob.slice(0, initialSize).arrayBuffer())
    const initialResult = parseImageDimensionsFromHeader(initialBytes)
    if (initialResult) {
      return initialResult
    }

    // Retry with 256 KB only when the initial slice might have been truncated before a JPEG SOF or AVIF ipco box.
    const mightHaveLongHeader =
      (initialBytes[0] === 0xff && initialBytes[1] === 0xd8) ||
      matchAscii(initialBytes, 4, "ftyp")
    if (mightHaveLongHeader && sourceBlob.size > initialSize) {
      const extendedSize = Math.min(sourceBlob.size, HEADER_PROBE_EXTENDED_BYTES)
      const extendedBytes = new Uint8Array(await sourceBlob.slice(0, extendedSize).arrayBuffer())
      return parseImageDimensionsFromHeader(extendedBytes)
    }
  } catch {
    return null
  }

  return null
}

/**
 * Conservative pixel-count estimate from encoded byte size when a binary header cannot be parsed
 * (e.g. JXL/unusual formats) so batch concurrency never falls back to unknown (0).
 */
export function estimatePixelsFromFileSize(bytes: number, mimeType = ""): number {
  const safeBytes = Math.max(0, bytes)
  const lower = mimeType.toLowerCase()
  let pixelsPerByte = 2.5

  if (lower.includes("bmp")) {
    pixelsPerByte = 1 / 3
  } else if (lower.includes("png") || lower.includes("tiff")) {
    pixelsPerByte = 1.2
  } else if (lower.includes("avif") || lower.includes("jxl")) {
    pixelsPerByte = 6.0
  } else if (lower.includes("webp") || lower.includes("jpeg") || lower.includes("jpg")) {
    pixelsPerByte = 2.5
  }

  return Math.max(500_000, Math.min(36_000_000, Math.round(safeBytes * pixelsPerByte)))
}
