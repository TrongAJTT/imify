import {
  convertImageToPdf,
  mergeImagesToPdf,
} from "@imify/engine/converter/pdf-engine";
import {
  StreamingZip,
  type StreamingZipLevel,
} from "@imify/engine/converter/streaming-zip";
import type {
  PackagerAddMessage,
  PackagerCancelMessage,
  PackagerFinalizeMessage,
  PackagerStartMessage,
  PackagerWorkerRequestMessage,
  PackagerWorkerResponseMessage,
} from "./packager-worker-protocol";

interface BasePackagerJob {
  mode: "zip" | "merge_pdf" | "pdf_zip";
  totalFiles: number;
  receivedFiles: number;
  exportFileName: string;
  queue: Promise<void>;
  failed: boolean;
}

interface ZipPackagerJob extends BasePackagerJob {
  mode: "zip";
  zip: StreamingZip;
  entryNames: Set<string>;
}

interface MergePdfPackagerJob extends BasePackagerJob {
  mode: "merge_pdf";
  blobs: Blob[];
}

interface PdfZipPackagerJob extends BasePackagerJob {
  mode: "pdf_zip";
  zip: StreamingZip;
  entryNames: Set<string>;
}

type PackagerJob = ZipPackagerJob | MergePdfPackagerJob | PdfZipPackagerJob;

const workerPostMessage = globalThis as unknown as {
  postMessage: (
    message: PackagerWorkerResponseMessage,
    transfer?: Transferable[],
  ) => void;
};

const jobs = new Map<number, PackagerJob>();

function postProgress(id: number, percent: number, message: string): void {
  workerPostMessage.postMessage({ id, type: "progress", percent, message });
}

function failJob(id: number, error: unknown): void {
  const job = jobs.get(id);
  if (job) {
    job.failed = true;
    if (job.mode === "zip" || job.mode === "pdf_zip") {
      job.zip.abort();
    }
    jobs.delete(id);
  }
  workerPostMessage.postMessage({
    id,
    type: "result",
    ok: false,
    error:
      error instanceof Error ? error.message : "Unknown packager worker error",
  });
}

function parseZipLevel(level: number | undefined): StreamingZipLevel {
  if (!Number.isFinite(level)) return 6;
  return Math.min(9, Math.max(0, Math.round(level as number))) as StreamingZipLevel;
}

function sanitizeBaseName(fileName: string): string {
  const stripped = fileName.replace(/\.[^.]+$/, "").trim();
  return stripped.length ? stripped : "output";
}

