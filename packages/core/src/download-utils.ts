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

export interface DirectoryWriteResult {
  path: string
  fileName: string
}

export interface FileSaveAdapter {
  saveBlob: (blob: Blob, filename: string) => Promise<boolean>
  pickOutputDirectory?: () => Promise<string | null>
  writeBlobToDirectory?: (
    dirPath: string,
    filename: string,
    blob: Blob
  ) => Promise<DirectoryWriteResult>
}

interface BrowserDirectoryHandle {
  readonly name?: string
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>
      close: () => Promise<void>
    }>
  }>
}

const browserDirectoryHandles = new Map<string, BrowserDirectoryHandle>()
const browserDirectoryNames = new Map<string, string>()
const browserDirectoryLocks = new Map<string, Promise<void>>()
const browserReservedFileNames = new Map<string, Set<string>>()
let browserDirectoryCounter = 0

function hasBrowserDirectoryPicker(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker ===
      "function"
  )
}

export function registerBrowserDirectoryHandleForTest(
  handle: BrowserDirectoryHandle,
  label?: string
): string {
  const key = `fsa_${++browserDirectoryCounter}`
  browserDirectoryHandles.set(key, handle)
  browserDirectoryNames.set(key, label ?? handle.name ?? "folder")
  return key
}

export function getSaveDirectoryLabel(dirPath: string | null): string | null {
  if (!dirPath) {
    return null
  }
  const fsaLabel = browserDirectoryNames.get(dirPath)
  if (fsaLabel) {
    return fsaLabel
  }
  const normalized = dirPath.replace(/\\/g, "/").replace(/\/+$/, "")
  const parts = normalized.split("/").filter(Boolean)
  return parts[parts.length - 1] || normalized
}

export function canSaveToDirectory(): boolean {
  if (
    activeFileSaveAdapter?.pickOutputDirectory &&
    activeFileSaveAdapter?.writeBlobToDirectory
  ) {
    return true
  }
  return hasBrowserDirectoryPicker()
}

export async function pickSaveDirectory(): Promise<string | null> {
  if (activeFileSaveAdapter?.pickOutputDirectory) {
    return activeFileSaveAdapter.pickOutputDirectory()
  }

  if (!hasBrowserDirectoryPicker()) {
    return null
  }

  try {
    const picker = (
      window as unknown as {
        showDirectoryPicker: (options?: {
          mode?: "read" | "readwrite"
        }) => Promise<BrowserDirectoryHandle>
      }
    ).showDirectoryPicker
    const handle = await picker({ mode: "readwrite" })
    const key = `fsa_${++browserDirectoryCounter}`
    browserDirectoryHandles.set(key, handle)
    if (handle.name) {
      browserDirectoryNames.set(key, handle.name)
    }
    return key
  } catch (error) {
    if ((error as { name?: string })?.name === "AbortError") {
      return null
    }
    throw error
  }
}

async function withBrowserDirectoryLock<T>(
  dirKey: string,
  fn: () => Promise<T>
): Promise<T> {
  const previous = browserDirectoryLocks.get(dirKey) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const queued = previous.then(() => gate)
  browserDirectoryLocks.set(dirKey, queued)

  await previous
  try {
    return await fn()
  } finally {
    release()
    if (browserDirectoryLocks.get(dirKey) === queued) {
      browserDirectoryLocks.delete(dirKey)
    }
  }
}

async function resolveUniqueBrowserFileName(
  handle: BrowserDirectoryHandle,
  reservedNames: Set<string>,
  filename: string
): Promise<string> {
  const dot = filename.lastIndexOf(".")
  const stem = dot > 0 ? filename.slice(0, dot) : filename
  const ext = dot > 0 ? filename.slice(dot) : ""

  for (let suffix = 1; suffix < 1000; suffix += 1) {
    const candidate = suffix === 1 ? filename : `${stem}_${suffix}${ext}`
    if (reservedNames.has(candidate)) {
      continue
    }
    try {
      await handle.getFileHandle(candidate, { create: false })
      reservedNames.add(candidate)
    } catch {
      reservedNames.add(candidate)
      return candidate
    }
  }
  const fallback = `${stem}_${Date.now()}${ext}`
  reservedNames.add(fallback)
  return fallback
}

export async function saveBlobToDirectory(
  dirPath: string,
  filename: string,
  blob: Blob
): Promise<DirectoryWriteResult> {
  if (activeFileSaveAdapter?.writeBlobToDirectory) {
    return activeFileSaveAdapter.writeBlobToDirectory(dirPath, filename, blob)
  }

  const handle = browserDirectoryHandles.get(dirPath)
  if (!handle) {
    throw new Error("Selected output directory is no longer available")
  }

  const safeName = filename.replace(/[\\/]+/g, "_") || "output.bin"
  const { uniqueName, fileHandle } = await withBrowserDirectoryLock(dirPath, async () => {
    let reserved = browserReservedFileNames.get(dirPath)
    if (!reserved) {
      reserved = new Set<string>()
      browserReservedFileNames.set(dirPath, reserved)
    }
    const resolvedName = await resolveUniqueBrowserFileName(handle, reserved, safeName)
    const createdHandle = await handle.getFileHandle(resolvedName, { create: true })
    return { uniqueName: resolvedName, fileHandle: createdHandle }
  })

  const writable = await fileHandle.createWritable()
  try {
    await writable.write(blob)
  } finally {
    await writable.close()
  }
  return { path: uniqueName, fileName: uniqueName }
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