import type { Dispatch, MutableRefObject, SetStateAction } from "react"
import { useCallback } from "react"
import { zip } from "fflate"
import { useTranslation } from "@imify/i18n"
import { toast } from "@imify/stores"
import { StreamingPdfWriter } from "@imify/engine"

import { APP_CONFIG } from "@imify/core/config"
import { mapQuickExportToEngineConfig, SPLICING_NAMING_CONFIG } from "@imify/core"
import type { ConversionProgressPayload } from "@imify/core/types"
import { getCanonicalExtension, saveBlobFile } from "@imify/core/download-utils"
import { setWasmWorkerPoolSize, terminateWasmWorkerPool } from "@imify/engine/converter/wasm-worker-pool"
import { exportSplicedImage, computeSplicingExportCanvasDimensions } from "./canvas-renderer"
import { calculateLayout, calculateProcessedSize } from "./layout-engine"
import type { SplicingExportConfig, SplicingImageItem } from "./types"
import { buildSmartOutputFileName, reserveUniqueFileName } from "@imify/core/file-name-pattern"
import type { ExportSplitMode } from "../shared/export-split-button"
import {
  createMultiFileExportSink,
  type MultiFileExportSink,
} from "../shared/multi-file-export-sink"
import { useSplicingStore, resolveCanvasStyle, resolveImageStyle, resolveLayoutConfig } from "@imify/stores/stores/splicing-store"

export type SplicingExportMode = ExportSplitMode

function downloadBlob(blob: Blob, filename: string) {
  void saveBlobFile(blob, filename)
}

async function createZipBlob(files: Array<{ name: string; blob: Blob }>): Promise<Blob> {
  const zipData: Record<string, Uint8Array> = {}
  for (const file of files) {
    zipData[file.name] = new Uint8Array(await file.blob.arrayBuffer())
  }

  return new Promise((resolve, reject) => {
    zip(zipData, (err, data) => {
      if (err || !data) {
        reject(err ?? new Error("Unable to create ZIP"))
        return
      }
      resolve(new Blob([data as unknown as BlobPart], { type: "application/zip" }))
    })
  })
}

export interface UseSplicingExportArgs {
  images: SplicingImageItem[]
  exportTargetCount: number
  isExporting: boolean
  setIsExporting: (exporting: boolean) => void
}

