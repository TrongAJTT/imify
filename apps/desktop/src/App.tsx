import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { bootstrapDesktopEngine } from "./adapters/desktop-engine-adapter";
import { installDesktopNavigationAdapter } from "./adapters/desktop-navigation-adapter";
import { installDesktopSaveAdapter } from "./adapters/desktop-save-adapter";
import { initI18n, useTranslation } from "@imify/i18n";
import {
  AboutDialog,
  AssetManagementDialog,
  AttributionDialog,
  BatchSetupSidebarPanel,
  getDesktopSidebarToolGroups,
  GlobalModalsHost,
  ProcessorWorkspaceShell,
  WorkspaceOptionsHeader,
  WorkspaceSettingsDialog,
  WorkspaceLoadingState,
  renderWorkspaceToolIcon,
  FillingTab,
  FillingSidebarPanel,
} from "@imify/features";
import { EditorProvider } from "@imify/features/filling/editor-context";
import { ProcessorSidebarShell as SharedProcessorSidebarShell } from "@imify/features/processor/processor-sidebar-shell";
import { BatchProcessorWorkspace } from "@imify/features/processor/batch";
import { SplicingTab, SplicingSidebarShell } from "@imify/features/splicing";
import { SplitterTab, SplitterSidebarShell } from "@imify/features/splitter";
import { PatternTab, PatternSidebarShell, PatternWorkspaceShell } from "@imify/features/pattern";
import { DiffcheckerSidebarShell } from "@imify/features/diffchecker";
import { InspectorSidebarShell } from "@imify/features/inspector";
import {
  SharedQrGeneratorPage,
  QrGeneratorWorkspace,
  QrGeneratorSidebarShell,
} from "@imify/features/qr-generator";
import {
  SharedQrReaderPage,
  QrReaderWorkspace,
  QrReaderSidebarShell,
} from "@imify/features/qr-reader";
import { PdfStudioSidebarShell } from "@imify/features/pdf-studio";
import { BackgroundRemoverSidebarShell } from "@imify/features/background-removal";
import { UpscalerSidebarShell } from "@imify/features/upscaler";
import { Tooltip } from "@imify/ui";
import { FeatureBreadcrumb } from "@imify/features/shared/feature-breadcrumb";
import {
  CONFIGURATION_SIDEBAR_MAX_PERCENT,
  getConfigurationSidebarWidthPx,
  getNavigationSidebarWidthPx,
} from "@imify/features/workspace-shell";
import {
  DEFAULT_PREFER_RECENT_PRESET_ENTRY,
  normalizePreferRecentPresetEntry,
  PREFER_RECENT_PRESET_ENTRY_KEY,
} from "@imify/core";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { useSplitterPresetStore } from "@imify/stores/stores/splitter-preset-store";
import { useSplicingPresetStore } from "@imify/stores/stores/splicing-preset-store";
import { usePatternPresetStore } from "@imify/stores/stores/pattern-preset-store";
import { useSplicingStore } from "@imify/stores/stores/splicing-store";
import { useFontStore } from "@imify/stores/stores/font-store";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { useWorkspaceSettingsDialogStore } from "@imify/stores/stores/workspace-settings-dialog-store";
import { useDesktopDarkMode } from "./hooks/use-desktop-dark-mode";
import {
  persistPerformancePreferences,
  usePerformancePreferences,
} from "./hooks/use-performance-preferences";
import { useWorkspaceLayoutPreferences } from "./hooks/use-layout-preferences";
import { SingleProcessorTab } from "./features/single-processor-tab";
import { InspectorTab } from "./features/inspector-tab";
import { DiffcheckerTab } from "./features/diffchecker-tab";
import {
  PdfStudioTab,
  type PdfStudioSidebarSnapshot,
} from "./features/pdf-studio-tab";
import { UpscalerTab } from "./features/upscaler-tab";
import { BackgroundRemoverTab } from "./features/background-remover-tab";
import { CollageMakerTab } from "./features/collage-maker-tab";
import { TabButton } from "./components/tab-button";

