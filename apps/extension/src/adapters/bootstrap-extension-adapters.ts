import { registerStorageAdapter } from "@imify/core/storage-adapter"
import {
  FEATURE_MEDIA_ASSET_PATHS,
  registerFeatureMediaRuntimeAdapter
} from "@imify/features/shared/media-assets"
import { registerCustomFormatStorageAccess } from "@imify/engine/custom-formats"
import { registerEngineRuntimeAdapter } from "@imify/engine/converter/runtime-adapter"
import { setPreviewWorkerFactory } from "@imify/engine/converter/preview-worker-client"
import { patchStorageState } from "@/adapters/chrome-storage-state"
import { plasmoStorageAdapter } from "@/adapters/plasmo-storage-adapter"
import avifFactoryModule from "../../assets/wasm/avif_enc.js"
import jxlFactoryModule from "../../assets/wasm/jxl_enc.js"
import mozjpegFactoryModule from "../../assets/wasm/mozjpeg_enc.js"
import webpFactoryModule from "../../assets/wasm/webp_enc.js"
import webpSimdFactoryModule from "../../assets/wasm/webp_enc_simd.js"
import * as oxipngModule from "../../assets/wasm/oxipng.js"
import * as resizeModule from "../../assets/wasm/squoosh_resize.js"
import * as hqxModule from "../../assets/wasm/squooshhqx.js"
import * as magicKernelModule from "../../assets/wasm/jsquash_magic_kernel.js"
import iconPng from "url:@assets/icon.png"
import githubLogoSvg from "url:@assets/images/github-logo.svg"
import bmcLogoSvg from "url:@assets/images/bmc-logo.svg"
import paypalIconSvg from "url:@assets/images/pp-icon.svg"
import devExportStep1Webp from "url:@assets/images/dev-export-1.webp"
import devExportStep2Webp from "url:@assets/images/dev-export-2.webp"
import downloadHintChromeWebp from "url:@assets/images/img-download-not-ask-chrome.webp"
import downloadHintEdgeWebp from "url:@assets/images/img-download-not-ask-edge.webp"
import downloadHintFirefoxWebp from "url:@assets/images/img-download-not-ask-firefox.webp"
import devModeEnableVideoWebm from "url:@assets/features/dev_mode-enable.webm"
import previewSingleProcessorWebp from "url:@assets/features/preview-single_processor.webp"
import previewBatchProcessorWebp from "url:@assets/features/preview-batch_processor.webp"
import previewUpscalerWebp from "url:@assets/features/preview-upscaler.webp"
import previewSplitter1Webp from "url:@assets/features/preview-image_splitter-1.webp"
import previewSplitter2Webp from "url:@assets/features/preview-image_splitter-2.webp"
import splitterGuideVisualControlWebm from "url:@assets/features/guide-image_splitter-visual_guides_control.webm"
import previewImageSplicingWebp from "url:@assets/features/preview-image_splicing.webp"
import previewImageFillingWebp from "url:@assets/features/preview-image_filling.webp"
import symmetricVisualEditorWebm from "url:@assets/features/guide-symgen-visual_editor.webm"
import manualMultiSelectWebm from "url:@assets/features/guide-image_filling_manual-visual_multi_select.webm"
import previewPatternGeneratorWebp from "url:@assets/features/preview-pattern_generator.webp"
import previewCollageWebp from "url:@assets/features/preview-collage.webp"
import previewContextMenuWebp from "url:@assets/features/preview-context_menu.webp"
import previewDiffCheckerWebp from "url:@assets/features/preview-difference_checker.webp"
import previewInspectorWebp from "url:@assets/features/preview-image_inspector.webp"
import previewPdfStudioWebp from "url:@assets/features/preview-pdf_studio.webp"
import previewRemover1Webp from "url:@assets/features/preview-background_remover-1.webp"
import previewRemover2Webp from "url:@assets/features/preview-background_remover-2.webp"
import qrGeneratorIllustrationSvg from "url:@assets/images/illustrations/qr-generator.svg"
import qrReaderIllustrationSvg from "url:@assets/images/illustrations/qr-reader.svg"
import seoAuditIllustrationSvg from "url:@assets/images/illustrations/seo-audit.svg"
import j2teamLogoIco from "url:@assets/images/j2tl-logo.ico"
import latestSummaryMd from "url:@assets/changelogs/latest-summary.md"
import v2_3Md from "url:@assets/changelogs/v2-3.md"
import v2_2Md from "url:@assets/changelogs/v2-2.md"
import v2_1Md from "url:@assets/changelogs/v2-1.md"
import v1_5Md from "url:@assets/changelogs/v1-5.md"
import v1_0Md from "url:@assets/changelogs/v1-0.md"
import onnxWasm from "url:@assets/onnx-engines/ort-wasm-simd-threaded.wasm"
import onnxMjs from "url:@assets/onnx-engines/ort-wasm-simd-threaded.mjs"
import onnxWasmAsyncify from "url:@assets/onnx-engines/ort-wasm-simd-threaded.asyncify.wasm"
import onnxMjsAsyncify from "url:@assets/onnx-engines/ort-wasm-simd-threaded.asyncify.mjs"

