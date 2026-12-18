import { decompressSync } from "fflate"
import { classifyIccGamut, parseIccProfileBytes } from "./icc-header-parser"
import type {
  ColorProfileExtractionResult,
  IccContainerFormat,
  IccProfileInfo,
  IccRenderingIntent,
} from "./types"

const JPEG_ICC_HEADER = "ICC_PROFILE\0"
const SRGB_INTENT_MAP: Record<number, IccRenderingIntent> = {
  0: "Perceptual",
  1: "Relative Colorimetric",
  2: "Saturation",
  3: "Absolute Colorimetric",
}

function detectContainerFormat(bytes: Uint8Array, mimeType?: string): IccContainerFormat {
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    return "jpeg"
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png"
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp"
  }
  if (
    bytes.byteLength >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return "avif"
  }
  if (
    bytes.byteLength >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return "tiff"
  }

  const lower = (mimeType ?? "").toLowerCase()
  if (lower.includes("jpeg") || lower.includes("jpg")) return "jpeg"
  if (lower.includes("png")) return "png"
  if (lower.includes("webp")) return "webp"
  if (lower.includes("avif") || lower.includes("heif")) return "avif"
  if (lower.includes("tiff")) return "tiff"
  return "unknown"
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  )
}

function matchesAscii(bytes: Uint8Array, offset: number, expected: string): boolean {
  if (offset + expected.length > bytes.length) return false
  for (let i = 0; i < expected.length; i++) {
    if (bytes[offset + i] !== expected.charCodeAt(i)) return false
  }
  return true
}

function extractJpegIcc(bytes: Uint8Array): IccProfileInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks = new Map<number, Uint8Array>()
  let expectedTotal = 0
  let offset = 2

  while (offset + 4 <= bytes.byteLength) {
    if (bytes[offset] !== 0xff) break
    const marker = bytes[offset + 1]
    if (marker === 0xda || marker === 0xd9) break // SOS / EOI
    if (marker === 0x00 || (marker >= 0xd0 && marker <= 0xd8)) {
      offset += 2
      continue
    }

    const segLen = view.getUint16(offset + 2, false)
    if (segLen < 2 || offset + 2 + segLen > bytes.byteLength) break

    // APP2 (0xFFE2) with "ICC_PROFILE\0" + seqNo(1) + totalChunks(1)
    if (marker === 0xe2 && segLen >= 2 + 14) {
      const payloadStart = offset + 4
      if (matchesAscii(bytes, payloadStart, JPEG_ICC_HEADER)) {
        const seqNo = bytes[payloadStart + 12]
        const totalChunks = bytes[payloadStart + 13]
        if (seqNo >= 1 && totalChunks >= seqNo) {
          expectedTotal = totalChunks
          const chunkData = bytes.subarray(payloadStart + 14, offset + 2 + segLen)
          chunks.set(seqNo, chunkData)
        }
      }
    }

    offset += 2 + segLen
  }

  if (chunks.size === 0) return null

  const totalCount = expectedTotal > 0 ? expectedTotal : chunks.size
  const orderedParts: Uint8Array[] = []
  let totalBytes = 0
  for (let seq = 1; seq <= totalCount; seq++) {
    const part = chunks.get(seq)
    if (!part) return null
    orderedParts.push(part)
    totalBytes += part.byteLength
  }

  const combined = new Uint8Array(totalBytes)
  let cursor = 0
  for (const part of orderedParts) {
    combined.set(part, cursor)
    cursor += part.byteLength
  }

  return parseIccProfileBytes(combined, "jpeg-app2")
}

function buildSignaledColorProfile(params: {
  name: string
  source: IccProfileInfo["source"]
  colorSpace: string
  renderingIntent?: IccRenderingIntent | null
}): IccProfileInfo {
  const { gamut, warningCode } = classifyIccGamut(params.name, params.colorSpace)
  return {
    name: params.name,
    source: params.source,
    byteLength: 0,
    version: null,
    profileClass: null,
    colorSpace: params.colorSpace,
    pcs: null,
    renderingIntent: params.renderingIntent ?? null,
    platform: null,
    creator: null,
    copyright: null,
    gamut,
    warningCode,
  }
}

