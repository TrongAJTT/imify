/**
 * Shared theme configuration for Imify Studio UI components.
 * Enforces a Neutral Surface + Single Sky Accent design language.
 *
 * Semantic status colors (rose/amber/emerald) must ONLY be used for real
 * status feedback (errors, warnings, success), never for decorative chrome.
 */

/**
 * @deprecated Decorative multi-color themes ("blue" | "purple" | "amber" | "orange" | "pink")
 * are unified into the single Imify Studio neutral + sky accent palette.
 * New code should omit `colorTheme` or pass `"sky"`.
 */
export type ColorTheme = "blue" | "purple" | "amber" | "sky" | "orange" | "pink"

export type ThemeClasses = {
  icon: string
  hover?: string
  activeBg?: string
  activeBorder?: string
  activeText?: string
  // Accordion-specific classes (Flat Inspector hairline dividers)
  accordionLeftBorder?: string
  accordionOpenEdgeBorder?: string
  accordionContentBorder?: string
  // Sidebar-specific classes
  sidebarEdgeBorderHover?: string
  sidebarBgHover?: string
  // Radio & Card components
  radioActiveFull: string
  focusRing: string
  // Segmented control
  segmentActive: string
  // Grid icon selector
  gridActive: string
  // Slider card (neutral surface)
  sliderBorder: string
  sliderBg: string
  sliderText: string
  // Select chip
  chipActive: string
}

const STUDIO_THEME: ThemeClasses = {
  icon: "text-slate-500 dark:text-slate-400",
  hover: "hover:bg-slate-100/80 dark:hover:bg-slate-800/60",
  activeBg: "bg-sky-50/80 dark:bg-sky-500/10",
  activeBorder: "border-sky-500 dark:border-sky-500/70",
  activeText: "text-sky-700 dark:text-sky-300",
  // Flat Inspector hairline dividers (neutral)
  accordionLeftBorder: "border-l-slate-200/80 dark:border-l-slate-800/80",
  accordionOpenEdgeBorder: "border-slate-200/80 dark:border-slate-800/80",
  accordionContentBorder: "border-t-slate-200/80 dark:border-t-slate-800/80",
  // Sidebar compact row hover (neutral)
  sidebarEdgeBorderHover: "hover:border-slate-300 dark:hover:border-slate-700",
  sidebarBgHover: "hover:bg-slate-50/80 dark:hover:bg-slate-800/60",
  // Radio & Card components (single sky accent)
  radioActiveFull:
    "border-sky-500 bg-sky-50/80 text-sky-800 dark:border-sky-500/70 dark:bg-sky-500/10 dark:text-sky-200",
  focusRing: "focus-within:ring-sky-500/30",
  // Segmented control
  segmentActive:
    "bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 shadow-xs",
  // Grid icon selector
  gridActive:
    "border-sky-500 bg-sky-50/80 dark:bg-sky-500/15 text-sky-600 dark:text-sky-300",
  // Slider container (neutral surface, no rainbow tint)
  sliderBorder: "border-slate-200/80 dark:border-slate-800",
  sliderBg: "bg-slate-50/70 dark:bg-slate-900/40",
  sliderText: "text-slate-500 dark:text-slate-400",
  // Select chip
  chipActive:
    "border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-500/60 dark:bg-sky-500/15 dark:text-sky-300",
}

/**
 * Get unified Imify Studio theme classes.
 * Accepts legacy `ColorTheme` values for backwards compatibility and maps all
 * decorative variants to the single Neutral + Sky Accent design language.
 */
export function getThemeClasses(_theme: ColorTheme = "sky"): ThemeClasses {
  return STUDIO_THEME
}
