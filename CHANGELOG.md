# Changelog

All notable changes to **MochiJS** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.2](https://github.com/devnadeemashraf/mochijs/compare/v0.1.1...v0.1.2) (2026-12-06)


### Bug Fixes

* **deps,ci:** upgrade toolchain to Vite 8, Vitest 5, ESLint 10, TS 6 and Node 24 actions ([8b54826](https://github.com/devnadeemashraf/mochijs/commit/8b5482632bbfd658f28ba5fa881ca567135719f3))
* **e2e,typegen:** read VSIX version dynamically and await watcher teardown ([b2d6bac](https://github.com/devnadeemashraf/mochijs/commit/b2d6bac7ea9c1d009506c9cfab74d3f9fd7a8fd7))

## [0.1.1](https://github.com/devnadeemashraf/mochijs/compare/v0.1.0...v0.1.1) (2026-12-06)


### Bug Fixes

* **ci:** chain Release Please to Windows Studio release build ([093c7d1](https://github.com/devnadeemashraf/mochijs/commit/093c7d1d6dadfe305531cca184c14d67c1a1e96f))
* **cli:** canonicalize Windows 8.3 short paths and note early development ([1aacdad](https://github.com/devnadeemashraf/mochijs/commit/1aacdadcf9b3370e111928feea269c02b22bb5b6))

## [Unreleased]

### Added

- Fixed Windows 8.3 short-path (`~1`) expansion in `@mochi/cli` Vite dev/build & Studio adapter (`resolveCanonicalPath`) so CI & Windows users with short temp paths never hit Vite 403 restrictions; documented TypeScript `<7` compatibility bound in `.github/dependabot.yml`.
- Interactive single-page Candy Pocket Console landing site (`site/`) with SEO metadata, playable Mochi stage, live JSX cartridges, Studio preview, and **Candy Pocket Console Design System** (`DESIGN.md` & `.impeccable/design.json`).
- Automated GitHub Pages deployment workflow, Release Please SemVer automation, Dependabot updates, and community support/governance documentation.
- Diátaxis Product Handbook (`HANDBOOK.md` and `docs/handbook/README.md`) covering tutorials, how-to guides, architecture explanations, and complete API/CLI references.
- Gortex code-graph & boundary guard setup (`.gortex.yaml`, `.mcp.json`) plus the 10-step Frontier Engineering Workflow (`AGENTS.md`, `docs/ai-workflow.md`, `docs/architecture.md`).
- Silent Studio CLI subprocess execution (`windowsHide: true`) with live `/api/events` SSE progress feedback in Mochi Studio UI.
- Native OS workspace directory picker across Mochi Studio Electron shell and browser CLI mode.
- Game-only Mochi Studio Editor (`Hierarchy` outliner, visual `Assets` previews + `<audio>` player, `Inspector` with VS Code deep-link lines), completely hiding the Launcher chrome when a project is open.
- Windows Setup VS Code detection + one-click silent VS Code & bundled extension installation (`mochi-vscode-0.1.0.vsix`).
- Signed SHA-256 delta OTA updater & installation junk cleaner (`OtaUpdateService` + `Mochi-Studio-Delta-*.zip` + `mochi-ota-manifest.json`).

## [0.1.0] - 2026-12-06

### Added

- Core declarative TSX engine (`mochijs`) with custom zero-stall reconciler, `Signal`s, `WebGL2` / `Canvas2D` / `Headless` render backends, lighting/shaders, Web Audio mixer, and `F2` DevTools overlay.
- Split starter workspaces (`blank`, `grid-4dir` Pokémon-style tile movement, `8dir` normalized directional movement) with audio, shader pass, lighting, and Menu HUD.
- `@mochi/plugin-sdk`, `@mochi/typegen`, `@mochi/hub`, `@mochi/eslint-plugin`, `@community/mochi-animated-text`, and `mochi-vscode` extension.
- CLI (`@mochi/cli`, `create-mochi-app`) including `mochi studio`, `mochi dev --mcp`, `mochi doctor`, and `mochi hub`.
- Visual workspace UI (`@mochi/studio`) and native Windows x64 Electron wrapper + Setup installer + `mochi.exe` CLI shim (`@mochi/desktop`).
