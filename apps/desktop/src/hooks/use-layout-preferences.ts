import { useCallback, useEffect, useState } from "react";
import {
  DEFAULT_WORKSPACE_LAYOUT_PREFERENCES,
  normalizeWorkspaceLayoutPreferences,
  WORKSPACE_LAYOUT_PREFERENCES_KEY,
  type SidebarWidthLevel,
  type WorkspaceLayoutPreferences,
} from "@imify/features/workspace-shell";

const LAYOUT_PREFERENCES_EVENT = "imify:layout-preferences-changed";

function readLayoutPreferences(): WorkspaceLayoutPreferences {
  try {
    const raw = window.localStorage.getItem(WORKSPACE_LAYOUT_PREFERENCES_KEY);
    if (!raw) return DEFAULT_WORKSPACE_LAYOUT_PREFERENCES;
    return normalizeWorkspaceLayoutPreferences(JSON.parse(raw));
  } catch {
    return DEFAULT_WORKSPACE_LAYOUT_PREFERENCES;
  }
}

export function useWorkspaceLayoutPreferences(): {
  layoutPreferences: WorkspaceLayoutPreferences;
  enableWideSidebarGrid: boolean;
  onChangeNavigationSidebarLevel: (level: SidebarWidthLevel) => void;
  onChangeConfigurationSidebarLevel: (level: SidebarWidthLevel) => void;
  onChangeExpandNavOnHover: (enabled: boolean) => void;
} {
  const [layoutPreferences, setLayoutPreferences] = useState(
    () => readLayoutPreferences(),
  );

  useEffect(() => {
    const update = () => setLayoutPreferences(readLayoutPreferences());
    window.addEventListener(LAYOUT_PREFERENCES_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(LAYOUT_PREFERENCES_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);

  const persist = useCallback(
    (next: WorkspaceLayoutPreferences) => {
      try {
        window.localStorage.setItem(
          WORKSPACE_LAYOUT_PREFERENCES_KEY,
          JSON.stringify(next),
        );
      } catch {
        // Ignore persistence failures.
      }
      setLayoutPreferences(next);
      window.dispatchEvent(new Event(LAYOUT_PREFERENCES_EVENT));
    },
    [],
  );

  const onChangeNavigationSidebarLevel = useCallback(
    (level: SidebarWidthLevel) => {
      persist(
        normalizeWorkspaceLayoutPreferences({
          ...readLayoutPreferences(),
          navigationSidebarLevel: level,
        }),
      );
    },
    [persist],
  );

  const onChangeConfigurationSidebarLevel = useCallback(
    (level: SidebarWidthLevel) => {
      persist(
        normalizeWorkspaceLayoutPreferences({
          ...readLayoutPreferences(),
          configurationSidebarLevel: level,
        }),
      );
    },
    [persist],
  );

  const onChangeExpandNavOnHover = useCallback(
    (enabled: boolean) => {
      persist(
        normalizeWorkspaceLayoutPreferences({
          ...readLayoutPreferences(),
          expandNavOnHover: enabled,
        }),
      );
    },
    [persist],
  );

  return {
    layoutPreferences,
    enableWideSidebarGrid: layoutPreferences.configurationSidebarLevel >= 5,
    onChangeNavigationSidebarLevel,
    onChangeConfigurationSidebarLevel,
    onChangeExpandNavOnHover,
  };
}
