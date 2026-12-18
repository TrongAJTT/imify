"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { APP_ROUTES } from "@imify/core";
import {
  DEFAULT_WORKSPACE_LAYOUT_PREFERENCES,
  getConfigurationSidebarWidthPx,
  getNavigationSidebarWidthPx,
  getWorkspaceToolsMenuGroups,
  normalizeWorkspaceLayoutPreferences,
  renderWorkspaceToolIcon,
  StudioNavigationSidebar,
  StudioWorkspaceShell,
  useIsDesktopLayout,
  WORKSPACE_LAYOUT_PREFERENCES_KEY,
  type WorkspaceLayoutPreferences,
} from "@imify/features/workspace-shell";
import { recordRecentTool } from "@imify/features";
import { useWorkspaceHeaderStore } from "@imify/stores";
import { useTranslation } from "@imify/i18n";
import { buildToolEntryHref } from "@/features/presets/tool-entry-route";

interface WorkspaceShellProps {
  children: React.ReactNode;
  rightSidebar?: React.ReactNode;
  title?: string;
}

const LAYOUT_PREFERENCES_EVENT = "imify:layout-preferences-changed";
const WEB_NAV_COLLAPSED_KEY = "imify_web_nav_collapsed";

function readLayoutPreferences(): WorkspaceLayoutPreferences {
  if (typeof window === "undefined") {
    return DEFAULT_WORKSPACE_LAYOUT_PREFERENCES;
  }
  try {
    const raw = window.localStorage.getItem(WORKSPACE_LAYOUT_PREFERENCES_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return normalizeWorkspaceLayoutPreferences(parsed);
  } catch {
    return DEFAULT_WORKSPACE_LAYOUT_PREFERENCES;
  }
}

function readNavCollapsed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(WEB_NAV_COLLAPSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function WorkspaceShell({
  children,
  rightSidebar,
  title = "Configuration",
}: WorkspaceShellProps) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { t, i18n } = useTranslation(["workspace"]);
  const isDesktop = useIsDesktopLayout();
  const [isMounted, setIsMounted] = useState(false);
  const [isNavCollapsed, setIsNavCollapsed] = useState(false);
  const [layoutPreferences, setLayoutPreferences] =
    useState<WorkspaceLayoutPreferences>(DEFAULT_WORKSPACE_LAYOUT_PREFERENCES);

  const isMobileSidebarOpen = useWorkspaceHeaderStore(
    (s) => s.isMobileSidebarOpen,
  );
  const setIsMobileSidebarOpen = useWorkspaceHeaderStore(
    (s) => s.setIsMobileSidebarOpen,
  );

  useEffect(() => {
    setIsMounted(true);
    setLayoutPreferences(readLayoutPreferences());
    setIsNavCollapsed(readNavCollapsed());

    const update = () => setLayoutPreferences(readLayoutPreferences());
    window.addEventListener(LAYOUT_PREFERENCES_EVENT, update);
    window.addEventListener("storage", update);

    return () => {
      window.removeEventListener(LAYOUT_PREFERENCES_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  const handleToggleCollapse = () => {
    setIsNavCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(WEB_NAV_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Ignore persistence failures.
      }
      return next;
    });
  };

  const navGroups = useMemo(() => {
    const groups = getWorkspaceToolsMenuGroups(isMounted ? undefined : "en");
    return groups.map((group) => ({
      title: group.title,
      items: group.items.map((item) => ({
        id: item.id,
        label: item.label,
        icon: renderWorkspaceToolIcon(item.id, 18),
        active:
          pathname === item.href || pathname.startsWith(`${item.href}/`),
        onClick: () => {
          recordRecentTool(item.id);
          router.push(buildToolEntryHref(item.id, item.href));
        },
      })),
    }));
  }, [i18n.language, isMounted, pathname, router]);

  const navigationSidebarWidth = getNavigationSidebarWidthPx(
    layoutPreferences.navigationSidebarLevel,
  );
  const configurationSidebarWidth = getConfigurationSidebarWidthPx(
    layoutPreferences.configurationSidebarLevel,
  );

  const leftSidebar = isDesktop ? (
    <StudioNavigationSidebar
      headerLabel="Imify"
      topItems={[
        {
          id: "home",
          label: t("workspace:home", {
            lng: isMounted ? undefined : "en",
            defaultValue: "Home",
          }),
          icon: renderWorkspaceToolIcon("home", 18),
          active: pathname === APP_ROUTES.HOME,
          onClick: () => router.push(APP_ROUTES.HOME),
        },
      ]}
      groups={navGroups}
      collapsed={isNavCollapsed}
      onToggleCollapse={handleToggleCollapse}
      widthPx={navigationSidebarWidth}
      expandOnHover={layoutPreferences.expandNavOnHover}
    />
  ) : null;

  return (
    <StudioWorkspaceShell
      leftSidebar={leftSidebar}
      rightSidebar={rightSidebar}
      rightSidebarWidthPx={configurationSidebarWidth}
      rightSidebarTitle={title}
      isDesktopLayout={isDesktop}
      isMobileSidebarOpen={isMobileSidebarOpen}
      onMobileSidebarOpenChange={setIsMobileSidebarOpen}
    >
      {children}
    </StudioWorkspaceShell>
  );
}
