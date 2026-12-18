"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  ImagePlus,
  Search,
  X,
} from "lucide-react";
import { getAppMetadata } from "@imify/core";
import {
  getCachedNativeCapabilities,
  type NativeEngineCapabilities,
} from "@imify/engine/adaptive-router";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { usePatternPresetStore } from "@imify/stores/stores/pattern-preset-store";
import { useSplicingPresetStore } from "@imify/stores/stores/splicing-preset-store";
import { useSplitterPresetStore } from "@imify/stores/stores/splitter-preset-store";
import { useWorkspaceHeaderStore } from "@imify/stores/stores/workspace-header-store";
import { useTranslation } from "@imify/i18n";
import { Button, SegmentedControl } from "@imify/ui";
import { isCommonImageFile } from "../shared/image-file-utils";
import {
  FEATURE_MEDIA_ASSET_PATHS,
  resolveFeatureMediaAssetUrl,
} from "../shared/media-assets";
import {
  useUnifiedPresets,
  type PresetModuleType,
} from "../shared/unified-preset-manager";
import { useClipboardImageIntake } from "../shared/use-clipboard-image-intake";
import type { FileHandoffTargetToolId } from "../shared/workspace-file-handoff";
import { renderWorkspaceToolIcon } from "../workspace-shell/workspace-tools";
import { useHomeSearchStore } from "./home-search-store";
import { recordRecentTool, useRecentTools } from "./recent-tools";

export interface StudioHomeToolItem {
  id: string;
  label: string;
  description?: string;
  href?: string;
}

export interface StudioHomeToolGroup {
  id?: string;
  title: string;
  items: StudioHomeToolItem[];
}

export interface StudioHomeDashboardProps {
  platform: "web" | "desktop";
  toolGroups: StudioHomeToolGroup[];
  onOpenTool: (toolId: string, href?: string) => void;
  onOpenPreset: (
    module: PresetModuleType,
    presetId: string,
    context?: "single" | "batch",
  ) => void;
  onDropImageForTool: (
    file: File,
    targetToolId: FileHandoffTargetToolId,
  ) => void;
  onOpenSettings?: () => void;
}

interface RecentPresetRow {
  key: string;
  id: string;
  name: string;
  module: PresetModuleType;
  context?: "single" | "batch";
  toolId: string;
  moduleLabel: string;
  pinned: boolean;
  isRecent: boolean;
  updatedAt: number;
}

const CAROUSEL_INTERVAL_MS = 4500;

const TOOL_DESCRIPTION_KEY_MAP: Record<string, string> = {
  "single-processor": "dashboard.tools.singleProcessorDesc",
  "batch-processor": "dashboard.tools.batchProcessorDesc",
  splicing: "dashboard.tools.splicingDesc",
  splitter: "dashboard.tools.splitterDesc",
  filling: "dashboard.tools.fillingDesc",
  "collage-maker": "dashboard.tools.collageMakerDesc",
  "pattern-generator": "dashboard.tools.patternGeneratorDesc",
  diffchecker: "dashboard.tools.diffcheckerDesc",
  inspector: "dashboard.tools.inspectorDesc",
  "pdf-studio": "dashboard.tools.pdfStudioDesc",
  "background-remover": "dashboard.tools.backgroundRemoverDesc",
  upscaler: "dashboard.tools.upscalerDesc",
  "qr-generator": "dashboard.tools.qrGeneratorDesc",
  "qr-reader": "dashboard.tools.qrReaderDesc",
};

