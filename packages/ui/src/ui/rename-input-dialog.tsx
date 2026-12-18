import React, { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { buildSmartOutputFileName } from "@imify/core/file-name-pattern";
import { Button } from "./button";
import { TextInput } from "./text-input";
import { BaseDialog } from "./base-dialog";
import { LabelText } from "./typography";

export interface RenameInputDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (value: string) => void;
  title?: string;
  label?: string;
  placeholder?: string;
  patternLabel?: string;
  previewLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  initialValue?: string;
  renamePattern: string;
}

export function RenameInputDialog({
  isOpen,
  onClose,
  onConfirm,
  title = "Custom Filename Input",
  label = "Enter custom input to include in the filename",
  placeholder = "e.g. holiday_trip, instagram_post",
  patternLabel = "Naming pattern",
  previewLabel = "Preview",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  initialValue = "",
  renamePattern,
}: RenameInputDialogProps) {
  const [value, setValue] = useState(initialValue);

  useEffect(() => {
    if (isOpen) {
      setValue(initialValue);
    }
  }, [isOpen, initialValue]);

  const trimmedValue = value.trim();

  const livePreview = useMemo(() => {
    return buildSmartOutputFileName({
      pattern: renamePattern || "[OriginalName]_[Input].[Ext]",
      originalFileName: "photo.jpg",
      outputExtension: "webp",
      index: 1,
      totalFiles: 12,
      dimensions: { width: 1920, height: 1080 },
      now: new Date(2026, 0, 15, 9, 30, 0),
      input: trimmedValue || "input",
    });
  }, [renamePattern, trimmedValue]);

  const handleConfirm = () => {
    if (!trimmedValue) {
      return;
    }
    onConfirm(trimmedValue);
  };

  return (
    <BaseDialog
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      contentClassName="w-full rounded-none overflow-hidden flex flex-col"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/60">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 tracking-tight pr-6">
          {title}
        </h3>
      </div>

      <div className="p-5 space-y-4">
        <TextInput
          label={label}
          value={value}
          onChange={setValue}
          placeholder={placeholder}
          autoFocus
          onKeyDown={(e) => {
            if (e.key === "Enter" && trimmedValue) {
              e.preventDefault();
              handleConfirm();
            }
          }}
        />

        <div className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <LabelText className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {patternLabel}
            </LabelText>
            <code className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
              {renamePattern}
            </code>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
            <LabelText className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {previewLabel}
            </LabelText>
            <code className="truncate font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
              {livePreview}
            </code>
          </div>
        </div>
      </div>

      <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex justify-end gap-2.5">
        <Button
          type="button"
          variant="secondary"
          onClick={onClose}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="primary"
          onClick={handleConfirm}
          disabled={!trimmedValue}
          className="px-4 flex items-center gap-1.5"
        >
          <Check className="w-4 h-4" />
          {confirmLabel}
        </Button>
      </div>
    </BaseDialog>
  );
}
