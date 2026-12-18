export type FileHandoffTargetToolId = "single-processor" | "inspector";

const pendingToolFiles = new Map<FileHandoffTargetToolId, File>();

/**
 * Stores a transient File in memory when launching a workspace from the Studio Home Dashboard.
 */
export function setPendingToolFile(
  target: FileHandoffTargetToolId,
  file: File,
): void {
  pendingToolFiles.set(target, file);
}

/**
 * Consumes and clears any pending handoff File queued for the target tool.
 */
export function consumePendingToolFile(
  target: FileHandoffTargetToolId,
): File | null {
  const next = pendingToolFiles.get(target) ?? null;
  if (next) {
    pendingToolFiles.delete(target);
  }
  return next;
}
