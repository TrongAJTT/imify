import type { ImageFormat } from "./types"

export type OutputFormat = ImageFormat | "mozjpeg"

function stripExtension(name: string): string {
  const trimmed = name.trim()
  const lastDot = trimmed.lastIndexOf(".")

  if (lastDot <= 0) {
    return trimmed || "image"
  }

  return trimmed.slice(0, lastDot)
}

export function getCanonicalExtension(format: OutputFormat): string {
  if (format === "jpg" || format === "mozjpeg") {
    return "jpg"
  }

  return format
}

export function toOutputFilename(nameOrBase: string, format: OutputFormat): string {
  const base = stripExtension(nameOrBase) || "image"
  const ext = getCanonicalExtension(format)

  return `${base}.${ext}`
}

function rewriteDataUrlMime(dataUrl: string, mimeType: string): string {
  return dataUrl.replace(/^data:[^;]+;/i, `data:${mimeType};`)
}

export function blobToDownloadDataUrl(blob: Blob, format: OutputFormat): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onerror = () => {
      reject(new Error("Unable to convert Blob to data URL"))
    }

    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Invalid FileReader output"))
        return
      }

      // If we use image/jpeg, Windows may save it as .jfif.
      // But using image/jpg breaks the "Save As" dialog type filter.
      // We will keep it as image/jpeg, and handle the extension strictly via filename.
      if (format === "jpg" || format === "mozjpeg") {
        resolve(rewriteDataUrlMime(reader.result, "image/jpeg"))
        return
      }

      resolve(reader.result)
    }

    reader.readAsDataURL(blob)
  })
}

export interface FileSaveAdapter {
  saveBlob: (blob: Blob, filename: string) => Promise<boolean>
}

let activeFileSaveAdapter: FileSaveAdapter | null = null

export function registerFileSaveAdapter(adapter: FileSaveAdapter | null): () => void {
  activeFileSaveAdapter = adapter
  return () => {
    if (activeFileSaveAdapter === adapter) {
      activeFileSaveAdapter = null
    }
  }
}

export function getFileSaveAdapter(): FileSaveAdapter | null {
  return activeFileSaveAdapter
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement("a")
    anchor.href = objectUrl
    anchor.download = filename
    anchor.rel = "noopener noreferrer"
    anchor.style.display = "none"
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 3000)
  }
}

export async function saveBlobFile(blob: Blob, filename: string): Promise<void> {
  if (activeFileSaveAdapter) {
    const handled = await activeFileSaveAdapter.saveBlob(blob, filename)
    if (handled) {
      return
    }
  }
  triggerBrowserBlobDownload(blob, filename)
}