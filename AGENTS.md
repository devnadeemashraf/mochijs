# AGENTS.md

Engineering Constitution for every AI coding agent and human contributor working in **MochiJS**.

## 1. Mandatory Pre-Flight Context

Before planning or editing code, hydrate context efficiently:

1. **Query Gortex first (when available)** for symbol call chains, cross-package blast radius, and boundary guard checks rather than bulk-reading entire files:
   - Run `gortex init --analyze` / `gortex doctor` cleanly when setting up a machine, or call the `gortex` MCP server configured in [.mcp.json](./.mcp.json) against [.gortex.yaml](./.gortex.yaml).
   - Fallback when `gortex` is unavailable: search symbol signatures first (`Select-String` / `rg -n`), then inspect only the targeted line ranges.
2. **Read the Core Truth Corpus**:
   - Domain vocabulary: [GLOSSARY.md](./GLOSSARY.md) — use exact canonical terms (`Engine`, `World`, `Scene`, `Entity`, `Signal`, `FrameClock`, `RenderBackend`, `DiagnosticsBus`, `HubRegistry`). Replace `_Avoid_` aliases on sight.
   - Coding standards: [CODING_STANDARDS.md](./CODING_STANDARDS.md).
   - System design & mental model: [docs/architecture.md](./docs/architecture.md) and [docs/adr/](./docs/adr/).
   - AI workflow playbook: [docs/ai-workflow.md](./docs/ai-workflow.md).

## 2. The 10-Step Frontier Core Loop

Every non-trivial feature, bug fix, or refactor MUST follow this deterministic loop:

1. **Understand Requirements & Constraints:** Restate exact inputs, outputs, invariants, compatibility constraints, and non-goals. Ask clarifying questions upfront whenever a requirement carries multiple valid designs.
2. **Architect & Frame Seams:** Identify the **Module**, its **Public Interface**, and the **Adapter Seam** it crosses. Query Gortex (`impact` / `graph`) to verify DAG compliance before writing code. Reject shallow pass-through wrappers.
3. **Pre-Implementation Audit:** Stress-test the proposed design against failure modes (race conditions, browser/Electron locks, Windows process popups, path traversal, state-in-frame leaks, backward compatibility).
4. **Test-First (Edge, Abuse & Integration Cases):** Write failing integration-style tests at the public interface (`packages/*/test/`) covering nominal flows, edge inputs, security/abuse cases, and error paths (`MOCHI_*` codes). Substitute only port adapters (`ManualClock`, `HeadlessRenderBackend`, `VirtualInputAdapter`, HTTP test servers), never internal collaborators.
5. **Review Standards & Architecture:** Cross-check [CODING_STANDARDS.md](./CODING_STANDARDS.md), [GLOSSARY.md](./GLOSSARY.md), and [docs/golden-patterns.md](./docs/golden-patterns.md).
6. **Implement Minimal Vertical Slice:** Write cohesive, strictly typed code with shallow nesting, early returns, and shared helpers (never duplicate logic).
7. **Run Verification Gate:** Execute `pnpm verify` (`build`, `typecheck`, `lint`, `format:check`, `vitest`, and `scripts/verify-e2e.mjs`) — and desktop/browser checks when modifying Studio or Windows installers.
8. **Post-Edit Dual-Axis Audit:**
   - **Standards Axis:** Strict TS (`no-explicit-any`), prescriptive `MochiError` (`code`, `message`, `hint`), zero duplicated logic, clean formatting, `.gortex.yaml` boundary compliance.
   - **Spec / Contract Axis:** Behavior matches every acceptance criterion cleanly without speculative bloat.
9. **Fix, Refactor & Re-verify:** Resolve every audit finding cleanly and confirm `pnpm verify` exits `0` after the final edit with zero skipped or relaxed assertions.
10. **Update Documentation & Report Concisely:** Keep [HANDBOOK.md](./HANDBOOK.md), [docs/handbook/](./docs/handbook/README.md), [CHANGELOG.md](./CHANGELOG.md), and relevant ADRs/specs synced cleanly, then present a brief, verified summary (citing only directly observed files, symbols, and command results).

## 3. Hard Architectural Invariants

- **Strict State Separation:** Structural tree edits stay declarative; per-frame `useFrame` mutations write exclusively to `Signal` or refs. Never call structural `useState` setters inside `useFrame`.
- **Ports at System Seams:** Core runtime accepts `ClockAdapter`, `RenderBackend`, `InputAdapter`, `OverlayAdapter`, and `HubRegistry` through explicit options rather than hardcoding browser globals inside simulation logic.
- **Studio vs. VS Code Separation:** Mochi Studio (`@mochi/studio`) is exclusively a visual Game Editor and stage controller; repository files, folder structure, shaders, and TypeScript code edits belong strictly in VS Code.
- **Prescriptive Diagnostics:** Every thrown error is a `MochiError` with a stable `MOCHI_*` code, exact cause, valid alternatives, and remediation hint.

## 4. Package Dependency DAG

Dependencies flow strictly downward — never introduce upward or sibling-private imports:

- `@mochi/plugin-sdk` (contracts & validator — zero workspace deps)
- `mochijs` (`packages/core` — runtime, reconciler, renderers, diagnostics, DevTools) -> `@mochi/plugin-sdk`
- `@mochi/typegen`, `@mochi/hub`, `@mochi/eslint-plugin` -> `@mochi/plugin-sdk`
- `@mochi/studio` -> `@mochi/typegen`, `@mochi/hub`, `@mochi/plugin-sdk`
- `@mochi/cli` -> `mochijs`, `@mochi/typegen`, `@mochi/hub`, `@mochi/studio`, `@mochi/plugin-sdk`
- `@mochi/desktop` -> `@mochi/cli`, `@mochi/studio`, `@mochi/plugin-sdk`
- `create-mochi-app` -> `@mochi/cli`
- `mochi-vscode` -> `@mochi/typegen`, `@mochi/hub`
- `@community/mochi-animated-text` -> `@mochi/plugin-sdk` + peer `mochijs`
