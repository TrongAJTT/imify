"use client";

import { useEffect, useState } from "react";

const RECENT_TOOLS_KEY = "imify_recent_tools";
const RECENT_TOOLS_EVENT = "imify:recent-tools-changed";
const MAX_RECENT_TOOLS = 6;

export function readRecentToolIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string" && id.length > 0 && id !== "home");
  } catch {
    return [];
  }
}

export function recordRecentTool(toolId: string): void {
  if (typeof window === "undefined" || !toolId || toolId === "home") return;
  try {
    const current = readRecentToolIds();
    const next = [toolId, ...current.filter((id) => id !== toolId)].slice(
      0,
      MAX_RECENT_TOOLS,
    );
    window.localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENT_TOOLS_EVENT));
  } catch {
    // Ignore storage quota/access errors.
  }
}

export function useRecentToolIds(): string[] {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    setIds(readRecentToolIds());
    const sync = () => setIds(readRecentToolIds());
    window.addEventListener(RECENT_TOOLS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(RECENT_TOOLS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return ids;
}
