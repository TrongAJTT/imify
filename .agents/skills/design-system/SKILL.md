---
name: design-system
description: >-
  Enforces the "Imify Studio" (Neutral Pro Inspector) design language across packages/ui,
  packages/features, and all app shells (Desktop, Web, Extension). Activate whenever creating
  or modifying UI components, sidebars, headers, dialogs, or Tailwind styling.
---

# Imify Studio Design System Rules

Before writing or editing any UI code in `packages/ui`, `packages/features`, `apps/desktop`, `apps/web`, or `apps/extension`, follow these mandatory rules and consult `docs/DESIGN_SYSTEM.md`.

## Hard Rules (DO / DON'T)

### 1. Colors: Neutral Chrome + Single `sky` Accent
- **DO** use neutral `slate` (`slate-50`..`slate-950`) for all backgrounds, borders, dividers, sidebar icons, and topbar utility buttons.
- **DO** use `sky` (`sky-500` / `sky-600` light, `sky-400` / `sky-500/15` dark) as the **only** accent color for active states, primary CTAs, focus rings, and selected controls.
- **DO** restrict `rose`/`red`, `amber`, and `emerald` strictly to **real semantic status** (errors/destructive actions, warnings/OOM alerts, success/completion).
- **DON'T** use `purple`, `violet`, `pink`, `orange`, `indigo`, `teal`, `fuchsia`, or decorative `amber` for borders, cards, accordions, hover states, or tool icons.
- **DON'T** pass `colorTheme="purple" | "amber" | "orange" | "pink" | "blue"` in new code. Omit `colorTheme` (defaults to `"sky"`).

### 2. Flat Inspector Panel (No Boxed Rainbow Cards)
- **DO** use `AccordionCard` with its default `variant="flat"` inside sidebars (`WorkspaceConfigSidebarPanel`).
- **DO** provide a concise `sublabel` on collapsed `AccordionCard`s (`defaultOpen={false}`) so users can scan current settings without expanding.
- **DO** split inspector sidebars into 2–3 sticky `SegmentedControl` sub-tabs whenever a tool has more than **5–6 sections** (reference: `packages/features/src/qr-generator/sidebar.tsx`).
- **DON'T** nest bordered colored cards inside accordions. Use `SidebarCard` compact action rows for sub-dialog triggers.

### 3. Shared Primitives & Tokens First
- **DO** import primitives from `@imify/ui` (`Button`, `Select`, `SelectInput`, `AccordionCard`, `SidebarCard`, `SegmentedControl`, `SelectChip`, `RadioCard`, `CheckboxCard`, `BaseDialog`, `EmptyStateCard`, `EmptyDropCard`).
- **DO** use `Select` (for inline/toolbar/overlay dropdowns) or `SelectInput` (with field label/tooltip) instead of writing raw HTML `<select>` elements.
- **DO** use `EmptyStateCard` for non-interactive empty states (empty filter/recent lists) and `EmptyDropCard` for interactive image dropzones.
- **DO** follow the radius scale: `rounded-none` (all modal shells/`BaseDialog`), `rounded-md` (inputs/buttons/rows/nav), `rounded-lg` (popovers/segmented groups/cards), `rounded-xl` (dropzone).
- **DO** ensure both **Light Mode** and **Dark Mode** (`dark:` classes) have clean contrast.
- **DON'T** add per-app CSS resets or scrollbar rules in `apps/*`; shared base tokens and scrollbars live in `packages/ui/src/styles/base.css`.

### 4. Navigation & Header Chrome
- **DO** use `StudioWorkspaceShell` and `StudioNavigationSidebar` from `@imify/features/workspace-shell` for tool workspace shells instead of duplicating `<nav>`/`<main>`/`<aside>` layouts inside `apps/*`.
- **DO** call `renderWorkspaceToolIcon(toolId, size)` without `{ colored: true }` in navigation sidebars and headers so icons stay monochrome `slate` and turn `sky` only when active.
- **DO** keep topbar utility buttons (`TitleBarButton`) uniform `h-8 w-8 rounded-md` in neutral `slate`.
- **DO** use `WorkspaceCanvasLayout` + `CanvasViewportShell` / `ViewerShell` + `useElementSize` (`ResizeObserver`) for all canvas workspaces so the canvas fills remaining center-panel height (`flex-1 min-h-[320px]`).
- **DON'T** hardcode `h-[480px]` / `h-[80vh]` or add `ns-resize` height handles on canvas viewports.
- **DON'T** wrap Web tool workspaces in floating `rounded-xl` cards with outer `gap-4`; keep tool routes (including `/` Studio Home) edge-to-edge Studio Shell while preserving floating header + full footer on monolithic Web pages (`/extension`, `/recovery`, `/update`).

## Pre-Finish UI Audit Checklist

After modifying UI code:
1. Run `pnpm typecheck` and `pnpm lint`.
2. Verify no decorative rainbow classes slipped into your diff (only semantic status should use `rose`/`amber`/`emerald`):
   - Check for `purple-`, `violet-`, `pink-`, `fuchsia-`, `orange-`, `indigo-`, `teal-`.
3. Verify Light Mode and Dark Mode appearance (and Desktop/Web/Extension parity if touching shared packages).
