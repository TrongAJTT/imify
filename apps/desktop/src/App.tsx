import React, { useEffect, useState } from "react";
import { bootstrapDesktopEngine } from "./adapters/desktop-engine-adapter";
import { initI18n } from "@imify/i18n";
import { SingleProcessorWorkspace, BatchProcessorWorkspace } from "@imify/features/processor";
import { SplitterTab } from "@imify/features/splitter";
import { SplicingTab } from "@imify/features/splicing";
import { PatternTab } from "@imify/features/pattern";
import { DiffcheckerWorkspace } from "@imify/features/diffchecker";
import { InspectorWorkspace } from "@imify/features/inspector";
import { QrGeneratorWorkspace } from "@imify/features/qr-generator";
import { QrReaderWorkspace } from "@imify/features/qr-reader";
import { WhatsNewUpdateNotificationGate } from "@imify/features/workspace-chrome/whats-new-update-notification-gate";
import { GlobalModalsHost } from "@imify/features/shared/global-modals-host";

type DesktopTab =
  | "single"
  | "batch"
  | "splitter"
  | "splicing"
  | "pattern"
  | "diffchecker"
  | "inspector"
  | "qr-generator"
  | "qr-reader";

export function App() {
  const [activeTab, setActiveTab] = useState<DesktopTab>("single");
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    bootstrapDesktopEngine();
    initI18n();
    setIsReady(true);
  }, []);

  if (!isReady) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-900 text-slate-100">
        <div className="text-sm font-medium animate-pulse">Đang khởi tạo Imify Desktop...</div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-900 text-slate-100 font-sans">
      {/* Desktop Header Navigation */}
      <header className="flex h-12 w-full shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-bold tracking-tight text-emerald-400">
            <span className="text-lg">Imify</span>
            <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/20">
              Desktop Portable
            </span>
          </div>
          <nav className="flex items-center gap-1 pl-4 text-xs font-medium text-slate-400">
            <button
              onClick={() => setActiveTab("single")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "single" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Single
            </button>
            <button
              onClick={() => setActiveTab("batch")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "batch" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Batch
            </button>
            <button
              onClick={() => setActiveTab("splitter")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "splitter" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Splitter
            </button>
            <button
              onClick={() => setActiveTab("splicing")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "splicing" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Splicing
            </button>
            <button
              onClick={() => setActiveTab("pattern")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "pattern" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Pattern
            </button>
            <button
              onClick={() => setActiveTab("diffchecker")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "diffchecker" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Diffchecker
            </button>
            <button
              onClick={() => setActiveTab("inspector")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "inspector" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              Inspector
            </button>
            <button
              onClick={() => setActiveTab("qr-generator")}
              className={`rounded px-2.5 py-1.5 transition-colors ${
                activeTab === "qr-generator" ? "bg-slate-800 text-white font-semibold" : "hover:text-slate-200"
              }`}
            >
              QR Code
            </button>
          </nav>
        </div>
      </header>

      {/* Main Workspace Area */}
      <main className="flex-1 overflow-hidden relative">
        {activeTab === "single" && <SingleProcessorWorkspace />}
        {activeTab === "batch" && <BatchProcessorWorkspace />}
        {activeTab === "splitter" && <SplitterTab />}
        {activeTab === "splicing" && <SplicingTab />}
        {activeTab === "pattern" && <PatternTab />}
        {activeTab === "diffchecker" && <DiffcheckerWorkspace />}
        {activeTab === "inspector" && <InspectorWorkspace />}
        {activeTab === "qr-generator" && <QrGeneratorWorkspace />}
      </main>

      {/* Global Modals & Update Gate */}
      <GlobalModalsHost />
      <WhatsNewUpdateNotificationGate />
    </div>
  );
}
