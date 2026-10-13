# Desktop Platform Guide (`apps/desktop`)

> Native Desktop implementation of Imify built with **Tauri v2**, targeting **Linux** and **Windows** with a **Portable-First** philosophy.

---

## 🏛️ Architecture Overview

The desktop app wraps the shared `@imify/features` workspace shell inside a lightweight native web runtime:
- **Linux**: WebKitGTK wrapper packaged as a standalone **AppImage**.
- **Windows**: Microsoft Edge WebView2 wrapper packaged as a **True Portable ZIP**.

```mermaid
flowchart TD
  APP["apps/desktop"] --> RUST["src-tauri (Rust Native Core)"]
  APP --> VITE["src/ (React Frontend Shell)"]

  RUST --> PLUG_DIALOG["@tauri-apps/plugin-dialog (Native Save/Open Dialog)"]
  RUST --> PLUG_FS["@tauri-apps/plugin-fs (Direct File I/O)"]
  RUST --> PLUG_OPENER["@tauri-apps/plugin-opener (System Default Browser)"]

  VITE --> SHARED_FEATURES["@imify/features (All Tool Workspaces)"]
  VITE --> SHARED_ENGINE["@imify/engine (WASM Codec Pipelines)"]
  VITE --> SHARED_STORES["@imify/stores (Zustand State)"]
  VITE --> SHARED_UI["@imify/ui (Design System)"]
```

---

## 💾 Portable Data Strategy

### 🪟 Windows True Portable
On Windows, WebView2 by default writes user profile data to `%LOCALAPPDATA%`.  
Imify Desktop overrides this in `src-tauri/src/main.rs`:
```rust
let portable_data_dir = exe_dir.join("data");
let webview_dir = portable_data_dir.join("webview");
env::set_var("WEBVIEW2_USER_DATA_FOLDER", webview_dir);
```
- **100% Isolated**: All presets, localStorage, indexedDB, and cache are contained inside the `data/` folder next to `Imify.exe`.
- **Zero Host Leftovers**: Running from a USB drive leaves no cache files or registry traces on the host machine.

### 🐧 Linux AppImage
Packaged as a single executable file:
```bash
chmod +x Imify_2.3.3_amd64.AppImage
./Imify_2.3.3_amd64.AppImage
```
Configurations follow the standard XDG base directory specification (`~/.config/imify/`).

---

## 🔄 Update & Recovery Model

- **Update Notification**: 
  Unlike the PWA web app which purges browser CacheStorage, the desktop app detects newer releases and presents a clean in-app prompt leading directly to GitHub Releases. Users download the new ZIP or AppImage and overwrite the executable without losing their presets inside `data/`.
- **Recovery Mode (`/recovery`)**:
  Accessible in-app to reset corrupted presets, export/import JSON backup files, or clean up offline AI neural model caches.

---

## 🛠️ Development & Building

### Prerequisites
- Node.js >= 18 and `pnpm`
- [Rust & Cargo](https://www.rust-lang.org/tools/install)
- Linux build dependencies (for AppImage on Linux):
  ```bash
  # Debian / Ubuntu:
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

### Commands

```bash
# Start desktop development with hot reload:
pnpm dev:desktop

# Build Linux AppImage:
pnpm build:desktop:appimage

# Build Windows Portable executable:
pnpm build:desktop:portable
```
