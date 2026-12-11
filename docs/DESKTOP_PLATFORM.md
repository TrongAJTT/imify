# Desktop Platform Guide (`apps/desktop`)

> Native Desktop implementation of Imify built with **Wails v3**, targeting **Linux** and **Windows** with a **Portable-First** philosophy.

---

## 🏛️ Architecture Overview

The desktop app wraps the shared `@imify/features` workspace shell inside a lightweight Go + native WebView shell:
- **Linux**: GTK4 + WebKitGTK 6.0 wrapper packaged as a standalone binary or **AppImage**.
- **Windows**: Microsoft Edge WebView2 wrapper compiled with `CGO_ENABLED=0` as a **True Portable Executable / ZIP**.

```mermaid
flowchart TD
  APP["apps/desktop"] --> GO["Go Shell (main.go + bridge_service.go)"]
  APP --> VITE["src/ (React Frontend Shell)"]

  GO --> DIALOG["BridgeService.SaveFileBase64 (Native Save Dialog + Direct File Write)"]
  GO --> OPENER["BridgeService.OpenExternalURL (System Default Browser)"]

  VITE --> SHARED_FEATURES["@imify/features (All Tool Workspaces)"]
  VITE --> SHARED_ENGINE["@imify/engine (WASM Codec Pipelines)"]
  VITE --> SHARED_STORES["@imify/stores (Zustand State)"]
  VITE --> SHARED_UI["@imify/ui (Design System)"]
```

---

## 💾 Portable Data Strategy

### 🪟 Windows True Portable
On Windows, WebView2 by default writes user profile data to `%LOCALAPPDATA%`.  
Imify Desktop overrides this in `apps/desktop/main.go` via `application.WindowsOptions`:
```go
webviewDir := filepath.Join(filepath.Dir(exePath), "data", "webview")
Windows: application.WindowsOptions{
    WebviewUserDataPath: resolvePortableWindowsWebviewPath(),
}
```
- **100% Isolated**: All presets, localStorage, indexedDB, and cache are contained inside the `data/` folder next to `Imify.exe`.
- **Zero Host Leftovers**: Running from a USB drive leaves no cache files or registry traces on the host machine.

### 🐧 Linux AppImage / Binary
Packaged as a single executable file:
```bash
chmod +x Imify.AppImage
./Imify.AppImage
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
- [Go](https://go.dev/dl/) (>= 1.26) & [Wails v3 CLI](https://v3.wails.io/) (`wails3`)
- Linux build dependencies (GTK4 + WebKitGTK 6.0):
  ```bash
  # Fedora:
  sudo dnf install gcc-c++ pkgconf-pkg-config gtk4-devel webkitgtk6.0-devel
  # Debian / Ubuntu:
  sudo apt install build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev
  ```

### Commands

```bash
# Start desktop development with hot reload:
pnpm dev:desktop

# Build native desktop binary for current OS:
pnpm build:desktop

# Build Linux AppImage:
pnpm build:desktop:appimage

# Build Windows Portable executable (Imify.exe):
pnpm build:desktop:portable
```
