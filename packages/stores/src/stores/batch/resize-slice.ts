import type { ResizeQuickStats } from "@imify/core/resize-quick-stats"
import type { PaperSize, ResizeApplyTo, ResizeResamplingAlgorithm, SupportedDPI } from "@imify/core/types"
import type {
  BatchResizeAnchor,
  BatchResizeAspectMode,
  BatchResizeFitMode,
  BatchResizeMode,
  SetupContext,
} from "../batch-types"
import { createDefaultSourceState } from "../batch-normalizer"
import { buildBatchContextFieldPatch, type BatchContextStoreBase } from "./context-helpers"

export interface ResizeSliceState extends BatchContextStoreBase {
  resizeMode: BatchResizeMode
  resizeValue: number
  resizeApplyTo: ResizeApplyTo
  resizeWidth: number
  resizeHeight: number
  resizeAspectMode: BatchResizeAspectMode
  resizeAspectRatio: string
  resizeAnchor: BatchResizeAnchor
  resizeFitMode: BatchResizeFitMode
  resizeContainBackground: string
  resizeResamplingAlgorithm: ResizeResamplingAlgorithm
  resizeSourceWidth: number
  resizeSourceHeight: number
  resizeSyncVersion: number
  resizeQuickStats: ResizeQuickStats
  paperSize: PaperSize
  dpi: SupportedDPI
  sourceStateByContext: Record<SetupContext, { width: number; height: number; syncVersion: number }>
}

export interface ResizeSliceActions {
  setResizeMode: (value: BatchResizeMode, context?: SetupContext) => void
  setResizeValue: (value: number, context?: SetupContext) => void
  setResizeApplyTo: (value: ResizeApplyTo, context?: SetupContext) => void
  setResizeWidth: (value: number, context?: SetupContext) => void
  setResizeHeight: (value: number, context?: SetupContext) => void
  setResizeAspectMode: (value: BatchResizeAspectMode, context?: SetupContext) => void
  setResizeAspectRatio: (value: string, context?: SetupContext) => void
  setResizeAnchor: (value: BatchResizeAnchor, context?: SetupContext) => void
  setResizeFitMode: (value: BatchResizeFitMode, context?: SetupContext) => void
  setResizeContainBackground: (value: string, context?: SetupContext) => void
  setResizeResamplingAlgorithm: (value: ResizeResamplingAlgorithm, context?: SetupContext) => void
  syncResizeToSource: (width: number, height: number, context?: SetupContext) => void
  setResizeQuickStats: (value: ResizeQuickStats) => void
  setPaperSize: (value: PaperSize, context?: SetupContext) => void
  setDpi: (value: SupportedDPI, context?: SetupContext) => void
}

export type ResizeSlice = ResizeSliceState & ResizeSliceActions

export function createResizeSlice<TState extends ResizeSlice>(
  set: (fn: (state: TState) => Partial<TState> | TState) => void
): ResizeSliceActions {
  return {
    setResizeMode: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeMode", value, context)),
    setResizeValue: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeValue", value, context)),
    setResizeApplyTo: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeApplyTo", value, context)),
    setResizeWidth: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeWidth", value, context)),
    setResizeHeight: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeHeight", value, context)),
    setResizeAspectMode: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeAspectMode", value, context)),
    setResizeAspectRatio: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeAspectRatio", value, context)),
    setResizeAnchor: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeAnchor", value, context)),
    setResizeFitMode: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeFitMode", value, context)),
    setResizeContainBackground: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeContainBackground", value, context)),
    setResizeResamplingAlgorithm: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "resizeResamplingAlgorithm", value, context)),
    syncResizeToSource: (width, height, context) =>
      set((state) => {
        const setupContext = context ?? state.setupContext
        const sourceStateByContext = (state as any).sourceStateByContext ?? createDefaultSourceState()
        const nextWidth = Math.max(1, Math.round(width))
        const nextHeight = Math.max(1, Math.round(height))
        const nextSyncVersion = (sourceStateByContext[setupContext]?.syncVersion ?? 0) + 1

        return {
          ...(setupContext === state.setupContext
            ? {
                resizeSourceWidth: nextWidth,
                resizeSourceHeight: nextHeight,
                resizeSyncVersion: nextSyncVersion
              }
            : {}),
          sourceStateByContext: {
            ...sourceStateByContext,
            [setupContext]: {
              width: nextWidth,
              height: nextHeight,
              syncVersion: nextSyncVersion
            }
          }
        } as unknown as Partial<TState>
      }),
    setResizeQuickStats: (value) => set(() => ({ resizeQuickStats: value } as Partial<TState>)),
    setPaperSize: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "paperSize", value, context)),
    setDpi: (value, context) =>
      set((state) => buildBatchContextFieldPatch(state, "dpi", value, context)),
  }
}