const TOOL_PREVIEW_ASSET_MAP: Record<string, string> = {
  "single-processor": FEATURE_MEDIA_ASSET_PATHS.processor.previewSingleWebp,
  "batch-processor": FEATURE_MEDIA_ASSET_PATHS.processor.previewBatchWebp,
  splicing: FEATURE_MEDIA_ASSET_PATHS.splicing.previewWebp,
  splitter: FEATURE_MEDIA_ASSET_PATHS.splitter.preview1Webp,
  filling: FEATURE_MEDIA_ASSET_PATHS.filling.previewImageWebp,
  "collage-maker": FEATURE_MEDIA_ASSET_PATHS.collageMaker.previewWebp,
  "pattern-generator": FEATURE_MEDIA_ASSET_PATHS.pattern.previewWebp,
  diffchecker: FEATURE_MEDIA_ASSET_PATHS.diffchecker.previewWebp,
  inspector: FEATURE_MEDIA_ASSET_PATHS.inspector.previewWebp,
  "pdf-studio": FEATURE_MEDIA_ASSET_PATHS.pdfStudio.previewWebp,
  "background-remover": FEATURE_MEDIA_ASSET_PATHS.remover.preview1Webp,
  upscaler: FEATURE_MEDIA_ASSET_PATHS.upscaler.previewWebp,
  "qr-generator": FEATURE_MEDIA_ASSET_PATHS.illustrations.qrGeneratorSvg,
  "qr-reader": FEATURE_MEDIA_ASSET_PATHS.illustrations.qrReaderSvg,
};

