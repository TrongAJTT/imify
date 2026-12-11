/**
 * In-memory hand-off for the Inspector → Single Processor "Optimize now"
 * flow: Inspector stashes the analyzed File, the shell switches to the
 * single-processor tool, which consumes it on mount.
 */
let pendingInspectorOptimizeFile: File | null = null;

export function setPendingInspectorOptimizeFile(file: File): void {
  pendingInspectorOptimizeFile = file;
}

export function consumePendingInspectorOptimizeFile(): File | null {
  const next = pendingInspectorOptimizeFile;
  pendingInspectorOptimizeFile = null;
  return next;
}
