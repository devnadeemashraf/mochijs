# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

MochiJS serves a balanced mix of three primary creator profiles working on 2D and 2.5D web games, plus community plugin authors:

- **Frontend-first game creators:** React and TypeScript developers fluent in JSX/TSX and VS Code who want cohesive game loops, cameras, lighting, audio, and HUD workflows without learning C#, GDScript, or hand-rolling low-level rendering plumbing.
- **Systems-heavy indie builders:** Developers building structured tile-based RPGs, action games, and interactive experiences who rely on pre-wired starter templates, Mochi Hub extensions, health audits, and verified release bundles.
- **AI-assisted builders:** Creators pairing AI coding assistants (over MCP, CLI, and `llms.txt`) with declarative text-based scene files, generated `@mochi/workspace` TypeScript symbols, and instant VS Code / Studio feedback.
- **Community plugin authors (secondary):** Engineers authoring typed add-ons via `@mochi/plugin-sdk` with explicit capability permissions for distribution through Mochi Hub.

## Product Purpose

MochiJS is a TypeScript-first, React-inspired 2D and 2.5D web game engine paired with CLI tooling (`mochi` / `create-mochi-app`), sub-150ms type generation (`@mochi/typegen`), visual Studio orchestration (`@mochi/studio`), VS Code integration (`mochi-vscode`), and a native Windows x64 distribution (`@mochi/desktop`). Success means going from project scaffold to playable browser runtime, live VS Code edits with strongly typed asset/scene references, community plugin installation, and verified production output without friction.

## Positioning

Unlike low-level rendering libraries that leave teams wiring custom loops, asset indexes, and inspectors from scratch—or opaque desktop engines whose binary scene files resist Git diffs and AI tools—MochiJS keeps every game workspace 100% declarative text while enforcing strict per-frame performance hygiene (`Signal` mutations separated from structural commits) and pairing visual game-stage supervision in Mochi Studio with full code authoring in VS Code.

## Operating Context

- **Starter workspaces:** Curated runnable templates (`blank` Hello World, `grid-4dir` Pokémon-style tile-locked RPG with lighting/shaders/audio/Menu HUD, and `8dir` smooth normalized diagonal action workspace).
- **Command-line & AI loop:** `create-mochi-app`, `mochi studio`, `mochi dev` (plus `mochi dev --mcp` stdio JSON-RPC server), `mochi build`, `mochi hub`, `mochi add`, `mochi doctor`, and `mochi llms [--full]`.
- **In-browser diagnostics:** Live DevTools overlay (`F2` / `` ` ``) reporting FPS, draw calls, structural commit counts, single-frame stepping (`Step +1 Frame`), spatial gizmos, clickable `vscode://file/...` scene tree links, and prescriptive `MochiError` (`MOCHI_*`) hints.
- **IDE & OS environment:** First-class VS Code workspace generation + extension (`mochi-vscode-0.1.0.vsix`) alongside Windows x64 Desktop installer (`Mochi-Studio-Setup-0.1.0-win-x64.exe`) and `PATH`-configured CLI shims (`mochi.exe`, `create-mochi-app.exe`).

## Capabilities and Constraints

- **Strict Studio vs. VS Code separation:** Mochi Studio is exclusively a visual Game Editor and runtime/release controller; repository folder structures, TypeScript/TSX source files, shader edits, and workspace code modifications live strictly in VS Code.
- **Strict state separation:** Structural tree edits stay declarative, while per-frame `useFrame` animations update lock-free `Signal`s or refs rather than invoking structural `useState` setters.
- **Ports and canonical vocabulary:** Core systems cross explicit adapter seams (`ClockAdapter`, `RenderBackend`, `InputAdapter`, `OverlayAdapter`, `HubRegistry`) and strictly use canonical domain terms (`Engine`, `World`, `Scene`, `Entity`, `Signal`, `FrameClock`, `RenderBackend`, `DiagnosticsBus`, `HubRegistry`).
- **Verification gate:** Changes require `pnpm verify` (`build`, `typecheck`, `lint`, `format:check`, `vitest`, and `scripts/verify-e2e.mjs`) to pass cleanly with zero skipped assertions.
- **Explicit non-shipped roadmap items:** Features specified in `docs/roadmap-v1.0.0.md`—including native WebGPU backend implementation, `board-turn` tactical template, `@mochi/tilemap` visual painting, `@mochi/story`, `@mochi/combat`, `@mochi/net` multiplayer sync, and macOS/Linux native installers—are documented roadmap targets, not shipped v0.1.0 capabilities.

## Brand Commitments

- **Product & surface naming:** `MochiJS` / `Mochi Engine` (engine), `Mochi Studio` (visual editor), `Mochi Hub` (plugin catalog & installer), and `MochiError` (`MOCHI_*`) prescriptive diagnostics.
- **Open-source license:** MIT (`LICENSE`).

## Evidence on Hand

- Implemented workspace packages verified under `packages/core`, `packages/cli`, `packages/studio`, `packages/desktop`, `packages/typegen`, `packages/hub`, `packages/plugin-sdk`, `packages/eslint-plugin`, `packages/vscode-extension`, `packages/create-mochi-app`, and `packages/plugins/animated-text`.
- Automated unit, integration, and end-to-end verification (`vitest run`, `scripts/verify-e2e.mjs`, `packages/desktop/scripts/package-win.mjs`).
- **Absences (do not fabricate):** No customer testimonials, commercial pricing tiers, hosted public cloud Hub SaaS metrics, or published multi-studio production benchmarks exist.

## Product Principles

1. **Text-first game truth:** Keep scene logic, type definitions, and workspace manifests diffable, strongly typed, and inspectable by both humans and AI coding tools.
2. **Clear tool boundaries:** Studio owns playing, inspecting game hierarchy/assets, plugin discovery, updates, and release checks; VS Code owns code and directory engineering.
3. **Zero-mystery diagnostics:** Every error, health check, and silent background operation surfaces actionable cause, live progress, and remediation guidance.
4. **End-to-end completeness:** Never ship broken half-loops; scaffolded games run, hot-reload, validate, and build cleanly out of the box.

## Accessibility & Inclusion

No formal accessibility conformance target or external audit certification has been established yet; future Studio and HUD updates should preserve keyboard navigation, readable contrast, and honest labeling without claiming unverified compliance.