function interpretCicpPrimaries(primaries: number): string | null {
  if (primaries === 12 || primaries === 11) return "Display P3"
  if (primaries === 9) return "Rec.2020"
  if (primaries === 1) return "sRGB / Rec.709"
  return null
}

function extractPngIcc(bytes: Uint8Array): IccProfileInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 8
  let srgbIntent: IccRenderingIntent | null = null
  let cicpName: string | null = null

  while (offset + 12 <= bytes.byteLength) {
    const length = view.getUint32(offset, false)
    const typeStr = readFourCC(bytes, offset + 4)
    const dataStart = offset + 8
    const dataEnd = dataStart + length
    if (dataEnd > bytes.byteLength) break

    if (typeStr === "iCCP" && length > 2) {
      let nameEnd = dataStart
      while (nameEnd < dataEnd && bytes[nameEnd] !== 0) nameEnd++
      const profileName = new TextDecoder().decode(bytes.subarray(dataStart, nameEnd))
      const compressionMethod = bytes[nameEnd + 1]
      const compressedStart = nameEnd + 2
      if (compressionMethod === 0 && compressedStart < dataEnd) {
        try {
          const rawIcc = decompressSync(bytes.subarray(compressedStart, dataEnd))
          const parsed = parseIccProfileBytes(rawIcc, "png-iccp", profileName)
          if (parsed) return parsed
        } catch {
          // Corrupt zlib payload: fall back to chunk name only
        }
      }
      if (profileName) {
        const { gamut, warningCode } = classifyIccGamut(profileName, "RGB")
        return {
          name: profileName,
          source: "png-iccp",
          byteLength: 0,
          version: null,
          profileClass: null,
          colorSpace: "RGB",
          pcs: null,
          renderingIntent: null,
          platform: null,
          creator: null,
          copyright: null,
          gamut,
          warningCode,
        }
      }
    } else if (typeStr === "cICP" && length >= 4) {
      const primaries = bytes[dataStart]
      cicpName = interpretCicpPrimaries(primaries)
    } else if (typeStr === "sRGB" && length >= 1) {
      srgbIntent = SRGB_INTENT_MAP[bytes[dataStart]] ?? "Perceptual"
    }

    if (typeStr === "IEND") break
    offset += 12 + length
  }

  if (cicpName) {
    return buildSignaledColorProfile({
      name: `${cicpName} (cICP)`,
      source: "png-cicp",
      colorSpace: "RGB",
    })
  }

  if (srgbIntent) {
    return buildSignaledColorProfile({
      name: "sRGB (PNG sRGB chunk)",
      source: "png-srgb",
      colorSpace: "RGB",
      renderingIntent: srgbIntent,
    })
  }

  return null
}

function extractWebpIcc(bytes: Uint8Array): IccProfileInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let offset = 12

  while (offset + 8 <= bytes.byteLength) {
    const chunkId = readFourCC(bytes, offset)
    const chunkSize = view.getUint32(offset + 4, true)
    const dataStart = offset + 8
    const dataEnd = dataStart + chunkSize
    if (dataEnd > bytes.byteLength) break

    if (chunkId === "ICCP" && chunkSize >= 128) {
      const rawIcc = bytes.slice(dataStart, dataEnd)
      const parsed = parseIccProfileBytes(rawIcc, "webp-iccp")
      if (parsed) return parsed
    }

    offset += 8 + chunkSize + (chunkSize % 2)
  }

  return null
}

const ISOBMFF_CONTAINERS = new Set(["meta", "iprp", "ipco", "moov", "trak", "mdia"])

