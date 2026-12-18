import type { SetupContext } from "../batch-types"
import { buildBatchContextUIPatch, type BatchContextStoreBase } from "./context-helpers"

export interface BatchUISliceState extends BatchContextStoreBase {
  isRunning: boolean
  batchDirectToFolder: boolean
  batchOutputDir: string | null
  skipDownloadConfirm: boolean
  skipOomWarning: boolean
  /** If true, do not show Image Splicing “high preview quality” warning */
  skipSplicingHeavyPreviewQualityWarning: boolean
  /** Accordion open/close state for Export Format & Quality - per context */
  isTargetFormatQualityOpen: boolean
  /** Accordion open/close state for Resize - per context */
  isResizeOpen: boolean
}

export interface BatchUISliceActions {
  setIsRunning: (value: boolean) => void
  setBatchDirectToFolder: (value: boolean) => void
  setBatchOutputDir: (value: string | null) => void
  setSkipDownloadConfirm: (value: boolean) => void
  setSkipOomWarning: (value: boolean) => void
  setSkipSplicingHeavyPreviewQualityWarning: (value: boolean) => void
  setIsTargetFormatQualityOpen: (value: boolean, context?: SetupContext) => void
  setIsResizeOpen: (value: boolean, context?: SetupContext) => void
}

export type BatchUISlice = BatchUISliceState & BatchUISliceActions

export function createBatchUISlice<TState extends BatchUISlice>(
  set: (fn: (state: TState) => Partial<TState> | TState) => void
): BatchUISliceActions {
  return {
    setIsRunning: (value) => set(() => ({ isRunning: value } as unknown as Partial<TState>)),
    setBatchDirectToFolder: (value) =>
      set(() => ({ batchDirectToFolder: value } as unknown as Partial<TState>)),
    setBatchOutputDir: (value) =>
      set(() => ({ batchOutputDir: value } as unknown as Partial<TState>)),
    setSkipDownloadConfirm: (value) => set(() => ({ skipDownloadConfirm: value } as unknown as Partial<TState>)),
    setSkipOomWarning: (value) => set(() => ({ skipOomWarning: value } as unknown as Partial<TState>)),
    setSkipSplicingHeavyPreviewQualityWarning: (value) =>
      set(() => ({ skipSplicingHeavyPreviewQualityWarning: value } as unknown as Partial<TState>)),
    setIsTargetFormatQualityOpen: (value, context) =>
      set((state) => buildBatchContextUIPatch(state, { isTargetFormatQualityOpen: value }, context)),
    setIsResizeOpen: (value, context) =>
      set((state) => buildBatchContextUIPatch(state, { isResizeOpen: value }, context)),
  }
}
