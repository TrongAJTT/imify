import React, { useCallback, useMemo, useState } from "react";
import { canSaveToDirectory, pickSaveDirectory } from "@imify/core/download-utils";
import {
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
  type SetupContext,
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
import { useProcessorContextConfig } from "./use-processor-context-config";

export interface BatchSetupSidebarPanelProps {
  context?: SetupContext;
  performancePreferences?: PerformancePreferences;
  onOpenSettings?: () => void;
  enableWideSidebarGrid?: boolean;
  autoWideSidebarGridMinWidthPx?: number | null;
}

function toShortFolderLabel(dirPath: string | null): string | null {
  if (!dirPath) return null;
  const normalized = dirPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = normalized.split("/").filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

export function BatchSetupSidebarPanel({
  context,
  enableWideSidebarGrid = false,
  autoWideSidebarGridMinWidthPx = null,
}: BatchSetupSidebarPanelProps) {
  const { t } = useTranslation("processor");
  const storeContext = useBatchStore((state) => state.setupContext);
  const resolvedContext = context ?? storeContext;
  const isRunning = useBatchStore((state) => state.isRunning);
  const batchDirectToFolder = useBatchStore((state) => state.batchDirectToFolder);
  const batchOutputDir = useBatchStore((state) => state.batchOutputDir);
  const setBatchDirectToFolder = useBatchStore(
    (state) => state.setBatchDirectToFolder,
  );
  const setBatchOutputDir = useBatchStore((state) => state.setBatchOutputDir);

  const { config, uiState, sourceState } =
    useProcessorContextConfig(resolvedContext);
  const {
    targetFormat,
    quality,
    formatOptions,
    resizeMode,
    resizeValue,
    resizeApplyTo,
    resizeWidth,
    resizeHeight,
    resizeAspectMode,
    resizeAspectRatio,
    resizeFitMode,
    resizeContainBackground,
    resizeResamplingAlgorithm,
    paperSize,
    dpi,
    stripExif,
    fileNamePattern,
  } = config;
  const { isTargetFormatQualityOpen, isResizeOpen } = uiState;
  const {
    width: resizeSourceWidth,
    height: resizeSourceHeight,
    syncVersion: resizeSyncVersion,
  } = sourceState;

  const resizeQuickStats = useBatchStore((state) => state.resizeQuickStats);
  const setIsTargetFormatQualityOpen = useBatchStore(
    (state) => state.setIsTargetFormatQualityOpen,
  );
  const setIsResizeOpen = useBatchStore((state) => state.setIsResizeOpen);

  const watermark = useWatermarkStore(
    (state) => state.contextWatermarks[resolvedContext],
  );
  const watermarkSavedId = useWatermarkStore(
    (state) => state.contextSavedIds[resolvedContext] ?? null,
  );

  const onTargetFormatChange = useBatchStore((state) => state.setTargetFormat);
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
  const watermarkIsSaved = Boolean(watermarkSavedId);

  const onWatermarkChange = useCallback(
    (value: BatchWatermarkConfig) => {
      setContextWatermark(resolvedContext, value);
    },
    [resolvedContext, setContextWatermark],
  );

  const handlePickOutputDirectory = useCallback(async () => {
    const selected = await pickSaveDirectory();
    if (selected) {
      setBatchOutputDir(selected);
    }
    return selected;
  }, [setBatchOutputDir]);

  const handleDirectToFolderChange = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        setBatchDirectToFolder(false);
        return;
      }
      if (!batchOutputDir) {
        const picked = await handlePickOutputDirectory();
        if (!picked) {
          setBatchDirectToFolder(false);
          return;
        }
      }
      setBatchDirectToFolder(true);
    },
    [batchOutputDir, handlePickOutputDirectory, setBatchDirectToFolder],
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
  const showDirectToFolder =
    resolvedContext === "batch" && canSaveToDirectory();
  const controlsDisabled = resolvedContext === "batch" && isRunning;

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
          disabled={controlsDisabled}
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
          disabled={controlsDisabled}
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
          disabled={controlsDisabled || isIcoTarget}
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
          showDirectToFolder={showDirectToFolder}
          directToFolderEnabled={batchDirectToFolder}
          outputDirectoryLabel={toShortFolderLabel(batchOutputDir)}
          onDirectToFolderChange={(enabled) => {
            void handleDirectToFolderChange(enabled);
          }}
          onPickOutputDirectory={() => {
            void handlePickOutputDirectory();
          }}
          disabled={controlsDisabled}
          isRunning={controlsDisabled}
        />
      ),
    },
  ];

  return (
    <>
      <WorkspaceConfigSidebarPanel
        items={sidebarItems}
        twoColumn={enableWideSidebarGrid}
        autoTwoColumnMinWidthPx={autoWideSidebarGridMinWidthPx}
      />

      <SharedRenamePatternDialog
        isOpen={isRenameDialogOpen}
        onClose={() => setIsRenameDialogOpen(false)}
        onSave={onFileNamePatternChange}
        initialPattern={fileNamePattern}
        namingConfig={PROCESSOR_NAMING_CONFIG}
      />

      <BatchWatermarkDialog
        isOpen={isWatermarkDialogOpen}
        setupContext={resolvedContext}
        onClose={() => setIsWatermarkDialogOpen(false)}
        onSave={onWatermarkChange}
        initialConfig={watermark}
      />
    </>
  );
}
