# Complex Feature Architecture Diagrams

> Last modified: 2026-12-18

Architecture and data-flow diagrams for Imify's complex processing pipelines across `packages/engine`, `packages/features`, `packages/stores`, and `native/`.

---

## 1. Adaptive Raster Engine & Single/Batch Pipeline

`Single Processor` and `Batch Processor` share the raster processing pipeline (`@imify/engine/converter`), optional non-destructive `Quick Edit Studio` (Crop, Paint, Blur, Quick Resize), and `decideRasterBackend` (`@imify/engine/adaptive-router`) to route heavy encodes to native Rust threads on Desktop or WASM SIMD workers in the browser.

```mermaid
flowchart TD
  INPUT["Input Files (Drop / Paste / OS File Drop / Quick Drop Handoff)"] --> DECODE["Decode + Quick Edit Studio (Crop / Paint / Blur / Resize)"]
  DECODE --> ROUTER["decideRasterBackend (preference + NativeEngineCapabilities)"]

  ROUTER -->|"Desktop Native (heavy >= 4 MP / effort > 5)"| NATIVE_BRIDGE["Desktop NativeEngineBridge (HTTP Loopback + Token)"]
  NATIVE_BRIDGE --> PUREGO["Go purego -> native/imify-codec-native (Rust cdylib)"]

  ROUTER -->|"Web / Extension / Interactive Preview"| WASM_POOL["WASM Codec Workers (MozJPEG, WebP SIMD, AVIF MT, JXL, OxiPNG)"]

  PUREGO --> EXIF["applyExifPolicy + Output Packaging"]
  WASM_POOL --> EXIF
  EXIF --> SAVE["Single Save / Streaming ZIP / Desktop BridgeService.SaveFileBase64"]
```

---

## 2. Image Inspector, ICC Profile & Lightbox Eyedropper

`Image Inspector` (`packages/features/src/inspector/`) extracts container-level color profiles (`@imify/engine/color-profile`), parses EXIF/IPTC/XMP tags, computes WCAG contrast pairs, and opens a full-resolution portal Lightbox Eyedropper (`VisualAnalysisDialog`).

```mermaid
flowchart LR
  FILE["Sanitized Image File"] --> BUF["ArrayBuffer"]
  FILE --> BMP["ImageBitmap"]

  BUF --> EXIF_PARSE["exif-parser (EXIF / GPS / XMP)"]
  BUF --> ICC_EXTRACT["extractColorProfile (APP2 / iCCP zlib / cICP / ICCP / colr / TIFF)"]
  ICC_EXTRACT --> ICC_HDR["parseIccHeader (v2 desc / v4 mluc / gamut / rawBytes)"]
  BMP --> PALETTE["Color Quantizer + Suggested Gradient + WCAG Pair"]

  EXIF_PARSE & ICC_HDR & PALETTE --> REPORT["Inspector Cards + .icc Export + Optimize Handoff"]
  BMP --> LIGHTBOX["VisualAnalysisDialog (Portal Dark Backdrop + Cached RGBA Buffer)"]
  LIGHTBOX --> NAV["Cursor Zoom + Pan + 4-Arrow 1px/10px Stepping + Loupe"]
```

---

## 3. Local AI Inference Pipeline (Background Remover & Upscaler)

AI features run 100% client-side using `@huggingface/transformers` and ONNX Runtime (`WASM` / `WebGPU` depending on device capability), storing downloaded neural model weights in browser IndexedDB (or Desktop portable `data/` storage).

```mermaid
flowchart TD
  SRC["Source Image"] --> CAP["Runtime Capability Check (WebGPU / WASM SIMD)"]
  CAP --> CACHE{"Model Cached Locally?"}
  CACHE -->|"No"| FETCH["Download ONNX Weights -> IndexedDB / Portable Data"]
  CACHE -->|"Yes"| LOAD["Load Cached Model Session"]
  FETCH --> LOAD
  LOAD --> INFER["Local Inference Worker (ORMBG / MODNet / Super-Resolution)"]
  INFER --> COMPOSE["Alpha Mask / Upscaled Canvas Output"]
```

---

## 4. Canvas Composition & Layout Workspaces

`Image Filling`, `Image Splicing`, `Image Splitter`, `Collage Maker`, and `Pattern Generator` use `WorkspaceCanvasLayout` (`@imify/features/workspace-shell`) + `useElementSize` (`ResizeObserver`) to flex-fill the center panel without fixed pixel heights.

```mermaid
flowchart TD
  STORE["Zustand Config & Preset Stores (Splitter / Splicing / Pattern / Collage / Filling)"] --> LAYOUT["WorkspaceCanvasLayout (header + flex-1 stage + footer)"]
  LAYOUT --> OBS["useElementSize (ResizeObserver)"]
  OBS --> STAGE["Konva Stage / HTML Canvas Renderer"]
  STAGE --> EXPORT["Image Export / Multi-Tile ZIP / PSD Layer Export (ag-psd)"]
```

---

## 5. PDF Studio Two-Way Pipeline

`PDF Studio` supports bidirectional local conversion between image sets and multi-page PDF documents without server uploads.

```mermaid
flowchart LR
  subgraph IMG_TO_PDF["Images -> PDF"]
    I1["Sortable Image Queue"] --> I2["Page Size / Margins / Orientation / DPI"]
    I2 --> I3["streaming-pdf Generator -> Multi-Page .pdf"]
  end

  subgraph PDF_TO_IMG["PDF -> Images"]
    P1["Input PDF + Page Range"] --> P2["Render Pages at Target DPI"]
    P2 --> P3["Individual Images / ZIP Archive"]
  end
```
