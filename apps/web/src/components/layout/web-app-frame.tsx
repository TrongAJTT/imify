"use client";

import React from "react";
import { useWebPageMode } from "@/hooks/use-web-page-mode";

export function WebAppFrame({ children }: { children: React.ReactNode }) {
  const { isMonolithicPage } = useWebPageMode();

  if (isMonolithicPage) {
    return <div className="min-h-dvh flex flex-col">{children}</div>;
  }

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-white dark:bg-slate-950">
      {children}
    </div>
  );
}
