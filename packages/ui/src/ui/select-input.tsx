import { HelpCircle } from "lucide-react";
import React, { type ReactNode } from "react";

import { Select, type SelectOption } from "./select";
import { LabelText } from "./typography";
import { Tooltip } from "./tooltip";

export type SelectInputOption = SelectOption<string>;

export function SelectInput({
  label,
  value,
  options,
  onChange,
  disabled,
  className = "",
  tooltipLabel,
  tooltipContent,
  labelAction,
}: {
  label: string;
  value: string;
  options: SelectInputOption[];
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
  tooltipLabel?: string;
  tooltipContent?: ReactNode;
  labelAction?: ReactNode;
}) {
  const labelElement = (
    <div className="flex items-center gap-1">
      <span>{label}</span>
      {(tooltipLabel || tooltipContent) && (
        <Tooltip label={tooltipLabel} content={tooltipContent} variant="wide1">
          <HelpCircle
            size={12}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 cursor-help"
          />
        </Tooltip>
      )}
    </div>
  );

  return (
    <div className={`space-y-1 ${className}`}>
      {labelAction ? (
        <div className="flex items-center justify-between gap-2">
          <LabelText
            className={`text-xs ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
          >
            {labelElement}
          </LabelText>
          {labelAction}
        </div>
      ) : (
        <LabelText
          className={`text-xs ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
        >
          {labelElement}
        </LabelText>
      )}
      <Select
        value={value}
        options={options}
        onChange={onChange}
        disabled={disabled}
        fullWidth
        size="default"
      />
    </div>
  );
}
