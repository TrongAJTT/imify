import React from "react";
import ReactDOM from "react-dom/client";
import { initI18n } from "@imify/i18n";
import { bootstrapDesktopEngine } from "./adapters/desktop-engine-adapter";
import { App } from "./App";
import "./index.css";

bootstrapDesktopEngine();
initI18n();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <React.Suspense
      fallback={<div className="h-screen w-screen bg-white dark:bg-slate-950" />}
    >
      <App />
    </React.Suspense>
  </React.StrictMode>,
);
