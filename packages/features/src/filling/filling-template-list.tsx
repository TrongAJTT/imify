import { useState } from "react";

import {
  TemplateMethodDialog,
  type TemplateCreationMethod,
} from "./template-method-dialog";
import { FillingTemplateListPanel } from "./template-list-panel";
import { useFillingStore } from "@imify/stores/stores/filling-store";
import type { FillingTemplate } from "./types";

interface FillingTemplateListProps {
  onRefresh: () => Promise<void>;
}

/**
 * Filling "select" step for tab-based shells: template list panel plus the
 * create-template method dialog, driving the filling store step machine.
 */
export function FillingTemplateList({ onRefresh }: FillingTemplateListProps) {
  const templates = useFillingStore((s) => s.templates);
  const sortMode = useFillingStore((s) => s.sortMode);
  const setSortMode = useFillingStore((s) => s.setSortMode);
  const setFillingStep = useFillingStore((s) => s.setFillingStep);
  const setActiveTemplateId = useFillingStore((s) => s.setActiveTemplateId);
  const setEditingTemplateId = useFillingStore((s) => s.setEditingTemplateId);
  const initFillStatesForTemplate = useFillingStore(
    (s) => s.initFillStatesForTemplate,
  );

  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  const handleCreated = (
    template: FillingTemplate,
    method: TemplateCreationMethod,
  ) => {
    if (method === "manual") {
      setEditingTemplateId(template.id);
      setFillingStep("create_manual");
      return;
    }

    if (method === "grid-design") {
      setActiveTemplateId(template.id);
      setEditingTemplateId(null);
      setFillingStep("create_grid_design");
      return;
    }

    setActiveTemplateId(template.id);
    setEditingTemplateId(null);
    setFillingStep("create_symmetric");
  };

  return (
    <>
      <FillingTemplateListPanel
        templates={templates}
        sortMode={sortMode}
        onSortModeChange={setSortMode}
        onCreate={() => setCreateDialogOpen(true)}
        onOpenTemplate={(template) => {
          setActiveTemplateId(template.id);
          initFillStatesForTemplate(template);
          setFillingStep("fill");
        }}
        onEditTemplate={(template) => {
          setEditingTemplateId(template.id);
          setFillingStep("create_manual");
        }}
        onRefresh={onRefresh}
      />

      <TemplateMethodDialog
        isOpen={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        onRefresh={onRefresh}
        onCreated={handleCreated}
      />
    </>
  );
}
