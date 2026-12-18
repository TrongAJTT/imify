"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Cpu,
  ImagePlus,
  Search,
  Settings,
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

/**
 * Software-first Studio Home Dashboard shared across Web (PWA) and Desktop shells.
 */
export function StudioHomeDashboard({
  platform,
  toolGroups,
  onOpenTool,
  onOpenPreset,
  onDropImageForTool,
  onOpenSettings,
}: StudioHomeDashboardProps) {
  const { t } = useTranslation("workspace");
  const appVersion = useMemo(() => getAppMetadata().version, []);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [query, setQuery] = useState("");
  const [dropTargetTool, setDropTargetTool] =
    useState<FileHandoffTargetToolId>("single-processor");
  const [isDragOver, setIsDragOver] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [capabilities, setCapabilities] =
    useState<NativeEngineCapabilities | null>(null);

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
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
        onDropImageForTool(files[0], dropTargetTool);
      }
    },
  });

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
        const context: "single" | "batch" = isBatchRecent
          ? "batch"
          : "single";
        rows.push({
          key: `processor-${preset.id}`,
          id: preset.id,
          name: preset.name,
          module: "processor",
          context,
          toolId:
            context === "batch" ? "batch-processor" : "single-processor",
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

    return rows.slice(0, 5);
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

  const engineLabel =
    platform === "desktop" && capabilities?.available
      ? t("dashboard.engineNative", {
          cores: capabilities.cpuCores,
          defaultValue: `Native Rust · ${capabilities.cpuCores} cores`,
        })
      : t("dashboard.engineWasm", {
          defaultValue: "WebAssembly · Local",
        });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 py-2">
      {/* Studio Header Strip */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {t("dashboard.title", { defaultValue: "Imify Studio" })}
            </h1>
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              v{appVersion}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <Cpu className="h-3 w-3 text-slate-400 dark:text-slate-500" />
              <span className="tabular-nums">{engineLabel}</span>
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t("dashboard.subtitle", {
              defaultValue:
                "Local-first workspace for image processing, layout, and inspection.",
            })}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape" && query) {
                  setQuery("");
                }
              }}
              placeholder={t("dashboard.searchPlaceholder", {
                defaultValue: "Filter tools (press / )...",
              })}
              className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-sky-400"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                aria-label="Clear filter"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>

          {onOpenSettings ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onOpenSettings}
              className="h-8 shrink-0 gap-1.5 px-2.5 text-xs"
            >
              <Settings className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {t("dashboard.openSettings", { defaultValue: "Settings" })}
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Action Band: Quick Drop + Recent Presets */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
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
          className={`flex flex-col justify-between rounded-xl border border-dashed p-4 transition-colors lg:col-span-7 ${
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

          <div className="mt-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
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
              {t("dashboard.quickDropBrowse", { defaultValue: "Choose image" })}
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
            <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              {dropError}
            </p>
          ) : null}
        </div>

        {/* Recent Presets Card */}
        <div className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/50 lg:col-span-5">
          <div className="mb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Bookmark className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500 dark:text-slate-400">
                {t("dashboard.recentPresetsTitle", {
                  defaultValue: "Recent Presets",
                })}
              </span>
            </div>
          </div>

          {recentPresetRows.length === 0 ? (
            <div className="flex flex-1 items-center justify-center py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {t("dashboard.recentPresetsEmpty", {
                defaultValue: "No saved presets yet. Open a tool to create one.",
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-1">
              {recentPresetRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() =>
                    onOpenPreset(row.module, row.id, row.context)
                  }
                  className="group flex h-9 w-full items-center justify-between gap-2 rounded-md px-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center text-slate-400 transition-colors group-hover:text-sky-600 dark:text-slate-500 dark:group-hover:text-sky-400">
                      {renderWorkspaceToolIcon(row.toolId, 15)}
                    </span>
                    <span className="truncate text-[13px] font-medium text-slate-800 dark:text-slate-200">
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {group.items.map((tool) => {
                  const descKey = TOOL_DESCRIPTION_KEY_MAP[tool.id];
                  const description =
                    tool.description ??
                    (descKey ? t(descKey, { defaultValue: "" }) : "");
                  const previewPath = TOOL_PREVIEW_ASSET_MAP[tool.id];
                  const isSvgIllustration = previewPath?.endsWith(".svg");

                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => onOpenTool(tool.id, tool.href)}
                      className="group flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white text-left transition-colors hover:border-sky-400/70 hover:bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-sky-500/60 dark:hover:bg-slate-900"
                    >
                      {previewPath ? (
                        <div className="relative h-28 w-full overflow-hidden border-b border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950">
                          <img
                            src={resolveFeatureMediaAssetUrl(previewPath)}
                            alt={tool.label}
                            loading="lazy"
                            className={`h-full w-full transition-transform duration-300 group-hover:scale-[1.03] ${
                              isSvgIllustration
                                ? "object-contain p-3 bg-slate-50 dark:bg-slate-900"
                                : "object-cover object-top"
                            }`}
                          />
                        </div>
                      ) : null}

                      <div className="flex w-full flex-1 flex-col gap-1.5 p-3">
                        <div className="flex w-full items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 transition-colors group-hover:bg-sky-50 group-hover:text-sky-600 dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-sky-500/15 dark:group-hover:text-sky-400">
                              {renderWorkspaceToolIcon(tool.id, 15)}
                            </span>
                            <span className="truncate text-[13px] font-semibold text-slate-900 dark:text-slate-100">
                              {tool.label}
                            </span>
                          </div>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-slate-400 opacity-0 transition-opacity group-hover:text-sky-500 group-hover:opacity-100 dark:text-slate-500" />
                        </div>

                        {description ? (
                          <p className="line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                            {description}
                          </p>
                        ) : null}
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
