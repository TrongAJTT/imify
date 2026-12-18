export type ImageFormat =
  | "jpg"
  | "png"
  | "webp"
  | "avif"
  | "jxl"
  | "bmp"
  | "ico"
  | "tiff"
  | "pdf"

export type SupportedDPI = 72 | 96 | 150 | 300 | 600

export type PaperSize = "A3" | "A4" | "A5" | "B5" | "Letter" | "Legal"

export type ResizeMode =
  | "inherit"
  | "fit_value"
  | "zoom_min"
  | "zoom_max"
  | "set_size"
  | "scale"
  | "paper_size"

export type ResizeApplyTo = "width" | "height" | "shortest" | "longest"

export type ResizeAspectMode = "free" | "original" | "fixed"
export type ResizeFitMode = "fill" | "cover" | "contain"
export type ResizeSizeAnchor = "width" | "height"
export type ResizeResamplingAlgorithm =
  | "browser-default"
  | "lanczos3"
  | "magic-kernel"
  | "hqx"

export interface ResizeConfig {
  mode: ResizeMode
  value?: number | PaperSize
  applyTo?: ResizeApplyTo
  dpi?: SupportedDPI
  width?: number
  height?: number
  aspectMode?: ResizeAspectMode
  aspectRatio?: string
  sizeAnchor?: ResizeSizeAnchor
  fitMode?: ResizeFitMode
  containBackground?: string
  resamplingAlgorithm?: ResizeResamplingAlgorithm
}

export interface IcoOptions {
  sizes: number[]
  generateWebIconKit?: boolean
  optimizeInternalPngLayers?: boolean
}

export interface PngCodecOptions {
  tinyMode?: boolean
  cleanTransparentPixels?: boolean
  autoGrayscale?: boolean
  dithering?: boolean
  ditheringLevel?: number
  progressiveInterlaced?: boolean
  oxipngCompression?: boolean
}

export type BmpColorDepth = 1 | 8 | 24 | 32

export interface BmpCodecOptions {
  colorDepth?: BmpColorDepth
  dithering?: boolean
  ditheringLevel?: number
}

export type JxlEpf = 0 | 1 | 2 | 3

export interface JxlCodecOptions {
  effort?: number
  lossless?: boolean
  progressive?: boolean
  epf?: JxlEpf
}

export interface AvifCodecOptions {
  speed?: number
  qualityAlpha?: number
  lossless?: boolean
  subsample?: AvifSubsample
  tune?: AvifTune
  highAlphaQuality?: boolean
}

export interface WebpCodecOptions {
  lossless?: boolean
  nearLossless?: number
  effort?: number
  sharpYuv?: boolean
  preserveExactAlpha?: boolean
}

export type MozJpegChromaSubsampling = 0 | 1 | 2

export interface MozJpegCodecOptions {
  enabled?: boolean
  progressive?: boolean
  chromaSubsampling?: MozJpegChromaSubsampling
}

export type TiffColorMode = "color" | "grayscale"

export interface TiffCodecOptions {
  colorMode?: TiffColorMode
}

export interface FormatCodecOptions {
  bmp?: BmpCodecOptions
  png?: PngCodecOptions
  jxl?: JxlCodecOptions
  avif?: AvifCodecOptions
  webp?: WebpCodecOptions
  mozjpeg?: MozJpegCodecOptions
  tiff?: TiffCodecOptions
  ico?: IcoOptions
}

export type AvifSubsample = 1 | 2 | 3

export type AvifTune = "auto" | "ssim" | "psnr"

export interface FormatConfig {
  id: string
  name: string
  format: ImageFormat
  enabled: boolean
  quality?: number
  formatOptions?: FormatCodecOptions
  resize: ResizeConfig
}

export type GlobalFormatsMap = Record<ImageFormat, FormatConfig>

export type MenuSortMode =
  | "global_then_custom"
  | "custom_then_global"
  | "name_a_to_z"
  | "name_z_to_a"
  | "name_length_asc"
  | "name_length_desc"
  | "most_used"

export interface ContextMenuSettings {
  sort_mode: MenuSortMode
  global_order_ids: string[]
  pinned_ids: string[]
  usage_counts: Record<string, number>
}

export interface ExtensionStorageState {
  global_formats: GlobalFormatsMap
  custom_formats: FormatConfig[]
  context_menu: ContextMenuSettings
}

export interface ConversionProgressPayload {
  id: string
  fileName: string
  targetFormat?: ImageFormat | "mozjpeg"
  status: "queued" | "processing" | "success" | "error"
  percent: number
  message?: string
}

export type ToastType = "notification" | "success" | "error" | "color-chip" | "warning"

export interface ToastPayload {
  id: string
  type: ToastType
  title: string
  message?: string
  duration?: number
  chipText?: string
  status?: ConversionProgressPayload["status"]
  percent?: number
}

export type RasterWatermarkType = "none" | "text" | "logo"

export type RasterWatermarkPosition =
  | "top-left"
  | "top-center"
  | "top-right"
  | "middle-left"
  | "center"
  | "middle-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"

export interface RasterWatermarkConfig {
  type: RasterWatermarkType
  position: RasterWatermarkPosition
  opacity: number
  paddingPx: number
  text: string
  textColor: string
  textScalePercent: number
  textRotationDeg?: number
  fontFamily?: string
  logoDataUrl?: string
  logoBlobId?: string
  /** Pre-resolved logo blob attached by callers to skip repeated IndexedDB/data-URL decoding in batch runs. */
  resolvedLogoBlob?: Blob
  /** Pre-resolved custom font blob attached by callers so workers can register the FontFace without IndexedDB. */
  resolvedFontBlob?: Blob
  logoScalePercent: number
  logoRotationDeg?: number
}

export const STORAGE_KEY = "imify_state"

export const STORAGE_VERSION = 1
