import React, { useCallback, useEffect, useMemo, useState } from "react";
import { SlidersHorizontal, Wand2 } from "lucide-react";

import {
  SegmentedControl,
  WorkspaceConfigSidebarPanel,
  type WorkspaceConfigSidebarItem,
} from "@imify/ui";
import { FormatAdvancedSettingsCard } from "./format-advanced-settings-card";
import { TargetFormatQualityCard } from "./target-format-quality-card";
import { ResizeCard } from "./resize-card";
import {
  type BatchWatermarkConfig,
  type BatchResizeMode,
  type BatchTargetFormat,
} from "@imify/stores/stores/batch-types";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { useWatermarkStore } from "@imify/stores/stores/watermark-store";
import { useTranslation } from "@imify/i18n";
import type { PerformancePreferences } from "./performance-preferences";
import { SharedRenamePatternDialog } from "../shared/rename-pattern-dialog";
import { PROCESSOR_NAMING_CONFIG } from "@imify/core";
import { BatchWatermarkDialog } from "./watermark-dialog";
import { BatchExportPanel } from "./batch-export-panel";
import { getFormatAdvancedLabel } from "./format-advanced-label";
import {
  buildTargetFormatQualityCardConfig,
  supportsTargetFormatQuality,
  supportsTargetFormatTinyMode,
} from "./target-format-state";
import { QuickEditSidebar } from "./quick-edit/quick-edit-sidebar";
import {
  hasAnyQuickEdits,
  useSingleQuickEditStore,
} from "./quick-edit/quick-edit-store";

interface BatchSetupSidebarPanelProps {
  performancePreferences: PerformancePreferences;
  onOpenSettings: () => void;
  enableWideSidebarGrid?: boolean;
  autoWideSidebarGridMinWidthPx?: number | null;
}

