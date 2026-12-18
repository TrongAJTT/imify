import React from "react";
import type { RefObject } from "react";
import {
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

  const supportsPdfExport = ["jpg", "png", "webp", "bmp"].includes(
    targetFormat.toLowerCase(),
  );

  const isSaved = reductionPercent >= 0;
  const totalCompletedCount = successfulCount + savedToFolderCount;

  return (
    <div
      className={`rounded-xl border p-5 shadow-sm transition-colors duration-200 ${
        isSaved
          ? "border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/50 dark:bg-emerald-900/10"
          : "border-amber-200 dark:border-amber-800/50 bg-amber-50/50 dark:bg-amber-900/10"
      }`}
    >
      <div className="flex items-center gap-3 mb-4">
        <div
          className={`p-2 text-white rounded-full shadow-sm ${
            isSaved ? "bg-emerald-500" : "bg-amber-500"
          }`}
        >
          <Check size={20} />
        </div>
        <div>
          <Heading className="text-lg leading-tight">{t("summaryCard.batchCompleted")}</Heading>
          <MutedText className="mt-0.5">
            {t("summaryCard.processedStats", {
              count: summary.success,
              duration: (summary.durationMs / 1000).toFixed(1),
            })}
          </MutedText>
        </div>
      </div>
      {totalCompletedCount > 0 ? (
        <>
          <div
            className={`my-4 border-t ${
              isSaved
                ? "border-emerald-200/80 dark:border-emerald-800/60"
                : "border-amber-200/80 dark:border-amber-800/60"
            }`}
          />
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
                              : t("summaryCard.individualPdf", { count: successfulCount })}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : savedToFolderCount > 0 ? (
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
