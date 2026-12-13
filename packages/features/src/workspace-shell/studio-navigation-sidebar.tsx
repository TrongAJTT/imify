"use client";

import React from "react";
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
  groups: StudioNavGroup[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  widthPx: number;
  collapsedWidthPx?: number;
  expandLabel?: string;
  collapseLabel?: string;
}

export function StudioNavigationSidebar({
  headerLabel = "Imify",
  groups,
  collapsed,
  onToggleCollapse,
  widthPx,
  collapsedWidthPx = 56,
  expandLabel = "Expand navigation",
  collapseLabel = "Collapse navigation",
}: StudioNavigationSidebarProps) {
  const toggleLabel = collapsed ? expandLabel : collapseLabel;

  return (
    <nav
      className="shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col overflow-y-auto transition-[width] duration-200"
      style={{ width: collapsed ? collapsedWidthPx : widthPx }}
    >
      <div className="pt-4 pb-2 px-2 flex flex-col gap-0.5">
        <div
          className={`${
            collapsed
              ? "px-0 pb-2 justify-center"
              : "px-3 pb-2 pt-0.5 justify-between"
          } flex items-center`}
        >
          {!collapsed ? (
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-600 truncate">
              {headerLabel}
            </div>
          ) : null}

          <Tooltip content={toggleLabel} variant="nowrap">
            <button
              type="button"
              onClick={onToggleCollapse}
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

        {groups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {!collapsed ? (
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
                onClick={item.onClick}
                collapsed={collapsed}
              />
            ))}
          </div>
        ))}
      </div>
    </nav>
  );
}
