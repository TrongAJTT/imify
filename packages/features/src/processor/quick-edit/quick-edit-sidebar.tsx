import React from "react";
import {
  ArrowUpRight,
  Circle,
  Crop,
  Eraser,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Maximize2,
  Minus,
  Paintbrush,
  RotateCcw,
  RotateCw,
  Square,
} from "lucide-react";
import {
  AccordionCard,
  Button,
  ColorPickerPopover,
  LabelText,
  SegmentedControl,
  SelectChip,
  SliderInput,
} from "@imify/ui";
import { useTranslation } from "@imify/i18n";
import { useBatchStore } from "@imify/stores/stores/batch-store";
import { QuickResizePresetBar } from "../resize-card";
import { useProcessorContextConfig } from "../use-processor-context-config";
import {
  hasCropOrTransformEdits,
  hasPaintOperations,
  hasRedactOperations,
  useSingleQuickEditStore,
} from "./quick-edit-store";
import type { CropAspectPreset, PaintToolKind } from "./types";

const QUICK_PALETTE_COLORS = [
  "#ef4444",
  "#f59e0b",
  "#10b981",
  "#0ea5e9",
  "#1e293b",
  "#ffffff",
  "#64748b",
  "#000000",
] as const;

const CROP_ASPECT_OPTIONS: Array<{ value: CropAspectPreset; label: string }> = [
  { value: "free", label: "Free" },
  { value: "original", label: "Original" },
  { value: "1:1", label: "1:1" },
  { value: "4:3", label: "4:3" },
  { value: "16:9", label: "16:9" },
  { value: "9:16", label: "9:16" },
];

