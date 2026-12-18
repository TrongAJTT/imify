# Repository Architecture (Desktop · Web · Extension)

> Last modified: 2026-12-18

This document gives a high-level architecture view of the repository, with three main application branches:

- `apps/desktop` (Wails v3 native desktop app for Linux & Windows + Rust `cdylib` native codec bridge)
- `apps/web` (Next.js App Router PWA static export)
- `apps/extension` (Plasmo MV3 browser extension)

and the shared workspace packages all three platforms consume.

---

## Monorepo Topology

```mermaid
flowchart TD
  ROOT[Repository Root]

  ROOT --> APPS[apps]
  ROOT --> PACKAGES[packages]
  ROOT --> NATIVE[native]
  ROOT --> ASSETS[assets]
  ROOT --> SCRIPTS[scripts]

  APPS --> DESKTOP[apps desktop - Wails v3]
  APPS --> WEB[apps web]
  APPS --> EXT[apps extension]

  PACKAGES --> CORE[packages core]
  PACKAGES --> FEATURES[packages features]
  PACKAGES --> STORES[packages stores]
  PACKAGES --> ENGINE[packages engine]
  PACKAGES --> UI[packages ui]
  PACKAGES --> I18N[packages i18n]
  PACKAGES --> CONFIG[packages config]

  NATIVE --> RUST_CODEC[native imify-codec-native]

  DESKTOP --> CORE & FEATURES & STORES & ENGINE & UI & I18N & RUST_CODEC
  WEB --> CORE & FEATURES & STORES & ENGINE & UI & I18N
  EXT --> CORE & FEATURES & STORES & ENGINE & UI & I18N

  ASSETS --> DESKTOP & WEB & EXT
  SCRIPTS --> WEB
  SCRIPTS --> EXT
```

---

## Shared-First Design

The architecture is intentionally "shared-first":

- Product logic and reusable UI live in `packages/*`.
- Platform apps (`web`, `extension`) compose shared modules and add platform-specific runtime wiring.

This gives:

- consistent behavior across Web and Extension
- less duplicated implementation
- safer fixes (one shared fix reaches both platforms)

---

## Main Branches

### 1) Web Branch (`apps/web`)

- Framework: Next.js App Router (Pure Static Export).
- Responsibility:
  - website routes and workspace pages
  - web shell (header/footer/layout)
  - client-side routing for workspace tool pages (via QueryIdPageGuard)
  - Progressive Web App (PWA) runtime and full offline support (Service Workers + Workbox)
- Consumes shared modules for:
  - tool workflows
  - state stores
  - conversion logic
  - UI primitives

### 2) Extension Branch (`apps/extension`)

- Framework: Plasmo + React.
- Responsibility:
  - extension options app (main workspace)
  - sidepanel experiences (lite inspector + audit snapshot)
  - background/content script integrations
  - browser-specific permissions and manifest adaptations (e.g., Firefox-specific click behaviors)
- Consumes the same shared modules for:
  - tool workflows
  - stores
  - engine
  - UI components

---

### 3) Desktop Branch (`apps/desktop`)

- Framework: **Wails v3** (Go shell + React/Vite frontend) + optional `native/imify-codec-native` (Rust `cdylib` loaded via Go `purego`).
- Responsibility:
  - Portable-first desktop shell (Linux AppImage / Windows Portable WebView2)
  - Native file save/read dialogs, OS file-drop routing, and authenticated local loopback native codec server
  - Adaptive engine adapter (`auto` / `native` / `wasm`) wired to `@imify/engine/adaptive-router`
- Consumes the same shared modules (`StudioHomeDashboard`, tool workspaces, stores, UI primitives, i18n).

---

## Shared Package Roles

### `packages/core`

- Cross-cutting domain/constants/helpers.
- Metadata, links, attribution data, shared type contracts, and utilities.

### `packages/features`

- Feature-level UI and business logic shared by Web + Extension.
- Examples:
  - processor/splitter/splicing/pattern/filling flows
  - workspace chrome dialogs (about, settings, attribution, etc.)

### `packages/stores`

- Shared Zustand stores and state contracts.
- Keeps workflow state semantics aligned between platforms.

### `packages/engine`

- Core conversion and processing engine.
- Shared pipeline and worker-compatible processing logic.

### `packages/ui`

- Design-system components and primitives.
- Shared typography, dialogs, inputs, cards, controls.

### `packages/config`

- Shared configuration helpers and presets used across workspace modules.

---

## How Web and Extension Reuse Shared Parts

```mermaid
flowchart LR
  WEB[apps web] --> FEATURES[packages features]
  WEB --> STORES[packages stores]
  WEB --> ENGINE[packages engine]
  WEB --> UI[packages ui]
  WEB --> CORE[packages core]

  EXT[apps extension] --> FEATURES
  EXT --> STORES
  EXT --> ENGINE
  EXT --> UI
  EXT --> CORE
```

Practical effect:

- Shared feature modules define the bulk of workflow behavior.
- Web, Desktop, and Extension differ mostly in shell, runtime, and platform adapters.

---

## Runtime & IPC Data Flow

```mermaid
flowchart LR
  subgraph WEB_RT["Web / PWA (apps/web)"]
    W_UI["Next.js Studio Shell"] <--> W_WK["Web Workers (WASM SIMD / ONNX)"]
    W_UI <--> W_SW["Service Worker + IndexedDB"]
  end

  subgraph EXT_RT["Extension MV3 (apps/extension)"]
    E_UI["Options / Popup / Sidepanel"] <--> E_BG["Background Service Worker"]
    E_CS["Content Scripts (SEO Audit)"] <--> E_BG
    E_BG <--> E_OFF["Offscreen Document (Canvas / WASM)"]
  end

  subgraph DESK_RT["Desktop Wails v3 (apps/desktop)"]
    D_UI["Vite React Studio Shell"] <-->|"Bindings & Events"| D_GO["Go Shell (BridgeService + native_server)"]
    D_UI <-->|"Zero-IPC Previews"| D_WK["WebView WASM Workers"]
    D_GO <-->|"purego FFI"| D_RS["Rust cdylib (imify-codec-native)"]
  end
```

---

## Assets and Build Orchestration

Shared static assets originate in root `assets/` and are synchronized to both branches by specialized scripts:

- `scripts/sync-wasm.mjs`: Syncs specialized image processing WASM binaries.
- `scripts/sync-onnx-engine.mjs`: Syncs AI inference engines (ONNX) including multi-threaded and asyncify variants.
- `scripts/patch-transformers.mjs`: Patches external libraries in `node_modules` for MV3 compatibility.
- `scripts/sync-shared-assets.mjs`:
  - copies root `assets/` into `apps/web/public/assets`
  - copies root `assets/` into `apps/extension/assets`

Command and metadata orchestration scripts are also centralized in root `scripts/`.

---

## Mental Model for Contributors

- If it is platform-agnostic workflow logic -> add to `packages/features`, `packages/stores`, or `packages/engine`.
- If it is shared constants/types/metadata -> add to `packages/core`.
- If it is platform runtime wiring (Next routing, extension manifest/background/content scripts) -> add to `apps/web` or `apps/extension`.

