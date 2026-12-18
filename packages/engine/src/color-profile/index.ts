export { extractColorProfile } from "./extract-icc-profile"
export { classifyIccGamut, parseIccProfileBytes } from "./icc-header-parser"
export type {
  ColorProfileExtractionResult,
  IccContainerFormat,
  IccGamutCategory,
  IccProfileInfo,
  IccProfileSource,
  IccRenderingIntent,
  IccWarningCode,
} from "./types"
