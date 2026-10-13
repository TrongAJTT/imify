"use client";

import { useEffect } from "react";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";

export interface WorkspaceHeaderSyncOptions {
  section: string;
  breadcrumb: React.ReactNode;
  actions?: React.ReactNode;
  onBack?: () => void;
}

/**
 * Synchronises header section, actions, and breadcrumbs with the global header store.
 * Automatically cleans up and resets header state when unmounting.
 */
export function useWorkspaceHeaderSync({
  section,
  breadcrumb,
  actions = null,
  onBack,
}: WorkspaceHeaderSyncOptions): void {
  const setSection = useWorkspaceHeaderStore((state) => state.setSection);
  const setActions = useWorkspaceHeaderStore((state) => state.setActions);
  const setBreadcrumb = useWorkspaceHeaderStore((state) => state.setBreadcrumb);
  const setOnBack = useWorkspaceHeaderStore((state) => state.setOnBack);
  const resetHeader = useWorkspaceHeaderStore((state) => state.resetHeader);

  useEffect(() => {
    return () => {
      resetHeader();
    };
  }, [resetHeader]);

  useEffect(() => {
    setSection(section);
    setActions(actions);
    setBreadcrumb(breadcrumb);
    if (onBack) {
      setOnBack(onBack);
    }
  }, [actions, breadcrumb, onBack, section, setActions, setBreadcrumb, setOnBack, setSection]);
}
