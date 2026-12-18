import React, { type ReactNode } from "react";
import { cn } from "./utils";

export interface EmptyStateCardProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  size?: "sm" | "md";
  dashed?: boolean;
  className?: string;
}

/**
 * Pure empty-state card without drag-drop or URL-import side effects.
 */
export function EmptyStateCard({
  icon,
  title,
  description,
  action,
  size = "md",
  dashed = false,
  className,
}: EmptyStateCardProps) {
  if (size === "sm") {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-3 rounded-lg border bg-slate-50/60 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900/40",
          dashed
            ? "border-dashed border-slate-300 dark:border-slate-700"
            : "border-slate-200",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {icon ? (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
              {icon}
            </div>
          ) : null}
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {title}
            </div>
            {description ? (
              <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                {description}
              </div>
            ) : null}
          </div>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border bg-slate-50/60 px-6 py-10 text-center dark:border-slate-800 dark:bg-slate-900/40",
        dashed
          ? "border-dashed border-slate-300 dark:border-slate-700"
          : "border-slate-200",
        className,
      )}
    >
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
          {icon}
        </div>
      ) : null}
      <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
        {title}
      </div>
      {description ? (
        <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
          {description}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
