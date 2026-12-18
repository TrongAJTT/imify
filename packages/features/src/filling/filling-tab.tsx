import { useCallback, useEffect, useMemo, useState } from "react";

import type { LayerGroup, VectorLayer } from "./types";
import { useFillingStore } from "@imify/stores/stores/filling-store";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { templateStorage } from "./template-storage";
import { SymmetricWorkspace } from "./symmetric-generator/workspace";
import { GridDesignWorkspace } from "./grid-designer/workspace";
import { useEditorContext } from "./editor-context";
import { FillingBreadcrumb } from "./filling-breadcrumb";
import { FillingTemplateList } from "./filling-template-list";
import { ManualEditorWorkspace } from "./edit/workspace";
import { FillWorkspace } from "./fill/workspace";

function synchronizeGroupsWithLayers(
  groups: LayerGroup[],
  layers: VectorLayer[],
): LayerGroup[] {
  const layerIdsByGroup = new Map<string, string[]>()

  for (const layer of layers) {
    if (!layer.groupId) {
      continue
    }

    const current = layerIdsByGroup.get(layer.groupId) ?? []
    current.push(layer.id)
    layerIdsByGroup.set(layer.groupId, current)
  }

  return groups
    .map((group) => ({
      ...group,
      layerIds: layerIdsByGroup.get(group.id) ?? [],
      combineAsConvexHull: Boolean(group.combineAsConvexHull),
    }))
    .filter((group) => group.layerIds.length > 0)
}

/**
 * Tab-based (non-routed) Image Filling flow: template list → manual editor /
 * grid designer / symmetric generator → fill workspace. Driven entirely by the
 * filling store step machine, so it works in shells without URL routing
 * (extension options page, desktop app).
 */
