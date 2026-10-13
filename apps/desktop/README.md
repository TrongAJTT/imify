# @imify/desktop

Native Desktop application for **Imify** built with [Tauri v2](https://tauri.app/).

Targets **Linux** (AppImage) and **Windows** (Portable ZIP) with a **Portable-First** philosophy.

---

## Features
- **Zero-Install Portable**: Unzip and run immediately.
- **Data Isolation**: On Windows, all user presets and WebView2 profile data are stored inside `data/` adjacent to `Imify.exe`.
- **Full Offline Engine**: 100% client-side WASM processing with direct local file access.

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
