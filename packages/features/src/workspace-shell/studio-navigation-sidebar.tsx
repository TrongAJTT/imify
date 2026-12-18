"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Tooltip } from "@imify/ui/ui/tooltip";

export interface StudioNavItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}

export interface StudioNavGroup {
  title: string;
  items: StudioNavItem[];
}

export interface StudioNavButtonProps {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  collapsed?: boolean;
}

const HOVER_OPEN_DELAY_MS = 120;
const HOVER_CLOSE_DELAY_MS = 150;

export function StudioNavButton({
  active,
  label,
  icon,
  onClick,
  collapsed = false,
}: StudioNavButtonProps) {
  const button = (
    <button
      className={`w-full flex items-center h-9 text-[13px] rounded-md transition-colors text-left ${
        collapsed ? "justify-center px-0" : "gap-2.5 px-3"
      } ${
        active
          ? "bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 font-semibold"
          : "font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
      }`}
      onClick={onClick}
      type="button"
    >
      <span
        className={`w-5 h-5 flex-shrink-0 flex items-center justify-center transition-colors ${
          collapsed ? "mx-auto" : ""
        } ${
          active
            ? "text-sky-600 dark:text-sky-400"
            : "text-slate-400 dark:text-slate-500"
        }`}
      >
        {icon}
      </span>
      {!collapsed ? <span className="truncate">{label}</span> : null}
    </button>
  );

  if (!collapsed) {
    return button;
  }

  return (
    <Tooltip content={label} variant="nowrap">
      {button}
    </Tooltip>
  );
}

export interface StudioNavigationSidebarProps {
  headerLabel?: string;
  topItems?: StudioNavItem[];
  groups: StudioNavGroup[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  widthPx: number;
  collapsedWidthPx?: number;
  expandOnHover?: boolean;
  expandLabel?: string;
  collapseLabel?: string;
}

export function StudioNavigationSidebar({
  headerLabel = "Imify",
  topItems,
  groups,
  collapsed,
  onToggleCollapse,
  widthPx,
  collapsedWidthPx = 56,
  expandOnHover = true,
  expandLabel = "Expand navigation",
  collapseLabel = "Collapse navigation",
}: StudioNavigationSidebarProps) {
  const [isHoverExpanded, setIsHoverExpanded] = useState(false);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!collapsed || !expandOnHover) {
      clearTimers();
      setIsHoverExpanded(false);
    }
  }, [collapsed, expandOnHover, clearTimers]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const handleMouseEnter = useCallback(() => {
    if (!collapsed || !expandOnHover) return;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      !window.matchMedia("(hover: hover)").matches
    ) {
      return;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (isHoverExpanded || openTimerRef.current) return;
    openTimerRef.current = setTimeout(() => {
      openTimerRef.current = null;
      setIsHoverExpanded(true);
    }, HOVER_OPEN_DELAY_MS);
  }, [collapsed, expandOnHover, isHoverExpanded]);

  const handleMouseLeave = useCallback(() => {
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (!isHoverExpanded) return;
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setIsHoverExpanded(false);
    }, HOVER_CLOSE_DELAY_MS);
  }, [isHoverExpanded]);

  const isOverlayActive = collapsed && expandOnHover && isHoverExpanded;
  const showExpandedLabels = !collapsed || isOverlayActive;
  const toggleLabel = collapsed ? expandLabel : collapseLabel;

  const navNode = (
    <nav
      className={`border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col overflow-y-auto transition-[width,box-shadow] duration-200 ${
        isOverlayActive
          ? "absolute inset-y-0 left-0 z-30 shadow-xl"
          : "shrink-0 h-full"
      }`}
      style={{ width: showExpandedLabels ? widthPx : collapsedWidthPx }}
    >
      <div className="pt-4 pb-2 px-2 flex flex-col gap-0.5">
        <div
          className={`${
            !showExpandedLabels
              ? "px-0 pb-2 justify-center"
              : "px-3 pb-2 pt-0.5 justify-between"
          } flex items-center`}
        >
          {showExpandedLabels ? (
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-600 truncate">
              {headerLabel}
            </div>
          ) : null}

          <Tooltip content={toggleLabel} variant="nowrap">
            <button
              type="button"
              onClick={() => {
                clearTimers();
                setIsHoverExpanded(false);
                onToggleCollapse();
              }}
              className="h-7 w-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:text-slate-400 dark:hover:bg-slate-800 transition-colors"
              aria-label={toggleLabel}
            >
              {collapsed ? (
                <PanelLeftOpen size={16} />
              ) : (
                <PanelLeftClose size={16} />
              )}
            </button>
          </Tooltip>
        </div>

        {topItems && topItems.length > 0 ? (
          <div className="mb-1 space-y-0.5 border-b border-slate-200 pb-2 dark:border-slate-800">
            {topItems.map((item) => (
              <StudioNavButton
                key={item.id}
                active={item.active}
                label={item.label}
                icon={item.icon}
                onClick={() => {
                  if (isOverlayActive) {
                    clearTimers();
                    setIsHoverExpanded(false);
                  }
                  item.onClick();
                }}
                collapsed={!showExpandedLabels}
              />
            ))}
          </div>
        ) : null}

        {groups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {showExpandedLabels ? (
              <div className="px-3 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-600 truncate">
                {group.title}
              </div>
            ) : null}

            {group.items.map((item) => (
              <StudioNavButton
                key={item.id}
                active={item.active}
                label={item.label}
                icon={item.icon}
                onClick={() => {
                  if (isOverlayActive) {
                    clearTimers();
                    setIsHoverExpanded(false);
                  }
                  item.onClick();
                }}
                collapsed={!showExpandedLabels}
              />
            ))}
          </div>
        ))}
      </div>
    </nav>
  );

  if (!collapsed) {
    return navNode;
  }

  return (
    <div
      className="relative shrink-0 h-full"
      style={{ width: collapsedWidthPx }}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {navNode}
    </div>
  );
}
