# Feature Platform Matrix (Web · Extension · Desktop)

> Last modified: 2026-12-18

This document lists major product features and where they are available:

- Web app (`apps/web`)
- Browser Extension (`apps/extension`)
- Native Desktop app (`apps/desktop` - Wails v3)

Source references:

- `packages/features/src/workspace-shell/workspace-tools.tsx`
- `apps/desktop/README.md`
- `apps/web/README.md`
- `apps/extension/README.md`

---

## Platform Coverage Diagram

```mermaid
flowchart LR
  D[Desktop]
  W[Web]
  E[Extension]

  SHARED[Shared workspace tools]
  DESKTOP_ONLY[Desktop native I/O & portable data]
  W_ONLY[Web-only PWA & pages]
  E_ONLY[Extension-only context menu & SEO audit]

  D --> SHARED
  W --> SHARED
  E --> SHARED
  D --> DESKTOP_ONLY
  W --> W_ONLY
  E --> E_ONLY
```

---

## Shared Workspace Tools (Web + Extension + Desktop)

These tools appear on all three platforms:

- Single Processor
- Batch Processor
- Image Splitter
- Image Splicing
- Image Filling
- Pattern Generator
- Difference Checker
- Image Inspector
- Background Remover
- Upscaler
- QR Generator
- QR Reader

Web additionally ships **Collage Maker**, **PDF Studio**, **QR Generator/Reader**,
**Background Remover** and **Upscaler** as first-class routes; the **desktop app**
ships all of the above as tabs (`showOnDesktopSidebar` in `workspace-tools.tsx`).
The extension options shell currently wires the shared set above (context-menu
settings tab is extension-specific).

```mermaid
flowchart TD
  A[Shared tools] --> T1[Single Processor]
  A --> T2[Batch Processor]
  A --> T3[Image Splitter]
  A --> T4[Image Splicing]
  A --> T5[Image Filling]
  A --> T6[Pattern Generator]
  A --> T7[Difference Checker]
  A --> T8[Image Inspector]
  A --> T9[Context Menu]
```

---

## Extension-Only Feature Branch

Core features only available in extension runtime:

- Context menu conversion actions on webpages
- Background service worker orchestration
- Offscreen processing bridge (`chrome.offscreen`)
- SEO audit listener via content scripts
- Popup command center
- Sidepanel experiences (lite inspector + audit snapshot)
- In-page progress toasts for context-menu conversions

```mermaid
flowchart TD
  E[Extension] --> B1[Background Service Worker]
  E --> B2[Content Scripts]
  E --> B3[Popup]
  E --> B4[Sidepanel]
  E --> B5[Context Menu Integration]
  B1 --> B6[Offscreen Processing]
  B2 --> B7[SEO Audit Listener]
  B2 --> B8[Progress Toast Injection]
```

---

## Web-Only Feature Branch

Core features only available in web app runtime:

- Extension gateway page (`/extension`)
- Next.js route metadata / sitemap / robots integration
- Web-first route flows and page SEO behavior
- Progressive Web App (PWA) with full offline support (`/` opens directly into `StudioHomeDashboard`)

```mermaid
flowchart TD
  W[Web] --> W1[Studio Home PWA Entry]
  W --> W2[Extension Gateway Page]
  W --> W3[SEO Metadata Routing]
  W --> W4[Sitemap and Robots]
  W --> W5[PWA / Offline Mode]
```

---

## Feature Table

| Feature                   | Web | Extension         | Desktop | Notes                                                                  |
| ------------------------- | --- | ----------------- | ------- | ---------------------------------------------------------------------- |
| Studio Home Dashboard     | Yes | No                | Yes     | Shared `StudioHomeDashboard` (Quick Drop, Recent Tools/Presets, Spotlight) |
| Single Processor          | Yes | Yes               | Yes     | Shared workflow + Quick Edit Studio (Quick Resize, Crop, Paint, Blur)  |
| Batch Processor           | Yes | Yes               | Yes     | Shared workflow                                                        |
| Image Splitter            | Yes | Yes               | Yes     | Shared workflow                                                        |
| Image Splicing            | Yes | Yes               | Yes     | Shared workflow                                                        |
| Image Filling             | Yes | Yes               | Yes     | Extension/desktop use the shared tab-based `FillingTab`                |
| Collage Maker             | Yes | No                | Yes     | Shared `CollageMakerWorkspace`                                         |
| Pattern Generator         | Yes | Yes               | Yes     | Shared workflow                                                        |
| Difference Checker        | Yes | Yes               | Yes     | Shared workflow                                                        |
| Image Inspector           | Yes | Yes               | Yes     | EXIF, ICC v2/v4 Profile extraction/export, Lightbox 1px Eyedropper     |
| PDF Studio                | Yes | No                | Yes     | Shared `SharedPdfStudioPage`                                           |
| Background Remover        | Yes | Yes               | Yes     | AI models via transformers.js                                          |
| Upscaler                  | Yes | No                | Yes     | AI models via transformers.js                                          |
| QR Generator / Reader     | Yes | Yes               | Yes     | Shared workflow                                                        |
| Context Menu settings     | Yes | Yes               | No      | Extension runs runtime actions; web surfaces the extension info route  |
| SEO Audit runtime scanner | No  | Yes (Chrome/Edge) | No      | Needs browser page/content-script context                              |
| Popup app                 | No  | Yes (Chrome/Edge) | No      | Extension runtime only                                                 |
| Sidepanel app             | No  | Yes (Chrome/Edge) | No      | Chrome/Edge (MV3). Firefox uses main workspace entry.                  |
| Adaptive Native Engine    | No  | No                | Yes     | Rust `cdylib` + Go `purego` hybrid codec routing (`auto`/`native`/`wasm`) |
| PWA / Offline Support     | Yes | Yes               | N/A     | Web uses Service Workers; Extension is naturally offline; Desktop is a native bundle. |

## How to Maintain This Matrix

When adding/removing a feature:

1. Update `WORKSPACE_TOOLS` in `packages/features/src/workspace-shell/workspace-tools.tsx`
   (flags: `showOnWebToolsMenu`, `showOnExtSidebar`, `showOnDesktopSidebar`).
2. Re-check whether the feature requires browser-extension-only APIs.
3. Update this file’s:
   - shared list
   - extension-only list
   - web-only list
   - feature table
