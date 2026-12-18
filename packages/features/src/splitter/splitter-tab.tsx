import React, { useCallback, useMemo, useRef, useState } from "react";
import { AlertTriangle, ImagePlus, Trash2, X } from "lucide-react";
import { useTranslation } from "@imify/i18n";
import { fetchRemoteImagesFromUrls } from "@imify/engine/converter/remote-image-import";
import { useSplitterStore } from "@imify/stores/stores/splitter-store";
import { useShortcutPreferences } from "@imify/stores/use-shortcut-preferences";
import {
  Button,
  EmptyDropCard,
  MutedText,
  PreviewInteractionModeToggle,
  Subheading,
  Tooltip,
  VisualHelpTooltip,
  type PreviewInteractionMode,
} from "@imify/ui";
import type { BatchConcurrencyPreference } from "../processor/performance-preferences";
import { ExportSplitButton } from "../shared/export-split-button";
import { ImageStrip } from "../shared/image-strip";
import { COMMON_IMAGE_ACCEPT } from "../shared/image-file-utils";
import {
  FEATURE_MEDIA_ASSET_PATHS,
  resolveFeatureMediaAssetUrl,
} from "../shared/media-assets";
import { useClipboardImageIntake } from "../shared/use-clipboard-image-intake";
import { useShortcutActions } from "../shared/use-shortcut-actions";
import { WorkspaceCanvasLayout } from "../workspace-shell/workspace-canvas-layout";
import { useSplitterExport } from "./hooks/use-splitter-export";
import { useSplitterPreview } from "./hooks/use-splitter-preview";
import { useSplitterQueue } from "./hooks/use-splitter-queue";
import { SplitterPreview } from "./splitter-preview";
import { SplitterWorkspaceShell } from "./splitter-workspace-shell";

const splitterGuideHelpVideo = resolveFeatureMediaAssetUrl(
  FEATURE_MEDIA_ASSET_PATHS.splitter.guideVisualControlWebm,
);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface SplitterTabProps {
  onRootClick?: () => void;
  batchConcurrency?: BatchConcurrencyPreference;
}