export function QuickEditSidebar({ disabled = false }: { disabled?: boolean }) {
  const { t } = useTranslation("processor");

  const { config: singleConfig } = useProcessorContextConfig("single");
  const { resizeMode, resizeValue, resizeApplyTo } = singleConfig;
  const setResizeMode = useBatchStore((s) => s.setResizeMode);
  const setResizeValue = useBatchStore((s) => s.setResizeValue);
  const setResizeApplyTo = useBatchStore((s) => s.setResizeApplyTo);

  const workspaceMode = useSingleQuickEditStore((s) => s.workspaceMode);
  const present = useSingleQuickEditStore((s) => s.present);
  const cropAspectPreset = useSingleQuickEditStore((s) => s.cropAspectPreset);
  const paintTool = useSingleQuickEditStore((s) => s.paintTool);
  const paintColor = useSingleQuickEditStore((s) => s.paintColor);
  const paintFillMode = useSingleQuickEditStore((s) => s.paintFillMode);
  const paintSizePx = useSingleQuickEditStore((s) => s.paintSizePx);
  const paintOpacity = useSingleQuickEditStore((s) => s.paintOpacity);
  const redactMode = useSingleQuickEditStore((s) => s.redactMode);
  const redactGeometry = useSingleQuickEditStore((s) => s.redactGeometry);
  const redactIntensity = useSingleQuickEditStore((s) => s.redactIntensity);
  const redactBrushSizePx = useSingleQuickEditStore(
    (s) => s.redactBrushSizePx,
  );
  const redactSolidColor = useSingleQuickEditStore((s) => s.redactSolidColor);

  const setWorkspaceMode = useSingleQuickEditStore((s) => s.setWorkspaceMode);
  const setCropAspectPreset = useSingleQuickEditStore(
    (s) => s.setCropAspectPreset,
  );
  const rotateBy = useSingleQuickEditStore((s) => s.rotateBy);
  const toggleFlipH = useSingleQuickEditStore((s) => s.toggleFlipH);
  const toggleFlipV = useSingleQuickEditStore((s) => s.toggleFlipV);
  const resetCropAndTransform = useSingleQuickEditStore(
    (s) => s.resetCropAndTransform,
  );
  const setPaintTool = useSingleQuickEditStore((s) => s.setPaintTool);
  const setPaintColor = useSingleQuickEditStore((s) => s.setPaintColor);
  const setPaintFillMode = useSingleQuickEditStore((s) => s.setPaintFillMode);
  const setPaintSizePx = useSingleQuickEditStore((s) => s.setPaintSizePx);
  const setPaintOpacity = useSingleQuickEditStore((s) => s.setPaintOpacity);
  const clearPaint = useSingleQuickEditStore((s) => s.clearPaint);
  const setRedactMode = useSingleQuickEditStore((s) => s.setRedactMode);
  const setRedactGeometry = useSingleQuickEditStore((s) => s.setRedactGeometry);
  const setRedactIntensity = useSingleQuickEditStore(
    (s) => s.setRedactIntensity,
  );
  const setRedactBrushSizePx = useSingleQuickEditStore(
    (s) => s.setRedactBrushSizePx,
  );
  const setRedactSolidColor = useSingleQuickEditStore(
    (s) => s.setRedactSolidColor,
  );
  const clearRedacts = useSingleQuickEditStore((s) => s.clearRedacts);

  const paintTools: Array<{
    id: PaintToolKind;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: "brush", label: t("quickEdit.tools.brush"), icon: <Paintbrush size={13} /> },
    { id: "line", label: t("quickEdit.tools.line"), icon: <Minus size={13} /> },
    { id: "arrow", label: t("quickEdit.tools.arrow"), icon: <ArrowUpRight size={13} /> },
    { id: "rect", label: t("quickEdit.tools.rect"), icon: <Square size={13} /> },
    { id: "ellipse", label: t("quickEdit.tools.ellipse"), icon: <Circle size={13} /> },
    { id: "eraser", label: t("quickEdit.tools.eraser"), icon: <Eraser size={13} /> },
  ];

  const paintCount = present.operations.filter(
    (op) => op.kind !== "redact",
  ).length;
  const redactCount = present.operations.filter(
    (op) => op.kind === "redact",
  ).length;

  return (
    <div className="divide-y divide-slate-200 dark:divide-slate-800">
      {/* Quick Resize Presets */}
      <AccordionCard
        icon={<Maximize2 size={14} />}
        label={t("quickResizePresets")}
        sublabel={
          resizeMode === "inherit"
            ? "100%"
            : resizeMode === "scale"
              ? `${resizeValue}%`
              : `${resizeValue}px`
        }
        defaultOpen={true}
        disabled={disabled}
      >
        <QuickResizePresetBar
          resizeMode={resizeMode}
          resizeValue={resizeValue}
          resizeApplyTo={resizeApplyTo}
          disabled={disabled}
          onSelectOriginal={() => setResizeMode("inherit", "single")}
          onSelectScalePercent={(percent) => {
            setResizeMode("scale", "single");
            setResizeValue(percent, "single");
          }}
          onSelectFitLongestPx={(px) => {
            setResizeMode("fit_value", "single");
            setResizeApplyTo("longest", "single");
            setResizeValue(px, "single");
          }}
        />
      </AccordionCard>

      {/* Crop & Transform */}
      <AccordionCard
        icon={<Crop size={14} />}
        label={t("quickEdit.cropTitle")}
        sublabel={
          hasCropOrTransformEdits(present)
            ? `${present.transform.rotation}°${present.cropRect ? " • Cropped" : ""}`
            : t("quickEdit.originalRatio")
        }
        isOpen={workspaceMode === "crop"}
        onOpenChange={(open) => {
          if (open) setWorkspaceMode("crop");
        }}
        disabled={disabled}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <LabelText className="text-xs">{t("quickEdit.aspectRatio")}</LabelText>
            <div className="grid grid-cols-3 gap-1.5">
              {CROP_ASPECT_OPTIONS.map((opt) => (
                <SelectChip
                  key={opt.value}
                  label={opt.value === "free" ? t("quickEdit.free") : opt.value === "original" ? t("quickEdit.originalRatio") : opt.label}
                  isActive={cropAspectPreset === opt.value}
                  onClick={() => {
                    setWorkspaceMode("crop");
                    setCropAspectPreset(opt.value);
                  }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <LabelText className="text-xs">{t("quickEdit.transform")}</LabelText>
            <div className="grid grid-cols-4 gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setWorkspaceMode("crop");
                  rotateBy(-90);
                }}
                title="-90°"
                className="h-8 px-2"
              >
                <RotateCcw size={14} />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setWorkspaceMode("crop");
                  rotateBy(90);
                }}
                title="+90°"
                className="h-8 px-2"
              >
                <RotateCw size={14} />
              </Button>
              <Button
                type="button"
                variant={present.transform.flipH ? "primary" : "secondary"}
                size="sm"
                onClick={() => {
                  setWorkspaceMode("crop");
                  toggleFlipH();
                }}
                title={t("quickEdit.flipH")}
                className="h-8 px-2"
              >
                <FlipHorizontal2 size={14} />
              </Button>
              <Button
                type="button"
                variant={present.transform.flipV ? "primary" : "secondary"}
                size="sm"
                onClick={() => {
                  setWorkspaceMode("crop");
                  toggleFlipV();
                }}
                title={t("quickEdit.flipV")}
                className="h-8 px-2"
              >
                <FlipVertical2 size={14} />
              </Button>
            </div>
          </div>

          {hasCropOrTransformEdits(present) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetCropAndTransform}
              className="w-full justify-center text-xs"
            >
              {t("quickEdit.resetCrop")}
            </Button>
          )}
        </div>
      </AccordionCard>

      {/* Paint-lite */}
      <AccordionCard
        icon={<Paintbrush size={14} />}
        label={t("quickEdit.paintTitle")}
        sublabel={
          paintCount > 0
            ? `${paintCount} ${t("quickEdit.strokesUnit")}`
            : t("quickEdit.paintSubtitle")
        }
        isOpen={workspaceMode === "paint"}
        onOpenChange={(open) => {
          if (open) setWorkspaceMode("paint");
        }}
        disabled={disabled}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-1.5">
            {paintTools.map((tool) => (
              <SelectChip
                key={tool.id}
                label={tool.label}
                icon={tool.icon}
                isActive={paintTool === tool.id}
                onClick={() => {
                  setWorkspaceMode("paint");
                  setPaintTool(tool.id);
                }}
              />
            ))}
          </div>

          {(paintTool === "rect" || paintTool === "ellipse") && (
            <SegmentedControl
              value={paintFillMode}
              onChange={(val) => setPaintFillMode(val)}
              options={[
                { value: "stroke", label: t("quickEdit.stroke") },
                { value: "fill", label: t("quickEdit.fill") },
              ]}
              wrapperClassName="w-full"
              groupClassName="w-full grid grid-cols-2"
              buttonClassName="justify-center"
            />
          )}

          {paintTool !== "eraser" && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_PALETTE_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={hex}
                    onClick={() => setPaintColor(hex)}
                    className={`h-6 w-6 rounded-md border transition-transform ${
                      paintColor.toLowerCase() === hex.toLowerCase()
                        ? "scale-105 border-sky-500 ring-2 ring-sky-500/30"
                        : "border-slate-300 dark:border-slate-700"
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <ColorPickerPopover
                label={t("quickEdit.color")}
                value={paintColor}
                onChange={setPaintColor}
                outputMode="hex"
              />
            </div>
          )}

          <SliderInput
            label={t("quickEdit.brushSize")}
            value={paintSizePx}
            min={2}
            max={64}
            step={1}
            suffix="px"
            onChange={setPaintSizePx}
          />

          {paintTool !== "eraser" && (
            <SliderInput
              label={t("quickEdit.opacity")}
              value={paintOpacity}
              min={10}
              max={100}
              step={5}
              suffix="%"
              onChange={setPaintOpacity}
            />
          )}

          {hasPaintOperations(present) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearPaint}
              className="w-full justify-center text-xs text-rose-600 dark:text-rose-400"
            >
              {t("quickEdit.clearPaint")}
            </Button>
          )}
        </div>
      </AccordionCard>

      {/* Region Blur / Redact */}
      <AccordionCard
        icon={<EyeOff size={14} />}
        label={t("quickEdit.blurTitle")}
        sublabel={
          redactCount > 0
            ? `${redactCount} ${t("quickEdit.regionsUnit")}`
            : t("quickEdit.blurSubtitle")
        }
        isOpen={workspaceMode === "blur"}
        onOpenChange={(open) => {
          if (open) setWorkspaceMode("blur");
        }}
        disabled={disabled}
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <LabelText className="text-xs">{t("quickEdit.redactType")}</LabelText>
            <SegmentedControl
              value={redactMode}
              onChange={(val) => {
                setWorkspaceMode("blur");
                setRedactMode(val);
              }}
              options={[
                { value: "blur", label: t("quickEdit.modeBlur") },
                { value: "mosaic", label: t("quickEdit.modeMosaic") },
                { value: "solid", label: t("quickEdit.modeSolid") },
              ]}
              wrapperClassName="w-full"
              groupClassName="w-full grid grid-cols-3"
              buttonClassName="justify-center"
            />
          </div>

          <div className="space-y-1.5">
            <LabelText className="text-xs">{t("quickEdit.redactShape")}</LabelText>
            <SegmentedControl
              value={redactGeometry}
              onChange={(val) => {
                setWorkspaceMode("blur");
                setRedactGeometry(val);
              }}
              options={[
                { value: "rect", label: t("quickEdit.shapeBox") },
                { value: "brush", label: t("quickEdit.shapeBrush") },
              ]}
              wrapperClassName="w-full"
              groupClassName="w-full grid grid-cols-2"
              buttonClassName="justify-center"
            />
          </div>

          {redactMode === "solid" ? (
            <ColorPickerPopover
              label={t("quickEdit.color")}
              value={redactSolidColor}
              onChange={setRedactSolidColor}
              outputMode="hex"
            />
          ) : (
            <SliderInput
              label={t("quickEdit.intensity")}
              value={redactIntensity}
              min={15}
              max={100}
              step={5}
              suffix="%"
              onChange={setRedactIntensity}
            />
          )}

          {redactGeometry === "brush" && (
            <SliderInput
              label={t("quickEdit.brushSize")}
              value={redactBrushSizePx}
              min={8}
              max={96}
              step={2}
              suffix="px"
              onChange={setRedactBrushSizePx}
            />
          )}

          {hasRedactOperations(present) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={clearRedacts}
              className="w-full justify-center text-xs text-rose-600 dark:text-rose-400"
            >
              {t("quickEdit.clearBlurs")}
            </Button>
          )}
        </div>
      </AccordionCard>
    </div>
  );
}
