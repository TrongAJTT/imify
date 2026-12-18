"use client";

import React from "react";

export interface WorkspaceCanvasLayoutProps {
  header?: React.ReactNode;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  canvasSlotClassName?: string;
}

/**
 * Standard flex-fill layout for canvas-centric tool workspaces inside
 * StudioWorkspaceShell. Keeps header, toolbar, and footer shrink-0 while
 * expanding the canvas stage to occupy the remaining center-panel height.
 */
export function WorkspaceCanvasLayout({
  header,
  toolbar,
  children,
  footer,
  className = "",
  canvasSlotClassName = "",
}: WorkspaceCanvasLayoutProps) {
  return (
    <div className={`flex flex-1 h-full min-h-0 flex-col gap-3 ${className}`}>
      {header ? <div className="shrink-0">{header}</div> : null}
      {toolbar ? <div className="shrink-0">{toolbar}</div> : null}
      <div
        className={`flex flex-1 min-h-[320px] flex-col ${canvasSlotClassName}`}
      >
        {children}
      </div>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}
