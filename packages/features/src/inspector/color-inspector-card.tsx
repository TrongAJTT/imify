import React, { useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, Copy, Download, Palette } from "lucide-react";
import { saveBlobFile } from "@imify/core/download-utils";
import type { ColorInfo, PaletteColor, ColorDisplayFormat } from "./types";
import {
  buildGradientCss,
  buildScssVariables,
  buildTailwindConfig,
  checkContrast,
  generateCssVariables,
  getColorName,
  getSuggestedGradient,
} from "./index";
import { InfoSection, InfoRow } from "./info-section";
import { SegmentedControl, Tooltip } from "@imify/ui";
import { useInspectorStore } from "@imify/stores/stores/inspector-store";
import { useTranslation } from "@imify/i18n";

function formatColor(c: PaletteColor, format: ColorDisplayFormat): string {
  switch (format) {
    case "hex":
      return c.hex;
    case "rgb":
      return `rgb(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]})`;
    case "hsl":
      return `hsl(${c.hsl[0]}, ${c.hsl[1]}%, ${c.hsl[2]}%)`;
  }
}

function levelBadge(level: string) {
  const color =
    level === "AAA"
      ? "text-emerald-600 dark:text-emerald-400"
      : level === "AA"
        ? "text-sky-600 dark:text-sky-400"
        : level === "AA Large"
          ? "text-amber-600 dark:text-amber-400"
          : "text-red-500 dark:text-red-400";
  return <span className={`text-[10px] font-bold ${color}`}>{level}</span>;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const linearize = (value: number): number => {
    const normalized = value / 255;
    return normalized <= 0.04045
      ? normalized / 12.92
      : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };

  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function pairContrastRatio(
  foreground: PaletteColor,
  background: PaletteColor,
): number {
  const lumA = relativeLuminance(
    foreground.rgb[0],
    foreground.rgb[1],
    foreground.rgb[2],
  );
  const lumB = relativeLuminance(
    background.rgb[0],
    background.rgb[1],
    background.rgb[2],
  );
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

function bestPaletteWcagPair(palette: PaletteColor[]): {
  foreground: PaletteColor;
  background: PaletteColor;
  ratio: number;
  level: "AAA" | "AA" | "AA Large" | "Fail";
} | null {
  if (palette.length < 2) {
    return null;
  }

  let best: {
    foreground: PaletteColor;
    background: PaletteColor;
    ratio: number;
  } | null = null;

  for (let i = 0; i < palette.length; i += 1) {
    for (let j = i + 1; j < palette.length; j += 1) {
      const ratio = pairContrastRatio(palette[i], palette[j]);
      if (!best || ratio > best.ratio) {
        const fore =
          palette[i].hsl[2] > palette[j].hsl[2] ? palette[i] : palette[j];
        const back = fore === palette[i] ? palette[j] : palette[i];
        best = {
          foreground: fore,
          background: back,
          ratio,
        };
      }
    }
  }

  if (!best) {
    return null;
  }

  const level =
    best.ratio >= 7
      ? "AAA"
      : best.ratio >= 4.5
        ? "AA"
        : best.ratio >= 3
          ? "AA Large"
          : "Fail";

  return {
    foreground: best.foreground,
    background: best.background,
    ratio: best.ratio,
    level,
  };
}

function PaletteColorItem({
  c,
  format,
}: {
  c: PaletteColor;
  format: ColorDisplayFormat;
}) {
  const { t } = useTranslation("inspector");
  const [copied, setCopied] = useState(false);
  const formatted = formatColor(c, format);
  const name = getColorName(c.hsl);
  const contrast = checkContrast(c.rgb[0], c.rgb[1], c.rgb[2]);

  const contrastTooltip = (
    <div className="space-y-1.5">
      <div className="font-bold text-[11px]">{t("tooltips.contrastTitle")}</div>

      {/* Dòng 1: Test màu c.hex trên NỀN TỐI (Đen) */}
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center justify-center w-7 h-5 rounded text-[11px] font-bold bg-black" // Fix: Ép nền đen
          style={{ color: c.hex }} // Fix: Chữ mang màu đang test
        >
          Aa
        </span>
        <span className="text-[11px]">{t("tooltips.onDark")} &rarr;</span>
        {levelBadge(contrast.onBlack.level)}
        <span className="text-slate-400 text-[10px]">
          ({contrast.onBlack.ratio.toFixed(1)}:1)
        </span>
      </div>

      {/* Dòng 2: Test màu c.hex trên NỀN SÁNG (Trắng) */}
      <div className="flex items-center gap-2">
        <span
          className="inline-flex items-center justify-center w-7 h-5 rounded text-[11px] font-bold bg-white border border-slate-200" // Fix: Ép nền trắng
          style={{ color: c.hex }} // Fix: Chữ mang màu đang test
        >
          Aa
        </span>
        <span className="text-[11px]">{t("tooltips.onLight")} &rarr;</span>
        {levelBadge(contrast.onWhite.level)}
        <span className="text-slate-400 text-[10px]">
          ({contrast.onWhite.ratio.toFixed(1)}:1)
        </span>
      </div>
    </div>
  );

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  const copyLabel = t("tooltips.copyColor", { formatted });

  return (
    <div className="flex items-center gap-2.5 group">
      <Tooltip content={contrastTooltip} variant="wide1">
        <div
          className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-600 flex-shrink-0 shadow-sm cursor-help"
          style={{ backgroundColor: c.hex }}
        />
      </Tooltip>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1">
          <code className="text-xs font-mono text-slate-700 dark:text-slate-200 truncate">
            {formatted}
          </code>
          <Tooltip content={copyLabel}>
            <button
              type="button"
              onClick={handleCopy}
              className="p-0.5 rounded hover:bg-slate-200 dark:hover:bg-slate-600 transition-colors text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300"
              aria-label={copyLabel}
            >
              {copied ? (
                <Check size={11} className="text-emerald-500" />
              ) : (
                <Copy size={11} />
              )}
            </button>
          </Tooltip>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-slate-400 dark:text-slate-500">
            {c.percentage}%
          </span>
          <span className="text-[10px] text-slate-300 dark:text-slate-600">
            &middot;
          </span>
          <span className="text-[10px] text-slate-400 dark:text-slate-500 italic">
            {name}
          </span>
        </div>
      </div>
    </div>
  );
}

function ExportDropdown({ palette }: { palette: PaletteColor[] }) {
  const { t } = useTranslation("inspector");
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const copyWith = async (key: string, text: string | null) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      /* ignore */
    }
    setOpen(false);
  };

  const gradient = buildGradientCss(palette);

  const items: Array<{
    key: string;
    label: string;
    getValue: () => string | null;
  }> = [
    {
      key: "css",
      label: "CSS Variables (:root)",
      getValue: () => generateCssVariables(palette),
    },
    {
      key: "tailwind",
      label: "Tailwind Config (JS)",
      getValue: () => buildTailwindConfig(palette),
    },
    {
      key: "scss",
      label: "SCSS Variables ($var)",
      getValue: () => buildScssVariables(palette),
    },
    ...(gradient
      ? [
          {
            key: "gradient",
            label: "Gradient (background CSS)",
            getValue: () => gradient,
          },
        ]
      : []),
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-xs text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 transition-colors font-medium"
      >
        {t("exportPalette")}
        <ChevronDown
          size={12}
          className={`transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 bottom-full mb-1.5 z-50 min-w-[200px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1 overflow-hidden">
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => copyWith(item.key, item.getValue())}
                className="flex items-center justify-between gap-3 w-full px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors text-left"
              >
                <span>{item.label}</span>
                {copied === item.key ? (
                  <Check size={12} className="text-emerald-500 flex-shrink-0" />
                ) : (
                  <Copy
                    size={11}
                    className="text-slate-300 dark:text-slate-600 flex-shrink-0"
                  />
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function GradientPreview({ palette }: { palette: PaletteColor[] }) {
  const { t } = useTranslation("inspector");
  const [copied, setCopied] = useState(false);
  const suggestion = getSuggestedGradient(palette);
  const css = buildGradientCss(palette);
  if (!suggestion || !css) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(css);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mt-1 space-y-1.5">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
        {t("suggestedGradient")}
      </span>
      <button
        type="button"
        onClick={handleCopy}
        className="relative w-full h-9 rounded-md overflow-hidden border border-slate-200 dark:border-slate-700 group"
        style={{ background: suggestion.css }}
        title={css}
      >
        <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <span className="bg-black/50 text-white text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1">
            {copied ? <Check size={10} /> : <Copy size={10} />}
            {copied ? t("copied") : t("copyCss", { defaultValue: "Copy CSS" })}
          </span>
        </span>
      </button>
    </div>
  );
}

export function ColorInspectorCard({
  color,
  palette,
}: {
  color: ColorInfo;
  palette: PaletteColor[];
}) {
  const { t } = useTranslation("inspector");
  const colorFormat = useInspectorStore((s) => s.colorFormat);
  const setColorFormat = useInspectorStore((s) => s.setColorFormat);
  const [isOpen, setIsOpen] = useState(true);

  if (palette.length === 0 && !color) return null;

  const wcagPair = bestPaletteWcagPair(palette);
  const icc = color.iccProfile ?? null;

  const iccWarningMessage = (() => {
    const code = icc?.warningCode;
    if (code === "cmyk") return t("iccWarnings.cmyk");
    if (code === "display-p3") return t("iccWarnings.displayP3");
    if (code === "adobe-rgb") return t("iccWarnings.adobeRgb");
    if (code === "wide-gamut") return t("iccWarnings.wideGamut");
    return color.iccWarning;
  })();

  const handleDownloadIcc = async () => {
    if (!icc?.rawBytes || icc.rawBytes.byteLength === 0) return;
    const safeName = (icc.name || "profile")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const copy = new Uint8Array(icc.rawBytes.byteLength);
    copy.set(icc.rawBytes);
    const blob = new Blob([copy.buffer], {
      type: "application/vnd.iccprofile",
    });
    await saveBlobFile(blob, `${safeName || "profile"}.icc`);
  };

  const formatToggle =
    palette.length > 0 && isOpen ? (
      <div onClick={(e) => e.stopPropagation()}>
        <SegmentedControl
          value={colorFormat}
          onChange={setColorFormat}
          ariaLabel="Color format"
          colorTheme="sky"
          groupClassName="p-0.5"
          buttonClassName="px-2 py-0.5 text-[10px] font-bold uppercase"
          options={[
            { value: "hex", label: "HEX" },
            { value: "rgb", label: "RGB" },
            { value: "hsl", label: "HSL" },
          ]}
        />
      </div>
    ) : undefined;

  return (
    <InfoSection
      title={t("color")}
      icon={<Palette size={13} />}
      badge={formatToggle}
      collapsible={true}
      defaultOpen={true}
      onOpenChange={setIsOpen}
    >
      <div className="space-y-3">
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          <InfoRow label={t("colorSpace")} value={color.colorSpace} />
          {color.bitDepth !== null && (
            <InfoRow label={t("bitDepth")} value={`${color.bitDepth}-bit`} />
          )}
          <InfoRow
            label={t("alphaChannel")}
            value={color.hasAlpha ? t("privacyOn") : t("privacyOff")}
          />
          {color.chromaSubsampling && (
            <InfoRow label={t("subsampling")} value={color.chromaSubsampling} />
          )}
          <InfoRow
            label={t("iccProfile")}
            value={
              color.iccProfileName ? (
                <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                  <span>{color.iccProfileName}</span>
                  {icc && icc.gamut !== "unknown" ? (
                    <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {t(`gamutLabels.${icc.gamut}`)}
                    </span>
                  ) : null}
                </span>
              ) : (
                <span className="text-slate-400 dark:text-slate-500">
                  {t("iccNone")}
                </span>
              )
            }
          />
          {icc?.version ? (
            <InfoRow label={t("iccVersion")} value={`v${icc.version}`} mono />
          ) : null}
          {icc?.profileClass ? (
            <InfoRow label={t("iccClass")} value={icc.profileClass} />
          ) : null}
          {icc?.renderingIntent ? (
            <InfoRow label={t("iccRenderingIntent")} value={icc.renderingIntent} />
          ) : null}
          {icc && icc.byteLength > 0 ? (
            <InfoRow
              label={t("iccSize")}
              value={`${(icc.byteLength / 1024).toFixed(2)} KB`}
              mono
            />
          ) : null}
        </div>

        {icc?.rawBytes && icc.rawBytes.byteLength > 0 ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                void handleDownloadIcc();
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Download size={12} />
              <span>{t("iccDownload")}</span>
            </button>
          </div>
        ) : null}

        {iccWarningMessage ? (
          <div
            className={`flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11px] leading-relaxed ${
              icc?.warningCode === "cmyk"
                ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/30 dark:text-rose-300"
                : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/30 dark:text-amber-300"
            }`}
          >
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>{iccWarningMessage}</span>
          </div>
        ) : null}

        {palette.length > 0 && (
          <>
            <div className="border-t border-slate-100 dark:border-slate-700/50 pt-3">
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                {palette.map((c, i) => (
                  <PaletteColorItem key={i} c={c} format={colorFormat} />
                ))}
              </div>
            </div>

            <GradientPreview palette={palette} />

            {wcagPair && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {t("wcagAutoPair")}
                </span>
                <div className="rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div
                    className="px-3 py-2 text-xs font-semibold"
                    style={{
                      backgroundColor: wcagPair.background.hex,
                      color: wcagPair.foreground.hex,
                    }}
                  >
                    Sample Text Aa • {wcagPair.foreground.hex} on{" "}
                    {wcagPair.background.hex}
                  </div>
                  <div className="px-3 py-1.5 text-[10px] flex items-center justify-between bg-white dark:bg-slate-900/40">
                    <span className="text-slate-500 dark:text-slate-400">
                      {t("contrast")} {wcagPair.ratio.toFixed(2)}:1
                    </span>
                    {levelBadge(wcagPair.level)}
                  </div>
                </div>
              </div>
            )}

            <div className="pt-1 border-t border-slate-100 dark:border-slate-700/50">
              <ExportDropdown palette={palette} />
            </div>
          </>
        )}
      </div>
    </InfoSection>
  );
}
