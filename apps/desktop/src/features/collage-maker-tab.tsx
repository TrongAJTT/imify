import { useCallback, useEffect, useState } from "react";
import { CollageMakerWorkspace } from "@imify/features/collage-maker/workspace";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { WorkspaceLoadingState } from "@imify/features";

interface CollageMakerTabProps {
  enableWideSidebarGrid: boolean;
  onSidebarChange: (sidebar: React.ReactNode, title?: string) => void;
}

/**
 * Quick Collage Maker tab: keeps the current stage in local state (web uses
 * the `?step=` query param instead) and forwards the stage-specific sidebar
 * to the shell's right configuration panel.
 */
export function CollageMakerTab({
  enableWideSidebarGrid,
  onSidebarChange,
}: CollageMakerTabProps) {
  const [mounted, setMounted] = useState(false);
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const resetHeader = useWorkspaceHeaderStore((state) => state.resetHeader);

  useEffect(() => {
    setMounted(true);
    return () => {
      resetHeader();
      onSidebarChange(null);
    };
  }, [onSidebarChange, resetHeader]);

  const handleStageChange = useCallback((nextStage: 1 | 2 | 3) => {
    setStage(nextStage);
  }, []);

  const handleSidebarChange = useCallback(
    (sidebar: React.ReactNode, title?: string) => {
      onSidebarChange(sidebar, title);
    },
    [onSidebarChange],
  );

  if (!mounted) {
    return <WorkspaceLoadingState />;
  }

  return (
    <CollageMakerWorkspace
      stage={stage}
      onStageChange={handleStageChange}
      onSidebarChange={handleSidebarChange}
      enableWideSidebarGrid={enableWideSidebarGrid}
    />
  );
}
