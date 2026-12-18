import { useBatchStore, createDefaultUIState } from "@imify/stores/stores/batch-store"
import { createDefaultContextConfigs, createDefaultSourceState } from "@imify/stores/stores/batch-normalizer"
import type { BatchSetupState, SetupContext } from "@imify/stores/stores/batch-types"

const FALLBACK_CONFIGS = createDefaultContextConfigs()
const FALLBACK_UI_STATES = createDefaultUIState()
const FALLBACK_SOURCE_STATES = createDefaultSourceState()

/**
 * Reads processor configuration, accordion UI flags, and resize source metrics
 * directly from the explicit `context` slice (`contextConfigs[context]`), decoupling
 * Single and Batch workspaces from global mirrored root fields.
 */
export function useProcessorContextConfig(context: SetupContext): {
  config: BatchSetupState
  uiState: { isTargetFormatQualityOpen: boolean; isResizeOpen: boolean }
  sourceState: { width: number; height: number; syncVersion: number }
} {
  const config = useBatchStore(
    (state) => state.contextConfigs?.[context] ?? FALLBACK_CONFIGS[context]
  )
  const uiState = useBatchStore(
    (state) => state.uiStates?.[context] ?? FALLBACK_UI_STATES[context]
  )
  const sourceState = useBatchStore(
    (state) => state.sourceStateByContext?.[context] ?? FALLBACK_SOURCE_STATES[context]
  )

  return { config, uiState, sourceState }
}
