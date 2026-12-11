import { useEffect } from "react";
import { SharedPdfStudioPage } from "@imify/features/pdf-studio";
import type {
  ImagesToPdfConfig,
  PdfStudioMode,
  PdfToImagesConfig,
} from "@imify/features/pdf-studio/types";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { FeatureBreadcrumb } from "@imify/features/shared/feature-breadcrumb";

export interface PdfStudioSidebarSnapshot {
  hasContent: boolean;
  mode: PdfStudioMode;
  imagesToPdfConfig: ImagesToPdfConfig;
  pdfToImagesConfig: PdfToImagesConfig;
  pdfFileName?: string;
  onImagesToPdfConfigChange: (config: ImagesToPdfConfig) => void;
  onPdfToImagesConfigChange: (config: PdfToImagesConfig) => void;
}

interface PdfStudioTabProps {
  onSidebarStateChange: (state: PdfStudioSidebarSnapshot) => void;
}

/**
 * PDF Studio tab: renders the shared page and mirrors its state upward so the
 * shell can host `PdfStudioSidebarShell` in the right configuration sidebar.
 */
export function PdfStudioTab({ onSidebarStateChange }: PdfStudioTabProps) {
  const setHeaderSection = useWorkspaceHeaderStore((state) => state.setSection);
  const setHeaderActions = useWorkspaceHeaderStore((state) => state.setActions);
  const setHeaderBreadcrumb = useWorkspaceHeaderStore(
    (state) => state.setBreadcrumb,
  );
  const resetHeader = useWorkspaceHeaderStore((state) => state.resetHeader);

  useEffect(() => {
    setHeaderSection("PDF Studio");
    setHeaderActions(null);
    setHeaderBreadcrumb(
      <FeatureBreadcrumb compact rootToolId="pdf-studio" />,
    );
    return () => resetHeader();
  }, [resetHeader, setHeaderActions, setHeaderBreadcrumb, setHeaderSection]);

  return (
    <SharedPdfStudioPage
      renderWorkspace={(props) => {
        useEffect(() => {
          onSidebarStateChange({
            hasContent: props.hasContent,
            mode: props.mode,
            imagesToPdfConfig: props.imagesToPdfConfig,
            pdfToImagesConfig: props.pdfToImagesConfig,
            pdfFileName: props.pdfFile?.name,
            onImagesToPdfConfigChange: props.onImagesToPdfConfigChange,
            onPdfToImagesConfigChange: props.onPdfToImagesConfigChange,
          });
        }, [
          props.hasContent,
          props.mode,
          props.imagesToPdfConfig,
          props.pdfToImagesConfig,
          props.pdfFile?.name,
          props.onImagesToPdfConfigChange,
          props.onPdfToImagesConfigChange,
          onSidebarStateChange,
        ]);

        return null;
      }}
    />
  );
}
