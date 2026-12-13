import React, { useState } from "react";
import * as Collapsible from "@radix-ui/react-collapsible";
import { ChevronDown } from "lucide-react";
import { useAccordionGroup } from "./accordion-group";
import type { ColorTheme } from "./theme-config";

type AccordionCardProps = {
  icon?: React.ReactNode;
  label: string;
  sublabel?: string;
  disabled?: boolean;
  className?: string;
  childrenClassName?: string;
  defaultOpen?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
  /** If true, accordion is always open and chevron is hidden */
  alwaysOpen?: boolean;
  /** Unique ID for mutually exclusive accordion group */
  groupId?: string;
  /**
   * Presentation variant:
   * - `"flat"` (default): Pro Inspector section separated by a 1px bottom hairline.
   * - `"card"`: Neutral bordered container for standalone dialogs/surfaces.
   */
  variant?: "flat" | "card";
  /**
   * @deprecated Decorative color themes are ignored in Imify Studio; kept for API compatibility.
   */
  colorTheme?: ColorTheme;
};

/**
 * Collapsible Inspector Section (formerly boxed AccordionCard).
 * Uses neutral surfaces and hairline dividers by default so the user's
 * image canvas remains the focal point.
 */
export function AccordionCard({
  icon,
  label,
  sublabel,
  disabled,
  className,
  childrenClassName,
  defaultOpen,
  isOpen: controlledOpen,
  onOpenChange,
  children,
  alwaysOpen = false,
  groupId,
  variant = "flat",
}: AccordionCardProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen ?? true);
  const groupContext = groupId ? useAccordionGroup() : null;

  const isOpen = alwaysOpen
    ? true
    : groupContext
      ? groupContext.openId === groupId
      : (controlledOpen ?? uncontrolledOpen) && !disabled;

  const handleOpenChange = (open: boolean) => {
    if (alwaysOpen) return;

    if (groupContext && groupId) {
      groupContext.setOpenId(open ? groupId : null);
    } else {
      setUncontrolledOpen(open);
      onOpenChange?.(open);
    }
  };

  const isDisabled = disabled;
  const isCardVariant = variant === "card";

  const containerClassName = isCardVariant
    ? "rounded-lg overflow-hidden transition-colors border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50"
    : "border-b border-slate-200/80 dark:border-slate-800/80 transition-colors";

  const headerInteractiveClassName = alwaysOpen
    ? "cursor-default"
    : "cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40";

  return (
    <Collapsible.Root
      open={isOpen}
      onOpenChange={handleOpenChange}
      disabled={isDisabled}
      data-accordion-card-container=""
      data-accordion-open={isOpen ? "true" : "false"}
    >
      <div className={containerClassName}>
        <Collapsible.Trigger asChild>
          <button
            type="button"
            disabled={isDisabled}
            data-accordion-card-header=""
            className={`group w-full text-left flex items-center gap-2 px-3 py-2.5 transition-colors ${headerInteractiveClassName} disabled:opacity-50 ${className || ""}`}
          >
            {icon ? (
              <div
                className={`shrink-0 flex items-center justify-center transition-colors ${
                  isOpen
                    ? "text-slate-600 dark:text-slate-300"
                    : "text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300"
                }`}
              >
                {icon}
              </div>
            ) : null}

            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] font-semibold text-slate-800 dark:text-slate-200">
                {label}
              </div>
              {!isOpen && sublabel ? (
                <div className="truncate text-[11px] text-slate-400 dark:text-slate-500">
                  {sublabel}
                </div>
              ) : null}
            </div>

            {!alwaysOpen && (
              <div className="shrink-0 flex items-center justify-center text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors">
                <ChevronDown
                  size={15}
                  className={`transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
                />
              </div>
            )}
          </button>
        </Collapsible.Trigger>

        <Collapsible.Content
          className={`overflow-hidden data-[state=open]:animate-collapsible-down data-[state=closed]:animate-collapsible-up ${
            isCardVariant && isOpen
              ? "border-t border-slate-200/80 dark:border-slate-800/80"
              : ""
          }`}
        >
          <div className={childrenClassName || "px-3 pb-3 pt-1"}>
            {children}
          </div>
        </Collapsible.Content>
      </div>
    </Collapsible.Root>
  );
}

export default AccordionCard;
