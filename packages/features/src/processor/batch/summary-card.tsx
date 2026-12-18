import React from "react";
import type { RefObject } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  Download,
  FileText,
  FolderOutput,
  Save,
  ChevronsRight,
} from "lucide-react";
import { Button, MutedText, Heading, Kicker } from "@imify/ui";
import { useTranslation } from "@imify/i18n";
import type { BatchExportAction, BatchSummary } from "./types";

interface BatchSummaryCardProps {
  summary: BatchSummary;
  successfulCount: number;
  savedToFolderCount?: number;
  canSaveToFolder?: boolean;
  supportsPdfExport?: boolean;
  targetFormat: string;
  reductionPercent: number;
  sourceTotalAfterRun: number;
  outputTotalAfterRun: number;
  formatBytes: (sizeInBytes: number) => string;
  isExporting: boolean;
  activeExportAction: BatchExportAction | null;
  isPdfSplitOpen: boolean;
  pdfSplitRef: RefObject<HTMLDivElement>;
  onDownloadAsZip: () => void;
  onSaveToFolder?: () => void;
  onDownloadIndividually: () => void;
  onMergeIntoPdf: () => void;
  onTogglePdfSplit: () => void;
  onDownloadIndividualPdfs: () => void;
}

export function BatchSummaryCard(props: BatchSummaryCardProps) {
  const { t } = useTranslation(["processor", "common"]);
  const {
    summary,
    successfulCount,
    savedToFolderCount = 0,
    canSaveToFolder = false,
    supportsPdfExport: supportsPdfExportProp,
    targetFormat,
    reductionPercent,
    sourceTotalAfterRun,
    outputTotalAfterRun,
    formatBytes,
    isExporting,
    activeExportAction,
    isPdfSplitOpen,
    pdfSplitRef,
    onDownloadAsZip,
    onSaveToFolder,
    onDownloadIndividually,
    onMergeIntoPdf,
    onTogglePdfSplit,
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

  const dividerClass =
    tone === "rose"
      ? "border-rose-200/80 dark:border-rose-800/60"
      : tone === "amber"
        ? "border-amber-200/80 dark:border-amber-800/60"
        : "border-emerald-200/80 dark:border-emerald-800/60";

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

  return (
    <div
      className={`rounded-xl border p-5 shadow-sm transition-colors duration-200 ${cardToneClasses}`}
    >
      <div className="flex items-center gap-3 mb-4">
        <div className={`p-2 text-white rounded-full shadow-sm ${iconBgClass}`}>
          <StatusIcon size={20} />
        </div>
        <div>
          <Heading className="text-lg leading-tight">{statusTitle}</Heading>
          <MutedText className="mt-0.5">{statusSubtitle}</MutedText>
        </div>
      </div>
      {totalCompletedCount > 0 ? (
        <>
          <div className={`my-4 border-t ${dividerClass}`} />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <Kicker>{t("common:result")}</Kicker>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase tracking-tighter ${
                    isSaved
                      ? "text-emerald-600 dark:text-emerald-500 bg-emerald-100 dark:bg-emerald-900/30"
                      : "text-amber-700 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30"
                  }`}
                >
                  {isSaved ? t("summaryCard.saved") : t("summaryCard.increased")}{" "}
                  {Math.abs(reductionPercent).toFixed(1)}%
                </span>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-xl font-bold text-slate-800 dark:text-slate-100">
                  {formatBytes(sourceTotalAfterRun)}
                </span>
                <ChevronsRight size={16} className="text-slate-500" />
                <span
                  className={`text-xl font-bold ${
                    isSaved
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {formatBytes(outputTotalAfterRun)}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {successfulCount > 0 ? (
                <>
                  <Button
                    variant="primary"
                    disabled={isExporting}
                    onClick={onDownloadAsZip}
                  >
                    <Download size={16} className="mr-2" />
                    {activeExportAction === "zip"
                      ? t("summaryCard.preparingZip")
                      : t("summaryCard.downloadZip", { count: successfulCount })}
                  </Button>
                  {canSaveToFolder && onSaveToFolder ? (
                    <Button
                      variant="secondary"
                      disabled={isExporting}
                      onClick={onSaveToFolder}
                    >
                      <FolderOutput size={16} className="mr-2" />
                      {activeExportAction === "folder"
                        ? t("summaryCard.savingToFolder")
                        : t("summaryCard.saveToFolder")}
                    </Button>
                  ) : null}
                  <Button
                    variant="secondary"
                    disabled={isExporting}
                    onClick={onDownloadIndividually}
                  >
                    <Save size={16} className="mr-2" />
                    {activeExportAction === "one_by_one"
                      ? t("summaryCard.exportingFiles")
                      : t("summaryCard.oneByOne")}
                  </Button>
                  {supportsPdfExport ? (
                    <div className="relative" ref={pdfSplitRef}>
                      <div className="inline-flex shadow-sm">
                        <Button
                          variant="secondary"
                          className="rounded-r-none border-r-0"
                          disabled={isExporting}
                          onClick={onMergeIntoPdf}
                        >
                          <FileText size={16} className="text-red-500 mr-2" />
                          {activeExportAction === "merge_pdf"
                            ? t("summaryCard.mergingPdf")
                            : t("summaryCard.mergeSinglePdf")}
                        </Button>
                        <Button
                          variant="secondary"
                          className="rounded-l-none px-2.5"
                          aria-label={t("summaryCard.openPdfOptions")}
                          disabled={isExporting}
                          onClick={onTogglePdfSplit}
                        >
                          <ChevronDown size={16} />
                        </Button>
                      </div>
                      {isPdfSplitOpen ? (
                        <div className="absolute right-0 z-10 mt-2 min-w-[220px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-1.5 flex flex-col">
                          <Button
                            variant="ghost"
                            className="w-full justify-start font-normal"
                            disabled={isExporting}
                            onClick={onDownloadIndividualPdfs}
                          >
                            {activeExportAction === "individual_pdf"
                              ? t("summaryCard.preparingIndividualPdfs")
                              : t("summaryCard.individualPdf", {
                                  count: successfulCount,
                                })}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : null}
              {savedToFolderCount > 0 ? (
                <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white/80 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-800/60 dark:bg-slate-900/60 dark:text-emerald-300">
                  <FolderOutput size={15} />
                  <span>
                    {t("summaryCard.savedToFolderCount", {
                      count: savedToFolderCount,
                    })}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
