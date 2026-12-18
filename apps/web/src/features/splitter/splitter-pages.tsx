"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  SplitterPresetSelectView,
  SplitterSidebarShell,
  SplitterTab,
} from "@imify/features/splitter";
import {
  cloneSplitterPresetConfig,
  useSplitterPresetStore,
} from "@imify/stores/stores/splitter-preset-store";
import { useSplitterStore } from "@imify/stores/stores/splitter-store";
import { WorkspaceNotFoundState } from "@imify/ui";
import { WorkspaceLoadingState } from "@imify/features";
import { useWorkspaceSidebar } from "@/components/layout/workspace-layout";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { FeatureBreadcrumb } from "@imify/features/shared/feature-breadcrumb";
import { useWideSidebarGridEnabled } from "@/hooks/use-wide-sidebar-grid";
import { PresetNotFoundRedirectAction } from "@/features/presets/preset-not-found-redirect-action";
import { useTranslation } from "@imify/i18n/index";

import { useStoreHydration } from "@/hooks/use-store-hydration";
import { usePerformancePreferences } from "@/hooks/use-performance-preferences";
import { useWorkspaceHeaderSync } from "@/hooks/use-workspace-header-sync";

export function SplitterLandingPage() {
  const { t } = useTranslation(["splitter", "common"]);
  const enableWideSidebarGrid = useWideSidebarGridEnabled();
  const router = useRouter();
  const isHydrated = useStoreHydration(useSplitterPresetStore);
  const presets = useSplitterPresetStore((state) => state.presets);
  const ensureDefaultPreset = useSplitterPresetStore(
    (state) => state.ensureDefaultPreset,
  );
  const applyPreset = useSplitterPresetStore((state) => state.applyPreset);
  const saveCurrentPreset = useSplitterPresetStore(
    (state) => state.saveCurrentPreset,
  );
  const updatePresetMeta = useSplitterPresetStore(
    (state) => state.updatePresetMeta,
  );
  const deletePreset = useSplitterPresetStore((state) => state.deletePreset);
  const setPresetViewMode = useSplitterPresetStore(
    (state) => state.setPresetViewMode,
  );
  const splitSettings = useSplitterStore((state) => state.splitSettings);
  const exportSettings = useSplitterStore((state) => state.exportSettings);
  const applyPresetConfig = useSplitterStore(
    (state) => state.applyPresetConfig,
  );

  useWorkspaceSidebar(
    <SplitterSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />,
    t("common:aboutThisTool"),
  );

  useWorkspaceHeaderSync({
    section: "Image Splitter",
    breadcrumb: <FeatureBreadcrumb compact rootToolId="splitter" />,
  });

  useEffect(() => {
    if (!isHydrated) {
      return;
    }
    ensureDefaultPreset();

    setPresetViewMode("select");
  }, [ensureDefaultPreset, isHydrated, setPresetViewMode]);

  if (!isHydrated) {
    return <WorkspaceLoadingState />;
  }

  return (
    <SplitterPresetSelectView
      presets={presets}
      activePresetId={null}
      onOpenPreset={(id) => {
        const preset = presets.find((entry) => entry.id === id);
        if (!preset) return;
        applyPresetConfig(cloneSplitterPresetConfig(preset.config));
        applyPreset(id);
        router.push(`/splitter/work?id=${id}`);
      }}
      onCreatePreset={(name, color) => {
        const createdId = saveCurrentPreset({
          name,
          highlightColor: color,
          config: cloneSplitterPresetConfig({ splitSettings, exportSettings }),
        });
        router.push(`/splitter/work?id=${createdId}`);
      }}
      onUpdatePresetMeta={updatePresetMeta}
      onDeletePreset={deletePreset}
    />
  );
}

export function SplitterWorkPage({ presetId }: { presetId?: string }) {
  const { t } = useTranslation("common");
  const enableWideSidebarGrid = useWideSidebarGridEnabled();
  const performancePreferences = usePerformancePreferences();
  const router = useRouter();
  const isHydrated = useStoreHydration(useSplitterPresetStore);
  const presets = useSplitterPresetStore((state) => state.presets);
  const activePresetId = useSplitterPresetStore((state) => state.activePresetId);
  const ensureDefaultPreset = useSplitterPresetStore(
    (state) => state.ensureDefaultPreset,
  );
  const applyPreset = useSplitterPresetStore((state) => state.applyPreset);
  const setPresetViewMode = useSplitterPresetStore(
    (state) => state.setPresetViewMode,
  );
  const applyPresetConfig = useSplitterStore(
    (state) => state.applyPresetConfig,
  );
  const appliedPresetIdRef = useRef<string | null>(null);

  const preset = useMemo(() => {
    if (presetId) {
      return presets.find((entry) => entry.id === presetId) ?? null;
    }
    if (activePresetId) {
      const active = presets.find((entry) => entry.id === activePresetId);
      if (active) return active;
    }
    return presets[0] ?? null;
  }, [activePresetId, presetId, presets]);

  useWorkspaceSidebar(
    <SplitterSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />,
    `${t("common:toolSettings")} - ${t("splitter:title")}`,
  );

  useWorkspaceHeaderSync({
    section: "Image Splitter",
    breadcrumb: (
      <FeatureBreadcrumb
        compact
        rootToolId="splitter"
        activeLabel={preset?.name ?? null}
        onRootClick={() => router.push("/splitter")}
      />
    ),
  });

  useEffect(() => {
    if (!isHydrated || !preset) {
      return;
    }
    if (appliedPresetIdRef.current === preset.id) {
      return;
    }
    applyPresetConfig(cloneSplitterPresetConfig(preset.config));
    applyPreset(preset.id);
    setPresetViewMode("workspace");
    appliedPresetIdRef.current = preset.id;
  }, [applyPreset, applyPresetConfig, isHydrated, preset, setPresetViewMode]);

  if (!isHydrated) {
    return <WorkspaceLoadingState />;
  }

  if (!preset) {
    return (
      <WorkspaceNotFoundState
        title="Preset not found"
        message="This splitter preset id does not exist."
        action={
          <PresetNotFoundRedirectAction
            routeBase="/splitter"
            onBeforeRedirect={() => setPresetViewMode("select")}
          />
        }
      />
    );
  }

  return (
    <SplitterTab
      onRootClick={() => router.push("/splitter")}
      batchConcurrency={performancePreferences.batchConcurrency}
    />
  );
}
