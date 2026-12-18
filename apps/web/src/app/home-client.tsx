"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { APP_ROUTES } from "@imify/core";
import {
  setPendingToolFile,
  StudioHomeDashboard,
  type FileHandoffTargetToolId,
} from "@imify/features";
import { getWorkspaceToolsMenuGroups } from "@imify/features/workspace-shell";
import type { PresetModuleType } from "@imify/features/shared/unified-preset-manager";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { useWorkspaceSettingsDialogStore } from "@imify/stores/stores/workspace-settings-dialog-store";
import { useTranslation } from "@imify/i18n";
import { buildToolEntryHref } from "@/features/presets/tool-entry-route";

export function HomeClient() {
  const router = useRouter();
  const { i18n } = useTranslation(["workspace"]);
  const [isMounted, setIsMounted] = useState(false);

  const resetHeader = useWorkspaceHeaderStore((s) => s.resetHeader);
  const openSettingsDialog = useWorkspaceSettingsDialogStore(
    (s) => s.openSettingsDialog,
  );

  useEffect(() => {
    setIsMounted(true);
    resetHeader();
    return () => {
      resetHeader();
    };
  }, [resetHeader]);

  const toolGroups = useMemo(
    () => getWorkspaceToolsMenuGroups(isMounted ? undefined : "en"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [i18n.language, isMounted],
  );

  const handleOpenTool = useCallback(
    (toolId: string, href?: string) => {
      router.push(
        buildToolEntryHref(toolId, href ?? APP_ROUTES.SINGLE_PROCESSOR),
      );
    },
    [router],
  );

  const handleOpenPreset = useCallback(
    (
      module: PresetModuleType,
      presetId: string,
      context?: "single" | "batch",
    ) => {
      const encodedId = encodeURIComponent(presetId);
      switch (module) {
        case "processor": {
          const base =
            context === "batch"
              ? APP_ROUTES.BATCH_PROCESSOR
              : APP_ROUTES.SINGLE_PROCESSOR;
          router.push(`${base}/work?id=${encodedId}`);
          return;
        }
        case "splitter":
          router.push(`${APP_ROUTES.SPLITTER}/work?id=${encodedId}`);
          return;
        case "splicing":
          router.push(`${APP_ROUTES.SPLICING}/work?id=${encodedId}`);
          return;
        case "pattern":
          router.push(`${APP_ROUTES.PATTERN_GENERATOR}/work?id=${encodedId}`);
          return;
      }
    },
    [router],
  );

  const handleDropImageForTool = useCallback(
    (file: File, targetToolId: FileHandoffTargetToolId) => {
      setPendingToolFile(targetToolId, file);
      if (targetToolId === "inspector") {
        router.push(APP_ROUTES.INSPECTOR);
        return;
      }
      const batchState = useBatchStore.getState();
      const targetPresetId =
        batchState.recentPresetIds.single ?? batchState.presets[0]?.id ?? null;
      if (targetPresetId) {
        router.push(
          `${APP_ROUTES.SINGLE_PROCESSOR}/work?id=${encodeURIComponent(targetPresetId)}`,
        );
        return;
      }
      router.push(
        buildToolEntryHref("single-processor", APP_ROUTES.SINGLE_PROCESSOR),
      );
    },
    [router],
  );

  return (
    <StudioHomeDashboard
      platform="web"
      toolGroups={toolGroups}
      onOpenTool={handleOpenTool}
      onOpenPreset={handleOpenPreset}
      onDropImageForTool={handleDropImageForTool}
      onOpenSettings={() => openSettingsDialog("general")}
    />
  );
}
