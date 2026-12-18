import React, { useEffect, useState } from "react";
import { SlidersHorizontal, Wand2 } from "lucide-react";
import { SegmentedControl } from "@imify/ui";
import { useTranslation } from "@imify/i18n";
import {
  BatchSetupSidebarPanel,
  type BatchSetupSidebarPanelProps,
} from "./setup-sidebar-panel";
import { QuickEditSidebar } from "./quick-edit/quick-edit-sidebar";
import {
  hasAnyQuickEdits,
  useSingleQuickEditStore,
} from "./quick-edit/quick-edit-store";

export type SingleProcessorSidebarPanelProps = Omit<
  BatchSetupSidebarPanelProps,
  "context"
>;

/**
 * Single Processor inspector sidebar composing Export controls and Single-only Quick Edit tabs.
 */
export function SingleProcessorSidebarPanel(
  props: SingleProcessorSidebarPanelProps,
) {
  const { t } = useTranslation("processor");
  const [singleInspectorTab, setSingleInspectorTab] = useState<
    "export" | "quick_edit"
  >("export");
  const quickEditWorkspaceMode = useSingleQuickEditStore(
    (state) => state.workspaceMode,
  );
  const quickEditPresent = useSingleQuickEditStore((state) => state.present);
  const hasQuickEdits = hasAnyQuickEdits(quickEditPresent);

  useEffect(() => {
    if (
      quickEditWorkspaceMode === "crop" ||
      quickEditWorkspaceMode === "paint" ||
      quickEditWorkspaceMode === "blur"
    ) {
      setSingleInspectorTab("quick_edit");
    } else {
      setSingleInspectorTab("export");
    }
  }, [quickEditWorkspaceMode]);

  return (
    <div className="space-y-0">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95">
        <SegmentedControl
          value={singleInspectorTab}
          onChange={(tab) => setSingleInspectorTab(tab)}
          options={[
            {
              value: "export",
              label: t("quickEdit.tabExport"),
              icon: <SlidersHorizontal size={12} />,
            },
            {
              value: "quick_edit",
              label: t("quickEdit.tabQuickEdit"),
              icon: (
                <span className="relative inline-flex items-center">
                  <Wand2 size={12} />
                  {hasQuickEdits ? (
                    <span className="-right-1 -top-1 absolute h-1.5 w-1.5 rounded-full bg-sky-500" />
                  ) : null}
                </span>
              ),
            },
          ]}
          wrapperClassName="w-full"
          groupClassName="w-full grid grid-cols-2"
          buttonClassName="justify-center"
        />
      </div>
      {singleInspectorTab === "quick_edit" ? (
        <QuickEditSidebar />
      ) : (
        <BatchSetupSidebarPanel {...props} context="single" />
      )}
    </div>
  );
}
