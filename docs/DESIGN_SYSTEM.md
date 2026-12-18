# Imify Studio Design Language (`v1.0`)

> Last modified: 2026-12-18

**Imify Studio** is the unified design language across all three Imify platforms: **Desktop (`apps/desktop`)**, **Web PWA (`apps/web`)**, and **Browser Extension (`apps/extension`)**.

It follows a **Content-First, Neutral Pro Inspector** philosophy: the application chrome and control panels stay calm and neutral so the user's image canvas remains the primary visual focus.

---

## 1. Core Principles

1. **Neutral Chrome, Content First**: Sidebars, headers, and inspector panels use neutral `slate` surfaces and `1px` hairline borders. Never compete visually with the image being edited.
2. **Single Primary Accent (`sky`)**: `sky` (`sky-500` / `sky-600` in light, `sky-400` in dark) is the **only** brand accent color. It is reserved for:
   - Active navigation items
   - Primary CTAs (Export, Process, Save)
   - Active/selected controls (`SegmentedControl`, `SelectChip`, `RadioCard`, `GridIconSelector`, active slider track, toggle on)
   - Keyboard focus rings (`focus-visible:ring-sky-500/40`)
3. **Semantic Colors Only for Real Status**:
   - **Error / Destructive**: `rose` / `red`
   - **Warning / Data-loss / OOM**: `amber`
   - **Success / Completed / Saved**: `emerald`
   - **Prohibited**: Never use `purple`, `violet`, `pink`, `orange`, `indigo`, `teal`, `fuchsia`, or `amber` to color-code cards, accordion borders, navigation icons, or topbar utility buttons.
4. **Flat Inspector Panel**: Tool settings live in a unified panel separated by `1px` bottom hairlines (`border-b border-slate-200/80 dark:border-slate-800/80`) rather than stacked multi-colored boxes.

---

## 2. Color & Surface Tokens

