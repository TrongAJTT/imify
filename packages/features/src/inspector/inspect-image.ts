import { extractColorProfile, type IccProfileInfo } from "@imify/engine/color-profile"
import type { InspectorResult, ColorInfo, ExifEntry, TimeInfo } from "./types"
import { parseExifData } from "./exif-parser"
import { extractPalette } from "./color-extractor"
import { generateThumbHash } from "./thumbhash"
import { detectFormat, computeDimensions, detectPrivacyAlerts } from "./format-utils"
import { buildWebPerformanceReport, computeHistogramFromBitmap } from "./visual-analysis"

function buildIccWarningMessage(icc: IccProfileInfo | null): string | null {
  if (!icc) return null
  if (icc.warningCode === "cmyk") {
    return "This image uses CMYK color space. It may display incorrectly on web browsers which expect sRGB."
  }
  if (icc.warningCode === "display-p3") {
    return "This image uses Display P3 color space. Colors may appear different on devices that don't support wide gamut."
  }
  if (icc.warningCode === "adobe-rgb") {
    return "This image uses Adobe RGB color space. Browsers without color management may render colors desaturated."
  }
  if (icc.warningCode === "wide-gamut") {
    return "This image uses a wide-gamut ICC profile. Converting to sRGB is recommended for consistent web delivery."
  }
  return null
}

function resolveDisplayColorSpace(
  exifColorSpace: string | undefined,
  icc: IccProfileInfo | null,
): string {
  if (icc) {
    if (icc.gamut === "display-p3") return "Display P3"
    if (icc.gamut === "adobe-rgb") return "Adobe RGB"
    if (icc.gamut === "prophoto") return "ProPhoto RGB"
    if (icc.gamut === "cmyk") return "CMYK"
    if (icc.gamut === "srgb" && (!exifColorSpace || exifColorSpace === "Uncalibrated" || exifColorSpace === "RGB" || exifColorSpace === "RGBA")) {
      return "sRGB"
    }
    if ((!exifColorSpace || exifColorSpace === "Uncalibrated") && icc.colorSpace) {
      return icc.colorSpace
    }
  }
  return exifColorSpace ?? "sRGB"
}

function buildIccExifEntries(icc: IccProfileInfo | null): ExifEntry[] {
  if (!icc) return []
  const items: ExifEntry[] = []
  const push = (tagName: string, value: string | number | null | undefined) => {
    if (value !== null && value !== undefined && value !== "") {
      items.push({ tag: 0x8773, tagName, value, group: "icc" })
    }
  }
  push("ICC Profile Name", icc.name)
  push("ICC Source", icc.source)
  push("ICC Version", icc.version)
  push("ICC Color Space", icc.colorSpace)
  push("ICC PCS", icc.pcs)
  push("ICC Profile Class", icc.profileClass)
  push("ICC Rendering Intent", icc.renderingIntent)
  push("ICC Platform", icc.platform)
  push("ICC Creator", icc.creator)
  if (icc.byteLength > 0) {
    push("ICC Profile Size", `${(icc.byteLength / 1024).toFixed(2)} KB (${icc.byteLength} bytes)`)
  }
  push("ICC Copyright", icc.copyright)
  return items
}

export async function inspectImage(
  file: File,
  bitmap: ImageBitmap,
  arrayBuffer: ArrayBuffer,
  options?: {
    paletteCount?: number
  }
): Promise<InspectorResult> {
  const basic = detectFormat(file)
  const dimensions = computeDimensions(bitmap.width, bitmap.height)

  const parsed = parseExifData(arrayBuffer, file.type)
  const extractedProfile = extractColorProfile(arrayBuffer, file.type)
  const iccProfile = extractedProfile.iccProfile

  const resolution = parsed?.resolution ?? null
  const gps = parsed?.gps ?? null

  const color: ColorInfo = {
    colorSpace: resolveDisplayColorSpace(parsed?.colorInfo.colorSpace, iccProfile),
    bitDepth: parsed?.colorInfo.bitDepth ?? null,
    chromaSubsampling: parsed?.colorInfo.chromaSubsampling ?? null,
    hasAlpha: parsed?.colorInfo.hasAlpha ?? (file.type === "image/png" || file.type === "image/webp"),
    iccProfileName: iccProfile?.name ?? parsed?.colorInfo.iccProfileName ?? null,
    iccWarning: buildIccWarningMessage(iccProfile),
    iccProfile,
  }

  const time: TimeInfo = {
    lastModified: new Date(file.lastModified),
    exifDateTime: parsed?.timeInfo.exifDateTime ?? null,
    exifDateTimeOriginal: parsed?.timeInfo.exifDateTimeOriginal ?? null,
    exifDateTimeDigitized: parsed?.timeInfo.exifDateTimeDigitized ?? null
  }

  const exifEntries: ExifEntry[] = [
    ...(parsed?.entries ?? []),
    ...buildIccExifEntries(iccProfile),
  ]

  const softwareTags: string[] = []
  if (parsed?.software) softwareTags.push(parsed.software)
  for (const entry of exifEntries) {
    if (entry.tagName === "Software" && typeof entry.value === "string" && !softwareTags.includes(entry.value)) {
      softwareTags.push(entry.value)
    }
  }

  const privacyAlerts = detectPrivacyAlerts(exifEntries, gps, parsed?.software ?? null)

  const palette = extractPalette(bitmap, options?.paletteCount ?? 8)
  const histogram = computeHistogramFromBitmap(bitmap)
  const webPerformance = buildWebPerformanceReport({
    basic,
    color,
    dimensions,
    histogram
  })

  const thumbHash = generateThumbHash(bitmap)

  return {
    basic,
    dimensions,
    resolution,
    color,
    time,
    gps,
    palette,
    exifEntries,
    privacyAlerts,
    softwareTags,
    thumbHash,
    webPerformance
  }
}
