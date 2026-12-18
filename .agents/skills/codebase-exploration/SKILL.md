---
name: codebase-exploration
description: >-
  Systematic workflow for exploring the Imify codebase using CodeGraph MCP, finding symbol dependencies,
  callers, callees, and understanding architectural boundaries before making code changes.
---

# Codebase Exploration Workflow

Use this skill whenever you need to understand unfamiliar code, trace dependencies across packages, or investigate the impact of changing a symbol or API.

## Step-by-Step Exploration Workflow

```mermaid
flowchart TD
  START[Incoming Task / Request] --> IDENTIFY[1. Identify Key Symbols & Keywords]
  IDENTIFY --> GRAPH[2. Query CodeGraph MCP]
  GRAPH --> RELATIONS[3. Trace Callers, Callees & References]
  RELATIONS --> SOURCE[4. Inspect Specific Source Files]
  SOURCE --> BOUNDARY[5. Determine Package Ownership & Blast Radius]
  BOUNDARY --> PLAN[6. Proceed to Implementation or Refactor]
```

### 1. Identify Target Symbols & Entrypoints
- Determine the feature or tool name (e.g. `pdf-studio`, `collage-maker`, `batch-processor`, `use-toast`, `ImageBitmap`).
- Search for the domain types in `packages/core` or feature roots in `packages/features/src/`.

### 2. Tiered Search & Verification Strategy
Follow this hierarchy so you don't spam `grep`/`rg` or read whole files unnecessarily:
1. **Structural Map (`codegraph_explore`)**: Query callers, callees, and cross-package dependencies across `apps/web`, `apps/extension`, `apps/desktop`, and `packages/*`.
2. **Semantic Precision (`LSP MCP`, if configured)**: Use `gopls` (Go implicit interfaces, `apps/desktop`) and `typescript-language-server` (cross-package types, references, diagnostics).
3. **Lexical Search (`rg`)**: Use `rg` for literal strings, i18n keys, Tailwind classes, error messages, and config files.
4. **Go ↔ TypeScript Bridge (`apps/desktop`)**: Trace RPC calls through `apps/desktop/bridge_service.go` ↔ `apps/desktop/src/bindings/github.com/imify/desktop/` and OS/runtime events through `app.Event.Emit` ↔ `Events.On` in `apps/desktop/src/adapters/`.

### 3. Trace Blast Radius in Monorepo
Ask these questions before editing:
- Is this symbol exported in a package `index.ts`?
- How many packages/apps import it?
- If modifying an interface, will it break `apps/extension` while fixing `apps/web`?

### 4. Inspect Source & Tests
- Check if there are existing utilities in `packages/core` or `packages/ui` that already implement the desired functionality.
- Look for reference patterns in neighbouring tools (e.g., `packages/features/src/splitter` or `packages/features/src/splicing`).