export function FillingTab() {
  const fillingStep = useFillingStore((s) => s.fillingStep)
  const templatesLoaded = useFillingStore((s) => s.templatesLoaded)
  const templates = useFillingStore((s) => s.templates)
  const activeTemplateId = useFillingStore((s) => s.activeTemplateId)
  const editingTemplateId = useFillingStore((s) => s.editingTemplateId)
  const setTemplates = useFillingStore((s) => s.setTemplates)
  const updateTemplate = useFillingStore((s) => s.updateTemplate)
  const navigateToSelect = useFillingStore((s) => s.navigateToSelect)
  const setFillingStep = useFillingStore((s) => s.setFillingStep)
  const setActiveTemplateId = useFillingStore((s) => s.setActiveTemplateId)
  const setEditingTemplateId = useFillingStore((s) => s.setEditingTemplateId)
  const setHeaderSection = useWorkspaceHeaderStore((s) => s.setSection)
  const setHeaderBreadcrumb = useWorkspaceHeaderStore((s) => s.setBreadcrumb)
  const setHeaderActions = useWorkspaceHeaderStore((s) => s.setActions)
  const resetHeader = useWorkspaceHeaderStore((s) => s.resetHeader)
  const [isSavingTemplate, setIsSavingTemplate] = useState(false)
  const {
    editorLayers,
    setEditorLayers,
    editorTextLayers,
    setEditorTextLayers,
    selectedLayerId,
    selectedLayerIds,
    selectedTextLayerId,
    setSelectedLayerId,
    setSelectedTextLayerId,
    toggleSelectedLayerId,
    setSelectedLayerIds,
    clearSelectedLayers,
    updateLayer,
    updateTextLayer,
    toggleGroupForSelected,
    editorGroups,
    setEditorGroups,
    canvasWidth,
    canvasHeight,
    setCanvasSize,
  } =
    useEditorContext()

  const loadTemplates = useCallback(async () => {
    const all = await templateStorage.getAll()
    setTemplates(all)
  }, [setTemplates])

  useEffect(() => {
    if (!templatesLoaded) {
      void loadTemplates()
    }
  }, [templatesLoaded, loadTemplates])

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === (editingTemplateId ?? activeTemplateId)) ?? null,
    [templates, editingTemplateId, activeTemplateId],
  )

  const handleSaveTemplate = useCallback(
    async (destination: "fill" | "list") => {
      if (!activeTemplate || fillingStep !== "create_manual" || isSavingTemplate) {
        return
      }

      setIsSavingTemplate(true)

      try {
        const normalizedGroups = synchronizeGroupsWithLayers(
          editorGroups,
          editorLayers,
        )

        const updatedTemplate = {
          ...activeTemplate,
          canvasWidth,
          canvasHeight,
          layers: editorLayers,
          textLayers: editorTextLayers,
          groups: normalizedGroups,
          updatedAt: Date.now(),
        }

        await templateStorage.save(updatedTemplate)
        updateTemplate(updatedTemplate)
        if (destination === "list") {
          navigateToSelect()
          return
        }
        setFillingStep("fill")
        setActiveTemplateId(updatedTemplate.id)
        setEditingTemplateId(null)
      } finally {
        setIsSavingTemplate(false)
      }
    },
    [
      activeTemplate,
      canvasHeight,
      canvasWidth,
      editorGroups,
      editorLayers,
      editorTextLayers,
      fillingStep,
      isSavingTemplate,
      setActiveTemplateId,
      setEditingTemplateId,
      setFillingStep,
      navigateToSelect,
      updateTemplate,
    ],
  )

  useEffect(() => {
    if (
      activeTemplate &&
      (fillingStep === "create_manual" ||
        fillingStep === "create_symmetric" ||
        fillingStep === "create_grid_design")
    ) {
      setEditorLayers(activeTemplate.layers)
      setEditorTextLayers(activeTemplate.textLayers ?? [])
      setEditorGroups(activeTemplate.groups ?? [])
      clearSelectedLayers()
      setCanvasSize(activeTemplate.canvasWidth, activeTemplate.canvasHeight)
    }
  }, [
    activeTemplate?.id,
    fillingStep,
    clearSelectedLayers,
    setCanvasSize,
    setEditorGroups,
    setEditorLayers,
    setEditorTextLayers,
  ])

  useEffect(() => {
    if (selectedLayerIds.length === 0) {
      if (selectedLayerId !== null) {
        setSelectedLayerId(null)
      }
      return
    }

    const validIds = selectedLayerIds.filter((id) =>
      editorLayers.some((layer) => layer.id === id),
    )
    if (validIds.length !== selectedLayerIds.length) {
      setSelectedLayerIds(validIds)
    }
  }, [
    editorLayers,
    selectedLayerId,
    selectedLayerIds,
    setSelectedLayerId,
    setSelectedLayerIds,
  ])

  useEffect(() => {
    setHeaderSection("Image Filling")
    setHeaderBreadcrumb(<FillingBreadcrumb compact />)
    setHeaderActions(null)

    return () => {
      resetHeader()
    }
  }, [resetHeader, setHeaderActions, setHeaderBreadcrumb, setHeaderSection])

  return (
    <div
      className={
        fillingStep === "select" ? "p-0" : "flex flex-1 min-h-0 flex-col"
      }
    >
      {fillingStep === "select" && <FillingTemplateList onRefresh={loadTemplates} />}

      {fillingStep === "create_manual" && activeTemplate && (
        <ManualEditorWorkspace
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          groups={editorGroups}
          layers={editorLayers}
          textLayers={editorTextLayers}
          selectedLayerId={selectedLayerId}
          selectedLayerIds={selectedLayerIds}
          selectedTextLayerId={selectedTextLayerId}
          onSelectLayer={setSelectedLayerId}
          onSelectTextLayer={setSelectedTextLayerId}
          onToggleLayerSelection={toggleSelectedLayerId}
          onSetSelectedLayers={setSelectedLayerIds}
          onClearSelection={clearSelectedLayers}
          onUpdateLayer={updateLayer}
          onUpdateTextLayer={updateTextLayer}
          onToggleGroupForSelected={toggleGroupForSelected}
          onSaveTemplate={handleSaveTemplate}
          isSavingTemplate={isSavingTemplate}
        />
      )}

      {fillingStep === "create_symmetric" && activeTemplate && (
        <SymmetricWorkspace
          template={activeTemplate}
          onRefresh={loadTemplates}
          onSaved={(savedTemplate, destination) => {
            if (destination === "list") {
              navigateToSelect()
              return
            }
            setFillingStep(destination === "edit" ? "create_manual" : "fill")
            setActiveTemplateId(savedTemplate.id)
            setEditingTemplateId(destination === "edit" ? savedTemplate.id : null)
          }}
        />
      )}

      {fillingStep === "create_grid_design" && activeTemplate && (
        <GridDesignWorkspace
          template={activeTemplate}
          onRefresh={loadTemplates}
          onSaved={(savedTemplate, destination) => {
            if (destination === "list") {
              navigateToSelect()
              return
            }
            setFillingStep(destination === "edit" ? "create_manual" : "fill")
            setActiveTemplateId(savedTemplate.id)
            setEditingTemplateId(destination === "edit" ? savedTemplate.id : null)
          }}
        />
      )}

      {fillingStep === "fill" && activeTemplate && (
        <FillWorkspace template={activeTemplate} />
      )}
    </div>
  )
}
