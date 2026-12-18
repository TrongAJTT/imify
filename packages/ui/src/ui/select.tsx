import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "./utils";

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export type SelectSize = "xs" | "sm" | "default";
export type SelectSurface = "default" | "overlay";

export interface SelectProps<T extends string = string> {
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  size?: SelectSize;
  surface?: SelectSurface;
  fullWidth?: boolean;
  disabled?: boolean;
  id?: string;
  name?: string;
  title?: string;
  "aria-label"?: string;
  className?: string;
  selectClassName?: string;
}

const SIZE_CLASSES: Record<SelectSize, string> = {
  xs: "h-7 pl-2.5 pr-7 text-[11px] leading-4",
  sm: "h-8 pl-2.5 pr-7 text-xs leading-5",
  default: "h-9 pl-3 pr-8 text-xs leading-5",
};

const SURFACE_CLASSES: Record<SelectSurface, string> = {
  default:
    "border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-300 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-slate-600 dark:focus:border-sky-400",
  overlay:
    "border-white/10 bg-slate-800 text-slate-100 hover:bg-slate-700 focus:border-sky-400 focus:ring-2 focus:ring-sky-400/25 [color-scheme:dark]",
};

/**
 * Shared Imify Studio basic dropdown select backed by a native select element.
 */
export function Select<T extends string = string>({
  value,
  options,
  onChange,
  size = "default",
  surface = "default",
  fullWidth = false,
  disabled = false,
  id,
  name,
  title,
  "aria-label": ariaLabel,
  className,
  selectClassName,
}: SelectProps<T>) {
  const isOverlay = surface === "overlay";
  const optionClass = isOverlay
    ? "bg-slate-900 text-slate-100"
    : "bg-white text-slate-800 dark:bg-slate-900 dark:text-slate-100";

  return (
    <div
      className={cn(
        "relative",
        fullWidth ? "w-full" : "inline-flex",
        className,
      )}
    >
      <select
        id={id}
        name={name}
        title={title}
        aria-label={ariaLabel}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as T)}
        className={cn(
          "w-full cursor-pointer appearance-none rounded-md border font-medium outline-none transition-all disabled:cursor-not-allowed disabled:opacity-50",
          SIZE_CLASSES[size],
          SURFACE_CLASSES[surface],
          selectClassName,
        )}
      >
        {options.map((opt) => (
          <option
            key={opt.value}
            value={opt.value}
            disabled={opt.disabled}
            className={optionClass}
          >
            {opt.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={size === "xs" ? 12 : 14}
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2",
          size === "xs" ? "right-2" : "right-2.5",
          isOverlay ? "text-slate-400" : "text-slate-400 dark:text-slate-500",
          disabled && "opacity-50",
        )}
      />
    </div>
  );
}
