export function getAppMetadata(): {
  version: string
  versionType: string
  cacheVersion: string
} {
  // Read from environment injected by the bundler (e.g. Plasmo, Next, or Vite define)
  const hasProcessEnv =
    typeof process !== "undefined" && typeof process.env !== "undefined"
  const version =
    (hasProcessEnv ? process.env.IMIFY_PUBLIC_VERSION : undefined) ||
    (hasProcessEnv ? process.env.PLASMO_PUBLIC_VERSION : undefined) ||
    (hasProcessEnv ? process.env.NEXT_PUBLIC_VERSION : undefined) ||
    "0.0.0"
  const versionType =
    (hasProcessEnv ? process.env.IMIFY_PUBLIC_VERSION_TYPE : undefined) ||
    (hasProcessEnv ? process.env.PLASMO_PUBLIC_VERSION_TYPE : undefined) ||
    (hasProcessEnv ? process.env.NEXT_PUBLIC_VERSION_TYPE : undefined) ||
    "Invalid"

  let cacheVersion = version
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = window.localStorage.getItem("imify_whats_new_seen_v2")
      if (raw) {
        const parsed = JSON.parse(raw)
        if (
          typeof parsed?.cacheVersion === "string" &&
          parsed.cacheVersion.trim() !== ""
        ) {
          cacheVersion = parsed.cacheVersion
        }
      }
    } catch {
      // fallback to version
    }
  }

  return {
    version,
    versionType,
    cacheVersion,
  }
}
