import {
  canSaveToDirectory,
  pickSaveDirectory,
  saveBlobFile,
  saveBlobToDirectory,
} from "@imify/core/download-utils";
import { confirmBatchDownload } from "@imify/stores";

export interface MultiFileExportSink {
  /** `"directory"` when saving into a single chosen folder; `"download"` when using individual downloads. */
  readonly mode: "directory" | "download";
  /** Directory path or handle key when `mode === "directory"`. */
  readonly directoryPath: string | null;
  /** Writes a single file into the chosen folder or triggers a browser download with spacing. */
  saveFile: (blob: Blob, filename: string) => Promise<void>;
}

export interface CreateMultiFileExportSinkOptions {
  /** Estimated number of output files (used for batch download confirmation when folder saving is unavailable). */
  estimatedCount: number;
  /** Only show the browser batch download confirmation when `estimatedCount > 1`. Defaults to `true`. */
  confirmOnlyIfMultiple?: boolean;
  /** Delay in ms between consecutive browser downloads in fallback mode. Defaults to `80`. */
  downloadDelayMs?: number;
}

/**
 * Prepares a unified sink for multi-file exports (`one_by_one`, `individual_pdf`).
 * - When directory saving is supported (Wails Desktop or Chromium File System Access API),
 *   prompts for a single folder once and writes every file directly into it.
 * - Otherwise confirms the batch download count and falls back to spaced `saveBlobFile` calls.
 *
 * Returns `null` if the user cancels the folder picker or confirmation dialog.
 */
export async function createMultiFileExportSink(
  options: CreateMultiFileExportSinkOptions,
): Promise<MultiFileExportSink | null> {
  const {
    estimatedCount,
    confirmOnlyIfMultiple = true,
    downloadDelayMs = 80,
  } = options;

  if (canSaveToDirectory()) {
    const dirPath = await pickSaveDirectory();
    if (!dirPath) {
      return null;
    }

    return {
      mode: "directory",
      directoryPath: dirPath,
      saveFile: async (blob, filename) => {
        await saveBlobToDirectory(dirPath, filename, blob);
      },
    };
  }

  const shouldConfirm = confirmOnlyIfMultiple
    ? estimatedCount > 1
    : estimatedCount > 0;
  if (shouldConfirm) {
    const confirmed = await confirmBatchDownload(estimatedCount);
    if (!confirmed) {
      return null;
    }
  }

  let hasDownloaded = false;
  return {
    mode: "download",
    directoryPath: null,
    saveFile: async (blob, filename) => {
      if (hasDownloaded && downloadDelayMs > 0) {
        await new Promise<void>((resolve) => {
          setTimeout(resolve, downloadDelayMs);
        });
      }
      hasDownloaded = true;
      await saveBlobFile(blob, filename);
    },
  };
}
