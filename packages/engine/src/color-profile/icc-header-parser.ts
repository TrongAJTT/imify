import type {
  IccGamutCategory,
  IccProfileInfo,
  IccProfileSource,
  IccRenderingIntent,
  IccWarningCode,
} from "./types"

const ICC_HEADER_MIN_SIZE = 128
const ICC_SIGNATURE = 0x61637370 // "acsp"

const PROFILE_CLASS_MAP: Record<string, string> = {
  scnr: "Input Device (Scanner/Camera)",
  mntr: "Display Device",
  prtr: "Output Device (Printer)",
  link: "DeviceLink",
  spac: "Color Space Conversion",
  abst: "Abstract",
  nmcl: "Named Color",
}

const COLOR_SPACE_MAP: Record<string, string> = {
  "XYZ ": "XYZ",
  "Lab ": "CIELAB",
  "Luv ": "CIELUV",
  "YCbr": "YCbCr",
  "Yxy ": "CIEYxy",
  "RGB ": "RGB",
  "GRAY": "Grayscale",
  "HSV ": "HSV",
  "HLS ": "HLS",
  "CMYK": "CMYK",
  "CMY ": "CMY",
}

const PLATFORM_MAP: Record<string, string> = {
  APPL: "Apple",
  MSFT: "Microsoft",
  SGI: "Silicon Graphics",
  "SGI ": "Silicon Graphics",
  SUNW: "Sun Microsystems",
  TGNT: "Taligent",
}

const RENDERING_INTENT_MAP: Record<number, IccRenderingIntent> = {
  0: "Perceptual",
  1: "Relative Colorimetric",
  2: "Saturation",
  3: "Absolute Colorimetric",
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] ?? 0,
    bytes[offset + 1] ?? 0,
    bytes[offset + 2] ?? 0,
    bytes[offset + 3] ?? 0,
  )
}

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.length, start + length)
  let out = ""
  for (let i = start; i < end; i++) {
    const code = bytes[i]
    if (code === 0) break
    if (code >= 0x20 && code <= 0x7e) {
      out += String.fromCharCode(code)
    }
  }
  return out.trim()
}

function readUtf16Be(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.length, start + length)
  let out = ""
  for (let i = start; i + 1 < end; i += 2) {
    const code = (bytes[i] << 8) | bytes[i + 1]
    if (code === 0) break
    out += String.fromCharCode(code)
  }
  return out.trim()
}