let adaptersBootstrapped = false
const extensionMediaAssetMap: Record<string, string> = {
  [FEATURE_MEDIA_ASSET_PATHS.brand.imifyLogoPng]: iconPng,
  [FEATURE_MEDIA_ASSET_PATHS.brand.githubLogoSvg]: githubLogoSvg,
  [FEATURE_MEDIA_ASSET_PATHS.brand.buyMeCoffeeLogoSvg]: bmcLogoSvg,
  [FEATURE_MEDIA_ASSET_PATHS.brand.paypalIconSvg]: paypalIconSvg,
  [FEATURE_MEDIA_ASSET_PATHS.devMode.exportStep1Webp]: devExportStep1Webp,
  [FEATURE_MEDIA_ASSET_PATHS.devMode.exportStep2Webp]: devExportStep2Webp,
  [FEATURE_MEDIA_ASSET_PATHS.devMode.enableVideoWebm]: devModeEnableVideoWebm,
  [FEATURE_MEDIA_ASSET_PATHS.illustrations.qrGeneratorSvg]: qrGeneratorIllustrationSvg,
  [FEATURE_MEDIA_ASSET_PATHS.illustrations.qrReaderSvg]: qrReaderIllustrationSvg,
  [FEATURE_MEDIA_ASSET_PATHS.illustrations.seoAuditSvg]: seoAuditIllustrationSvg,
  [FEATURE_MEDIA_ASSET_PATHS.processor.previewSingleWebp]: previewSingleProcessorWebp,
  [FEATURE_MEDIA_ASSET_PATHS.processor.previewBatchWebp]: previewBatchProcessorWebp,
  [FEATURE_MEDIA_ASSET_PATHS.upscaler.previewWebp]: previewUpscalerWebp,
  [FEATURE_MEDIA_ASSET_PATHS.splitter.preview1Webp]: previewSplitter1Webp,
  [FEATURE_MEDIA_ASSET_PATHS.splitter.preview2Webp]: previewSplitter2Webp,
  [FEATURE_MEDIA_ASSET_PATHS.splitter.guideVisualControlWebm]: splitterGuideVisualControlWebm,
  [FEATURE_MEDIA_ASSET_PATHS.splicing.previewWebp]: previewImageSplicingWebp,
  [FEATURE_MEDIA_ASSET_PATHS.pattern.previewWebp]: previewPatternGeneratorWebp,
  [FEATURE_MEDIA_ASSET_PATHS.collageMaker.previewWebp]: previewCollageWebp,
  [FEATURE_MEDIA_ASSET_PATHS.contextMenu.previewWebp]: previewContextMenuWebp,
  [FEATURE_MEDIA_ASSET_PATHS.filling.previewImageWebp]: previewImageFillingWebp,
  [FEATURE_MEDIA_ASSET_PATHS.filling.symmetricVisualEditorWebm]: symmetricVisualEditorWebm,
  [FEATURE_MEDIA_ASSET_PATHS.filling.manualMultiSelectWebm]: manualMultiSelectWebm,
  [FEATURE_MEDIA_ASSET_PATHS.downloadHints.chromeWebp]: downloadHintChromeWebp,
  [FEATURE_MEDIA_ASSET_PATHS.downloadHints.edgeWebp]: downloadHintEdgeWebp,
  [FEATURE_MEDIA_ASSET_PATHS.downloadHints.firefoxWebp]: downloadHintFirefoxWebp,
  [FEATURE_MEDIA_ASSET_PATHS.diffchecker.previewWebp]: previewDiffCheckerWebp,
  [FEATURE_MEDIA_ASSET_PATHS.inspector.previewWebp]: previewInspectorWebp,
  [FEATURE_MEDIA_ASSET_PATHS.pdfStudio.previewWebp]: previewPdfStudioWebp,
  [FEATURE_MEDIA_ASSET_PATHS.remover.preview1Webp]: previewRemover1Webp,
  [FEATURE_MEDIA_ASSET_PATHS.remover.preview2Webp]: previewRemover2Webp,
  [FEATURE_MEDIA_ASSET_PATHS.brand.j2teamLogoIco]: j2teamLogoIco,
  [FEATURE_MEDIA_ASSET_PATHS.common.latestSummaryMd]: latestSummaryMd,
  [FEATURE_MEDIA_ASSET_PATHS.common.v2_3]: v2_3Md,
  [FEATURE_MEDIA_ASSET_PATHS.common.v2_2]: v2_2Md,
  [FEATURE_MEDIA_ASSET_PATHS.common.v2_1]: v2_1Md,
  [FEATURE_MEDIA_ASSET_PATHS.common.v1_5]: v1_5Md,
  [FEATURE_MEDIA_ASSET_PATHS.common.v1_0]: v1_0Md,
  [FEATURE_MEDIA_ASSET_PATHS.ai.onnxWasm]: onnxWasm,
  [FEATURE_MEDIA_ASSET_PATHS.ai.onnxMjs]: onnxMjs,
  [FEATURE_MEDIA_ASSET_PATHS.ai.onnxWasmAsyncify]: onnxWasmAsyncify,
  [FEATURE_MEDIA_ASSET_PATHS.ai.onnxMjsAsyncify]: onnxMjsAsyncify
}