function ensureUniqueEntryName(name: string, usedNames: Set<string>): string {
  const normalized = name.trim().length ? name.trim() : "output";
  if (!usedNames.has(normalized)) {
    usedNames.add(normalized);
    return normalized;
  }
  const dotIndex = normalized.lastIndexOf(".");
  const hasExtension = dotIndex > 0 && dotIndex < normalized.length - 1;
  const base = hasExtension ? normalized.slice(0, dotIndex) : normalized;
  const extension = hasExtension ? normalized.slice(dotIndex) : "";
  let suffix = 2;
  while (true) {
    const candidate = `${base}_${suffix}${extension}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    suffix += 1;
  }
}

function ensureJob(id: number): PackagerJob {
  const job = jobs.get(id);
  if (!job || job.failed) {
    throw new Error("Packager job is missing or has already failed");
  }
  return job;
}

function enqueueJobStep(
  id: number,
  step: (job: PackagerJob) => Promise<void>,
): void {
  const job = ensureJob(id);
  job.queue = job.queue
    .then(async () => {
      const current = ensureJob(id);
      await step(current);
    })
    .catch((error) => {
      failJob(id, error);
    });
}

function onStart(message: PackagerStartMessage): void {
  if (jobs.get(message.id)) {
    failJob(message.id, new Error("Packager job id already exists"));
    return;
  }
  const totalFiles = Math.max(0, Math.floor(message.totalFiles || 0));
  const zipLevel = parseZipLevel(message.zipLevel);

  if (message.mode === "zip") {
    jobs.set(message.id, {
      mode: "zip",
      totalFiles,
      receivedFiles: 0,
      exportFileName: message.exportFileName,
      queue: Promise.resolve(),
      failed: false,
      zip: new StreamingZip({ level: zipLevel }),
      entryNames: new Set<string>(),
    });
    postProgress(message.id, 6, "Collecting converted files...");
    return;
  }

  if (message.mode === "merge_pdf") {
    jobs.set(message.id, {
      mode: "merge_pdf",
      totalFiles,
      receivedFiles: 0,
      exportFileName: message.exportFileName,
      queue: Promise.resolve(),
      failed: false,
      blobs: [],
    });
    postProgress(message.id, 8, "Collecting pages for merged PDF...");
    return;
  }

  jobs.set(message.id, {
    mode: "pdf_zip",
    totalFiles,
    receivedFiles: 0,
    exportFileName: message.exportFileName,
    queue: Promise.resolve(),
    failed: false,
    zip: new StreamingZip({ level: zipLevel }),
    entryNames: new Set<string>(),
  });
  postProgress(message.id, 6, "Preparing individual PDFs...");
}

async function onAdd(message: PackagerAddMessage): Promise<void> {
  const job = ensureJob(message.id);
  const sourceBytes = new Uint8Array(message.buffer);

  if (job.mode === "zip") {
    const uniqueName = ensureUniqueEntryName(message.name, job.entryNames);
    await job.zip.addFile(uniqueName, sourceBytes);
    job.receivedFiles += 1;
    postProgress(
      message.id,
      job.totalFiles > 0
        ? Math.min(76, 10 + Math.round((job.receivedFiles / job.totalFiles) * 66))
        : 76,
      `Added ${job.receivedFiles}/${job.totalFiles} files to ZIP...`,
    );
    return;
  }

  const blob = new Blob([message.buffer], {
    type: message.mimeType || "application/octet-stream",
  });

  if (job.mode === "merge_pdf") {
    job.blobs.push(blob);
    job.receivedFiles += 1;
    postProgress(
      message.id,
      job.totalFiles > 0
        ? Math.min(52, 10 + Math.round((job.receivedFiles / job.totalFiles) * 42))
        : 52,
      `Prepared ${job.receivedFiles}/${job.totalFiles} pages...`,
    );
    return;
  }

  const pdfBlob = await convertImageToPdf({
    sourceBlob: blob,
    resize: { mode: "inherit" },
  });
  const pdfBytes = new Uint8Array(await pdfBlob.arrayBuffer());
  const uniquePdfName = ensureUniqueEntryName(
    `${sanitizeBaseName(message.name)}.pdf`,
    job.entryNames,
  );
  await job.zip.addFile(uniquePdfName, pdfBytes);
  job.receivedFiles += 1;
  postProgress(
    message.id,
    job.totalFiles > 0
      ? Math.min(78, 10 + Math.round((job.receivedFiles / job.totalFiles) * 68))
      : 78,
    `Created ${job.receivedFiles}/${job.totalFiles} PDF files...`,
  );
}

async function onFinalize(message: PackagerFinalizeMessage): Promise<void> {
  const job = ensureJob(message.id);

  if (job.mode === "zip") {
    postProgress(message.id, 84, "Finalizing ZIP archive...");
    const zipBlob = await job.zip.finalize();
    const outputBuffer = await zipBlob.arrayBuffer();
    jobs.delete(message.id);
    workerPostMessage.postMessage(
      {
        id: message.id,
        type: "result",
        ok: true,
        outputBuffer,
        mimeType: "application/zip",
        outputFileName: job.exportFileName,
      },
      [outputBuffer],
    );
    return;
  }

  if (job.mode === "merge_pdf") {
    postProgress(message.id, 55, "Building merged PDF file...");
    const pdfBlob = await mergeImagesToPdf(job.blobs, (current, count) => {
      const pct = Math.min(94, 55 + Math.round((current / Math.max(1, count)) * 39));
      postProgress(message.id, pct, `Embedding page ${current}/${count} into PDF...`);
    });
    const outputBuffer = await pdfBlob.arrayBuffer();
    jobs.delete(message.id);
    workerPostMessage.postMessage(
      {
        id: message.id,
        type: "result",
        ok: true,
        outputBuffer,
        mimeType: "application/pdf",
        outputFileName: job.exportFileName,
      },
      [outputBuffer],
    );
    return;
  }

  postProgress(message.id, 88, "Finalizing PDF ZIP archive...");
  const zipBlob = await job.zip.finalize();
  const outputBuffer = await zipBlob.arrayBuffer();
  jobs.delete(message.id);
  workerPostMessage.postMessage(
    {
      id: message.id,
      type: "result",
      ok: true,
      outputBuffer,
      mimeType: "application/zip",
      outputFileName: job.exportFileName,
    },
    [outputBuffer],
  );
}

function onCancel(message: PackagerCancelMessage): void {
  const job = jobs.get(message.id);
  if (!job) return;
  job.failed = true;
  if (job.mode === "zip" || job.mode === "pdf_zip") {
    job.zip.abort();
  }
  jobs.delete(message.id);
}

self.onmessage = (event: MessageEvent<PackagerWorkerRequestMessage>) => {
  const message = event.data;
  if (!message) return;
  try {
    if (message.type === "start") {
      onStart(message);
      return;
    }
    if (message.type === "cancel") {
      onCancel(message);
      return;
    }
    if (message.type === "add") {
      enqueueJobStep(message.id, (job) =>
        job.failed ? Promise.resolve() : onAdd(message),
      );
      return;
    }
    enqueueJobStep(message.id, (job) =>
      job.failed ? Promise.resolve() : onFinalize(message),
    );
  } catch (error) {
    failJob(message.id, error);
  }
};

export {};
