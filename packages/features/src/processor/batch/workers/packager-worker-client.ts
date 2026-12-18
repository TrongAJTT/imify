import {
  convertImageToPdf,
  mergeImagesToPdf,
} from "@imify/engine/converter/pdf-engine";
import { createEnginePackagerWorker } from "@imify/engine/converter/runtime-adapter";
import {
  StreamingZip,
  type StreamingZipLevel,
} from "@imify/engine/converter/streaming-zip";
import type {
  PackagerRunParams,
  PackagerRunResult,
  PackagerWorkerRequestMessage,
  PackagerWorkerResponseMessage,
} from "./packager-worker-protocol";

function parseZipLevel(level: number | undefined): StreamingZipLevel {
  if (!Number.isFinite(level)) return 6;
  return Math.min(9, Math.max(0, Math.round(level as number))) as StreamingZipLevel;
}

function toUniqueName(name: string, used: Set<string>): string {
  const normalized = name.trim() || "output";
  if (!used.has(normalized)) {
    used.add(normalized);
    return normalized;
  }
  const dotIndex = normalized.lastIndexOf(".");
  const hasExtension = dotIndex > 0 && dotIndex < normalized.length - 1;
  const base = hasExtension ? normalized.slice(0, dotIndex) : normalized;
  const ext = hasExtension ? normalized.slice(dotIndex) : "";
  let n = 2;
  while (true) {
    const candidate = `${base}_${n}${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    n += 1;
  }
}

function sanitizeBaseName(name: string): string {
  const stripped = name.replace(/\.[^.]+$/, "").trim();
  return stripped || "output";
}

function createAbortError(message = "Packager job aborted"): Error {
  const err = new Error(message);
  err.name = "AbortError";
  return err;
}

async function yieldToMainThread(): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

interface PendingJob {
  resolve: (result: PackagerRunResult) => void;
  reject: (reason?: unknown) => void;
  onProgress?: (payload: { percent: number; message: string }) => void;
  cleanupAbort?: () => void;
}

export class PackagerWorkerClient {
  private terminated = false;
  private worker: Worker | null = null;
  private nextJobId = 1;
  private pendingJobs = new Map<number, PendingJob>();

  private getOrCreateWorker(): Worker | null {
    if (this.terminated) {
      return null;
    }
    if (this.worker) {
      return this.worker;
    }

    let created: Worker | null = null;
    try {
      created = createEnginePackagerWorker();
    } catch {
      created = null;
    }

    if (!created) {
      return null;
    }

    created.onmessage = (event: MessageEvent<PackagerWorkerResponseMessage>) => {
      const msg = event.data;
      if (!msg) return;
      const pending = this.pendingJobs.get(msg.id);
      if (!pending) return;

      if (msg.type === "progress") {
        pending.onProgress?.({ percent: msg.percent, message: msg.message });
        return;
      }

      this.pendingJobs.delete(msg.id);
      pending.cleanupAbort?.();

      if (!msg.ok) {
        pending.reject(new Error(msg.error || "Packager worker failed"));
        return;
      }

      pending.resolve({
        outputBlob: new Blob([msg.outputBuffer], { type: msg.mimeType }),
        outputFileName: msg.outputFileName,
      });
    };

    created.onerror = () => {
      for (const [id, pending] of this.pendingJobs.entries()) {
        pending.cleanupAbort?.();
        pending.reject(new Error("Packager worker crashed during packaging"));
        this.pendingJobs.delete(id);
      }
      created?.terminate();
      if (this.worker === created) {
        this.worker = null;
      }
    };

    this.worker = created;
    return this.worker;
  }

  private async runWithWorker(
    worker: Worker,
    params: PackagerRunParams,
  ): Promise<PackagerRunResult> {
    const jobId = this.nextJobId++;
    const zipLevel = parseZipLevel(params.zipLevel);

    return new Promise<PackagerRunResult>((resolve, reject) => {
      const pending: PendingJob = {
        resolve,
        reject,
        onProgress: params.onProgress,
      };

      const cancelWorkerJob = (reason?: unknown) => {
        if (!this.pendingJobs.has(jobId)) return;
        this.pendingJobs.delete(jobId);
        pending.cleanupAbort?.();
        try {
          const cancelMsg: PackagerWorkerRequestMessage = { id: jobId, type: "cancel" };
          worker.postMessage(cancelMsg);
        } catch {
          // ignore if worker already terminated
        }
        reject(reason instanceof Error ? reason : createAbortError());
      };

      if (params.signal) {
        if (params.signal.aborted) {
          reject(createAbortError());
          return;
        }
        const onAbort = () => cancelWorkerJob(createAbortError());
        pending.cleanupAbort = () => {
          params.signal?.removeEventListener("abort", onAbort);
          pending.cleanupAbort = undefined;
        };
        params.signal.addEventListener("abort", onAbort, { once: true });
      }

      this.pendingJobs.set(jobId, pending);

      void (async () => {
        try {
          const startMsg: PackagerWorkerRequestMessage = {
            id: jobId,
            type: "start",
            mode: params.mode,
            totalFiles: params.entries.length,
            exportFileName: params.exportFileName,
            zipLevel,
          };
          worker.postMessage(startMsg);

          for (const entry of params.entries) {
            if (this.terminated || params.signal?.aborted || !this.pendingJobs.has(jobId)) {
              cancelWorkerJob(createAbortError());
              return;
            }
            const buffer = await entry.blob.arrayBuffer();
            if (this.terminated || params.signal?.aborted || !this.pendingJobs.has(jobId)) {
              cancelWorkerJob(createAbortError());
              return;
            }
            const addMsg: PackagerWorkerRequestMessage = {
              id: jobId,
              type: "add",
              name: entry.name,
              mimeType: entry.blob.type || "application/octet-stream",
              buffer,
            };
            worker.postMessage(addMsg, [buffer]);
          }

          if (this.terminated || params.signal?.aborted || !this.pendingJobs.has(jobId)) {
            cancelWorkerJob(createAbortError());
            return;
          }

          const finalizeMsg: PackagerWorkerRequestMessage = {
            id: jobId,
            type: "finalize",
          };
          worker.postMessage(finalizeMsg);
        } catch (err) {
          cancelWorkerJob(err);
        }
      })();
    });
  }

  private async runFallback(params: PackagerRunParams): Promise<PackagerRunResult> {
    const total = Math.max(1, params.entries.length);
    const zipLevel = parseZipLevel(params.zipLevel);
    const report = (percent: number, message: string) => {
      params.onProgress?.({ percent, message });
    };
    const ensureNotAborted = () => {
      if (this.terminated) {
        throw new Error("Packager worker terminated");
      }
      if (params.signal?.aborted) {
        throw createAbortError();
      }
    };

    if (params.mode === "merge_pdf") {
      report(8, "Collecting pages for merged PDF...");
      const blobs: Blob[] = [];
      for (let i = 0; i < params.entries.length; i += 1) {
        ensureNotAborted();
        blobs.push(params.entries[i].blob);
        report(
          Math.min(50, 10 + Math.round(((i + 1) / total) * 40)),
          `Prepared ${i + 1}/${total} pages...`,
        );
        await yieldToMainThread();
      }
      report(55, "Building merged PDF file...");
      const outputBlob = await mergeImagesToPdf(blobs, (current, count) => {
        report(
          Math.min(94, 55 + Math.round((current / Math.max(1, count)) * 39)),
          `Embedding page ${current}/${count} into PDF...`,
        );
      });
      return { outputBlob, outputFileName: params.exportFileName };
    }

    const usedNames = new Set<string>();
    const zip = new StreamingZip({ level: zipLevel });

    try {
      if (params.mode === "pdf_zip") {
        report(6, "Preparing individual PDFs...");
        for (let i = 0; i < params.entries.length; i += 1) {
          ensureNotAborted();
          const entry = params.entries[i];
          const pdfBlob = await convertImageToPdf({
            sourceBlob: entry.blob,
            resize: { mode: "inherit" },
          });
          const name = toUniqueName(`${sanitizeBaseName(entry.name)}.pdf`, usedNames);
          await zip.addFile(name, new Uint8Array(await pdfBlob.arrayBuffer()));
          report(
            Math.min(76, 10 + Math.round(((i + 1) / total) * 66)),
            `Created ${i + 1}/${total} PDF files...`,
          );
          await yieldToMainThread();
        }
        report(88, "Finalizing PDF ZIP archive...");
        const outputBlob = await zip.finalize();
        return { outputBlob, outputFileName: params.exportFileName };
      }

      report(6, "Collecting converted files...");
      for (let i = 0; i < params.entries.length; i += 1) {
        ensureNotAborted();
        const entry = params.entries[i];
        const name = toUniqueName(entry.name, usedNames);
        await zip.addFile(name, new Uint8Array(await entry.blob.arrayBuffer()));
        report(
          Math.min(76, 10 + Math.round(((i + 1) / total) * 66)),
          `Added ${i + 1}/${total} files to ZIP...`,
        );
        await yieldToMainThread();
      }
      report(84, "Finalizing ZIP archive...");
      const outputBlob = await zip.finalize();
      return { outputBlob, outputFileName: params.exportFileName };
    } catch (error) {
      zip.abort();
      throw error;
    }
  }

  async run(params: PackagerRunParams): Promise<PackagerRunResult> {
    if (this.terminated) {
      throw new Error("Packager worker terminated");
    }
    if (params.signal?.aborted) {
      throw createAbortError();
    }

    const worker = this.getOrCreateWorker();
    if (worker) {
      try {
        return await this.runWithWorker(worker, params);
      } catch (error) {
        if (
          this.terminated ||
          params.signal?.aborted ||
          (error as { name?: string })?.name === "AbortError"
        ) {
          throw error;
        }
        return this.runFallback(params);
      }
    }

    return this.runFallback(params);
  }

  terminate(): void {
    this.terminated = true;
    for (const [id, pending] of this.pendingJobs.entries()) {
      pending.cleanupAbort?.();
      pending.reject(new Error("Packager worker terminated"));
      this.pendingJobs.delete(id);
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }
}
