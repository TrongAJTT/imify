import React from "react";
import { ImagePlus } from "lucide-react";
import type {
  LayoutResult,
  SplicingCanvasStyle,
  SplicingCaptionMode,
  SplicingImageItem,
  SplicingImageResize,
  SplicingImageStyle,
  SplicingLayoutConfig,
} from "./types";
import type { ResizeApplyTo } from "@imify/core/types";
import type { PreviewInteractionMode } from "@imify/ui";
import { CanvasPreview } from "./canvas-preview";
import { ImageStrip } from "./image-strip";
import { EmptyDropCard } from "@imify/ui";
import { COMMON_IMAGE_ACCEPT } from "../shared/image-file-utils";
import { WorkspaceCanvasLayout } from "../workspace-shell/workspace-canvas-layout";

import { useTranslation } from "@imify/i18n";

interface SplicingWorkspaceProps {
  hasImages: boolean;
  fileInputRef: React.RefObject<HTMLInputElement>;
  images: SplicingImageItem[];
  layoutConfig: SplicingLayoutConfig;
  canvasStyle: SplicingCanvasStyle;
  imageStyle: SplicingImageStyle;
  imageResize: SplicingImageResize;
  imageFitValue: number;
  imageApplyTo: ResizeApplyTo;
  previewInteractionMode: PreviewInteractionMode;
  previewQualityPercent: number;
  previewShowImageNumber: boolean;
  captionMode?: SplicingCaptionMode;
  captionTexts?: Record<string, string>;
  onCaptionTextChange?: (id: string, text: string) => void;
  onLayoutComputed: (layout: LayoutResult | null) => void;
  onPreviewRendered: (imageCount: number) => void;
  onPreviewSourcesProgress: (payload: {
    completed: number;
    total: number;
  }) => void;
  onPreviewNumberingProgress: (payload: {
    status: "processing" | "done";
    completed: number;
    total: number;
  }) => void;
  onOpenFilePicker: () => void;
  onDropFiles: (e: React.DragEvent) => void;
  onFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveImage: (id: string) => void;
  onReorderImage: (fromIndex: number, toIndex: number) => void;
  onAddMore: () => void;
  onPreviewQualityChange: (next: number) => void;
  onPreviewShowImageNumberChange: (next: boolean) => void;
  onPasteFiles?: (files: File[]) => void;
  onProcessUrls?: (urls: string[]) => Promise<void>;
}

export function SplicingWorkspace({
  hasImages,
  fileInputRef,
  images,
  layoutConfig,
  canvasStyle,
  imageStyle,
  imageResize,
  imageFitValue,
  imageApplyTo,
  previewInteractionMode,
  captionMode,
  captionTexts,
  onCaptionTextChange,
  onLayoutComputed,
  onPreviewRendered,
  onPreviewSourcesProgress,
  onPreviewNumberingProgress,
  onOpenFilePicker,
  onDropFiles,
  onFileInput,
  onRemoveImage,
  onReorderImage,
  onAddMore,
  onPasteFiles,
  onProcessUrls,
}: SplicingWorkspaceProps) {
  const { t } = useTranslation("splicing");

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={COMMON_IMAGE_ACCEPT}
        multiple
        className="hidden"
        onChange={onFileInput}
      />

      {!hasImages ? (
        <EmptyDropCard
          icon={<ImagePlus size={28} className="text-sky-500" />}
          iconWrapperClassName="bg-sky-100 dark:bg-sky-900/30 border-transparent shadow-none"
          title={t("workspace.dropZoneTitle")}
          subtitle={t("workspace.dropZoneSubtitle")}
          onDropFiles={(files) => {
            const event = {
              preventDefault: () => {},
              dataTransfer: { files },
            } as any;
            onDropFiles(event);
          }}
          onClick={onOpenFilePicker}
          onPasteFiles={onPasteFiles}
          onProcessUrls={onProcessUrls}
          allowMultipleUrls={true}
        />
      ) : (
        <WorkspaceCanvasLayout
          className="gap-4"
          footer={
            <ImageStrip
              images={images}
              onRemove={onRemoveImage}
              onReorder={onReorderImage}
              onAddMore={onAddMore}
              captionMode={captionMode}
              captionTexts={captionTexts}
              onCaptionTextChange={onCaptionTextChange}
              pinAddButtonRight
            />
          }
        >
          <div
            className="flex flex-1 min-h-0 flex-col"
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDropFiles}
          >
            <CanvasPreview
              images={images}
              layoutConfig={layoutConfig}
              canvasStyle={canvasStyle}
              imageStyle={imageStyle}
              imageResize={imageResize}
              fitValue={imageFitValue}
              imageApplyTo={imageApplyTo}
              previewInteractionMode={previewInteractionMode}
              onLayoutComputed={(layout) => onLayoutComputed(layout)}
              onPreviewRendered={onPreviewRendered}
              onPreviewSourcesProgress={onPreviewSourcesProgress}
              onNumberingProgress={onPreviewNumberingProgress}
            />
          </div>
        </WorkspaceCanvasLayout>
      )}
    </>
  );
}