export function BatchSetupSidebarPanel({
  performancePreferences,
  onOpenSettings,
  enableWideSidebarGrid = false,
  autoWideSidebarGridMinWidthPx = null,
}: BatchSetupSidebarPanelProps) {
  const { t } = useTranslation("processor");
  const setupContext = useBatchStore((state) => state.setupContext);
  const isRunning = useBatchStore((state) => state.isRunning);
  const isTargetFormatQualityOpen = useBatchStore(
    (state) => state.isTargetFormatQualityOpen,
  );
  const isResizeOpen = useBatchStore((state) => state.isResizeOpen);
  const setIsTargetFormatQualityOpen = useBatchStore(
    (state) => state.setIsTargetFormatQualityOpen,
  );
  const setIsResizeOpen = useBatchStore((state) => state.setIsResizeOpen);
  const targetFormat = useBatchStore((state) => state.targetFormat);
  const quality = useBatchStore((state) => state.quality);
  const formatOptions = useBatchStore((state) => state.formatOptions);
  const resizeMode = useBatchStore((state) => state.resizeMode);
  const resizeValue = useBatchStore((state) => state.resizeValue);
  const resizeApplyTo = useBatchStore((state) => state.resizeApplyTo);
  const resizeWidth = useBatchStore((state) => state.resizeWidth);
  const resizeHeight = useBatchStore((state) => state.resizeHeight);
  const resizeAspectMode = useBatchStore((state) => state.resizeAspectMode);
  const resizeAspectRatio = useBatchStore((state) => state.resizeAspectRatio);
  const resizeAnchor = useBatchStore((state) => state.resizeAnchor);
  const resizeFitMode = useBatchStore((state) => state.resizeFitMode);
  const resizeContainBackground = useBatchStore(
    (state) => state.resizeContainBackground,
  );
  const resizeResamplingAlgorithm = useBatchStore(
    (state) => state.resizeResamplingAlgorithm,
  );
  const resizeSourceWidth = useBatchStore((state) => state.resizeSourceWidth);
  const resizeSourceHeight = useBatchStore((state) => state.resizeSourceHeight);
  const resizeSyncVersion = useBatchStore((state) => state.resizeSyncVersion);
  const resizeQuickStats = useBatchStore((state) => state.resizeQuickStats);
  const paperSize = useBatchStore((state) => state.paperSize);
  const dpi = useBatchStore((state) => state.dpi);
  const stripExif = useBatchStore((state) => state.stripExif);
  const fileNamePattern = useBatchStore((state) => state.fileNamePattern);
  const watermark = useWatermarkStore(
    (state) => state.contextWatermarks[setupContext],
  );
  const watermarkSavedId = useWatermarkStore(
    (state) => state.contextSavedIds[setupContext] ?? null,
  );

  const onTargetFormatChange = useBatchStore((state) => state.setTargetFormat);
  const onConcurrencyChange = useBatchStore((state) => state.setConcurrency);
  const onQualityChange = useBatchStore((state) => state.setQuality);
  const onJxlEffortChange = useBatchStore((state) => state.setJxlEffort);
  const onJxlLosslessChange = useBatchStore((state) => state.setJxlLossless);
  const onJxlProgressiveChange = useBatchStore(
    (state) => state.setJxlProgressive,
  );
  const onJxlEpfChange = useBatchStore((state) => state.setJxlEpf);
  const onWebpLosslessChange = useBatchStore((state) => state.setWebpLossless);
  const onWebpNearLosslessChange = useBatchStore(
    (state) => state.setWebpNearLossless,
  );
  const onWebpEffortChange = useBatchStore((state) => state.setWebpEffort);
  const onWebpSharpYuvChange = useBatchStore((state) => state.setWebpSharpYuv);
  const onWebpPreserveExactAlphaChange = useBatchStore(
    (state) => state.setWebpPreserveExactAlpha,
  );
  const onAvifSpeedChange = useBatchStore((state) => state.setAvifSpeed);
  const onAvifQualityAlphaChange = useBatchStore(
    (state) => state.setAvifQualityAlpha,
  );
  const onAvifLosslessChange = useBatchStore((state) => state.setAvifLossless);
  const onAvifSubsampleChange = useBatchStore(
    (state) => state.setAvifSubsample,
  );
  const onAvifTuneChange = useBatchStore((state) => state.setAvifTune);
  const onAvifHighAlphaQualityChange = useBatchStore(
    (state) => state.setAvifHighAlphaQuality,
  );
  const onMozJpegProgressiveChange = useBatchStore(
    (state) => state.setMozJpegProgressive,
  );
  const onMozJpegChromaSubsamplingChange = useBatchStore(
    (state) => state.setMozJpegChromaSubsampling,
  );
  const onIcoSizesChange = useBatchStore((state) => state.setIcoSizes);
  const onIcoGenerateWebIconKitChange = useBatchStore(
    (state) => state.setIcoGenerateWebIconKit,
  );
  const onIcoOptimizeInternalPngLayersChange = useBatchStore(
    (state) => state.setIcoOptimizeInternalPngLayers,
  );
  const onResizeModeChange = useBatchStore((state) => state.setResizeMode);
  const onResizeValueChange = useBatchStore((state) => state.setResizeValue);
  const onResizeApplyToChange = useBatchStore(
    (state) => state.setResizeApplyTo,
  );
  const onResizeWidthChange = useBatchStore((state) => state.setResizeWidth);
  const onResizeHeightChange = useBatchStore((state) => state.setResizeHeight);
  const onResizeAspectModeChange = useBatchStore(
    (state) => state.setResizeAspectMode,
  );
  const onResizeAspectRatioChange = useBatchStore(
    (state) => state.setResizeAspectRatio,
  );
  const onResizeAnchorChange = useBatchStore((state) => state.setResizeAnchor);
  const onResizeFitModeChange = useBatchStore(
    (state) => state.setResizeFitMode,
  );
  const onResizeContainBackgroundChange = useBatchStore(
    (state) => state.setResizeContainBackground,
  );
  const onResizeResamplingAlgorithmChange = useBatchStore(
    (state) => state.setResizeResamplingAlgorithm,
  );
  const onPaperSizeChange = useBatchStore((state) => state.setPaperSize);
  const onDpiChange = useBatchStore((state) => state.setDpi);
  const onStripExifChange = useBatchStore((state) => state.setStripExif);
  const onPngTinyModeChange = useBatchStore((state) => state.setPngTinyMode);
  const onPngCleanTransparentPixelsChange = useBatchStore(
    (state) => state.setPngCleanTransparentPixels,
  );
  const onPngAutoGrayscaleChange = useBatchStore(
    (state) => state.setPngAutoGrayscale,
  );
  const onPngDitheringLevelChange = useBatchStore(
    (state) => state.setPngDitheringLevel,
  );
  const onPngProgressiveInterlacedChange = useBatchStore(
    (state) => state.setPngProgressiveInterlaced,
  );
  const onPngOxiPngCompressionChange = useBatchStore(
    (state) => state.setPngOxiPngCompression,
  );
  const onBmpColorDepthChange = useBatchStore(
    (state) => state.setBmpColorDepth,
  );
  const onBmpDitheringLevelChange = useBatchStore(
    (state) => state.setBmpDitheringLevel,
  );
  const onTiffColorModeChange = useBatchStore(
    (state) => state.setTiffColorMode,
  );
  const onFileNamePatternChange = useBatchStore(
    (state) => state.setFileNamePattern,
  );
  const setContextWatermark = useWatermarkStore(
    (state) => state.setContextWatermark,
  );
  const [isRenameDialogOpen, setIsRenameDialogOpen] = useState(false);
  const [isWatermarkDialogOpen, setIsWatermarkDialogOpen] = useState(false);
  const [singleInspectorTab, setSingleInspectorTab] = useState<
    "export" | "quick_edit"
  >("export");
  const quickEditWorkspaceMode = useSingleQuickEditStore(
    (state) => state.workspaceMode,
  );
  const quickEditPresent = useSingleQuickEditStore((state) => state.present);
  const hasQuickEdits = hasAnyQuickEdits(quickEditPresent);
  const watermarkIsSaved = Boolean(watermarkSavedId);

  useEffect(() => {
    if (setupContext !== "single") return;
    if (
      quickEditWorkspaceMode === "crop" ||
      quickEditWorkspaceMode === "paint" ||
      quickEditWorkspaceMode === "blur"
    ) {
      setSingleInspectorTab("quick_edit");
    } else {
      setSingleInspectorTab("export");
    }
  }, [quickEditWorkspaceMode, setupContext]);

  const onWatermarkChange = useCallback(
    (value: BatchWatermarkConfig) => {
      setContextWatermark(setupContext, value);
    },
    [setContextWatermark, setupContext],
  );
  const supportsQuality = supportsTargetFormatQuality(targetFormat);
  const supportsTinyMode = supportsTargetFormatTinyMode(targetFormat);
  const supportsExif = ["jpg", "webp", "avif", "mozjpeg"].includes(
    targetFormat,
  );
  const isIcoTarget = targetFormat === "ico";
  const formatAdvancedLabel = useMemo(
    () => getFormatAdvancedLabel(targetFormat, t),
    [targetFormat, t],
  );

  const sidebarItems: WorkspaceConfigSidebarItem[] = [
    {
      id: "target-format-quality",
      label: t("exportFormatAndQuality"),
      columnSpan: 2,
      content: (
        <TargetFormatQualityCard
          cardLabel={t("exportFormatAndQuality")}
          targetFormat={targetFormat}
          quality={quality}
          formatConfig={buildTargetFormatQualityCardConfig(formatOptions)}
          supportsQuality={supportsQuality}
          supportsTinyMode={supportsTinyMode}
          onToggleWebIconKit={(v: boolean) => onIcoGenerateWebIconKitChange(v)}
          onIcoOptimizeInternalPngLayersChange={
            onIcoOptimizeInternalPngLayersChange
          }
          onIcoSizesChange={onIcoSizesChange}
          onTargetFormatChange={(nextValue: string) =>
            onTargetFormatChange(nextValue as BatchTargetFormat)
          }
          onQualityChange={onQualityChange}
          onAvifSpeedChange={onAvifSpeedChange}
          onJxlEffortChange={onJxlEffortChange}
          onJxlLosslessChange={onJxlLosslessChange}
          onWebpLosslessChange={onWebpLosslessChange}
          onWebpNearLosslessChange={onWebpNearLosslessChange}
          onWebpEffortChange={onWebpEffortChange}
          onPngTinyModeChange={onPngTinyModeChange}
          onPngDitheringLevelChange={onPngDitheringLevelChange}
          onBmpColorDepthChange={onBmpColorDepthChange}
          onBmpDitheringLevelChange={onBmpDitheringLevelChange}
          onTiffColorModeChange={onTiffColorModeChange}
          disabled={isRunning}
          isOpen={isTargetFormatQualityOpen}
          onOpenChange={setIsTargetFormatQualityOpen}
        />
      ),
    },
    {
      id: "format-advanced-settings",
      label: formatAdvancedLabel,
      content: (
        <FormatAdvancedSettingsCard
          targetFormat={targetFormat}
          disabled={isRunning}
          avif={{
            qualityAlpha: formatOptions.avif.qualityAlpha,
            lossless: formatOptions.avif.lossless,
            subsample: formatOptions.avif.subsample,
            tune: formatOptions.avif.tune,
            highAlphaQuality: formatOptions.avif.highAlphaQuality,
            onQualityAlphaChange: onAvifQualityAlphaChange,
            onLosslessChange: onAvifLosslessChange,
            onSubsampleChange: onAvifSubsampleChange,
            onTuneChange: onAvifTuneChange,
            onHighAlphaQualityChange: onAvifHighAlphaQualityChange,
          }}
          jxl={{
            progressive: formatOptions.jxl.progressive,
            epf: formatOptions.jxl.epf,
            onProgressiveChange: onJxlProgressiveChange,
            onEpfChange: onJxlEpfChange,
          }}
          mozjpeg={{
            progressive: formatOptions.mozjpeg.progressive,
            chromaSubsampling: formatOptions.mozjpeg.chromaSubsampling,
            onProgressiveChange: onMozJpegProgressiveChange,
            onChromaSubsamplingChange: onMozJpegChromaSubsamplingChange,
          }}
          png={{
            cleanTransparentPixels: formatOptions.png.cleanTransparentPixels,
            autoGrayscale: formatOptions.png.autoGrayscale,
            oxipngCompression: formatOptions.png.oxipngCompression,
            progressiveInterlaced: formatOptions.png.progressiveInterlaced,
            onCleanTransparentPixelsChange: onPngCleanTransparentPixelsChange,
            onAutoGrayscaleChange: onPngAutoGrayscaleChange,
            onOxiPngCompressionChange: onPngOxiPngCompressionChange,
            onProgressiveInterlacedChange: onPngProgressiveInterlacedChange,
          }}
          webp={{
            sharpYuv: formatOptions.webp.sharpYuv,
            preserveExactAlpha: formatOptions.webp.preserveExactAlpha,
            onSharpYuvChange: onWebpSharpYuvChange,
            onPreserveExactAlphaChange: onWebpPreserveExactAlphaChange,
          }}
        />
      ),
    },
    {
      id: "resize",
      label: t("resize"),
      content: (
        <ResizeCard
          resizeMode={resizeMode === "inherit" ? "none" : resizeMode}
          resizeValue={resizeValue}
          resizeApplyTo={resizeApplyTo}
          resizeWidth={resizeWidth}
          resizeHeight={resizeHeight}
          resizeAspectMode={resizeAspectMode}
          resizeAspectRatio={resizeAspectRatio}
          resizeFitMode={resizeFitMode}
          resizeContainBackground={resizeContainBackground}
          resamplingAlgorithm={resizeResamplingAlgorithm}
          resizeSourceWidth={resizeSourceWidth}
          resizeSourceHeight={resizeSourceHeight}
          resizeSyncVersion={resizeSyncVersion}
          resizeQuickStats={resizeQuickStats}
          paperSize={paperSize}
          dpi={dpi}
          onResizeModeChange={(mode) => {
            onResizeModeChange(mode as BatchResizeMode);

            if (mode === "change_width" || mode === "change_height") {
              onResizeValueChange(1280);
              return;
            }

            if (mode === "scale") {
              onResizeValueChange(100);
            }
          }}
          onResizeValueChange={onResizeValueChange}
          onResizeApplyToChange={onResizeApplyToChange}
          onResizeWidthChange={onResizeWidthChange}
          onResizeHeightChange={onResizeHeightChange}
          onResizeAspectModeChange={(mode) =>
            onResizeAspectModeChange(mode as any)
          }
          onResizeAspectRatioChange={(ratio) =>
            onResizeAspectRatioChange(String(ratio))
          }
          onResizeFitModeChange={(mode) => onResizeFitModeChange(mode as any)}
          onResizeContainBackgroundChange={onResizeContainBackgroundChange}
          onResamplingAlgorithmChange={onResizeResamplingAlgorithmChange}
          onPaperSizeChange={(size) => onPaperSizeChange(size as any)}
          onDpiChange={(d) => onDpiChange(d as any)}
          disabled={isRunning || isIcoTarget}
          isOpen={isResizeOpen}
          onOpenChange={setIsResizeOpen}
        />
      ),
    },
    {
      id: "export-settings",
      label: t("exportSettings"),
      columnSpan: 2,
      content: (
        <BatchExportPanel
          targetFormat={targetFormat}
          fileNamePattern={fileNamePattern}
          stripExif={stripExif}
          supportsExif={supportsExif}
          watermark={watermark}
          watermarkSaved={watermarkIsSaved}
          onFileRenamingClick={() => setIsRenameDialogOpen(true)}
          onStripExifChange={onStripExifChange}
          onWatermarkingClick={() => setIsWatermarkDialogOpen(true)}
          disabled={isRunning}
          isRunning={isRunning}
        />
      ),
    },
  ];

  return (
    <>
      {setupContext === "single" ? (
        <div className="space-y-0">
          <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
            <SegmentedControl
              value={singleInspectorTab}
              onChange={(tab) => setSingleInspectorTab(tab)}
              options={[
                {
                  value: "export",
                  label: t("quickEdit.tabExport"),
                  icon: <SlidersHorizontal size={12} />,
                },
                {
                  value: "quick_edit",
                  label: t("quickEdit.tabQuickEdit"),
                  icon: (
                    <span className="relative inline-flex items-center">
                      <Wand2 size={12} />
                      {hasQuickEdits ? (
                        <span className=" -right-1 -top-1 absolute h-1.5 w-1.5 rounded-full bg-sky-500" />
                      ) : null}
                    </span>
                  ),
                },
              ]}
              wrapperClassName="w-full"
              groupClassName="w-full grid grid-cols-2"
              buttonClassName="justify-center"
            />
          </div>
          {singleInspectorTab === "quick_edit" ? (
            <QuickEditSidebar disabled={isRunning} />
          ) : (
            <WorkspaceConfigSidebarPanel
              items={sidebarItems}
              twoColumn={enableWideSidebarGrid}
              autoTwoColumnMinWidthPx={autoWideSidebarGridMinWidthPx}
            />
          )}
        </div>
      ) : (
        <WorkspaceConfigSidebarPanel
          items={sidebarItems}
          twoColumn={enableWideSidebarGrid}
          autoTwoColumnMinWidthPx={autoWideSidebarGridMinWidthPx}
        />
      )}

      <SharedRenamePatternDialog
        isOpen={isRenameDialogOpen}
        onClose={() => setIsRenameDialogOpen(false)}
        onSave={onFileNamePatternChange}
        initialPattern={fileNamePattern}
        namingConfig={PROCESSOR_NAMING_CONFIG}
      />

      <BatchWatermarkDialog
        isOpen={isWatermarkDialogOpen}
        setupContext={setupContext}
        onClose={() => setIsWatermarkDialogOpen(false)}
        onSave={onWatermarkChange}
        initialConfig={watermark}
      />
    </>
  );
}
