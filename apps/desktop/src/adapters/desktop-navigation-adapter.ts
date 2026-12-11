import { BridgeService } from "../bindings/github.com/imify/desktop";
import {
  registerExternalUrlOpener,
  registerWorkspaceRouteNavigator,
} from "@imify/features/shared/workspace-navigation";
import { WORKSPACE_TOOLS } from "@imify/features/workspace-shell";

export type DesktopToolId = string;

/**
 * Map workspace routes (APP_ROUTES values) to desktop tool ids for tools that
 * exist on desktop. Shared components call `navigateToWorkspaceRoute` when
 * jumping between tools (e.g. Quick Collage shortcut); on desktop we switch
 * the active tab instead of navigating.
 */
const routeToToolId = new Map<string, DesktopToolId>(
  WORKSPACE_TOOLS.filter((tool) => tool.showOnDesktopSidebar).map((tool) => [
    tool.href,
    tool.id,
  ]),
);

export function installDesktopNavigationAdapter(
  onNavigateToTool: (toolId: DesktopToolId) => void,
): () => void {
  const unregisterRoute = registerWorkspaceRouteNavigator((href) => {
    const toolId = routeToToolId.get(href);
    if (toolId === undefined) {
      return false;
    }
    onNavigateToTool(toolId);
    return true;
  });

  const unregisterOpener = registerExternalUrlOpener((url) => {
    // https/http URLs go to the OS browser; schemes like mailto:/tel: are
    // handed to the OS handler as well.
    void BridgeService.OpenExternalURL(url).catch(() => {
      window.open(url, "_blank", "noopener,noreferrer");
    });
  });

  return () => {
    unregisterRoute();
    unregisterOpener();
  };
}
