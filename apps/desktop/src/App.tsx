import React, {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { installDesktopNavigationAdapter } from "./adapters/desktop-navigation-adapter";
import { installDesktopSaveAdapter } from "./adapters/desktop-save-adapter";
import { installDesktopFileDropAdapter } from "./adapters/desktop-file-drop-adapter";
import { useTranslation } from "@imify/i18n";
import {
  recordRecentTool,
  setPendingToolFile,
  StudioHomeDashboard,
  useDevModeEnabled,
  type FileHandoffTargetToolId,
} from "@imify/features";
import type { PresetModuleType } from "@imify/features/shared/unified-preset-manager";
import type { OptionsTab } from "@imify/features/dev-mode/debug-shared";
import { AboutDialog } from "@imify/features/workspace-chrome/about-dialog";
import { AssetManagementDialog } from "@imify/features/workspace-chrome/asset-management-dialog";
import { AttributionDialog } from "@imify/features/workspace-chrome/attribution-dialog";
import { DevToolsDialog } from "@imify/features/workspace-chrome/dev-tools-dialog";
import { WorkspaceOptionsHeader } from "@imify/features/workspace-chrome/options-header";
import { WorkspaceSettingsDialog } from "@imify/features/workspace-chrome/settings-dialog";
import { GlobalModalsHost } from "@imify/features/shared/global-modals-host";
import { WorkspaceLoadingState } from "@imify/features/shared/workspace-loading-state";
import { BatchSetupSidebarPanel } from "@imify/features/processor/setup-sidebar-panel";
import { SingleProcessorSidebarPanel } from "@imify/features/processor/single-processor-sidebar-panel";
import { ProcessorWorkspaceShell } from "@imify/features/processor/processor-workspace-shell";
import { EditorProvider } from "@imify/features/filling/editor-context";
import { ProcessorSidebarShell as SharedProcessorSidebarShell } from "@imify/features/processor/processor-sidebar-shell";
import { SplicingSidebarShell } from "@imify/features/splicing/splicing-sidebar-shell";
import { SplitterSidebarShell } from "@imify/features/splitter";
import { PatternSidebarShell, PatternWorkspaceShell } from "@imify/features/pattern";
import { DiffcheckerSidebarShell } from "@imify/features/diffchecker";
import { InspectorSidebarShell } from "@imify/features/inspector";
import {
  SharedQrGeneratorPage,
  QrGeneratorSidebarShell,
} from "@imify/features/qr-generator";
import {
  SharedQrReaderPage,
  QrReaderSidebarShell,
} from "@imify/features/qr-reader";
import { BackgroundRemoverSidebarShell } from "@imify/features/background-removal";
import { UpscalerSidebarShell } from "@imify/features/upscaler";
import { FeatureBreadcrumb } from "@imify/features/shared/feature-breadcrumb";
import {
  getConfigurationSidebarWidthPx,
  getDesktopSidebarToolGroups,
  getNavigationSidebarWidthPx,
  renderWorkspaceToolIcon,
  StudioNavigationSidebar,
  StudioWorkspaceShell,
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
import type { PdfStudioSidebarSnapshot } from "./features/pdf-studio-tab";

const BatchProcessorWorkspace = lazy(() =>
  import("@imify/features/processor/batch").then((m) => ({
    default: m.BatchProcessorWorkspace,
  })),
);
const SplicingTab = lazy(() =>
  import("@imify/features/splicing/splicing-tab").then((m) => ({
    default: m.SplicingTab,
  })),
);
const SplitterTab = lazy(() =>
  import("@imify/features/splitter").then((m) => ({
    default: m.SplitterTab,
  })),
);
const FillingTab = lazy(() =>
  import("@imify/features/filling/filling-tab").then((m) => ({
    default: m.FillingTab,
  })),
);
const FillingSidebarPanel = lazy(() =>
  import("@imify/features/filling/filling-sidebar-panel").then((m) => ({
    default: m.FillingSidebarPanel,
  })),
);
const CollageMakerTab = lazy(() =>
  import("./features/collage-maker-tab").then((m) => ({
    default: m.CollageMakerTab,
  })),
);
const PatternTab = lazy(() =>
  import("@imify/features/pattern").then((m) => ({
    default: m.PatternTab,
  })),
);
const DiffcheckerTab = lazy(() =>
  import("./features/diffchecker-tab").then((m) => ({
    default: m.DiffcheckerTab,
  })),
);
const InspectorTab = lazy(() =>
  import("./features/inspector-tab").then((m) => ({
    default: m.InspectorTab,
  })),
);
const PdfStudioTab = lazy(() =>
  import("./features/pdf-studio-tab").then((m) => ({
    default: m.PdfStudioTab,
  })),
);
const PdfStudioSidebarShell = lazy(() =>
  import("@imify/features/pdf-studio").then((m) => ({
    default: m.PdfStudioSidebarShell,
  })),
);
const BackgroundRemoverTab = lazy(() =>
  import("./features/background-remover-tab").then((m) => ({
    default: m.BackgroundRemoverTab,
  })),
);
const UpscalerTab = lazy(() =>
  import("./features/upscaler-tab").then((m) => ({
    default: m.UpscalerTab,
  })),
);
const QrGeneratorWorkspace = lazy(() =>
  import("@imify/features/qr-generator").then((m) => ({
    default: m.QrGeneratorWorkspace,
  })),
);
const QrReaderWorkspace = lazy(() =>
  import("@imify/features/qr-reader").then((m) => ({
    default: m.QrReaderWorkspace,
  })),
);

const DESKTOP_DEFAULT_TOOL_KEY = "imify_desktop_default_tool";
const DESKTOP_NAV_COLLAPSED_KEY = "imify_desktop_nav_collapsed";

type DesktopToolId =
  | "home"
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

const DEFAULT_TOOL: DesktopToolId = "home";

function toDevModeActiveTab(toolId: DesktopToolId): OptionsTab | null {
  switch (toolId) {
    case "single-processor":
      return "single";
    case "batch-processor":
      return "batch";
    case "splicing":
      return "splicing";
    case "splitter":
      return "splitter";
    case "filling":
      return "filling";
    case "pattern-generator":
      return "pattern";
    case "diffchecker":
      return "diffchecker";
    case "inspector":
      return "inspector";
    default:
      return null;
  }
}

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
  const [isDevToolsDialogOpen, setIsDevToolsDialogOpen] = useState(false);
  const [devModeEnabled] = useDevModeEnabled();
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
    onChangeExpandNavOnHover,
  } = useWorkspaceLayoutPreferences();

  const { t, i18n: i18nInstance } = useTranslation("workspace");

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
    const uninstallFileDrop = installDesktopFileDropAdapter();
    return () => {
      uninstallNavigation();
      uninstallSave();
      uninstallFileDrop();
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

  const skipNextToolActivationRef = useRef(false);

  useEffect(() => {
    if (activeTool !== "home") {
      recordRecentTool(activeTool);
    }
    if (skipNextToolActivationRef.current) {
      skipNextToolActivationRef.current = false;
      return;
    }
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
      } else if (isDevToolsDialogOpen) {
        setIsDevToolsDialogOpen(false);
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
    isDevToolsDialogOpen,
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
    () => [
      { value: "home", label: t("home", { defaultValue: "Home" }) },
      ...desktopToolGroups.flatMap((group) =>
        group.items.map((item) => ({ value: item.id, label: item.label })),
      ),
    ],
    [desktopToolGroups, t],
  );

  const handleOpenPresetFromHome = useCallback(
    (
      module: PresetModuleType,
      presetId: string,
      context?: "single" | "batch",
    ) => {
      skipNextToolActivationRef.current = true;
      switch (module) {
        case "processor": {
          const ctx = context === "batch" ? "batch" : "single";
          const batchState = useBatchStore.getState();
          batchState.setSetupContext(ctx);
          batchState.applyPresetToCurrentContext(presetId);
          batchState.setPresetViewMode(ctx, "workspace");
          setActiveTool(ctx === "batch" ? "batch-processor" : "single-processor");
          return;
        }
        case "splitter": {
          useSplitterPresetStore.getState().applyPreset(presetId);
          setActiveTool("splitter");
          return;
        }
        case "splicing": {
          useSplicingPresetStore.getState().applyPreset(presetId);
          setActiveTool("splicing");
          return;
        }
        case "pattern": {
          usePatternPresetStore.getState().applyPreset(presetId);
          setActiveTool("pattern-generator");
          return;
        }
      }
    },
    [],
  );

  const handleDropImageFromHome = useCallback(
    (file: File, targetToolId: FileHandoffTargetToolId) => {
      setPendingToolFile(targetToolId, file);
      if (targetToolId === "inspector") {
        setActiveTool("inspector");
        return;
      }
      skipNextToolActivationRef.current = true;
      const batchState = useBatchStore.getState();
      batchState.setSetupContext("single");
      const targetPresetId =
        batchState.recentPresetIds.single ?? batchState.presets[0]?.id ?? null;
      if (targetPresetId) {
        batchState.applyPresetToCurrentContext(targetPresetId);
        batchState.setPresetViewMode("single", "workspace");
      }
      setActiveTool("single-processor");
    },
    [],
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
      case "home":
        return (
          <StudioHomeDashboard
            platform="desktop"
            toolGroups={desktopToolGroups}
            onOpenTool={(toolId) => setActiveTool(toolId as DesktopToolId)}
            onOpenPreset={handleOpenPresetFromHome}
            onDropImageForTool={handleDropImageFromHome}
            onOpenSettings={openSettings}
          />
        );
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
            workspace={
              <BatchProcessorWorkspace
                batchConcurrency={performancePreferences.batchConcurrency}
              />
            }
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
        return (
          <SplitterTab
            batchConcurrency={performancePreferences.batchConcurrency}
          />
        );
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
    desktopToolGroups,
    enableWideSidebarGrid,
    handleCollageSidebarChange,
    handleDropImageFromHome,
    handleOpenPresetFromHome,
    openSettings,
    registerPreviewQualityChangeHandler,
  ]);

  const configurationSidebar = useMemo(() => {
    switch (activeTool) {
      case "single-processor":
        return (
          <SharedProcessorSidebarShell
            context="single"
            workspaceSidebar={
              <SingleProcessorSidebarPanel
                performancePreferences={performancePreferences}
                onOpenSettings={openPerformanceSettings}
                enableWideSidebarGrid={enableWideSidebarGrid}
              />
            }
          />
        );
      case "batch-processor":
        return (
          <SharedProcessorSidebarShell
            context="batch"
            workspaceSidebar={
              <BatchSetupSidebarPanel
                context="batch"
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
        return (
          <Suspense fallback={null}>
            <FillingSidebarPanel enableWideSidebarGrid={enableWideSidebarGrid} />
          </Suspense>
        );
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
          <Suspense fallback={null}>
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
          </Suspense>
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
    <div
      data-file-drop-target="true"
      className="h-screen flex flex-col overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50"
    >
      <WorkspaceOptionsHeader
        isLoading={isLoading}
        isDark={isDark}
        onNavigateHome={() => setActiveTool("home")}
        onToggleDark={toggleDarkMode}
        onOpenAbout={() => setIsAboutDialogOpen(true)}
        onOpenSettings={openSettings}
        onOpenAssetManagement={() => setIsAssetDialogOpen(true)}
        onOpenDevTools={() => setIsDevToolsDialogOpen(true)}
        isDevModeEnabled={devModeEnabled}
      />

      <DevToolsDialog
        isOpen={isDevToolsDialogOpen}
        onClose={() => setIsDevToolsDialogOpen(false)}
        devModeActiveTab={toDevModeActiveTab(activeTool)}
        layoutPreferences={layoutPreferences}
        performancePreferences={performancePreferences}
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
        showNavigationSidebarOption={true}
        allowDefaultScreenChange={true}
        layoutPreferences={layoutPreferences}
        onChangeNavigationSidebarLevel={onChangeNavigationSidebarLevel}
        onChangeConfigurationSidebarLevel={onChangeConfigurationSidebarLevel}
        onChangeExpandNavOnHover={onChangeExpandNavOnHover}
        performancePreferences={performancePreferences}
        onChangePerformancePreferences={(value) => {
          persistPerformancePreferences(value);
        }}
      />

      <GlobalModalsHost />

      <EditorProvider>
        <StudioWorkspaceShell
          leftSidebar={
            <StudioNavigationSidebar
              headerLabel="Imify"
              topItems={[
                {
                  id: "home",
                  label: t("home", { defaultValue: "Home" }),
                  icon: renderWorkspaceToolIcon("home", 18),
                  active: activeTool === "home",
                  onClick: () => setActiveTool("home"),
                },
              ]}
              groups={desktopToolGroups.map((group) => ({
                title: group.title,
                items: group.items.map((tool) => ({
                  id: tool.id,
                  label: tool.label,
                  icon: renderWorkspaceToolIcon(tool.id, 18),
                  active: tool.id === activeTool,
                  onClick: () => setActiveTool(tool.id as DesktopToolId),
                })),
              }))}
              collapsed={isNavCollapsed}
              onToggleCollapse={() => setIsNavCollapsed(!isNavCollapsed)}
              widthPx={navigationSidebarWidth}
              expandOnHover={layoutPreferences.expandNavOnHover}
            />
          }
          rightSidebar={configurationSidebar}
          rightSidebarWidthPx={configurationSidebarWidth}
          isDesktopLayout={true}
        >
          {isReady ? (
            <Suspense fallback={<WorkspaceLoadingState />}>
              {tabContent}
            </Suspense>
          ) : (
            <div className="flex h-full items-center justify-center">
              <WorkspaceLoadingState />
            </div>
          )}
        </StudioWorkspaceShell>
      </EditorProvider>
    </div>
  );
}