export function SplitterTab({
  onRootClick,
  batchConcurrency = "auto",
}: SplitterTabProps = {}) {
  const { t } = useTranslation("splitter");
  const splitSettings = useSplitterStore((state) => state.splitSettings);
  const setSplitSettings = useSplitterStore((state) => state.setSplitSettings);
  const exportSettings = useSplitterStore((state) => state.exportSettings);

  const [previewInteractionMode, setPreviewInteractionMode] =
    useState<PreviewInteractionMode>("idle");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { getShortcutLabel } = useShortcutPreferences();

  const {
    images,
    activeImage,
    setActiveImageId,
    mismatchWarningText,
    appendFiles,
    removeImage,
    clearAll,
    reorderImage,
  } = useSplitterQueue(exportSettings.format);

  const {
    previewPlan,
    previewPlanWarningText,
    isComputingPreview,
    setPreviewPlanWarningText,
  } = useSplitterPreview(activeImage, splitSettings);

  const estimatedExportFileCount = useMemo(() => {
    const slicesPerImage = Math.max(1, previewPlan?.rects.length ?? 1);
    return Math.max(1, images.length * slicesPerImage);
  }, [images.length, previewPlan?.rects.length]);

  const {
    isExporting,
    errorText,
    setErrorText,
    handleExportAction,
    cancelExport,
  } = useSplitterExport({
    images,
    splitSettings,
    exportSettings,
    estimatedExportFileCount,
    batchConcurrency,
    onWarning: setPreviewPlanWarningText,
  });

  const splitterPreviewShortcutsEnabled = images.length > 0;
  useShortcutActions([
    {
      actionId: "global.preview.pan_mode",
      enabled: splitterPreviewShortcutsEnabled,
      handler: () => setPreviewInteractionMode("pan"),
    },
    {
      actionId: "global.preview.zoom_mode",
      enabled: splitterPreviewShortcutsEnabled,
      handler: () => setPreviewInteractionMode("zoom"),
    },
    {
      actionId: "global.preview.idle_mode",
      enabled: splitterPreviewShortcutsEnabled,
      handler: () => setPreviewInteractionMode("idle"),
    },
  ]);

  const handleAppendFiles = useCallback(
    async (incomingFiles: File[]) => {
      const imported = await appendFiles(incomingFiles);
      if (imported) {
        setErrorText(null);
      }
    },
    [appendFiles, setErrorText],
  );

  useClipboardImageIntake({
    mode: "multiple",
    onImages: (files) => {
      void handleAppendFiles(files);
    },
  });

  const handleDropFiles = useCallback(
    (files: FileList | null) => {
      if (!files || files.length === 0) {
        return;
      }
      void handleAppendFiles(Array.from(files));
    },
    [handleAppendFiles],
  );

  const handleBasicGuideChange = useCallback(
    (axis: "x" | "y", sourceValue: number) => {
      if (!activeImage || splitSettings.mode !== "basic") {
        return;
      }

      const axisSize =
        axis === "x" ? activeImage.originalWidth : activeImage.originalHeight;
      if (axisSize <= 1) {
        return;
      }

      const safeSourceValue = clamp(sourceValue, 1, axisSize - 1);
      if (splitSettings.basicMethod === "count") {
        const nextCount = clamp(
          Math.round(axisSize / safeSourceValue),
          1,
          4096,
        );
        setSplitSettings(
          axis === "x" ? { countX: nextCount } : { countY: nextCount },
        );
        return;
      }

      if (splitSettings.basicMethod === "percent") {
        const nextPercent = clamp(
          Math.round((safeSourceValue / axisSize) * 100),
          1,
          100,
        );
        setSplitSettings(
          axis === "x" ? { percentX: nextPercent } : { percentY: nextPercent },
        );
        return;
      }

      const nextPixels = clamp(Math.round(safeSourceValue), 1, 100000);
      setSplitSettings(
        axis === "x" ? { pixelX: nextPixels } : { pixelY: nextPixels },
      );
    },
    [
      activeImage,
      setSplitSettings,
      splitSettings.basicMethod,
      splitSettings.mode,
    ],
  );

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) {
      return;
    }

    void handleAppendFiles(Array.from(files));
    event.currentTarget.value = "";
  };

  const openFilePicker = () => {
    fileInputRef.current?.click();
  };

  const handleClearAll = () => {
    clearAll();
    setErrorText(null);
  };

  const workspaceContent = (
    <div
      className={images.length === 0 ? "p-0" : "flex flex-1 min-h-0 flex-col"}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept={COMMON_IMAGE_ACCEPT}
        multiple
        className="hidden"
        onChange={handleFileInput}
      />

      {images.length === 0 ? (
        <EmptyDropCard
          icon={<ImagePlus size={28} className="text-sky-500" />}
          iconWrapperClassName="bg-sky-50 dark:bg-sky-500/15 border-transparent shadow-none"
          title={t("dropImagesToStartSplitting")}
          subtitle={t("supportsBatchSplitting")}
          onClick={openFilePicker}
          onDropFiles={handleDropFiles}
          onPasteFiles={handleAppendFiles}
          onProcessUrls={async (urls) => {
            const { files } = await fetchRemoteImagesFromUrls(urls);
            if (files.length) await handleAppendFiles(files);
          }}
          allowMultipleUrls={true}
        />
      ) : (
        <WorkspaceCanvasLayout
          className="gap-4"
          header={
            <div className="space-y-3">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Subheading className="truncate">
                      {t("workspaceTitle")}
                    </Subheading>
                    {splitSettings.mode === "basic" ? (
                      <VisualHelpTooltip
                        label={t("visualGuideControls")}
                        description={t("visualGuideDescription")}
                        webmSrc={splitterGuideHelpVideo}
                        buttonAriaLabel={t("visualGuideButtonAriaLabel")}
                        mediaAlt={t("visualGuideMediaAlt")}
                      />
                    ) : null}
                    {mismatchWarningText ? (
                      <Tooltip
                        label={t("dimensionMismatchLabel")}
                        content={mismatchWarningText}
                        variant="wide2"
                      >
                        <span className="inline-flex items-center">
                          <AlertTriangle
                            size={16}
                            className="shrink-0 text-rose-500 dark:text-rose-400"
                          />
                        </span>
                      </Tooltip>
                    ) : null}
                  </div>
                  <MutedText className="text-xs">
                    {images.length === 1
                      ? t("imageInQueue_one")
                      : t("imageInQueue_other", { count: images.length })}
                  </MutedText>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <PreviewInteractionModeToggle
                    mode={previewInteractionMode}
                    onChange={setPreviewInteractionMode}
                    zoomKeyHint={getShortcutLabel("global.preview.zoom_mode")}
                    panKeyHint={getShortcutLabel("global.preview.pan_mode")}
                    idleKeyHint={getShortcutLabel("global.preview.idle_mode")}
                  />
                  <div className="flex items-center gap-2">
                    {isExporting ? (
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={cancelExport}
                      >
                        <X size={14} />
                        {t("common:cancel", "Cancel")}
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={handleClearAll}
                      >
                        <Trash2 size={14} />
                        {t("clear")}
                      </Button>
                    )}
                    <ExportSplitButton
                      onExport={handleExportAction}
                      isLoading={isExporting}
                      primaryMode="zip"
                      oneByOneCount={estimatedExportFileCount}
                      showPdfOptions={false}
                    />
                  </div>
                </div>
              </div>

              {errorText ? (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-900/20 dark:text-rose-300">
                  {errorText}
                </div>
              ) : null}
            </div>
          }
          footer={
            <ImageStrip
              images={images}
              onRemove={removeImage}
              onReorder={reorderImage}
              onAddMore={openFilePicker}
              selectedImageId={activeImage?.id ?? null}
              onSelectImage={setActiveImageId}
              pinAddButtonRight
            />
          }
        >
          <SplitterPreview
            image={
              activeImage
                ? {
                    name: activeImage.file.name,
                    previewUrl: activeImage.previewUrl,
                    width: activeImage.originalWidth,
                    height: activeImage.originalHeight,
                  }
                : null
            }
            plan={previewPlan}
            warningText={previewPlanWarningText}
            onDropFiles={handleDropFiles}
            isComputing={isComputingPreview}
            previewInteractionMode={previewInteractionMode}
            splitSettings={splitSettings}
            onBasicGuideChange={handleBasicGuideChange}
          />
        </WorkspaceCanvasLayout>
      )}
    </div>
  );

  return (
    <SplitterWorkspaceShell
      onRootClick={onRootClick}
      workspace={workspaceContent}
    />
  );
}
