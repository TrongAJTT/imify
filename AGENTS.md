# Project Instruction

This is **Imify**, a privacy-first, 100% client-side image processing toolkit monorepo consisting of:

- **`apps/desktop`**: Cross-platform native desktop app built with **Wails v3** (Go shell + React/Vite frontend, Portable-First).
- **`apps/extension`**: Browser extension built with **Plasmo** (Manifest V3).
- **`apps/web`**: Standalone web app and PWA built with **Next.js App Router** (Pure Static Export).
- **License**: Apache-2.0. All dependencies and contributions must be Apache-2.0 or compatible (MIT-like).

---

## 🏛️ Monorepo Architecture

```mermaid
flowchart TD
  ROOT[Repository Root]

  ROOT --> APPS[apps/]
  ROOT --> PACKAGES[packages/]
  ROOT --> ASSETS[assets/]
  ROOT --> SCRIPTS[scripts/]

  APPS --> WEB["apps/web (Next.js PWA Static Export)"]
  APPS --> EXT["apps/extension (Plasmo MV3 Extension)"]
  APPS --> DESKTOP["apps/desktop (Wails v3 Portable Desktop)"]

  PACKAGES --> CORE["packages/core (Pure math, domain types, links, helpers)"]
  PACKAGES --> ENGINE["packages/engine (WASM pipelines, worker pools, quantizers)"]
  PACKAGES --> STORES["packages/stores (Zustand state stores & contracts)"]
  PACKAGES --> FEATURES["packages/features (Tool workspaces, shared UI logic, dialogs)"]
  PACKAGES --> UI["packages/ui (Design system, typography, BaseDialog, radix, controls)"]
  PACKAGES --> I18N["packages/i18n (Localization & translations)"]
  PACKAGES --> CONFIG["packages/config (Shared build, lint, tailwind presets)"]

  WEB --> CORE & FEATURES & STORES & ENGINE & UI & I18N
  EXT --> CORE & FEATURES & STORES & ENGINE & UI & I18N
  DESKTOP --> CORE & FEATURES & STORES & ENGINE & UI & I18N
  ASSETS --> WEB & EXT & DESKTOP
  SCRIPTS --> WEB & EXT & DESKTOP
```

### Shared-First Philosophy: "Logic in Packages, Shell in Apps"

1. **Business Logic & UI Workspaces**: Live in `packages/features` and `packages/ui`.
2. **Platform Shells**: `apps/web`, `apps/extension`, and `apps/desktop` provide shell routing, navigation layout, and platform adapters.
3. **Parity Enforcement**: Always prefer porting/moving reusable logic into shared packages (`packages/*`) over duplicating logic in app directories.

---

## 🎨 Design Language & UI Rules ("Imify Studio")

All UI across `packages/ui`, `packages/features`, and `apps/*` MUST follow the **Imify Studio (Neutral Pro Inspector)** design language documented in `docs/DESIGN_SYSTEM.md` and `.agents/skills/design-system/SKILL.md`:

1. **Read the Skill First**: Always read `.agents/skills/design-system/SKILL.md` before creating or modifying any UI component, workspace sidebar, header, dialog, or styling.
2. **Neutral Chrome, Single `sky` Accent**: Use neutral `slate` for surfaces, hairlines, sidebar icons, and topbar buttons; reserve `sky` as the **only** accent color for active states and primary CTAs.
3. **Semantic-Only Status Colors**: `rose`/`red` (error), `amber` (warning), `emerald` (success) are strictly for real status feedback—**never** for decorative borders, cards, or tool icons.
4. **Flat Inspector Panel**: Use `AccordionCard` (default `variant="flat"`) and `SidebarCard` compact rows inside inspector sidebars; split into `SegmentedControl` sub-tabs when a tool exceeds 5–6 sections.
5. **Shared Base Styles**: Put global tokens, scrollbars, and input resets in `packages/ui/src/styles/base.css`, never duplicated per app.

---

## ⚙️ Development Workflow

### Before Modifying Existing Code:

- **Tiered Context Exploration**:
  1. **Structural Map (`CodeGraph MCP`)**: Run `codegraph_explore` first to map callers, callees, entry points, and cross-package blast radius (`packages/*` → `apps/*`).
  2. **Semantic Verification (`LSP MCP`, when configured)**: Use `gopls` / `typescript-language-server` for exact Go implicit interface implementations, cross-package TypeScript references, symbol renames, and post-edit diagnostics. Exclude `node_modules`, `dist`, `.next`, `.turbo`, `public/wasm`, and `apps/*/assets` from language-server indexing.
  3. **Lexical Search (`rg`)**: Use `rg` (ripgrep) for string literals, CSS tokens, i18n keys, env/config entries, and error messages.
  4. **Targeted Reads**: Read only the relevant line ranges with `read_file` before editing.
- **Go ↔ TypeScript Cross-Boundary Tracing (`apps/desktop`)**: Trace Wails v3 boundaries explicitly via the generated contract in `apps/desktop/src/bindings/github.com/imify/desktop/` (`BridgeService` in `apps/desktop/bridge_service.go`) and runtime events (`app.Event.Emit` in `apps/desktop/main.go` ↔ `Events.On` in `apps/desktop/src/adapters/`).
- **Inspect Related Implementations**: Search existing tools and packages to avoid reinventing patterns.
- **Check Execution Context**: Distinguish between Next.js (Server vs. Client Component) and Extension (Background Service Worker, Options, Sidepanel, Content Script).
- **Memory & Resource Safety**: Always handle `OffscreenCanvas`, `ImageBitmap` lifecycle explicitly (`bitmap.close()`, variable cleanup) to prevent tab OOM crashes.

### After Modifying Existing Code:

- Run `pnpm sync:assets` if shared assets, illustrations, or WASM files change.
- Run `pnpm sync:locales` if translation keys change in `packages/i18n`.
- Run `pnpm sync:credit` if libraries, licenses, or attributions change.
- Run `pnpm sync:package` if `package.json` versions or FAQs change (auto-generates `FAQs.md`).

### Testing & Verification:

- For any code changes: Run `pnpm typecheck` to verify TypeScript across all 9 packages (or target any package for smaller scope) and `pnpm lint` to check code quality.
- For major web refactors: Run `pnpm build:web` to verify Next.js static production export.
- For extension changes: Run `pnpm build:chrome` or `pnpm build:firefox` to verify extension builds and manifest sanitation.
- For desktop changes: Run `pnpm test:desktop` (Go unit tests + Playwright E2E) and `pnpm build:desktop`.
- Giving commit message if it is required in the prompt.
