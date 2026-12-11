/**
 * Platform navigation seam for cross-tool and external navigation.
 *
 * Web keeps the default behaviour (same-document route change via
 * `window.location`). Non-routed shells (e.g. the Tauri desktop app) register
 * a navigator that maps workspace routes to internal tool switching, and an
 * external URL opener backed by the OS browser.
 */

export type WorkspaceRouteNavigator = (href: string) => boolean;

let routeNavigator: WorkspaceRouteNavigator | null = null;
let externalUrlOpener: ((url: string) => void) | null = null;

export function registerWorkspaceRouteNavigator(
  navigator: WorkspaceRouteNavigator | null,
): () => void {
  routeNavigator = navigator;
  return () => {
    if (routeNavigator === navigator) {
      routeNavigator = null;
    }
  };
}

export function registerExternalUrlOpener(
  opener: ((url: string) => void) | null,
): () => void {
  externalUrlOpener = opener;
  return () => {
    if (externalUrlOpener === opener) {
      externalUrlOpener = null;
    }
  };
}

/**
 * Navigate to a workspace route (`APP_ROUTES.*`). Routed shells ignore this
 * and keep using their own links; only fallback default navigation lives here.
 */
export function navigateToWorkspaceRoute(href: string): void {
  if (routeNavigator?.(href)) {
    return;
  }
  window.location.href = href;
}

/** Open an arbitrary external URL (QR action results, release notes, ...). */
export function openExternalUrl(url: string): void {
  if (externalUrlOpener) {
    externalUrlOpener(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