function HomeHeaderSearch() {
  const { t } = useTranslation("workspace");
  const query = useHomeSearchStore((s) => s.query);
  const setQuery = useHomeSearchStore((s) => s.setQuery);
  const clearQuery = useHomeSearchStore((s) => s.clearQuery);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "/" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable
        ) {
          return;
        }
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="relative w-44 sm:w-60">
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && query) {
            clearQuery();
          }
        }}
        placeholder={t("dashboard.searchPlaceholder", {
          defaultValue: "Filter tools (press / )...",
        })}
        className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400"
      />
      {query ? (
        <button
          type="button"
          onClick={clearQuery}
          className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
          aria-label="Clear filter"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
}

/**
 * Software-first Studio Home Dashboard shared across Web (PWA) and Desktop shells.
 */
export function StudioHomeDashboard({
  platform,
  toolGroups,
  onOpenTool,
  onOpenPreset,
  onDropImageForTool,
}: StudioHomeDashboardProps) {
  const { t } = useTranslation("workspace");
  const appVersion = useMemo(() => getAppMetadata().version, []);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const query = useHomeSearchStore((s) => s.query);
  const clearQuery = useHomeSearchStore((s) => s.clearQuery);
  const setHeaderBreadcrumb = useWorkspaceHeaderStore((s) => s.setBreadcrumb);
  const setHeaderActions = useWorkspaceHeaderStore((s) => s.setActions);
  const resetHeader = useWorkspaceHeaderStore((s) => s.resetHeader);

  const [dropTargetTool, setDropTargetTool] =
    useState<FileHandoffTargetToolId>("single-processor");
  const [isDragOver, setIsDragOver] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [capabilities, setCapabilities] =
    useState<NativeEngineCapabilities | null>(null);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [isCarouselPaused, setIsCarouselPaused] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const recentTools = useRecentTools();

  const allTools = useMemo(
    () => toolGroups.flatMap((group) => group.items),
    [toolGroups],
  );

  const spotlightTools = useMemo(
    () =>
      allTools
        .filter((item) => Boolean(TOOL_PREVIEW_ASSET_MAP[item.id]))
        .map((item) => {
          const descKey = TOOL_DESCRIPTION_KEY_MAP[item.id];
          return {
            ...item,
            previewPath: TOOL_PREVIEW_ASSET_MAP[item.id],
            description:
              item.description ??
              (descKey ? t(descKey, { defaultValue: "" }) : ""),
          };
        }),
    [allTools, t],
  );

  const recentToolItems = useMemo(() => {
    const byId = new Map(allTools.map((item) => [item.id, item]));
    return recentTools
      .map((entry) => {
        const tool = byId.get(entry.id);
        return tool ? { ...tool, lastUsedAt: entry.lastUsedAt } : null;
      })
      .filter(
        (item): item is StudioHomeToolItem & { lastUsedAt: number } =>
          Boolean(item),
      )
      .slice(0, 3);
  }, [allTools, recentTools]);

  useEffect(() => {
    let active = true;
    void getCachedNativeCapabilities().then((caps) => {
      if (active) setCapabilities(caps);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const engineLabel =
    platform === "desktop" && capabilities?.available
      ? t("dashboard.engineNative", {
          cores: capabilities.cpuCores,
          defaultValue: `Native Rust · ${capabilities.cpuCores} cores`,
        })
      : t("dashboard.engineWasm", {
          defaultValue: "WebAssembly · Local",
        });

  useEffect(() => {
    setHeaderBreadcrumb(
      <div className="flex items-center gap-1.5">
        <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          v{appVersion}
        </span>
        <span className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 md:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <Cpu className="h-3 w-3 text-slate-400 dark:text-slate-500" />
          <span className="tabular-nums">{engineLabel}</span>
        </span>
      </div>,
    );
    setHeaderActions(<HomeHeaderSearch />);
    return () => {
      clearQuery();
      resetHeader();
    };
  }, [
    appVersion,
    clearQuery,
    engineLabel,
    resetHeader,
    setHeaderActions,
    setHeaderBreadcrumb,
  ]);

  useEffect(() => {
    if (isCarouselPaused || spotlightTools.length <= 1) return;
    const timer = setInterval(() => {
      setCarouselIndex((prev) => (prev + 1) % spotlightTools.length);
    }, CAROUSEL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [isCarouselPaused, spotlightTools.length]);

  useEffect(() => {
    if (carouselIndex >= spotlightTools.length && spotlightTools.length > 0) {
      setCarouselIndex(0);
    }
  }, [carouselIndex, spotlightTools.length]);

  const handleOpenToolWithRecent = useCallback(
    (toolId: string, href?: string) => {
      recordRecentTool(toolId);
      onOpenTool(toolId, href);
    },
    [onOpenTool],
  );

  const handleSelectedFiles = useCallback(
    (files: FileList | File[]) => {
      const candidate = Array.from(files).find((f) => isCommonImageFile(f));
      if (!candidate) {
        setDropError(
          t("dashboard.quickDropInvalid", {
            defaultValue: "Please select a valid image file.",
          }),
        );
        return;
      }
      setDropError(null);
      recordRecentTool(dropTargetTool);
      onDropImageForTool(candidate, dropTargetTool);
    },
    [dropTargetTool, onDropImageForTool, t],
  );

  useClipboardImageIntake({
    mode: "single",
    enabled: true,
    onImages: (files) => {
      if (files[0]) {
        setDropError(null);
        recordRecentTool(dropTargetTool);
        onDropImageForTool(files[0], dropTargetTool);
      }
    },
  });

  const formatRelativeTime = useCallback(
    (timestamp: number) => {
      const diffSec = Math.max(0, Math.floor((nowMs - timestamp) / 1000));
      if (diffSec < 60) {
        return t("dashboard.justNow", { defaultValue: "Just now" });
      }
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) {
        return t("dashboard.minutesAgo", {
          count: diffMin,
          defaultValue: `${diffMin}m ago`,
        });
      }
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) {
        return t("dashboard.hoursAgo", {
          count: diffHours,
          defaultValue: `${diffHours}h ago`,
        });
      }
      const diffDays = Math.floor(diffHours / 24);
      return t("dashboard.daysAgo", {
        count: diffDays,
        defaultValue: `${diffDays}d ago`,
      });
    },
    [nowMs, t],
  );

  const { presets } = useUnifiedPresets();
  const recentProcessorIds = useBatchStore((s) => s.recentPresetIds);
  const recentSplitterId = useSplitterPresetStore((s) => s.recentPresetId);
  const recentSplicingId = useSplicingPresetStore((s) => s.recentPresetId);
  const recentPatternId = usePatternPresetStore((s) => s.recentPresetId);

  const recentPresetRows = useMemo<RecentPresetRow[]>(() => {
    const rows: RecentPresetRow[] = [];
    for (const preset of presets) {
      if (preset.module === "processor") {
        const isSingleRecent = recentProcessorIds.single === preset.id;
        const isBatchRecent = recentProcessorIds.batch === preset.id;
        const context: "single" | "batch" = isBatchRecent ? "batch" : "single";
        rows.push({
          key: `processor-${preset.id}`,
          id: preset.id,
          name: preset.name,
          module: "processor",
          context,
          toolId: context === "batch" ? "batch-processor" : "single-processor",
          moduleLabel: t(
            context === "batch"
              ? "dashboard.presetModule.batch"
              : "dashboard.presetModule.single",
            { defaultValue: context === "batch" ? "Batch" : "Single" },
          ),
          pinned: Boolean(preset.pinned),
          isRecent: isSingleRecent || isBatchRecent,
          updatedAt: preset.updatedAt,
        });
      } else {
        const isRecent =
          (preset.module === "splitter" && recentSplitterId === preset.id) ||
          (preset.module === "splicing" && recentSplicingId === preset.id) ||
          (preset.module === "pattern" && recentPatternId === preset.id);
        const toolId =
          preset.module === "pattern" ? "pattern-generator" : preset.module;
        rows.push({
          key: `${preset.module}-${preset.id}`,
          id: preset.id,
          name: preset.name,
          module: preset.module,
          toolId,
          moduleLabel: t(`dashboard.presetModule.${preset.module}`, {
            defaultValue: preset.module,
          }),
          pinned: Boolean(preset.pinned),
          isRecent,
          updatedAt: preset.updatedAt,
        });
      }
    }

    rows.sort((a, b) => {
      if (a.isRecent !== b.isRecent) return a.isRecent ? -1 : 1;
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

    return rows.slice(0, 4);
  }, [
    presets,
    recentPatternId,
    recentProcessorIds.batch,
    recentProcessorIds.single,
    recentSplicingId,
    recentSplitterId,
    t,
  ]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    return toolGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (!normalizedQuery) return true;
          const descKey = TOOL_DESCRIPTION_KEY_MAP[item.id];
          const desc =
            item.description ?? (descKey ? t(descKey, { defaultValue: "" }) : "");
          return (
            item.label.toLowerCase().includes(normalizedQuery) ||
            item.id.toLowerCase().includes(normalizedQuery) ||
            desc.toLowerCase().includes(normalizedQuery)
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [normalizedQuery, t, toolGroups]);

  const activeSpotlight = spotlightTools[carouselIndex] ?? null;

  return (
    <div className="flex w-full flex-col gap-5">
      {/* Studio Top Band: Command Stack (Left) + Feature Spotlight Carousel (Right) */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
        {/* Left Column: Quick Drop + Recent Tools (max 3 list) + Recent Presets */}
        <div className="flex flex-col gap-3 lg:col-span-5">
          {/* Quick Drop Card */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (e.dataTransfer.files?.length) {
                handleSelectedFiles(e.dataTransfer.files);
              }
            }}
            className={`flex flex-col justify-between gap-3 rounded-xl border border-dashed p-3.5 transition-colors ${
              isDragOver
                ? "border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-500/10"
                : "border-slate-300 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/40"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                  <ImagePlus className="h-4 w-4" />
                </div>
                <span className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                  {t("dashboard.quickDropTitle", { defaultValue: "Quick Drop" })}
                </span>
              </div>

              <SegmentedControl<FileHandoffTargetToolId>
                value={dropTargetTool}
                onChange={setDropTargetTool}
                options={[
                  {
                    value: "single-processor",
                    label: t("dashboard.targetOptimize", {
                      defaultValue: "Optimize",
                    }),
                  },
                  {
                    value: "inspector",
                    label: t("dashboard.targetInspect", {
                      defaultValue: "Inspect",
                    }),
                  },
                ]}
              />
            </div>

            <div className="flex flex-col items-start justify-between gap-2.5 sm:flex-row sm:items-center">
              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {t("dashboard.quickDropHint", {
                  defaultValue:
                    "Drop, paste (Ctrl+V), or browse an image to open directly.",
                })}
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 shrink-0 px-3 text-xs"
              >
                {t("dashboard.quickDropBrowse", {
                  defaultValue: "Choose image",
                })}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleSelectedFiles(e.target.files);
                  }
                  e.currentTarget.value = "";
                }}
              />
            </div>

            {dropError ? (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {dropError}
              </p>
            ) : null}
          </div>

          {/* Recent Tools Card (max 3, list view with access time) */}
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mb-2 flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                {t("dashboard.recentToolsTitle", {
                  defaultValue: "Recent Tools",
                })}
              </span>
            </div>

            {recentToolItems.length === 0 ? (
              <p className="py-1.5 text-xs text-slate-500 dark:text-slate-400">
                {t("dashboard.recentToolsEmpty", {
                  defaultValue:
                    "No recent tools yet. Pick a tool below to get started.",
                })}
              </p>
            ) : (
              <div className="flex flex-col gap-1">
                {recentToolItems.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => handleOpenToolWithRecent(tool.id, tool.href)}
                    className="group flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-slate-400 transition-colors group-hover:text-sky-600 dark:text-slate-500 dark:group-hover:text-sky-400">
                        {renderWorkspaceToolIcon(tool.id, 14)}
                      </span>
                      <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {tool.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {formatRelativeTime(tool.lastUsedAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Presets Card */}
          <div className="flex flex-1 flex-col rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/50">
            <div className="mb-2 flex items-center gap-1.5">
              <Bookmark className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                {t("dashboard.recentPresetsTitle", {
                  defaultValue: "Recent Presets",
                })}
              </span>
            </div>

            {recentPresetRows.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-4 text-center text-xs text-slate-500 dark:text-slate-400">
                {t("dashboard.recentPresetsEmpty", {
                  defaultValue:
                    "No saved presets yet. Open a tool to create one.",
                })}
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {recentPresetRows.map((row) => (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => {
                      recordRecentTool(row.toolId);
                      onOpenPreset(row.module, row.id, row.context);
                    }}
                    className="group flex h-8 w-full items-center justify-between gap-2 rounded-md px-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center text-slate-400 transition-colors group-hover:text-sky-600 dark:text-slate-500 dark:group-hover:text-sky-400">
                        {renderWorkspaceToolIcon(row.toolId, 14)}
                      </span>
                      <span className="truncate text-xs font-medium text-slate-800 dark:text-slate-200">
                        {row.name}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {row.moduleLabel}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5 text-slate-400 opacity-0 transition-opacity group-hover:opacity-100 dark:text-slate-500" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Tall Feature Spotlight Carousel (no thumbnail strip) */}
        {activeSpotlight ? (
          <div
            onMouseEnter={() => setIsCarouselPaused(true)}
            onMouseLeave={() => setIsCarouselPaused(false)}
            className="flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/50 lg:col-span-7"
          >
            {/* Fixed 16:9 Preview Stage */}
            <div className="relative aspect-video w-full overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
              <img
                key={activeSpotlight.id}
                src={resolveFeatureMediaAssetUrl(activeSpotlight.previewPath)}
                alt={activeSpotlight.label}
                className={`h-full w-full transition-opacity duration-300 ${
                  activeSpotlight.previewPath.endsWith(".svg")
                    ? "bg-slate-50 object-contain p-8 dark:bg-slate-900"
                    : "object-cover object-top"
                }`}
              />

              {spotlightTools.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label="Previous feature"
                    onClick={() =>
                      setCarouselIndex(
                        (prev) =>
                          (prev - 1 + spotlightTools.length) %
                          spotlightTools.length,
                      )
                    }
                    className="absolute left-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md border border-slate-200/80 bg-white/90 text-slate-700 shadow-sm backdrop-blur transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next feature"
                    onClick={() =>
                      setCarouselIndex(
                        (prev) => (prev + 1) % spotlightTools.length,
                      )
                    }
                    className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md border border-slate-200/80 bg-white/90 text-slate-700 shadow-sm backdrop-blur transition-colors hover:bg-white dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-200 dark:hover:bg-slate-900"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </>
              ) : null}

              <div className="absolute right-3 top-3 rounded-md border border-slate-200/80 bg-white/90 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 backdrop-blur dark:border-slate-700/80 dark:bg-slate-900/85 dark:text-slate-300">
                {carouselIndex + 1} / {spotlightTools.length}
              </div>
            </div>

            {/* Active Tool Info + Open CTA */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-sky-50 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400">
                  {renderWorkspaceToolIcon(activeSpotlight.id, 16)}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                    {activeSpotlight.label}
                  </div>
                  {activeSpotlight.description ? (
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {activeSpotlight.description}
                    </p>
                  ) : null}
                </div>
              </div>

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() =>
                  handleOpenToolWithRecent(
                    activeSpotlight.id,
                    activeSpotlight.href,
                  )
                }
                className="h-8 shrink-0 gap-1 px-3 text-xs"
              >
                <span>
                  {t("dashboard.openTool", { defaultValue: "Open Tool" })}
                </span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Categorized Tool Launcher Grid */}
      {filteredGroups.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 py-10 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900/30 dark:text-slate-400">
          {t("dashboard.noToolsMatch", {
            query,
            defaultValue: `No tools match "${query}".`,
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {filteredGroups.map((group) => (
            <section key={group.title} className="space-y-2.5">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500">
                {group.title}
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
                {group.items.map((tool) => {
                  const descKey = TOOL_DESCRIPTION_KEY_MAP[tool.id];
                  const description =
                    tool.description ??
                    (descKey ? t(descKey, { defaultValue: "" }) : "");
                  const previewPath = TOOL_PREVIEW_ASSET_MAP[tool.id];
                  const isSvgIllustration = previewPath?.endsWith(".svg");
                  const isHighlighted = activeSpotlight?.id === tool.id;

                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() =>
                        handleOpenToolWithRecent(tool.id, tool.href)
                      }
                      className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-all ${
                        isHighlighted
                          ? "border-sky-500 bg-sky-50/40 ring-2 ring-sky-500/20 dark:border-sky-400 dark:bg-sky-500/10 dark:ring-sky-400/20"
                          : "border-slate-200 bg-white hover:border-sky-400/70 hover:bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-sky-500/60 dark:hover:bg-slate-900"
                      }`}
                    >
                      {previewPath ? (
                        <div className="relative h-32 w-full overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                          <img
                            src={resolveFeatureMediaAssetUrl(previewPath)}
                            alt={tool.label}
                            loading="lazy"
                            className={`h-full w-full transition-transform duration-300 group-hover:scale-[1.03] ${
                              isSvgIllustration
                                ? "bg-slate-50 object-contain p-3 dark:bg-slate-900"
                                : "object-cover object-top"
                            }`}
                          />

                          {description ? (
                            <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-full border-t border-slate-200/80 bg-white/95 px-3 py-2 text-[11px] leading-relaxed text-slate-700 opacity-0 backdrop-blur-sm transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100 dark:border-slate-800/80 dark:bg-slate-950/90 dark:text-slate-100">
                              <p className="line-clamp-3">{description}</p>
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="flex w-full items-center justify-between gap-2 px-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
                              isHighlighted
                                ? "bg-sky-100 text-sky-600 dark:bg-sky-500/20 dark:text-sky-400"
                                : "bg-slate-100 text-slate-500 group-hover:bg-sky-50 group-hover:text-sky-600 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-sky-500/15 dark:group-hover:text-sky-400"
                            }`}
                          >
                            {renderWorkspaceToolIcon(tool.id, 15)}
                          </span>
                          <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                            {tool.label}
                          </span>
                        </div>
                        <ArrowUpRight
                          className={`h-3.5 w-3.5 shrink-0 transition-opacity ${
                            isHighlighted
                              ? "text-sky-500 opacity-100"
                              : "text-slate-400 opacity-0 group-hover:text-sky-500 group-hover:opacity-100 dark:text-slate-500"
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