function scanIsobmffBoxes(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  depth: number,
): IccProfileInfo | null {
  if (depth > 8) return null
  let offset = start
  let nclxFallback: IccProfileInfo | null = null

  while (offset + 8 <= end) {
    const boxSize32 = view.getUint32(offset, false)
    const boxType = readFourCC(bytes, offset + 4)
    let headerSize = 8
    let boxSize = boxSize32

    if (boxSize32 === 1 && offset + 16 <= end) {
      const hi = view.getUint32(offset + 8, false)
      const lo = view.getUint32(offset + 12, false)
      boxSize = hi * 0x100000000 + lo
      headerSize = 16
    } else if (boxSize32 === 0) {
      boxSize = end - offset
    }

    if (boxSize < headerSize || offset + boxSize > end) break

    const payloadStart = offset + headerSize
    const payloadEnd = offset + boxSize

    if (boxType === "colr" && payloadStart + 4 <= payloadEnd) {
      const colourType = readFourCC(bytes, payloadStart)
      if ((colourType === "rICC" || colourType === "prof") && payloadEnd - (payloadStart + 4) >= 128) {
        const rawIcc = bytes.slice(payloadStart + 4, payloadEnd)
        const source = colourType === "rICC" ? "avif-colr-ricc" : "avif-colr-prof"
        const parsed = parseIccProfileBytes(rawIcc, source)
        if (parsed) return parsed
      } else if (colourType === "nclx" && payloadStart + 10 <= payloadEnd && !nclxFallback) {
        const primaries = view.getUint16(payloadStart + 4, false)
        const name = interpretCicpPrimaries(primaries)
        if (name) {
          nclxFallback = buildSignaledColorProfile({
            name: `${name} (nclx)`,
            source: "avif-colr-nclx",
            colorSpace: "RGB",
          })
        }
      }
    } else if (ISOBMFF_CONTAINERS.has(boxType)) {
      // 'meta' is a FullBox (4 bytes version + flags before child boxes)
      const childStart = boxType === "meta" ? payloadStart + 4 : payloadStart
      if (childStart < payloadEnd) {
        const nested = scanIsobmffBoxes(bytes, view, childStart, payloadEnd, depth + 1)
        if (nested) {
          if (nested.rawBytes) return nested
          if (!nclxFallback) nclxFallback = nested
        }
      }
    }

    offset += boxSize
  }

  return nclxFallback
}

function extractAvifIcc(bytes: Uint8Array): IccProfileInfo | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return scanIsobmffBoxes(bytes, view, 0, bytes.byteLength, 0)
}

function extractTiffIcc(bytes: Uint8Array): IccProfileInfo | null {
  if (bytes.byteLength < 8) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const le = bytes[0] === 0x49 && bytes[1] === 0x49
  if (!le && !(bytes[0] === 0x4d && bytes[1] === 0x4d)) return null
  if (view.getUint16(2, le) !== 42) return null

  const ifd0Offset = view.getUint32(4, le)
  if (ifd0Offset + 2 > bytes.byteLength) return null
  const count = view.getUint16(ifd0Offset, le)

  for (let i = 0; i < count; i++) {
    const entryOffset = ifd0Offset + 2 + i * 12
    if (entryOffset + 12 > bytes.byteLength) break
    const tag = view.getUint16(entryOffset, le)
    if (tag === 0x8773) {
      const byteCount = view.getUint32(entryOffset + 4, le)
      const valueOffset = view.getUint32(entryOffset + 8, le)
      if (byteCount >= 128 && valueOffset + byteCount <= bytes.byteLength) {
        const rawIcc = bytes.slice(valueOffset, valueOffset + byteCount)
        const parsed = parseIccProfileBytes(rawIcc, "tiff-34675")
        if (parsed) return parsed
      }
    }
  }

  return null
}

/**
 * Extract ICC profile metadata (and raw uncompressed bytes when present) from
 * JPEG, PNG, WebP, AVIF/HEIF, or TIFF buffers.
 */
export function extractColorProfile(
  buffer: ArrayBuffer,
  mimeType?: string,
): ColorProfileExtractionResult {
  const bytes = new Uint8Array(buffer)
  const format = detectContainerFormat(bytes, mimeType)

  let iccProfile: IccProfileInfo | null = null
  try {
    if (format === "jpeg") iccProfile = extractJpegIcc(bytes)
    else if (format === "png") iccProfile = extractPngIcc(bytes)
    else if (format === "webp") iccProfile = extractWebpIcc(bytes)
    else if (format === "avif") iccProfile = extractAvifIcc(bytes)
    else if (format === "tiff") iccProfile = extractTiffIcc(bytes)
  } catch {
    iccProfile = null
  }

  return { format, iccProfile }
}
