import React from "react"
import { FileImage, Ruler, Clock, Pipette } from "lucide-react"
import type { BasicInfo, DimensionInfo, ResolutionInfo, TimeInfo } from "./types"
import { formatFileSize } from "./format-utils"
import { useInspectorStore } from "@imify/stores/stores/inspector-store"
import { InfoSection, InfoRow } from "./info-section"
import { useTranslation } from "@imify/i18n"

interface BasicInfoCardProps {
  basic: BasicInfo
  dimensions: DimensionInfo
  resolution: ResolutionInfo | null
  time: TimeInfo
  imageUrl: string
}

export function BasicInfoCard({
  basic,
  dimensions,
  resolution,
  time,
  imageUrl,
}: BasicInfoCardProps) {
  const { t } = useTranslation("inspector")
  const setVisualAnalysisDialogOpen = useInspectorStore(
    (s) => s.setVisualAnalysisDialogOpen,
  )

  return (
    <div className="flex flex-col gap-3">
      <InfoSection
        title={t("fileInformation")}
        icon={<FileImage size={13} />}
        collapsible={false}
      >
        <div className="group relative mb-3">
          <button
            type="button"
            onClick={() => setVisualAnalysisDialogOpen(true)}
            className="flex w-full cursor-zoom-in items-center justify-center overflow-hidden rounded-md border border-slate-200/80 bg-slate-100/80 p-2 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700"
            title={t("clickPreviewToInspect")}
          >
            <img
              src={imageUrl}
              alt={basic.fileName}
              className="rounded object-contain"
              style={{ maxHeight: 260, maxWidth: "100%" }}
            />
          </button>

          <button
            type="button"
            onClick={() => setVisualAnalysisDialogOpen(true)}
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-slate-900/75 px-2.5 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm transition-colors hover:bg-slate-900/90"
            title={t("openVisualAnalysis")}
            aria-label={t("inspectPixels")}
          >
            <Pipette size={13} />
            <span>{t("inspectPixels")}</span>
          </button>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          <InfoRow label={t("fileName")} value={basic.fileName} />
          <InfoRow label={t("format")} value={basic.format} />
          <InfoRow label={t("mimeType")} value={basic.mimeType} mono />
          <InfoRow label={t("fileSize")} value={formatFileSize(basic.fileSize)} />
        </div>
      </InfoSection>

      <InfoSection
        title={t("dimensions")}
        icon={<Ruler size={13} />}
        collapsible={false}
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          <InfoRow
            label={t("size")}
            value={`${dimensions.width} × ${dimensions.height} px`}
          />
          <InfoRow label={t("megapixels")} value={`${dimensions.megapixels} MP`} />
          <InfoRow label={t("aspectRatio")} value={dimensions.aspectRatio} />
          <InfoRow
            label={t("orientation")}
            value={
              dimensions.orientation.charAt(0).toUpperCase() +
              dimensions.orientation.slice(1)
            }
          />
          {resolution && (
            <>
              <InfoRow
                label={t("xResolution")}
                value={`${resolution.xDpi} ${resolution.unit}`}
              />
              <InfoRow
                label={t("yResolution")}
                value={`${resolution.yDpi} ${resolution.unit}`}
              />
            </>
          )}
        </div>
        {dimensions.matchedStandards.length > 0 && (
          <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800/70">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t("matchingStandards")}
            </span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {dimensions.matchedStandards.map((std) => (
                <span
                  key={std}
                  className="inline-block rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300"
                >
                  {std}
                </span>
              ))}
            </div>
          </div>
        )}
      </InfoSection>

      <InfoSection
        title={t("dateTime")}
        icon={<Clock size={13} />}
        collapsible={false}
      >
        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          <InfoRow
            label={t("lastModified")}
            value={time.lastModified.toLocaleString()}
          />
          {(time.exifDateTimeOriginal || time.exifDateTime) && (
            <InfoRow
              label={t("createdExif")}
              value={time.exifDateTimeOriginal ?? time.exifDateTime ?? ""}
            />
          )}
          {time.exifDateTime && (
            <InfoRow label={t("exifDateTime")} value={time.exifDateTime} />
          )}
          {time.exifDateTimeDigitized && (
            <InfoRow
              label={t("dateDigitized")}
              value={time.exifDateTimeDigitized}
            />
          )}
        </div>
      </InfoSection>
    </div>
  )
}