function decodeTextTag(bytes: Uint8Array, offset: number, size: number): string | null {
  if (size < 8 || offset < 0 || offset + size > bytes.length) {
    return null
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const typeSig = readFourCC(bytes, offset)

  // ICC v2 'desc': 4-byte type + 4-byte reserved + 4-byte ASCII count + ASCII string
  if (typeSig === "desc" && size >= 12) {
    const asciiLen = view.getUint32(offset + 8, false)
    const clampedLen = Math.min(asciiLen, size - 12)
    const text = readAscii(bytes, offset + 12, clampedLen)
    return text || null
  }

  // ICC v2/v4 'text': 4-byte type + 4-byte reserved + 7-bit ASCII
  if (typeSig === "text") {
    const text = readAscii(bytes, offset + 8, size - 8)
    return text || null
  }

  // ICC v4 'mluc': 4-byte type + 4-byte reserved + recordCount(4) + recordSize(4) + records
  if (typeSig === "mluc" && size >= 28) {
    const recordCount = view.getUint32(offset + 8, false)
    const recordSize = view.getUint32(offset + 12, false)
    if (recordCount > 0 && recordSize >= 12) {
      let bestText: string | null = null
      for (let i = 0; i < Math.min(recordCount, 16); i++) {
        const recOffset = offset + 16 + i * recordSize
        if (recOffset + 12 > offset + size) break
        const lang = readAscii(bytes, recOffset, 2).toLowerCase()
        const strLen = view.getUint32(recOffset + 4, false)
        const strRelOffset = view.getUint32(recOffset + 8, false)
        const absOffset = offset + strRelOffset
        if (absOffset >= offset && absOffset + strLen <= offset + size) {
          const decoded = readUtf16Be(bytes, absOffset, strLen)
          if (decoded) {
            if (lang === "en") return decoded
            if (!bestText) bestText = decoded
          }
        }
      }
      return bestText
    }
  }

  return null
}

export function classifyIccGamut(
  name: string | null,
  colorSpace: string | null,
): { gamut: IccGamutCategory; warningCode: IccWarningCode } {
  const lowerName = (name ?? "").toLowerCase()
  const lowerCs = (colorSpace ?? "").toLowerCase()

  if (lowerCs === "cmyk" || lowerName.includes("cmyk") || lowerName.includes("coated") || lowerName.includes("swop")) {
    return { gamut: "cmyk", warningCode: "cmyk" }
  }
  if (lowerCs === "grayscale" || lowerCs === "gray") {
    return { gamut: "grayscale", warningCode: null }
  }
  if (lowerName.includes("display p3") || lowerName.includes("dci-p3") || lowerName.includes("p3")) {
    return { gamut: "display-p3", warningCode: "display-p3" }
  }
  if (lowerName.includes("adobe rgb") || lowerName.includes("adobergb")) {
    return { gamut: "adobe-rgb", warningCode: "adobe-rgb" }
  }
  if (lowerName.includes("prophoto") || lowerName.includes("romm")) {
    return { gamut: "prophoto", warningCode: "wide-gamut" }
  }
  if (lowerName.includes("rec2020") || lowerName.includes("rec.2020") || lowerName.includes("bt.2020")) {
    return { gamut: "wide-gamut", warningCode: "wide-gamut" }
  }
  if (lowerName.includes("srgb") || lowerName.includes("iec61966-2.1")) {
    return { gamut: "srgb", warningCode: null }
  }

  return { gamut: "unknown", warningCode: null }
}

/**
 * Parse a raw uncompressed ICC profile binary (v2 or v4) into structured metadata.
 */
export function parseIccProfileBytes(
  rawBytes: Uint8Array,
  source: IccProfileSource,
  fallbackName?: string | null,
): IccProfileInfo | null {
  if (rawBytes.byteLength < ICC_HEADER_MIN_SIZE) {
    return null
  }

  const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength)
  const signature = view.getUint32(36, false)
  if (signature !== ICC_SIGNATURE) {
    return null
  }

  const majorVersion = rawBytes[8] ?? 0
  const minorAndBugfix = rawBytes[9] ?? 0
  const minorVersion = (minorAndBugfix >> 4) & 0x0f
  const bugfixVersion = minorAndBugfix & 0x0f
  const version = `${majorVersion}.${minorVersion}.${bugfixVersion}`

  const classFourCC = readFourCC(rawBytes, 12)
  const colorSpaceFourCC = readFourCC(rawBytes, 16)
  const pcsFourCC = readFourCC(rawBytes, 20)
  const platformFourCC = readFourCC(rawBytes, 40)
  const creatorFourCC = readFourCC(rawBytes, 80)
  const intentCode = view.getUint32(64, false)

  const profileClass = PROFILE_CLASS_MAP[classFourCC] ?? (classFourCC.trim() || null)
  const colorSpace = COLOR_SPACE_MAP[colorSpaceFourCC] ?? (colorSpaceFourCC.trim() || null)
  const pcs = COLOR_SPACE_MAP[pcsFourCC] ?? (pcsFourCC.trim() || null)
  const platform = PLATFORM_MAP[platformFourCC] ?? (platformFourCC.trim() || null)
  const creator = /^[\x20-\x7e]{4}$/.test(creatorFourCC) && creatorFourCC.trim() ? creatorFourCC.trim() : null
  const renderingIntent = RENDERING_INTENT_MAP[intentCode] ?? null

  let description: string | null = null
  let copyright: string | null = null

  if (rawBytes.byteLength >= 132) {
    const tagCount = Math.min(view.getUint32(128, false), 256)
    for (let i = 0; i < tagCount; i++) {
      const entryOffset = 132 + i * 12
      if (entryOffset + 12 > rawBytes.byteLength) break
      const tagSig = readFourCC(rawBytes, entryOffset)
      const tagOffset = view.getUint32(entryOffset + 4, false)
      const tagSize = view.getUint32(entryOffset + 8, false)
      if (tagSig === "desc" && !description) {
        description = decodeTextTag(rawBytes, tagOffset, tagSize)
      } else if (tagSig === "cprt" && !copyright) {
        copyright = decodeTextTag(rawBytes, tagOffset, tagSize)
      }
      if (description && copyright) break
    }
  }

  const name = description || fallbackName?.trim() || `${colorSpace ?? "ICC"} Profile`
  const { gamut, warningCode } = classifyIccGamut(name, colorSpace)

  return {
    name,
    source,
    byteLength: rawBytes.byteLength,
    version,
    profileClass,
    colorSpace,
    pcs,
    renderingIntent,
    platform,
    creator,
    copyright,
    gamut,
    warningCode,
    rawBytes,
  }
}
