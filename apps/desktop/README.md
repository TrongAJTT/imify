# @imify/desktop

Native Desktop application for **Imify** built with [Wails v3](https://wails.io/).

Targets **Linux** (AppImage) and **Windows** (Portable ZIP) with a **Portable-First** philosophy.

---

## Features
- **All 14 Shared Tools**: Single & Batch Processor, Splicing, Splitter, Filling (manual editor / grid designer / symmetric / fill), Collage Maker, Pattern Generator, Difference Checker, Inspector, PDF Studio, Background Remover, Upscaler, QR Generator & Reader — the same `@imify/features` workspaces as web/extension.
- **Zero-Install Portable**: Unzip and run immediately.
- **Data Isolation**: On Windows, all user presets and WebView2 profile data are stored inside `data/` adjacent to `Imify.exe`.
- **Full Offline Engine**: 100% client-side WASM processing with direct local file access.
- **Native Navigation & Save Seam**: cross-tool jumps (e.g. Quick Collage shortcut, Inspector → Optimize) switch tabs in-app; external links open in the OS browser and file exports use native OS Save dialogs via `BridgeService`.

## Asset Pipeline

WASM codecs, ONNX engine files, media assets and locale JSONs are synced into
`public/` and `build/appicon.png` automatically via `pnpm sync:assets` (run automatically by `Taskfile.yml` before `dev`/`build`).

## Development

```bash
# Run in development mode
pnpm dev

# Build standard release
pnpm build

# Build Linux AppImage
pnpm build:appimage

# Build Windows Portable
pnpm build:portable
```

See [docs/DESKTOP_PLATFORM.md](../../docs/DESKTOP_PLATFORM.md) for full architecture details.
