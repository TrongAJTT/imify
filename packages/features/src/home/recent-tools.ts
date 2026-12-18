"use client";

import { useEffect, useState } from "react";

const RECENT_TOOLS_KEY = "imify_recent_tools";
const RECENT_TOOLS_EVENT = "imify:recent-tools-changed";
const MAX_RECENT_TOOLS = 3;

export interface RecentToolEntry {
  id: string;
  lastUsedAt: number;
}

export function readRecentTools(): RecentToolEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_TOOLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    const entries: RecentToolEntry[] = [];
    for (const item of parsed) {
      if (typeof item === "string" && item.length > 0 && item !== "home") {
        entries.push({ id: item, lastUsedAt: now });
      } else if (
        item &&
        typeof item === "object" &&
        typeof (item as RecentToolEntry).id === "string" &&
        (item as RecentToolEntry).id.length > 0 &&
        (item as RecentToolEntry).id !== "home"
      ) {
        const ts = Number((item as RecentToolEntry).lastUsedAt);
        entries.push({
          id: (item as RecentToolEntry).id,
          lastUsedAt: Number.isFinite(ts) && ts > 0 ? ts : now,
        });
      }
    }
    return entries.slice(0, MAX_RECENT_TOOLS);
  } catch {
    return [];
  }
}

export function recordRecentTool(toolId: string): void {
  if (typeof window === "undefined" || !toolId || toolId === "home") return;
  try {
    const current = readRecentTools();
    const next: RecentToolEntry[] = [
      { id: toolId, lastUsedAt: Date.now() },
      ...current.filter((entry) => entry.id !== toolId),
    ].slice(0, MAX_RECENT_TOOLS);
    window.localStorage.setItem(RECENT_TOOLS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(RECENT_TOOLS_EVENT));
  } catch {
    // Ignore storage quota/access errors.
  }
}

export function useRecentTools(): RecentToolEntry[] {
  const [entries, setEntries] = useState<RecentToolEntry[]>([]);

  useEffect(() => {
    setEntries(readRecentTools());
    const sync = () => setEntries(readRecentTools());
    window.addEventListener(RECENT_TOOLS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(RECENT_TOOLS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return entries;
}
