import type React from "react"
import { create } from "zustand"
import { APP_CONFIG } from "@imify/core"
import { hasRenameInputTag } from "@imify/core/file-name-pattern"
import { useBatchStore } from "./batch-store"

export type DialogVariant = "info" | "warning" | "destructive" | "success"

export interface ConfirmDialogOptions {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  description?: React.ReactNode
  confirmText?: React.ReactNode
  cancelText?: React.ReactNode
  variant?: DialogVariant
  defaultFocus?: "confirm" | "cancel"
}

export interface AlertDialogOptions {
  title?: React.ReactNode
  subtitle?: React.ReactNode
  description?: React.ReactNode
  buttonText?: React.ReactNode
  variant?: DialogVariant
}

interface GenericConfirmPayload extends ConfirmDialogOptions {
  isOpen: boolean
  resolve: ((confirmed: boolean) => void) | null
}

interface GenericAlertPayload extends AlertDialogOptions {
  isOpen: boolean
  resolve: (() => void) | null
}

interface DownloadConfirmPayload {
  isOpen: boolean
  count: number
  resolve: ((confirmed: boolean) => void) | null
}

interface OomWarningPayload {
  isOpen: boolean
  totalSizeMB: string
  recommendedSizeMB: string
  resolve: ((confirmed: boolean) => void) | null
}

interface HeavyPreviewWarningPayload {
  isOpen: boolean
  imageCount: number
  totalPixels: number
  resolve: ((confirmed: boolean) => void) | null
}

export interface RenameInputOptions {
  title?: string
  confirmLabel?: string
}

interface RenameInputPayload {
  isOpen: boolean
  pattern: string
  title?: string
  confirmLabel?: string
  resolve: ((value: string | null) => void) | null
}

export interface SavePresetOptions {
  defaultName: string
  highlightColors?: readonly string[]
  title?: string
  featureKey?: string
  defaultPattern?: string
}

export interface SavePresetResult {
  name: string
  color: string
}

interface SavePresetPayload extends SavePresetOptions {
  isOpen: boolean
  resolve: ((result: SavePresetResult | null) => void) | null
}

interface ConfirmationDialogState {
  downloadConfirm: DownloadConfirmPayload
  oomWarning: OomWarningPayload
  heavyPreviewWarning: HeavyPreviewWarningPayload
  renameInput: RenameInputPayload
  savePreset: SavePresetPayload
  genericConfirm: GenericConfirmPayload
  genericAlert: GenericAlertPayload

  // Actions for Generic Confirm
  openConfirm: (options?: ConfirmDialogOptions) => Promise<boolean>
  resolveConfirm: (confirmed: boolean) => void

  // Actions for Generic Alert
  openAlert: (options?: AlertDialogOptions) => Promise<void>
  resolveAlert: () => void

  // Actions for Download Confirm
  openDownloadConfirm: (count: number) => Promise<boolean>
  resolveDownloadConfirm: (confirmed: boolean, dontShowAgain?: boolean) => void

  // Actions for OOM Warning
  openOomWarning: (totalSizeMB: string, recommendedSizeMB?: string) => Promise<boolean>
  resolveOomWarning: (confirmed: boolean, dontShowAgain?: boolean) => void

  // Actions for Heavy Preview Warning
  openHeavyPreviewWarning: (imageCount: number, totalPixels: number) => Promise<boolean>
  resolveHeavyPreviewWarning: (confirmed: boolean, dontShowAgain?: boolean) => void

  // Actions for Custom Rename Input
  openRenameInput: (pattern: string, options?: RenameInputOptions) => Promise<string | null>
  resolveRenameInput: (value: string | null) => void

  // Actions for Save Preset Dialog
  openSavePreset: (options: SavePresetOptions) => Promise<SavePresetResult | null>
  resolveSavePreset: (result: SavePresetResult | null) => void
}

