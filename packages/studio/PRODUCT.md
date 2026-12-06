# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Same primary MochiJS creator base—frontend React/TypeScript developers, systems-heavy indie creators, and AI-assisted builders—specifically operating inside **Mochi Studio** (either via `npx mochi studio` in the browser or the bundled `Mochi Studio.exe` desktop shell on Windows x64), alongside **VS Code** for source edits.

## Product Purpose

`@mochi/studio` is the dedicated visual **Game Editor and workspace hub** for MochiJS. It enables creators to browse/create starter game workspaces with native OS folder pickers, launch and hot-reload games inside an embedded Viewport, inspect parsed Scene Hierarchy (`<World>`, `<Scene>`, `<Camera2D>`, `<Environment>`, `<ShaderPass>`, `<PointLight>`, `<Entity>`, `<Sprite>`, `<AudioSource>`, `<MenuHud>`), preview game assets (sprites, tile maps, playable audio tracks), install Mochi Hub plugins silently with live progress feedback, verify release readiness via the 5-step pipeline, and apply SHA-256 verified clean OTA updates.

## Positioning

Following Unity, Unreal, and Godot studio workflows without bundling a redundant IDE inside the engine window, Mochi Studio isolates **game supervision** (playing, inspecting scene nodes and media assets, managing plugins, verifying releases, and deep-linking nodes to VS Code lines) while delegating **all code, shader authoring, and repository folder management strictly to VS Code**.

## Operating Context

- **Dual hosting modes:** Served locally on `127.0.0.1` by `@mochi/cli` for standard browsers, or hosted inside `@mochi/desktop` Electron shell (`Mochi Studio.exe`) with native OS folder dialogs (`dialog.showOpenDialog`) and Windows OTA self-patching.
- **Silent execution & live SSE telemetry:** CLI and toolchain tasks (`npm install`, `@mochi/typegen`, `tsc --noEmit`, `eslint`, `vite build`, Hub installs, OTA patching) execute silently (`windowsHide: true`, captured output) while streaming structured progress over `/api/events` SSE.
- **Media-only Studio access:** `/api/projects/:id/assets` restricts browser previews strictly to files under `assets/`, while scene-node inspection links directly to `code <projectDir> -g <file>:<line>`.

## Capabilities and Constraints

- **No in-Studio code editor or file browser:** Studio UI must never expose source code trees (`PROJECT FILES`), raw source-code editors, or workspace folder manipulation inside Studio chrome.
- **Zero landing-page clutter during editing:** When a game project is open (`#/studio/:id` or `initialProject`), the Launcher landing chrome unmounts completely and holds a dark loading indicator during initial bootstrap so no landing page flashes.
- **Strict dependency & state boundaries:** `@mochi/studio` depends only on `@mochi/plugin-sdk`, `@mochi/typegen`, and `@mochi/hub` (all CLI/Vite/VS Code actions cross the `StudioWorkspacePort` adapter seam).
- **Explicit non-shipped editor features:** Visual drag-and-drop scene gizmo manipulation, tilemap brush painting, multi-pane layout persistence, and timeline/animation curve editors are future enhancements, not shipped v0.1.0 capabilities.

## Brand Commitments

- Follows root `PRODUCT.md` naming (`Mochi Studio`, `Mochi Hub`, `MochiJS`) and inherits MochiJS MIT licensing.

## Evidence on Hand

- Local web frontend (`packages/studio/src/web/`), HTTP/SSE backend & `OtaUpdateService` (`packages/studio/src/server/`), CLI adapter bridge (`packages/cli/src/studio-adapter.ts`), and automated Vitest + Chromium verification (`packages/studio/test/*`, `scripts/verify-e2e.mjs`).
- Inherits root absences (no fabricated testimonials, benchmarks, or cloud deployment claims).

## Product Principles

1. **Workspace immersion first:** When a project is open, Studio commits 100% of the viewport to the Game Editor panels rather than marketing or launcher chrome.
2. **Every background command stays silent and legible:** Users see percentage progress and phase labels inline where they acted—never blocking modal hangs or unexpected terminal popups.
3. **Inspect game objects visually, edit code in VS Code:** Hierarchy and Assets stay rich and visual inside Studio, with one-click deep linking to the exact scene file line in VS Code.

## Accessibility & Inclusion

Inherits root `PRODUCT.md` (`undecided` formal WCAG target; maintain keyboard-accessible controls, visible focus states, and legible dark workspace contrast).