const extensionWasmFactoryMap: Record<string, unknown> = {
  "avif_enc.js": avifFactoryModule,
  "jxl_enc.js": jxlFactoryModule,
  "mozjpeg_enc.js": mozjpegFactoryModule,
  "webp_enc.js": webpFactoryModule,
  "webp_enc_simd.js": webpSimdFactoryModule
}

const extensionWasmModuleMap: Record<string, unknown> = {
  "oxipng.js": oxipngModule,
  "squoosh_resize.js": resizeModule,
  "squooshhqx.js": hqxModule,
  "jsquash_magic_kernel.js": magicKernelModule
}

export function bootstrapExtensionAdapters(): void {
  if (adaptersBootstrapped) {
    return
  }

  registerStorageAdapter(plasmoStorageAdapter)
  registerFeatureMediaRuntimeAdapter({
    resolveAssetUrl: (url) => {
      if (!url.startsWith("/")) {
        return url
      }

      const mappedAssetUrl = extensionMediaAssetMap[url]
      if (mappedAssetUrl) {
        return mappedAssetUrl
      }

      return chrome.runtime.getURL(url.replace(/^\//, ""))
    }
  })
  registerCustomFormatStorageAccess({ patchStorageState })
  registerEngineRuntimeAdapter({
    resolveWasmUrl: (fileName) => chrome.runtime.getURL(`assets/wasm/${fileName}`),
    getWasmFactoryModule: (fileName) => extensionWasmFactoryMap[fileName] ?? null,
    getWasmNamedModule: (fileName) => extensionWasmModuleMap[fileName] ?? null,
    useWasmWorkers: false,
    createWasmWorker: () =>
      new Worker(new URL("@imify/engine/converter/wasm-encode.worker", import.meta.url), {
        type: "module"
      }),
    createConversionWorker: () =>
      new Worker(new URL("@imify/engine/converter/conversion.worker", import.meta.url), {
        type: "module"
      })
  })
  setPreviewWorkerFactory(
    () =>
      new Worker(new URL("@imify/engine/converter/preview.worker", import.meta.url), {
        type: "module"
      })
  )

  adaptersBootstrapped = true
}
