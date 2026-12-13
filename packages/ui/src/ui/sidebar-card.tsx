import React from "react";
import { ChevronRight, HelpCircle } from "lucide-react";
import { Tooltip } from "./tooltip";
import type { ColorTheme } from "./theme-config";

// Re-export ColorTheme for backward compatibility
export type { ColorTheme };

type SidebarCardProps = {
  icon?: React.ReactNode;
  label: string;
  sublabel?: string;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  /** @deprecated Ignored in Imify Studio neutral rows; kept for API compatibility. */
  colorTheme?: ColorTheme;
  /** @deprecated Legacy alias for colorTheme */
  theme?: ColorTheme;
  tooltipLabel?: string;
  tooltipContent?: string;
};

/**
 * Compact interactive row used inside Inspector sections to open sub-dialogs
 * or trigger secondary actions (e.g., Watermarking, File Renaming, EXIF).
 */
export function SidebarCard({
  icon,
  label,
  sublabel,
  onClick,
  disabled,
  className,
  tooltipLabel,
  tooltipContent,
}: SidebarCardProps) {
  return (
    <div className="relative group">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`w-full text-left flex items-center gap-2.5 rounded-md border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900/50 px-2.5 py-2 transition-colors hover:border-slate-300 hover:bg-slate-50/80 dark:hover:border-slate-700 dark:hover:bg-slate-800/60 ${
          disabled ? "cursor-not-allowed" : "cursor-pointer"
        } disabled:opacity-50 ${className || ""}`}
      >
        {icon ? (
          <div className="shrink-0 flex items-center justify-center text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors">
            {icon}
          </div>
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-medium text-slate-700 dark:text-slate-200">
            {label}
          </div>
          {sublabel ? (
            <div className="whitespace-pre-wrap break-words leading-tight text-[11px] text-slate-400 dark:text-slate-500">
              {sublabel}
            </div>
          ) : null}
        </div>

        {(tooltipContent || tooltipLabel) && (
          <div className="shrink-0 ml-1">
            <Tooltip
              content={tooltipContent}
              label={tooltipLabel}
              variant="wide2"
            >
              <HelpCircle
                size={14}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-help transition-colors"
              />
            </Tooltip>
          </div>
        )}

        {onClick ? (
          <ChevronRight
            size={14}
            className="shrink-0 text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors"
          />
        ) : null}
      </button>
    </div>
  );
}

export default SidebarCard;
