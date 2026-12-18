import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronsRight,
  FolderOutput,
} from "lucide-react";
import { useTranslation } from "@imify/i18n";
import {
  ExportSplitButton,
  type ExportSplitMode,
} from "../../shared/export-split-button";
import type { BatchSummary } from "./types";

interface BatchSummaryCardProps {
  summary: BatchSummary;
  successfulCount: number;
  savedToFolderCount?: number;
  supportsPdfExport?: boolean;
  targetFormat: string;
  reductionPercent: number;
  sourceTotalAfterRun: number;
  outputTotalAfterRun: number;
  formatBytes: (sizeInBytes: number) => string;
  isExporting: boolean;
  onDownloadAsZip: () => void;
  onDownloadIndividually: () => void;
  onMergeIntoPdf: () => void;
  onDownloadIndividualPdfs: () => void;
}

export function BatchSummaryCard(props: BatchSummaryCardProps) {
  const { t } = useTranslation(["processor", "common"]);
  const {
    summary,
    successfulCount,
    savedToFolderCount = 0,
    supportsPdfExport: supportsPdfExportProp,
    targetFormat,
    reductionPercent,
    sourceTotalAfterRun,
    outputTotalAfterRun,
    formatBytes,
    isExporting,
    onDownloadAsZip,
    onDownloadIndividually,
    onMergeIntoPdf,
    onDownloadIndividualPdfs,
  } = props;

  const supportsPdfExport =
    typeof supportsPdfExportProp === "boolean"
      ? supportsPdfExportProp
      : ["jpg", "png", "webp", "bmp"].includes(targetFormat.toLowerCase());

  const isFailed = summary.success === 0 && summary.failed > 0;
  const isCanceled = summary.canceled;
  const hasPartialErrors = summary.success > 0 && summary.failed > 0;
  const isSaved = reductionPercent >= 0;
  const totalCompletedCount = successfulCount + savedToFolderCount;

  const durationLabel = (summary.durationMs / 1000).toFixed(1);

  const tone = isFailed
    ? "rose"
    : isCanceled || hasPartialErrors || !isSaved
      ? "amber"
      : "emerald";

  const cardToneClasses =
    tone === "rose"
      ? "border-rose-200 dark:border-rose-800/50 bg-rose-50/50 dark:bg-rose-900/10"
      : tone === "amber"
        ? "border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-900/10"
        : "border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-900/10";

  const iconBgClass =
    tone === "rose"
      ? "bg-rose-500"
      : tone === "amber"
        ? "bg-amber-500"
        : "bg-emerald-500";

  const statusTitle = isFailed
    ? t("summaryCard.batchFailed")
    : isCanceled
      ? t("summaryCard.batchCanceled")
      : hasPartialErrors
        ? t("summaryCard.batchCompletedWithErrors")
        : t("summaryCard.batchCompleted");

  const statusSubtitle = isFailed
    ? t("summaryCard.failedSummary", {
        failed: summary.failed,
        duration: durationLabel,
      })
    : isCanceled
      ? t("summaryCard.canceledSummary", {
          success: summary.success,
          total: summary.total,
          duration: durationLabel,
        })
      : hasPartialErrors
        ? t("summaryCard.processedWithFailures", {
            success: summary.success,
            total: summary.total,
            failed: summary.failed,
            duration: durationLabel,
          })
        : t("summaryCard.processedStats", {
            count: summary.success,
            duration: durationLabel,
          });

  const StatusIcon = isFailed
    ? AlertCircle
    : isCanceled || hasPartialErrors
      ? AlertTriangle
      : Check;

  const handleExport = (mode: ExportSplitMode) => {
    if (mode === "zip") {
      onDownloadAsZip();
      return;
    }
    if (mode === "one_by_one") {
      onDownloadIndividually();
      return;
    }
    if (mode === "pdf") {
      onMergeIntoPdf();
      return;
    }
    onDownloadIndividualPdfs();
  };

  return (
    <div
      className={`rounded-lg border px-3.5 py-2.5 transition-colors duration-200 ${cardToneClasses}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white ${iconBgClass}`}
          >
            <StatusIcon size={16} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold leading-tight text-slate-900 dark:text-slate-100">
                {statusTitle}
              </span>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {statusSubtitle}
              </span>
            </div>
            {totalCompletedCount > 0 ? (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {formatBytes(sourceTotalAfterRun)}
                </span>
                <ChevronsRight
                  size={13}
                  className="text-slate-400 dark:text-slate-500"
                />
                <span
                  className={`font-semibold tabular-nums ${
                    isSaved
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {formatBytes(outputTotalAfterRun)}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    isSaved
                      ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400"
                      : "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
                  }`}
                >
                  {isSaved ? t("summaryCard.saved") : t("summaryCard.increased")}{" "}
                  {Math.abs(reductionPercent).toFixed(1)}%
                </span>
                {savedToFolderCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-white/80 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-slate-900/60 dark:text-emerald-300">
                    <FolderOutput size={12} />
                    {t("summaryCard.savedToFolderCount", {
                      count: savedToFolderCount,
                    })}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        {successfulCount > 0 ? (
          <div className="shrink-0">
            <ExportSplitButton
              onExport={handleExport}
              isLoading={isExporting}
              primaryMode="zip"
              oneByOneCount={successfulCount}
              showPdfOptions={supportsPdfExport}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