export function useSplicingExport({
  images,
  exportTargetCount,
  isExporting,
  setIsExporting,
}: UseSplicingExportArgs) {
  const { t } = useTranslation("splicing")

  const performExport = useCallback(
    async (downloadMode: SplicingExportMode, inputValue?: string) => {
      if (images.length === 0 || isExporting) return

      let multiFileSink: MultiFileExportSink | null = null
      if (downloadMode === "one_by_one" || downloadMode === "individual_pdf") {
        multiFileSink = await createMultiFileExportSink({
          estimatedCount: exportTargetCount,
          downloadDelayMs: 120,
        })
        if (!multiFileSink) return
      }

      setIsExporting(true)

      try {
        const store = useSplicingStore.getState()
        const { exportSettings } = store
        const { targetFormat, quality, codecOptions } = mapQuickExportToEngineConfig(exportSettings.format)
        const usesWasmEncoder = targetFormat === "avif" || targetFormat === "jxl"
        if (usesWasmEncoder) {
          setWasmWorkerPoolSize(targetFormat === "jxl" ? "jxl" : "avif", exportSettings.concurrency)
        }

        const layout = resolveLayoutConfig(store)
        const canvas = resolveCanvasStyle(store)
        const imgStyle = resolveImageStyle(store)

        const config: SplicingExportConfig = {
          format: targetFormat as any,
          quality,
          formatOptions: codecOptions as any,
          exportMode: exportSettings.exportMode,
          trimBackground: exportSettings.trimBackground
        }

        const exportTsMs = Date.now()
        const toastId = `splicing_export_${exportTsMs}`
        toast.progress({
          id: toastId,
          fileName: t("toasts.exportingCount", { count: exportTargetCount }),
          targetFormat: targetFormat as any,
          status: "processing",
          percent: 2,
          message: t("toasts.exportPrep")
        })

        const blobs = await exportSplicedImage(
          images,
          layout,
          canvas,
          imgStyle,
          store.image.resizeMode,
          store.image.fitValue,
          store.image.applyTo,
          config,
          {
            concurrency: exportSettings.concurrency,
            captionConfig: store.captionConfig,
            captionTexts: store.captionTexts,
            onProgress: ({ phase, completed, total, active, message }) => {
              const safeTotal = Math.max(1, total)
              const ratio =
                phase === "render"
                  ? Math.min(1, (completed + active * 0.55) / safeTotal)
                  : Math.min(1, completed / safeTotal)
              const percent = phase === "decode" ? Math.min(30, Math.round(4 + ratio * 26)) : Math.min(78, Math.round(30 + ratio * 48))
              toast.progress({
                id: toastId,
                fileName: t("toasts.exportingCount", { count: exportTargetCount }),
                targetFormat: targetFormat as any,
                status: "processing",
                percent,
                message
              })
            }
          }
        )

        const ext = getCanonicalExtension(targetFormat as any)

        const imageSizes = images.map((img) => {
          const processed = calculateProcessedSize(img.originalWidth, img.originalHeight, store.image.resizeMode, store.image.fitValue, store.image.applyTo)
          return { width: processed.width, height: processed.height }
        })
        const exportLayout = calculateLayout(
          imageSizes,
          layout,
          canvas,
          imgStyle,
          store.image.resizeMode,
          store.image.fitValue,
          store.image.applyTo,
          store.captionConfig,
          store.captionTexts,
          images.map((img) => img.id)
        )


        const pattern = exportSettings.fileNamePattern.trim() || SPLICING_NAMING_CONFIG.defaultPattern
        const now = new Date(exportTsMs)
        const usedExportNames = new Set<string>()

        const originalFileName = SPLICING_NAMING_CONFIG.defaultOriginalName

        const buildImageFileName = (i: number) => {
          const dims = computeSplicingExportCanvasDimensions(exportLayout, canvas, config, i)
          const raw = buildSmartOutputFileName({
            pattern,
            originalFileName,
            dimensions: dims,
            index: i + 1,
            totalFiles: blobs.length,
            outputExtension: ext,
            now,
            input: inputValue
          })
          return reserveUniqueFileName(raw, usedExportNames)
        }

        const buildPdfFileName = (i: number) => {
          const dims = computeSplicingExportCanvasDimensions(exportLayout, canvas, config, i)
          const raw = buildSmartOutputFileName({
            pattern,
            originalFileName,
            dimensions: dims,
            index: i + 1,
            totalFiles: blobs.length,
            outputExtension: "pdf",
            now,
            input: inputValue
          })
          return reserveUniqueFileName(raw, usedExportNames)
        }

        // Note: merged PDF filename is always `imify-splicing-<timestamp>.pdf`
        // (as required by current UX), so we don't apply the pattern to the merged PDF filename.

        if (downloadMode === "one_by_one" && multiFileSink) {
          for (let i = 0; i < blobs.length; i++) {
            await multiFileSink.saveFile(blobs[i], buildImageFileName(i))
            const percent = 78 + Math.round(((i + 1) / Math.max(1, blobs.length)) * 20)
            toast.progress({
              id: toastId,
              fileName: t("toasts.exportingCount", { count: blobs.length }),
              targetFormat: targetFormat as any,
              status: "processing",
              percent: Math.min(98, percent),
              message: t("toasts.exportDownloaded", { completed: i + 1, total: blobs.length })
            })
          }
          toast.progress({
            id: toastId,
            fileName: t("toasts.exportComplete"),
            targetFormat: targetFormat as any,
            status: "success",
            percent: 100,
            message: t("toasts.exportCompleteDesc", { count: blobs.length })
          })
        } else if (downloadMode === "zip") {
          const zipFileName = `spliced-image-${exportTsMs}.zip`
          toast.progress({
            id: toastId,
            fileName: zipFileName,
            targetFormat: targetFormat as any,
            status: "processing",
            percent: 85,
            message: t("toasts.exportPackagingZip")
          })
          const files: Array<{ name: string; blob: Blob }> = []
          for (let i = 0; i < blobs.length; i++) {
            files.push({ name: buildImageFileName(i), blob: blobs[i] })
          }
          const zipBlob = await createZipBlob(files)
          toast.progress({
            id: toastId,
            fileName: zipFileName,
            targetFormat: targetFormat as any,
            status: "processing",
            percent: 96,
            message: t("toasts.exportZipDownloading")
          })
          downloadBlob(zipBlob, zipFileName)
          toast.progress({
            id: toastId,
            fileName: zipFileName,
            targetFormat: targetFormat as any,
            status: "success",
            percent: 100,
            message: t("toasts.exportZipSuccess")
          })
        } else if (downloadMode === "pdf" || downloadMode === "individual_pdf") {
          if (downloadMode === "individual_pdf" && multiFileSink) {
            for (let i = 0; i < blobs.length; i++) {
              const writer = new StreamingPdfWriter()
              await writer.addPage({ imageBlob: blobs[i] })
              const pdfBlob = await writer.finalize()
              await multiFileSink.saveFile(pdfBlob, buildPdfFileName(i))
              const percent = 78 + Math.round(((i + 1) / Math.max(1, blobs.length)) * 20)
              toast.progress({
                id: toastId,
                fileName: t("toasts.exportingCountPdf", { count: blobs.length }),
                targetFormat: "pdf",
                status: "processing",
                percent: Math.min(98, percent),
                message: t("toasts.exportDownloadedPdf", { completed: i + 1, total: blobs.length }),
              })
            }
            toast.progress({
              id: toastId,
              fileName: t("toasts.exportComplete"),
              targetFormat: "pdf",
              status: "success",
              percent: 100,
              message: t("toasts.exportCompleteDescPdf", { count: blobs.length }),
            })
            return
          }

          const writer = new StreamingPdfWriter()
          for (const blob of blobs) {
            await writer.addPage({ imageBlob: blob })
          }

          const pdfBlob = await writer.finalize()
          const singlePdfFileName = `spliced-image-${exportTsMs}.pdf`
          downloadBlob(pdfBlob, singlePdfFileName)
          toast.progress({
            id: toastId,
            fileName: singlePdfFileName,
            targetFormat: "pdf",
            status: "success",
            percent: 100,
            message: t("toasts.exportPdfSuccess"),
          })
        }
      } catch (err) {
        console.error("Export failed:", err)
        const store = useSplicingStore.getState()
        const { targetFormat: errTargetFormat } = mapQuickExportToEngineConfig(store.exportSettings.format)
        toast.progress({
          id: `splicing_export_err_${Date.now()}`,
          fileName: t("toasts.exportError"),
          targetFormat: errTargetFormat as any,
          status: "error",
          percent: 100,
          message: t("toasts.exportErrorDesc")
        })
      } finally {
        const store = useSplicingStore.getState()
        const { targetFormat: finTargetFormat } = mapQuickExportToEngineConfig(store.exportSettings.format)
        if (finTargetFormat === "avif" || finTargetFormat === "jxl") {
          terminateWasmWorkerPool(finTargetFormat)
        }
        setIsExporting(false)
      }
    },
    [
      images,
      isExporting,
      exportTargetCount,
      setIsExporting,
      t
    ]
  )

  return { performExport }
}



