import { useMemo } from "react";

import { useFillingStore } from "@imify/stores/stores/filling-store";
import { SymmetricSidebar } from "./symmetric-generator/sidebar";
import { GridDesignSidebar } from "./grid-designer/sidebar";
import { ManualEditorSidebar } from "./edit/sidebar";
import { useEditorContextSafe } from "./editor-context";
import { SidebarPanel } from "@imify/ui";
import { FillingInfoPanel } from "./filling-info-panel";
import { FillSidebar } from "./fill/sidebar";

interface FillingSidebarPanelProps {
  enableWideSidebarGrid?: boolean;
}

/**
 * Right configuration sidebar for the tab-based filling flow. Renders the
 * step-specific sidebar (overview info / fill / manual editor / symmetric /
 * grid design) based on the filling store step machine.
 */
export function FillingSidebarPanel({
  enableWideSidebarGrid = false,
}: FillingSidebarPanelProps) {
  const fillingStep = useFillingStore((s) => s.fillingStep);
  const templates = useFillingStore((s) => s.templates);
  const editingTemplateId = useFillingStore((s) => s.editingTemplateId);
  const activeTemplateId = useFillingStore((s) => s.activeTemplateId);
  const editorCtx = useEditorContextSafe();

  const activeTemplate = useMemo(
    () =>
      templates.find((t) => t.id === (editingTemplateId ?? activeTemplateId)) ??
      null,
    [templates, editingTemplateId, activeTemplateId],
  );

  if (fillingStep === "select") {
    return (
      <div className="flex flex-col gap-1">
        <SidebarPanel title="INFORMATION" childrenClassName="flex flex-col gap-3">
          <FillingInfoPanel />
        </SidebarPanel>
      </div>
    );
  }

  if (fillingStep === "fill" && activeTemplate) {
    return (
      <div className="flex flex-col gap-1">
        <FillSidebar
          template={activeTemplate}
          enableWideSidebarGrid={enableWideSidebarGrid}
        />
      </div>
    );
  }

  if (fillingStep === "create_manual" && activeTemplate && editorCtx) {
    return (
      <div className="flex flex-col gap-1">
        <ManualEditorSidebar
          layers={editorCtx.editorLayers}
          textLayers={editorCtx.editorTextLayers}
          groups={editorCtx.editorGroups}
          canvasWidth={editorCtx.canvasWidth}
          canvasHeight={editorCtx.canvasHeight}
          selectedLayerId={editorCtx.selectedLayerId}
          selectedLayerIds={editorCtx.selectedLayerIds}
          selectedTextLayerId={editorCtx.selectedTextLayerId}
          onLayersChange={editorCtx.setEditorLayers}
          onTextLayersChange={editorCtx.setEditorTextLayers}
          onGroupsChange={editorCtx.setEditorGroups}
          onCanvasSizeChange={editorCtx.setCanvasSize}
          onSelectLayer={editorCtx.setSelectedLayerId}
          onSelectTextLayer={editorCtx.setSelectedTextLayerId}
          onToggleLayerSelection={editorCtx.toggleSelectedLayerId}
          onClearSelection={editorCtx.clearSelectedLayers}
          enableWideSidebarGrid={enableWideSidebarGrid}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <SidebarPanel title="CONFIGURATION" childrenClassName="flex flex-col gap-3">
        {fillingStep === "create_symmetric" && activeTemplate && (
          <SymmetricSidebar template={activeTemplate} />
        )}
        {fillingStep === "create_grid_design" && activeTemplate && (
          <GridDesignSidebar template={activeTemplate} />
        )}
      </SidebarPanel>
    </div>
  );
}
