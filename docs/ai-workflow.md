# MochiJS AI-Native Engineering Workflow

How AI coding agents (Claude Code, Antigravity, Cursor, Codex, Copilot) and human engineers collaborate with **100% codebase visibility**, minimal token waste, and predictable frontier-tier quality across the **MochiJS** monorepo.

---

## 1. 100% Codebase Intelligence via Gortex

Rather than slurping entire files into limited context windows, MochiJS ships pre-configured **Gortex** (`zzet/gortex`) integration:

- **MCP Definition:** [.mcp.json](../.mcp.json) registers `gortex mcp` so compatible coding agents can traverse symbols, AST call chains, and cross-package references with minimal token overhead.
- **Architectural Guardrails:** [.gortex.yaml](../.gortex.yaml) codifies MochiJS's strict **Package Dependency DAG** (`plugin-sdk` -> `core`/`typegen`/`hub` -> `studio` -> `cli` -> `desktop`) and test co-change expectations (`packages/core/src/**/*.ts` <-> `packages/core/test/*.test.tsx`).

### Local Setup (Once per Machine)

```powershell
# Windows PowerShell (or check https://github.com/zzet/gortex/releases)
irm https://get.gortex.dev/install.ps1 | iex
gortex install
```

```bash
# Inside the MochiJS checkout:
gortex daemon start --detach
gortex init --analyze
gortex doctor
```

### Query-First Context Budget Rules

1. **Map before reading:** Resolve definitions, callers, and blast radius through Gortex symbol/impact queries (or targeted `rg`/`Select-String` searches when offline).
2. **Slice reads economically:** Open only the relevant function or seam (`StartLine`..`EndLine`, under ~150 lines) instead of dumping multi-hundred-line files.
3. **Inspect sibling seams:** Before creating a helper, error code, or UI pattern, check how neighboring packages implement the port seam.

---

## 2. How to Think About MochiJS Changes

Ask four framing questions before writing code:

1. **Where is the structural vs. per-frame boundary?**
   React-style JSX trees declare entities, lights, shaders, audio, and overlays once. Per-frame physics, movement, camera tracking, and animations mutate lock-free `Signal`s inside `useFrame`. Crossing that line causes reconciliation stalls.
2. **Which Port Adapter owns side effects?**
   Core simulation modules must never touch `window`, `document`, `fetch`, `child_process`, or `fs` directly. Pass a typed port (`ClockAdapter`, `RenderBackend`, `InputAdapter`, `AudioAdapter`, `StudioWorkspacePort`, `HubRegistry`).
3. **Does Studio stay purely a Game Editor?**
   Code files, folder hierarchies, and script edits belong in VS Code. Studio displays Scene Hierarchy, game assets, stage playback, Hub plugin install progress, OTA updates, and release gates—never source trees or raw file editors.
4. **Can a contributor diagnose failure without reading engine internals?**
   Every rejected invariant must throw `MochiError` with a stable `MOCHI_*` error code, concrete cause, valid options, and copy-paste remediation hint.

---

## 3. The 10-Step Core Execution Loop

Every non-trivial ticket executes cleanly in ten explicit checkpoints:

| Step                         | Action                                                                                                                                                    | Verification Output                      |
| :--------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------- |
| **1. Understand & Scope**    | Identify goal, target persona, compatibility guarantees, and edge cases. Clarify ambiguity first.                                                         | Problem statement & non-goals            |
| **2. Architect Seams**       | Select module boundaries, deep public interfaces, and port adapters; check `.gortex.yaml` DAG rules.                                                      | Module + interface + seam sketch         |
| **3. Pre-Code Audit**        | Stress-test concurrency, Windows subprocess popups (`windowsHide`), path traversal, and lifecycle cleanup.                                                | List of concrete failure modes prevented |
| **4. Test-First (Red)**      | Write failing tests at the public module boundary covering happy path, boundary conditions, and abuse/security inputs.                                    | Failing test output proving the seam     |
| **5. Standards Check**       | Review [CODING_STANDARDS.md](../CODING_STANDARDS.md), [GLOSSARY.md](../GLOSSARY.md), and [golden-patterns.md](./golden-patterns.md).                      | Canonical naming & invariant checklist   |
| **6. Implement Slice**       | Build the minimal modular implementation with strict types, early returns, and zero duplicated logic.                                                     | Clean diff adhering to standards         |
| **7. Full Gate Run**         | Execute `pnpm verify` (`build`, `typecheck`, `lint`, `format:check`, `vitest`, `test:e2e`).                                                               | Exit code `0` with zero skipped tests    |
| **8. Dual-Axis Audit**       | Review **Standards Axis** (strict TS, complexity, diagnostics) and **Spec Axis** (matches exact requirements).                                            | Explicit pass/fix notes per axis         |
| **9. Fix & Re-verify**       | Extract shared helpers, tighten error hints, re-run `pnpm verify` + desktop/browser E2E when touched.                                                     | Green verification after final edit      |
| **10. Document & Summarize** | Update [HANDBOOK.md](../HANDBOOK.md), [docs/handbook/](./handbook/README.md), [CHANGELOG.md](../CHANGELOG.md), and share a concise fact-verified summary. | Synced docs + exact evidence summary     |

---

## 4. Document Hierarchy (Where Truth Lives)

| Question                                                  | Canonical Source                                                                |
| :-------------------------------------------------------- | :------------------------------------------------------------------------------ |
| What words & types must code use?                         | [GLOSSARY.md](../GLOSSARY.md)                                                   |
| What style, error, and test rules apply?                  | [CODING_STANDARDS.md](../CODING_STANDARDS.md)                                   |
| Why was the reconciler/ports/workspace designed this way? | [docs/architecture.md](./architecture.md) & [docs/adr/](./adr/)                 |
| What are the canonical game-authoring snippets?           | [docs/golden-patterns.md](./golden-patterns.md)                                 |
| How do users learn and use MochiJS features?              | [HANDBOOK.md](../HANDBOOK.md) & [docs/handbook/README.md](./handbook/README.md) |
| What product constraints apply to UI surfaces?            | [PRODUCT.md](../PRODUCT.md) & [DESIGN.md](../DESIGN.md)                         |
