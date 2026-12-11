import { useEffect, useState } from "react";
import {
  SharedUpscalerPage,
  UpscalerDropZone,
  UpscalerWorkspace,
} from "@imify/features/upscaler";
import { useTranslation } from "@imify/i18n";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { FeatureBreadcrumb } from "@imify/features/shared/feature-breadcrumb";
import { WorkspaceLoadingState } from "@imify/features";
import { useImageUpscalerStore } from "@imify/stores/stores/image-upscaler-store";

function UpscalerHardwareNoticeCard() {
  const { t } = useTranslation("upscaler");
  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/80 p-4 dark:border-indigo-500/20 dark:bg-indigo-500/5">
      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
        {t("hardwareNotice.title")}
      </div>
      <div className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        <p>{t("hardwareNotice.item1")}</p>
        <p>{t("hardwareNotice.item2")}</p>
        <p>{t("hardwareNotice.item3")}</p>
      </div>
    </div>
  );
}

export function UpscalerTab() {
  const { t } = useTranslation("upscaler");
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(useImageUpscalerStore.persist.hasHydrated());
    const unsubStart = useImageUpscalerStore.persist.onHydrate(() =>
      setHydrated(false),
    );
    const unsubFinish = useImageUpscalerStore.persist.onFinishHydration(() =>
      setHydrated(true),
    );
    return () => {
      try {
        unsubStart();
      } catch {
        // Already unsubscribed.
      }
      try {
        unsubFinish();
      } catch {
        // Already unsubscribed.
      }
    };
  }, []);
  const setHeaderSection = useWorkspaceHeaderStore((state) => state.setSection);
  const setHeaderBreadcrumb = useWorkspaceHeaderStore(
    (state) => state.setBreadcrumb,
  );
  const resetHeader = useWorkspaceHeaderStore((state) => state.resetHeader);

  useEffect(() => {
    setHeaderSection(t("title"));
    setHeaderBreadcrumb(
      <FeatureBreadcrumb compact rootToolId="upscaler" />,
    );
    return () => resetHeader();
  }, [resetHeader, setHeaderBreadcrumb, setHeaderSection, t]);

  if (!hydrated) {
    return <WorkspaceLoadingState />;
  }

  return (
    <SharedUpscalerPage
      renderWorkspace={(props) => (
        <>
          {!props.sourceFile ? (
            <div className="space-y-4">
              <UpscalerDropZone
                onLoadFile={(file) => void props.onLoadFile(file)}
              />
              <UpscalerHardwareNoticeCard />
            </div>
          ) : props.sourceImageData ? (
            <UpscalerWorkspace
              sourceFile={props.sourceFile}
              sourceImageData={props.sourceImageData}
              resultImageData={props.resultImageData}
              isProcessing={props.isProcessing}
              progressPayload={props.progressPayload}
              onClear={props.onClear}
              onStartProcessing={props.onStartProcessing}
              modelId={props.modelId}
            />
          ) : null}
        </>
      )}
    />
  );
}
