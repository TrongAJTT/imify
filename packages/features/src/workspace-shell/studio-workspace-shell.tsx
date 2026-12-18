"use client";

import React from "react";
import { BottomSheet, BottomSheetTriggerBar } from "@imify/ui";
import { CONFIGURATION_SIDEBAR_MAX_PERCENT } from "../workspace-chrome/layout-preferences";

export interface StudioWorkspaceShellProps {
  leftSidebar?: React.ReactNode;
  subHeader?: React.ReactNode;
  children: React.ReactNode;
  rightSidebar?: React.ReactNode;
  rightSidebarWidthPx: number;
  rightSidebarTitle?: string;
  isDesktopLayout: boolean;
  isMobileSidebarOpen?: boolean;
  onMobileSidebarOpenChange?: (open: boolean) => void;
  mainClassName?: string;
}

export function StudioWorkspaceShell({
  leftSidebar,
  subHeader,
  children,
  rightSidebar,
  rightSidebarWidthPx,
  rightSidebarTitle = "Configuration",
  isDesktopLayout,
  isMobileSidebarOpen = false,
  onMobileSidebarOpenChange,
  mainClassName = "",
}: StudioWorkspaceShellProps) {
  const hasRightSidebar = Boolean(rightSidebar);
  const showDesktopRightSidebar = isDesktopLayout && hasRightSidebar;
  const showMobileRightSidebar = !isDesktopLayout && hasRightSidebar;

  return (
    <>
      <div className="flex-1 flex overflow-hidden min-h-0">
        {leftSidebar ?? null}

        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {subHeader ?? null}

          <main
            className={`flex-1 flex flex-col min-h-0 overflow-y-auto bg-white dark:bg-slate-950 p-2 md:p-6 ${
              showMobileRightSidebar ? "pb-14" : ""
            } ${mainClassName}`}
          >
            {children}
          </main>
        </div>

        {showDesktopRightSidebar ? (
          <aside
            className="shrink-0 border-l border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-col overflow-y-auto"
            style={{
              width: `min(${rightSidebarWidthPx}px, ${CONFIGURATION_SIDEBAR_MAX_PERCENT}%)`,
            }}
          >
            {rightSidebar}
          </aside>
        ) : null}
      </div>

      {showMobileRightSidebar ? (
        <>
          <BottomSheet
            isOpen={isMobileSidebarOpen}
            onClose={() => onMobileSidebarOpenChange?.(false)}
            title={rightSidebarTitle}
          >
            <div className="h-full overflow-auto">{rightSidebar}</div>
          </BottomSheet>

          <BottomSheetTriggerBar
            onClick={() => onMobileSidebarOpenChange?.(true)}
            title={rightSidebarTitle}
          />
        </>
      ) : null}
    </>
  );
}
