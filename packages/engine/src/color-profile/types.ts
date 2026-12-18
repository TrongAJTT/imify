export type IccContainerFormat =
  | "jpeg"
  | "png"
  | "webp"
  | "avif"
  | "tiff"
  | "unknown"

export type IccProfileSource =
  | "jpeg-app2"
  | "png-iccp"
  | "png-cicp"
  | "png-srgb"
  | "webp-iccp"
  | "avif-colr-ricc"
  | "avif-colr-prof"
  | "avif-colr-nclx"
  | "tiff-34675"

export type IccGamutCategory =
  | "srgb"
  | "display-p3"
  | "adobe-rgb"
  | "prophoto"
  | "cmyk"
  | "grayscale"
  | "wide-gamut"
  | "unknown"

export type IccWarningCode =
  | "cmyk"
  | "display-p3"
  | "adobe-rgb"
  | "wide-gamut"
  | null

export type IccRenderingIntent =
  | "Perceptual"
  | "Relative Colorimetric"
  | "Saturation"
  | "Absolute Colorimetric"

export interface IccProfileInfo {
  /** Human-readable profile description (or chunk profile name fallback). */
  name: string
  /** Where the profile or color signal was extracted from. */
  source: IccProfileSource
  /** Byte length of the ICC binary payload (0 for signaling-only chunks like cICP/nclx). */
  byteLength: number
  /** ICC version string (e.g. "2.1.0", "4.3.0") when binary header is present. */
  version: string | null
  /** Profile/Device class (e.g. "Display Device", "Output Device"). */
  profileClass: string | null
  /** Data color space (e.g. "RGB", "CMYK", "Grayscale"). */
  colorSpace: string | null
  /** Profile Connection Space (e.g. "XYZ", "Lab"). */
  pcs: string | null
  /** Rendering intent from header bytes 64..67. */
  renderingIntent: IccRenderingIntent | null
  /** Primary platform signature (e.g. "Apple", "Microsoft"). */
  platform: string | null
  /** Creator/manufacturer signature when printable. */
  creator: string | null
  /** Copyright tag string when present. */
  copyright: string | null
  /** Normalized gamut classification for UI badges and warnings. */
  gamut: IccGamutCategory
  /** Warning classification for non-sRGB profiles. */
  warningCode: IccWarningCode
  /** Raw uncompressed ICC profile bytes ready for `.icc` download. */
  rawBytes?: Uint8Array
}

export interface ColorProfileExtractionResult {
  format: IccContainerFormat
  iccProfile: IccProfileInfo | null
}
