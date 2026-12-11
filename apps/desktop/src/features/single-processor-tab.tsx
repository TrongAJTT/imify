import { SingleProcessorWorkspace } from "@imify/features/processor/single-processor-workspace";
import { consumePendingInspectorOptimizeFile } from "@/bridge/pending-optimize-bridge";

export function SingleProcessorTab() {
  return (
    <SingleProcessorWorkspace
      consumePendingOptimizeFile={consumePendingInspectorOptimizeFile}
    />
  );
}
