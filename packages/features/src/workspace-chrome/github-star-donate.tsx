"use client";

import React, { useEffect, useState } from "react";
import { Github, Heart, Star } from "lucide-react";
import { IMIFY_LINKS } from "@imify/core";
import { Tooltip } from "@imify/ui";

import { useTranslation } from "@imify/i18n";

const GITHUB_STARS_CACHE_KEY = "imify-github-stars-cache";
const CACHE_DURATION_MS = 3 * 60 * 60 * 1000; // 3 hours

interface StarsCache {
  count: string;
  timestamp: number;
}

export function useGithubStars() {
  const [stars, setStars] = useState<string>("-");

  useEffect(() => {
    let active = true;

    const getCachedStars = (): string | null => {
      if (typeof window === "undefined") return null;
      try {
        const raw = localStorage.getItem(GITHUB_STARS_CACHE_KEY);
        if (!raw) return null;
        const cache = JSON.parse(raw) as StarsCache;
        const now = Date.now();
        if (now - cache.timestamp < CACHE_DURATION_MS) {
          return cache.count;
        }
      } catch (e) {
        console.error("Failed to read github stars cache:", e);
      }
      return null;
    };

    const setCachedStars = (count: string) => {
      if (typeof window === "undefined") return;
      try {
        const cache: StarsCache = { count, timestamp: Date.now() };
        localStorage.setItem(GITHUB_STARS_CACHE_KEY, JSON.stringify(cache));
      } catch (e) {
        console.error("Failed to write github stars cache:", e);
      }
    };

    const fetchStars = async () => {
      const cached = getCachedStars();
      if (cached) {
        setStars(cached);
        return;
      }

      try {
        const res = await fetch("https://api.github.com/repos/TrongAJTT/imify");
        if (!res.ok) throw new Error("Failed to fetch GitHub metadata");
        const data = await res.json();
        const count = data.stargazers_count
          ? String(data.stargazers_count)
          : "0";
        if (active) {
          setStars(count);
          setCachedStars(count);
        }
      } catch (err) {
        console.error("Failed to fetch Github stars:", err);
      }
    };

    fetchStars();
    return () => {
      active = false;
    };
  }, []);

  return stars;
}

interface GithubStarDonateProps {
  onOpenDonate?: () => void;
}

export function GithubStarDonate({ onOpenDonate }: GithubStarDonateProps = {}) {
  const stars = useGithubStars();
  const { t } = useTranslation("workspace");

  return (
    <div className="inline-flex items-center h-8 rounded-md border border-slate-200 bg-white/80 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/50 dark:hover:border-slate-700 transition-colors select-none">
      {/* GitHub Stars */}
      <Tooltip content={t("header.tooltips.github")}>
        <a
          href={IMIFY_LINKS.repository}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex items-center gap-1.5 h-full pl-2.5 pr-2 rounded-l-md text-[11px] font-semibold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors"
        >
          <Github
            size={14}
            className="shrink-0 text-slate-400 dark:text-slate-400"
          />
          <span className="tabular-nums min-w-[8px] text-center font-semibold">
            {stars}
          </span>
          <Star
            size={13}
            className="text-slate-400 group-hover:text-amber-500 group-hover:fill-amber-400 dark:text-slate-500 dark:group-hover:text-amber-400 dark:group-hover:fill-amber-400 shrink-0 transition-colors"
          />
        </a>
      </Tooltip>

      {/* Vertical Divider */}
      <div className="w-px h-4 bg-slate-200 dark:bg-slate-800 self-center shrink-0" />

      {/* Donate Button */}
      <Tooltip content={t("header.tooltips.donate")}>
        <a
          href={IMIFY_LINKS.sponsor}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center w-8 h-full rounded-r-md text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 hover:text-rose-500 dark:hover:text-rose-400 transition-colors group"
        >
          <Heart
            size={14}
            className="text-slate-400 dark:text-slate-500 group-hover:text-rose-500 group-hover:fill-rose-500 dark:group-hover:text-rose-400 dark:group-hover:fill-rose-400 group-hover:scale-110 transition-all duration-200"
          />
        </a>
      </Tooltip>
    </div>
  );
}