const DESKTOP_DEFAULT_TOOL_KEY = "imify_desktop_default_tool";
const DESKTOP_NAV_COLLAPSED_KEY = "imify_desktop_nav_collapsed";

type DesktopToolId =
  | "single-processor"
  | "batch-processor"
  | "splicing"
  | "splitter"
  | "filling"
  | "collage-maker"
  | "pattern-generator"
  | "diffchecker"
  | "inspector"
  | "pdf-studio"
  | "background-remover"
  | "upscaler"
  | "qr-generator"
  | "qr-reader";

const DEFAULT_TOOL: DesktopToolId = "single-processor";

function readDefaultTool(): DesktopToolId {
  try {
    const raw = window.localStorage.getItem(DESKTOP_DEFAULT_TOOL_KEY);
    if (raw && raw !== "context-menu" && raw !== "seo-audit") {
      return raw as DesktopToolId;
    }
  } catch {
    // Ignore read failures.
  }
  return DEFAULT_TOOL;
}

function readNavCollapsed(): boolean {
  try {
    return window.localStorage.getItem(DESKTOP_NAV_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

function readPreferRecentPresetEntry(): boolean {
  try {
    const raw = window.localStorage.getItem(PREFER_RECENT_PRESET_ENTRY_KEY);
    if (raw == null) {
      return DEFAULT_PREFER_RECENT_PRESET_ENTRY;
    }
    return normalizePreferRecentPresetEntry(JSON.parse(raw));
  } catch {
    return DEFAULT_PREFER_RECENT_PRESET_ENTRY;
  }
}

function persistPreferRecentPresetEntry(value: boolean): void {
  try {
    window.localStorage.setItem(
      PREFER_RECENT_PRESET_ENTRY_KEY,
      JSON.stringify(value),
    );
  } catch {
    // Ignore persistence failures.
  }
}

export function App() {
  const [isReady, setIsReady] = useState(false);
  const [activeTool, setActiveTool] = useState<DesktopToolId>(DEFAULT_TOOL);
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  const [isAboutDialogOpen, setIsAboutDialogOpen] = useState(false);
  const [isAttributionDialogOpen, setIsAttributionDialogOpen] = useState(false);
  const [isAssetDialogOpen, setIsAssetDialogOpen] = useState(false);
  const [pdfSidebar, setPdfSidebar] = useState<PdfStudioSidebarSnapshot | null>(
    null,
  );
  const [collageSidebar, setCollageSidebar] = useState<React.ReactNode | null>(
    null,
  );
  const [preferRecentPresetEntry, setPreferRecentPresetEntry] = useState(
    () => readPreferRecentPresetEntry(),
  );

  const { isDark, toggleDarkMode } = useDesktopDarkMode();
  const performancePreferences = usePerformancePreferences();
  const {
    layoutPreferences,
    enableWideSidebarGrid,
    onChangeNavigationSidebarLevel,
    onChangeConfigurationSidebarLevel,
  } = useWorkspaceLayoutPreferences();

  const { i18n: i18nInstance } = useTranslation("workspace");

  const isSettingsDialogOpen = useWorkspaceSettingsDialogStore(
    (state) => state.isOpen,
  );
  const settingsDialogInitialTab = useWorkspaceSettingsDialogStore(
    (state) => state.initialTab,
  );
  const openSettingsDialog = useWorkspaceSettingsDialogStore(
    (state) => state.openSettingsDialog,
  );
  const closeSettingsDialog = useWorkspaceSettingsDialogStore(
    (state) => state.closeSettingsDialog,
  );
  const setHeaderSection = useWorkspaceHeaderStore((state) => state.setSection);
  const setHeaderActions = useWorkspaceHeaderStore((state) => state.setActions);
  const setHeaderBreadcrumb = useWorkspaceHeaderStore(
    (state) => state.setBreadcrumb,
  );
  const resetHeader = useWorkspaceHeaderStore((state) => state.resetHeader);
  const isBatchStoreRehydrated = useBatchStore(
    (store) => (store as unknown as { _hasHydrated?: boolean })._hasHydrated,
  );

  const loadInstalledFonts = useFontStore((state) => state.loadInstalledFonts);
  const setPreviewQualityPercent = useSplicingStore(
    (store) => store.setPreviewQualityPercent,
  );

  useEffect(() => {
    bootstrapDesktopEngine();
    initI18n();
    setIsReady(true);
  }, []);

  useEffect(() => {
    loadInstalledFonts();
  }, [loadInstalledFonts]);

  // Route/workspace navigation + external URL handling + native file save for shared components.
  useEffect(() => {
    const uninstallNavigation = installDesktopNavigationAdapter((toolId) =>
      setActiveTool(toolId as DesktopToolId),
    );
    const uninstallSave = installDesktopSaveAdapter();
    return () => {
      uninstallNavigation();
      uninstallSave();
    };
  }, []);

  useEffect(() => {
    setActiveTool(readDefaultTool());
    setIsNavCollapsed(readNavCollapsed());
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        DESKTOP_NAV_COLLAPSED_KEY,
        isNavCollapsed ? "1" : "0",
      );
    } catch {
      // Ignore persistence failures.
    }
  }, [isNavCollapsed]);

  const handleToolActivation = useCallback((toolId: DesktopToolId) => {

    if (toolId === "single-processor" || toolId === "batch-processor") {
      const context = toolId === "single-processor" ? "single" : "batch";
      const batchState = useBatchStore.getState();
      batchState.setSetupContext(context);
      const scopedPresets = batchState.presets;
      const recentPresetId = batchState.recentPresetIds[context] ?? null;
      const canOpenRecentPreset =
        preferRecentPresetEntry &&
        !!recentPresetId &&
        scopedPresets.some((preset) => preset.id === recentPresetId);
      if (canOpenRecentPreset && recentPresetId) {
        batchState.applyPresetToCurrentContext(recentPresetId);
        batchState.setPresetViewMode(context, "workspace");
      } else {
        batchState.setPresetViewMode(context, "select");
      }
      return;
    }

    if (toolId === "splitter") {
      const splitterState = useSplitterPresetStore.getState();
      const recentPresetId = splitterState.recentPresetId;
      const canOpenRecentPreset =
        preferRecentPresetEntry &&
        !!recentPresetId &&
        splitterState.presets.some((preset) => preset.id === recentPresetId);
      if (canOpenRecentPreset && recentPresetId) {
        splitterState.applyPreset(recentPresetId);
      } else {
        splitterState.setPresetViewMode("select");
      }
      return;
    }

    if (toolId === "splicing") {
      const splicingState = useSplicingPresetStore.getState();
      const recentPresetId = splicingState.recentPresetId;
      const canOpenRecentPreset =
        preferRecentPresetEntry &&
        !!recentPresetId &&
        splicingState.presets.some((preset) => preset.id === recentPresetId);
      if (canOpenRecentPreset && recentPresetId) {
        splicingState.applyPreset(recentPresetId);
      } else {
        splicingState.setPresetViewMode("select");
      }
      return;
    }

    if (toolId === "pattern-generator") {
      const patternState = usePatternPresetStore.getState();
      const recentPresetId = patternState.recentPresetId;
      const canOpenRecentPreset =
        preferRecentPresetEntry &&
        !!recentPresetId &&
        patternState.presets.some((preset) => preset.id === recentPresetId);
      if (canOpenRecentPreset && recentPresetId) {
        patternState.applyPreset(recentPresetId);
      } else {
        patternState.setPresetViewMode("select");
      }
    }
  }, [preferRecentPresetEntry]);

  useEffect(() => {
    handleToolActivation(activeTool);
  }, [activeTool, handleToolActivation]);

  // Tools without a dedicated tab component set their header from the shell.
  useEffect(() => {
    if (activeTool === "qr-generator") {
      setHeaderSection("QR Generator");
      setHeaderActions(null);
      setHeaderBreadcrumb(
        <FeatureBreadcrumb compact rootToolId="qr-generator" />,
      );
      return () => resetHeader();
    }
    if (activeTool === "qr-reader") {
      setHeaderSection("QR Reader");
      setHeaderActions(null);
      setHeaderBreadcrumb(
        <FeatureBreadcrumb compact rootToolId="qr-reader" />,
      );
      return () => resetHeader();
    }
  }, [activeTool, resetHeader, setHeaderActions, setHeaderBreadcrumb, setHeaderSection]);

  // Close top-most dialog on Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      if (isSettingsDialogOpen) {
        closeSettingsDialog();
      } else if (isAssetDialogOpen) {
        setIsAssetDialogOpen(false);
      } else if (isAttributionDialogOpen) {
        setIsAttributionDialogOpen(false);
      } else if (isAboutDialogOpen) {
        setIsAboutDialogOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    closeSettingsDialog,
    isAboutDialogOpen,
    isAssetDialogOpen,
    isAttributionDialogOpen,
    isSettingsDialogOpen,
  ]);

  const previewQualityChangeHandlerRef = useRef<((next: number) => void) | null>(
    null,
  );
  const registerPreviewQualityChangeHandler = useCallback(
    (handler: ((next: number) => void) | null) => {
      previewQualityChangeHandlerRef.current = handler;
    },
    [],
  );
  const handleSidebarPreviewQualityChange = useCallback(
    (next: number) => {
      const handler = previewQualityChangeHandlerRef.current;
      if (handler) {
        handler(next);
        return;
      }
      setPreviewQualityPercent(next);
    },
    [setPreviewQualityPercent],
  );

  const handleCollageSidebarChange = useCallback(
    (sidebar: React.ReactNode) => {
      setCollageSidebar(sidebar);
    },
    [],
  );

  const desktopToolGroups = useMemo(
    () => getDesktopSidebarToolGroups(i18nInstance.language),
    [i18nInstance.language],
  );

  const defaultScreenOptions = useMemo(
    () =>
      desktopToolGroups.flatMap((group) =>
        group.items.map((item) => ({ value: item.id, label: item.label })),
      ),
    [desktopToolGroups],
  );

  const openSettings = useCallback(
    () => openSettingsDialog("general"),
    [openSettingsDialog],
  );
  const openPerformanceSettings = useCallback(
    () => openSettingsDialog("performance"),
    [openSettingsDialog],
  );

  const tabContent = useMemo(() => {
    switch (activeTool) {
      case "single-processor":
        return (
          <ProcessorWorkspaceShell
            context="single"
            workspace={<SingleProcessorTab />}
          />
        );
      case "batch-processor":
        return (
          <ProcessorWorkspaceShell
            context="batch"
            workspace={<BatchProcessorWorkspace />}
          />
        );
      case "splicing":
        return (
          <SplicingTab
            onRegisterPreviewQualityChangeHandler={
              registerPreviewQualityChangeHandler
            }
          />
        );
      case "splitter":
        return <SplitterTab />;
      case "filling":
        return <FillingTab />;
      case "collage-maker":
        return (
          <CollageMakerTab
            enableWideSidebarGrid={enableWideSidebarGrid}
            onSidebarChange={handleCollageSidebarChange}
          />
        );
      case "pattern-generator":
        return <PatternWorkspaceShell workspace={<PatternTab />} />;
      case "diffchecker":
        return <DiffcheckerTab />;
      case "inspector":
        return (
          <InspectorTab
            onOpenSingleProcessor={() => setActiveTool("single-processor")}
          />
        );
      case "pdf-studio":
        return <PdfStudioTab onSidebarStateChange={setPdfSidebar} />;
      case "background-remover":
        return <BackgroundRemoverTab />;
      case "upscaler":
        return <UpscalerTab />;
      case "qr-generator":
        return (
          <SharedQrGeneratorPage
            renderWorkspace={() => <QrGeneratorWorkspace />}
          />
        );
      case "qr-reader":
        return (
          <SharedQrReaderPage renderWorkspace={() => <QrReaderWorkspace />} />
        );
      default:
        return <WorkspaceLoadingState />;
    }
  }, [
    activeTool,
    enableWideSidebarGrid,
    handleCollageSidebarChange,
    registerPreviewQualityChangeHandler,
  ]);

  const configurationSidebar = useMemo(() => {
    switch (activeTool) {
      case "single-processor":
      case "batch-processor":
        return (
          <SharedProcessorSidebarShell
            context={
              activeTool === "single-processor" ? "single" : "batch"
            }
            workspaceSidebar={
              <BatchSetupSidebarPanel
                performancePreferences={performancePreferences}
                onOpenSettings={openPerformanceSettings}
                enableWideSidebarGrid={enableWideSidebarGrid}
              />
            }
          />
        );
      case "splicing":
        return (
          <SplicingSidebarShell
            performancePreferences={performancePreferences}
            onPreviewQualityChange={handleSidebarPreviewQualityChange}
            onOpenSettings={openPerformanceSettings}
            enableWideSidebarGrid={enableWideSidebarGrid}
          />
        );
      case "splitter":
        return <SplitterSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />;
      case "filling":
        return <FillingSidebarPanel enableWideSidebarGrid={enableWideSidebarGrid} />;
      case "collage-maker":
        return collageSidebar;
      case "pattern-generator":
        return <PatternSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />;
      case "diffchecker":
        return (
          <DiffcheckerSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />
        );
      case "inspector":
        return <InspectorSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />;
      case "pdf-studio":
        return pdfSidebar ? (
          <PdfStudioSidebarShell
            hasContent={pdfSidebar.hasContent}
            mode={pdfSidebar.mode}
            imagesToPdfConfig={pdfSidebar.imagesToPdfConfig}
            onImagesToPdfConfigChange={pdfSidebar.onImagesToPdfConfigChange}
            pdfToImagesConfig={pdfSidebar.pdfToImagesConfig}
            onPdfToImagesConfigChange={pdfSidebar.onPdfToImagesConfigChange}
            pdfFileName={pdfSidebar.pdfFileName}
            enableWideSidebarGrid={enableWideSidebarGrid}
          />
        ) : null;
      case "background-remover":
        return (
          <BackgroundRemoverSidebarShell
            enableWideSidebarGrid={enableWideSidebarGrid}
          />
        );
      case "upscaler":
        return <UpscalerSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />;
      case "qr-generator":
        return (
          <QrGeneratorSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />
        );
      case "qr-reader":
        return <QrReaderSidebarShell enableWideSidebarGrid={enableWideSidebarGrid} />;
      default:
        return null;
    }
  }, [
    activeTool,
    collageSidebar,
    enableWideSidebarGrid,
    handleSidebarPreviewQualityChange,
    openPerformanceSettings,
    pdfSidebar,
    performancePreferences,
  ]);

  const navigationSidebarWidth = getNavigationSidebarWidthPx(
    layoutPreferences.navigationSidebarLevel,
  );
  const configurationSidebarWidth = getConfigurationSidebarWidthPx(
    layoutPreferences.configurationSidebarLevel,
  );

  const isLoading = !isReady || !isBatchStoreRehydrated;

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50">
      <WorkspaceOptionsHeader
        isLoading={isLoading}
        isDark={isDark}
        onToggleDark={toggleDarkMode}
        onOpenAbout={() => setIsAboutDialogOpen(true)}
        onOpenSettings={openSettings}
        onOpenAssetManagement={() => setIsAssetDialogOpen(true)}
      />

      <AboutDialog
        isOpen={isAboutDialogOpen}
        onClose={() => setIsAboutDialogOpen(false)}
        onOpenAboutAttribution={() => setIsAttributionDialogOpen(true)}
      />

      <AssetManagementDialog
        isOpen={isAssetDialogOpen}
        onClose={() => setIsAssetDialogOpen(false)}
      />

      <AttributionDialog
        isOpen={isAttributionDialogOpen}
        onClose={() => setIsAttributionDialogOpen(false)}
      />

      <WorkspaceSettingsDialog
        isOpen={isSettingsDialogOpen}
        onClose={closeSettingsDialog}
        initialTab={settingsDialogInitialTab}
        defaultScreenValue={activeTool}
        defaultScreenOptions={defaultScreenOptions}
        onChangeDefaultScreenValue={(toolId) => {
          setActiveTool(toolId as DesktopToolId);
          try {
            window.localStorage.setItem(DESKTOP_DEFAULT_TOOL_KEY, toolId);
          } catch {
            // Ignore persistence failures.
          }
        }}
        preferRecentPresetEntry={preferRecentPresetEntry}
        onChangePreferRecentPresetEntry={(checked) => {
          persistPreferRecentPresetEntry(checked);
          setPreferRecentPresetEntry(checked);
        }}
        usageEntries={[]}
        onResetUsageStats={() => {}}
        enableUsageStatsTab={false}
        layoutPreferences={layoutPreferences}
        onChangeNavigationSidebarLevel={onChangeNavigationSidebarLevel}
        onChangeConfigurationSidebarLevel={onChangeConfigurationSidebarLevel}
        performancePreferences={performancePreferences}
        onChangePerformancePreferences={(value) => {
          persistPerformancePreferences(value);
        }}
      />

      <GlobalModalsHost />

      <EditorProvider>
        <div className="flex-1 flex overflow-hidden min-h-0">
          {/* Left navigation sidebar */}
          <nav
            className="shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col overflow-y-auto transition-[width] duration-200"
            style={{ width: isNavCollapsed ? 56 : navigationSidebarWidth }}
          >
            <div className="pt-4 pb-2 px-2 flex flex-col gap-0.5">
              <div
                className={`${
                  isNavCollapsed
                    ? "px-0 pb-2 justify-center"
                    : "px-3 pb-2 pt-0.5 justify-between"
                } flex items-center`}
              >
                {!isNavCollapsed ? (
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-600">
                    Imify
                  </div>
                ) : null}
                <Tooltip
                  content={
                    isNavCollapsed ? "Expand navigation" : "Collapse navigation"
                  }
                  variant="nowrap"
                >
                  <button
                    type="button"
                    onClick={() => setIsNavCollapsed(!isNavCollapsed)}
                    className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
                    aria-label={
                      isNavCollapsed ? "Expand navigation" : "Collapse navigation"
                    }
                  >
                    {isNavCollapsed ? (
                      <PanelLeftOpen size={16} />
                    ) : (
                      <PanelLeftClose size={16} />
                    )}
                  </button>
                </Tooltip>
              </div>
              {desktopToolGroups.map((group) => (
                <div key={group.title} className="space-y-0.5">
                  {!isNavCollapsed ? (
                    <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-600">
                      {group.title}
                    </div>
                  ) : null}
                  {group.items.map((tool) => (
                    <TabButton
                      key={tool.id}
                      active={tool.id === activeTool}
                      label={tool.label}
                      icon={renderWorkspaceToolIcon(tool.id, 18)}
                      onClick={() => setActiveTool(tool.id as DesktopToolId)}
                      collapsed={isNavCollapsed}
                    />
                  ))}
                </div>
              ))}
            </div>
          </nav>

          {/* Main workspace */}
          <main className="flex-1 overflow-y-auto bg-white dark:bg-slate-950 p-2 md:p-6">
            {isReady ? (
              tabContent
            ) : (
              <div className="flex h-full items-center justify-center">
                <WorkspaceLoadingState />
              </div>
            )}
          </main>

          {/* Right configuration sidebar */}
          <aside
            className="shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col overflow-y-auto"
            style={{
              width: `min(${configurationSidebarWidth}px, ${CONFIGURATION_SIDEBAR_MAX_PERCENT}%)`,
            }}
          >
            {configurationSidebar}
          </aside>
        </div>
      </EditorProvider>
    </div>
  );
}