export const useConfirmationDialogStore = create<ConfirmationDialogState>((set, get) => ({
  genericConfirm: {
    isOpen: false,
    resolve: null
  },
  genericAlert: {
    isOpen: false,
    resolve: null
  },
  downloadConfirm: {
    isOpen: false,
    count: 0,
    resolve: null
  },
  oomWarning: {
    isOpen: false,
    totalSizeMB: "0",
    recommendedSizeMB: String(APP_CONFIG.BATCH.OOM_WARNING_MB),
    resolve: null
  },
  heavyPreviewWarning: {
    isOpen: false,
    imageCount: 0,
    totalPixels: 0,
    resolve: null
  },
  renameInput: {
    isOpen: false,
    pattern: "",
    resolve: null
  },
  savePreset: {
    isOpen: false,
    defaultName: "",
    highlightColors: [],
    title: undefined,
    featureKey: undefined,
    defaultPattern: undefined,
    resolve: null
  },

  openDownloadConfirm: (count: number) => {
    const { skipDownloadConfirm } = useBatchStore.getState()
    if (skipDownloadConfirm || count <= APP_CONFIG.BATCH.DOWNLOAD_CONFIRM_THRESHOLD) {
      return Promise.resolve(true)
    }

    return new Promise<boolean>((resolve) => {
      set({
        downloadConfirm: {
          isOpen: true,
          count,
          resolve
        }
      })
    })
  },

  resolveDownloadConfirm: (confirmed: boolean, dontShowAgain = false) => {
    const { downloadConfirm } = get()
    if (dontShowAgain) {
      useBatchStore.getState().setSkipDownloadConfirm(true)
    }
    if (downloadConfirm.resolve) {
      downloadConfirm.resolve(confirmed)
    }
    set({
      downloadConfirm: {
        isOpen: false,
        count: 0,
        resolve: null
      }
    })
  },

  openOomWarning: (totalSizeMB: string, recommendedSizeMB = String(APP_CONFIG.BATCH.OOM_WARNING_MB)) => {
    const { skipOomWarning } = useBatchStore.getState()
    const sizeNum = parseFloat(totalSizeMB) || 0
    if (skipOomWarning || sizeNum <= APP_CONFIG.BATCH.OOM_WARNING_MB) {
      return Promise.resolve(true)
    }

    return new Promise<boolean>((resolve) => {
      set({
        oomWarning: {
          isOpen: true,
          totalSizeMB,
          recommendedSizeMB,
          resolve
        }
      })
    })
  },

  resolveOomWarning: (confirmed: boolean, dontShowAgain = false) => {
    const { oomWarning } = get()
    if (dontShowAgain) {
      useBatchStore.getState().setSkipOomWarning(true)
    }
    if (oomWarning.resolve) {
      oomWarning.resolve(confirmed)
    }
    set({
      oomWarning: {
        isOpen: false,
        totalSizeMB: "0",
        recommendedSizeMB: String(APP_CONFIG.BATCH.OOM_WARNING_MB),
        resolve: null
      }
    })
  },

  openHeavyPreviewWarning: (imageCount: number, totalPixels: number) => {
    const { skipSplicingHeavyPreviewQualityWarning } = useBatchStore.getState()
    const isOverCount = imageCount > APP_CONFIG.SPLICING.HEAVY_PREVIEW_QUALITY_WARNING_IMAGE_COUNT
    const isOverPixels = totalPixels > APP_CONFIG.SPLICING.HEAVY_PREVIEW_QUALITY_WARNING_TOTAL_PIXELS

    if (skipSplicingHeavyPreviewQualityWarning || (!isOverCount && !isOverPixels)) {
      return Promise.resolve(true)
    }

    return new Promise<boolean>((resolve) => {
      set({
        heavyPreviewWarning: {
          isOpen: true,
          imageCount,
          totalPixels,
          resolve
        }
      })
    })
  },

  resolveHeavyPreviewWarning: (confirmed: boolean, dontShowAgain = false) => {
    const { heavyPreviewWarning } = get()
    if (dontShowAgain) {
      useBatchStore.getState().setSkipSplicingHeavyPreviewQualityWarning(true)
    }
    if (heavyPreviewWarning.resolve) {
      heavyPreviewWarning.resolve(confirmed)
    }
    set({
      heavyPreviewWarning: {
        isOpen: false,
        imageCount: 0,
        totalPixels: 0,
        resolve: null
      }
    })
  },

  openRenameInput: (pattern: string, options?: RenameInputOptions) => {
    if (!hasRenameInputTag(pattern)) {
      return Promise.resolve("")
    }

    const previous = get().renameInput
    if (previous.resolve) {
      previous.resolve(null)
    }

    return new Promise<string | null>((resolve) => {
      set({
        renameInput: {
          isOpen: true,
          pattern,
          title: options?.title,
          confirmLabel: options?.confirmLabel,
          resolve
        }
      })
    })
  },

  resolveRenameInput: (value: string | null) => {
    const { renameInput } = get()
    if (renameInput.resolve) {
      renameInput.resolve(value)
    }
    set({
      renameInput: {
        isOpen: false,
        pattern: "",
        title: undefined,
        confirmLabel: undefined,
        resolve: null
      }
    })
  },

  openSavePreset: (options: SavePresetOptions) => {
    return new Promise<SavePresetResult | null>((resolve) => {
      set({
        savePreset: {
          isOpen: true,
          defaultName: options.defaultName,
          highlightColors: options.highlightColors,
          title: options.title,
          featureKey: options.featureKey,
          defaultPattern: options.defaultPattern,
          resolve
        }
      })
    })
  },

  resolveSavePreset: (result: SavePresetResult | null) => {
    const { savePreset } = get()
    if (savePreset.resolve) {
      savePreset.resolve(result)
    }
    set({
      savePreset: {
        isOpen: false,
        defaultName: "",
        highlightColors: [],
        title: undefined,
        featureKey: undefined,
        defaultPattern: undefined,
        resolve: null
      }
    })
  },

  openConfirm: (options?: ConfirmDialogOptions) => {
    return new Promise<boolean>((resolve) => {
      set({
        genericConfirm: {
          isOpen: true,
          title: options?.title,
          subtitle: options?.subtitle,
          description: options?.description,
          confirmText: options?.confirmText,
          cancelText: options?.cancelText,
          variant: options?.variant ?? "destructive",
          defaultFocus: options?.defaultFocus ?? "confirm",
          resolve
        }
      })
    })
  },

  resolveConfirm: (confirmed: boolean) => {
    const { genericConfirm } = get()
    if (genericConfirm.resolve) {
      genericConfirm.resolve(confirmed)
    }
    set({
      genericConfirm: {
        isOpen: false,
        resolve: null
      }
    })
  },

  openAlert: (options?: AlertDialogOptions) => {
    return new Promise<void>((resolve) => {
      set({
        genericAlert: {
          isOpen: true,
          title: options?.title,
          subtitle: options?.subtitle,
          description: options?.description,
          buttonText: options?.buttonText,
          variant: options?.variant ?? "info",
          resolve
        }
      })
    })
  },

  resolveAlert: () => {
    const { genericAlert } = get()
    if (genericAlert.resolve) {
      genericAlert.resolve()
    }
    set({
      genericAlert: {
        isOpen: false,
        resolve: null
      }
    })
  }
}))

// Direct helper functions (usable in any async function without hooks)
export const confirmDialog = (options?: ConfirmDialogOptions) =>
  useConfirmationDialogStore.getState().openConfirm(options)

export const alertDialog = (options?: AlertDialogOptions) =>
  useConfirmationDialogStore.getState().openAlert(options)

export const confirmBatchDownload = (count: number) =>
  useConfirmationDialogStore.getState().openDownloadConfirm(count)

export const confirmOomWarning = (totalSizeMB: string | number, recommendedSizeMB?: string) =>
  useConfirmationDialogStore.getState().openOomWarning(String(totalSizeMB), recommendedSizeMB)

export const confirmHeavyPreviewWarning = (imageCount: number, totalPixels: number) =>
  useConfirmationDialogStore.getState().openHeavyPreviewWarning(imageCount, totalPixels)

export const promptRenameInput = (pattern: string, options?: RenameInputOptions) =>
  useConfirmationDialogStore.getState().openRenameInput(pattern, options)

export const promptSavePreset = (options: SavePresetOptions) =>
  useConfirmationDialogStore.getState().openSavePreset(options)