Base CSS custom properties live in [packages/ui/src/styles/base.css](file:///mnt/Projects/Imify_ImageToolkit/packages/ui/src/styles/base.css) and Tailwind aliases in [packages/config/tailwind.base.config.js](file:///mnt/Projects/Imify_ImageToolkit/packages/config/tailwind.base.config.js).

| Role | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| **Canvas** | `bg-white` | `bg-slate-950` | Center image workspace & dropzone |
| **Chrome / Sidebars** | `bg-slate-50` | `bg-slate-900` | Left tool nav, Right inspector, Header |
| **Elevated Surface** | `bg-white` | `bg-slate-900/50` | Inputs, selects, compact rows, popovers, dialogs |
| **Hairline Divider** | `border-slate-200/80` | `border-slate-800/80` | Flat section dividers, panel edges |
| **Control Border** | `border-slate-200` (hover `300`) | `border-slate-700` (hover `600`) | Secondary buttons, inputs, compact rows |
| **Primary Text** | `text-slate-900` | `text-slate-100` | Headings, active labels |
| **Secondary Text** | `text-slate-700` | `text-slate-300` | Control labels, body text |
| **Muted Text** | `text-slate-400` / `500` | `text-slate-400` / `500` | Kicker headers, sublabels, inactive icons |
| **Accent** | `sky-500` / `sky-600` / `sky-50` | `sky-400` / `sky-500/15` | Active states & primary CTAs |

---

## 3. Shape, Typography & Density

### Border Radius Scale
- `rounded-none` (`0px`): `BaseDialog`, `ConfirmDialog`, `AlertDialog`, `DialogWrapper`, and all modal dialog shells.
- `rounded-md` (`6px`): Buttons, Inputs, Selects, Nav items (`TabButton`), Topbar icon buttons, Compact action rows (`SidebarCard`), `SelectChip`, `CheckboxCard`, `RadioCard`.
- `rounded-lg` (`8px`): `SegmentedControl` container, Popovers, Dropdowns, standalone `SurfaceCard` / `AccordionCard variant="card"`.
- `rounded-xl` (`12px`): `EmptyDropCard`.
- `rounded-full`: `ToggleSwitch`, status pills/badges.

### Typography Hierarchy
- **Kicker / Category Header**: `text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400 dark:text-slate-500`
- **Inspector Section Header**: `text-[12px] font-semibold text-slate-800 dark:text-slate-200`
- **Control Label**: `text-xs font-semibold text-slate-700 dark:text-slate-300`
- **Sublabel / Secondary Info**: `text-[11px] text-slate-400 dark:text-slate-500`
- **Numeric Values**: Use `tabular-nums` so sliders and counters do not jitter.

---

## 4. Layout & High-Density Inspector Rules

### Three-Pane Studio Shell
1. **Left Navigation (`nav`)**: Monochrome `slate` icons (`renderWorkspaceToolIcon(id, 18)` without decorative `colored` flag). Active tool highlights with `bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300`.
2. **Center Workspace (`main`)**: Full-bleed canvas (`bg-white dark:bg-slate-950`) maximizing preview space.
3. **Right Inspector (`aside`)**: Single-column Flat Inspector by default (`320px`). Only splits into 2 columns (`divide-x`) when explicitly expanded wide (`configurationSidebarLevel >= 5`).

### Scaling Beyond 6 Inspector Sections
Never stack 8–12 open accordions in one long scrolling column:
- **`<= 5` sections**: Render as Flat `AccordionCard` sections; keep 1–2 primary sections open (`defaultOpen={true}`) and secondary sections collapsed (`defaultOpen={false}`) with a concise `sublabel` showing current state.
- **`>= 6` sections**: Add a sticky `SegmentedControl` sub-tab bar at the top of the inspector (e.g., `Style | Branding | Export`, as implemented in `packages/features/src/qr-generator/sidebar.tsx`) so each tab has `2–4` sections.
- **Toggleable sub-features**: Use a switch/checkbox to reveal controls instead of wrapping every minor option in an accordion.
- **Deep sub-configs**: Use `SidebarCard` compact action rows (`Label + Value + >`) that open a `BaseDialog`.

---

## 5. Component Matrix (`@imify/ui`)

| Need | Use | Notes |
|---|---|---|
| Collapsible inspector group | `AccordionCard` | Defaults to `variant="flat"`. Use `variant="card"` only in standalone dialogs. |
| Sub-dialog trigger row | `SidebarCard` | Renders a neutral compact row with trailing chevron. |
| Mode switcher / Inspector sub-tabs | `SegmentedControl` | Neutral container with `sky` active pill. |
| Multi-option visual grid | `GridIconSelector` | Neutral cells with `sky` active border/tint. |
| Single-select option list | `RadioCard` / `SelectChip` | Neutral default, `sky` when selected. |
| Inline / form select dropdown | `Select` / `SelectInput` | Never write raw `<select>` tags. `Select` supports `size="xs" \| "sm" \| "default"` and `surface="default" \| "overlay"`; `SelectInput` adds a label + tooltip wrapper. |
| Pure empty state | `EmptyStateCard` | Compact (`sm`) or standard (`md`) neutral empty state without drag-drop/URL handlers. |
| File dropzone | `EmptyDropCard` | Dashed `rounded-xl` dropzone supporting click, drag-drop, clipboard paste, and URL import (`flex-1` compatible). |
| Modal / Confirmation | `BaseDialog` / `ConfirmDialog` | `rounded-none` elevated surface. |
| 3-column Studio shell | `StudioWorkspaceShell` | Shared edge-to-edge layout (`leftSidebar` + `<main>` + `<aside>` / mobile `BottomSheet`). |
| Left navigation sidebar | `StudioNavigationSidebar` | Collapsible (`56px` / configurable width) monochrome tool navigation. |

---

## 6. Unified Studio Shell (Web · Desktop · Extension)

All tool workspaces across **Desktop**, **Extension**, and **Web (tool routes)** share `StudioWorkspaceShell` and `StudioNavigationSidebar` from `@imify/features/workspace-shell`:

1. **Edge-to-Edge 3-Column Frame**:
   - **Left (`StudioNavigationSidebar`)**: `slate-50` / `slate-900`, `border-r` hairline, collapsible to `56px` icon rail.
   - **Center (`<main>`)**: `bg-white` / `bg-slate-950`, scrollable workspace canvas (`flex-1 min-w-0 overflow-y-auto`).
   - **Right (`<aside>`)**: `slate-50` / `slate-900`, `border-l` hairline, width `min(widthPx, 40%)` (`BottomSheet` + `BottomSheetTriggerBar` on `< 800px`).
2. **Web Hybrid Shell**:
   - **Studio routes** (`/`, `/single-processor`, `/qr-generator`, ...): Full-viewport `h-dvh` Studio Shell on desktop (`>= 800px`) with `StudioNavigationSidebar` (pinned `Home` top item, no `All Tools` header dropdown) and a `28px` (`h-7`) bottom status bar; on `< 800px`, hides left sidebar and restores `All Tools` in `WebHeader`. `/` renders `StudioHomeDashboard` inside the Studio Shell (with version/engine badges and tool search injected into the appbar).
   - **Monolithic Web routes** (`/extension`, `/recovery`, `/update`): Natural document scroll (`min-h-dvh`), floating header (`max-w-6xl`), `All Tools` dropdown, and full footer for SEO/legal links.

---

## 7. Canvas Workspace Layout Standard

All canvas-centric tool workspaces (`Single Processor`, `Diffchecker`, `Upscaler`, `Background Remover`, `Image Splitter`, `Image Splicing`, `Pattern Generator`, `Image Filling`, `Collage Maker` Stage 2/3) MUST follow the **Flex-Fill Canvas Viewport** pattern:

1. **Use `WorkspaceCanvasLayout`**: Wrap active canvas views in `WorkspaceCanvasLayout` (`@imify/features/workspace-shell`) with `header`, `toolbar`, `footer` (`shrink-0`) and the primary stage (`flex-1 min-h-[320px] flex flex-col`).
2. **No Manual Height Dragging or Fixed Viewport Heights**: Never hardcode `h-[480px]` / `h-[80vh]` or add `ns-resize` bottom handles to canvas viewports. Use `CanvasViewportShell` / `ViewerShell` (flex-fill by default) or `useElementSize` (`ResizeObserver`) for Konva/HTML `<canvas>` stages.
3. **Preserve Flex Chains**: Intermediate page/tab wrappers around canvas workspaces must pass `flex flex-1 min-h-0 flex-col` when a canvas is active so `<main>` height propagates cleanly without extra scrollbars.
