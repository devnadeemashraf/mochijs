# MochiJS v1.0.0 Public Release Architecture & Engineering Roadmap

**Perspective:** Large-Scale Engine Architecture (Godot 4 Server/SceneTree, Unreal Engine 5 Subsystems & GAS, React Fiber, WebGPU)  
**Baseline Audited:** MochiJS `v0.1.0` (`@mochi/core`, `@mochi/plugin-sdk`, `@mochi/typegen`, `@mochi/hub`, `@mochi/eslint-plugin`, `@mochi/studio`, `@mochi/cli`, `create-mochi-app`, `mochi-vscode`, `@mochi/desktop`)

---

## 1. Executive Audit: Verified `v0.1.0` vs. `v1.0.0` Public Release

MochiJS `v0.1.0` proves the full core developer loop end-to-end: declarative TSX runtime with `Signal`-backed transient updates, `WebGL2` + `Canvas2D` + `Headless` rendering ports, dynamic lighting/shaders (`<Environment>`, `<PointLight>`, `<ShaderPass>`), Web Audio (`AudioAdapter`), three templates (`blank`, `grid-4dir`, `8dir`), `@mochi/typegen`, `Mochi Studio` (`@radix-ui/themes` web & Windows native desktop `.exe` + Windows Setup installer with `mochi` on `PATH`), `mochi-vscode` extension, Mochi Hub + `@community/mochi-animated-text`, and stdio MCP simulation.

To cross the threshold from **verified MVP (`v0.1.0`)** to a **production-grade `v1.0.0` engine** capable of shipping full console-grade 2D/2.5D RPGs (comparable to _Pokémon HGSS / Black & White_ / HD-2D) and multiplayer tactical board games, seven major engineering tracks must be architected and delivered.

| Subsystem                      | Present in `v0.1.0`                                                | Required for `v1.0.0`                                                                                                                                                               | Priority  |
| :----------------------------- | :----------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------- |
| **Rendering Backend**          | WebGL2 FBO + Canvas2D + Headless (per-quad draw)                   | **WebGPU primary + GLSL fallback**, instanced sprite batching, texture atlasing, frustum culling, `<Camera25D>`, `.glb` props, normal maps, water/foliage shaders                   | **P0**    |
| **Simulation Clock & Physics** | Variable `dt` clock (`ManualClock`, `BrowserRafClock`)             | Fixed-timestep physics accumulator decoupled from render interpolation, AABB/Circle/Capsule collision & trigger volumes (`useCollision`), A\* / Dijkstra navigation                 | **P0**    |
| **Asset Pipeline**             | Static SVG/JSON/WAV files copied verbatim                          | Content-addressed `ResourceLoader` (`useAsset` Suspense), `.aseprite` tag/layer parser, `.gltf`/`.glb` loader, KTX2/WebP/Opus build optimizer, background chunk streaming           | **P0**    |
| **RPG / Narrative / Combat**   | `useGridMovement`, `normalizeInputAxes`, basic `starter-town.json` | `@mochi/tilemap` multi-elevation layers + LDtk/Tiled importers, `@mochi/story` dialogue/cutscene director + i18n, `@mochi/combat` deterministic rule engine + `board-turn` template | **P1**    |
| **Audio Engine**               | Music track + one-shot SFX + master mute                           | Intro + seamless loop-point timestamps, BGM crossfade mixer buses (`Master`, `BGM`, `SFX`), 2.5D spatial attenuation                                                                | **P1**    |
| **Mochi Studio Authoring**     | Launcher, Create Modal, Live Play/Reload, VS Code, Release gate    | AST-safe bidirectional TSX sync (`ts-morph`), Visual Tilemap/Elevation painter, Story Node Graph editor, Data Table spreadsheet, Tooltips & Tours                                   | **P1**    |
| **Multiplayer (`@mochi/net`)** | Local headless MCP inspection only                                 | Server-authoritative 20 Hz tick `@mochi/server`, shared TS sim validation, client prediction + reconciliation, AOI spatial filtering, `mochi dev --multiplayer`                     | **P2**    |
| **Packaging & Trust**          | Windows x64 `.exe` + Setup installer + local Hub catalog           | Signed Windows Authenticode + macOS Universal (`.dmg`) + Linux (`.AppImage`/`.deb`), public NPM/Mochi Hub registry API, static permission scanner                                   | **P1/P2** |

---

## 2. Architecture Deep Dive by Track

### Track A — Core Runtime, Fixed Timestep & Deterministic Simulation (`mochijs`)

_Godot / Unreal parallel: Separating `SceneTree` structural hierarchy from Physics Server fixed ticks and Render Interpolation._

1. **Dual-Phase Tick Loop (`FixedTimestep` + `RenderInterpolation`)**:
   - Upgrade `createEngine` (`packages/core/src/engine.ts`) with an accumulator fixed physics step (`fixedDt = 1 / 60`, max substeps cap = `5` to avoid spiral-of-death) plus a render interpolation factor `alpha`.
   - Add `useFixedUpdate((fixedDt) => ...)` alongside `useFrame((dt, elapsed) => ...)`: grid movement, collision resolution, combat cooldowns, and server-shared logic execute inside `useFixedUpdate`; camera smoothing, shader time uniforms, and tween interpolation run inside `useFrame`.
2. **Spatial Collision & Trigger Volumes (`useCollision`)**:
   - Introduce a `PhysicsWorld2D` subsystem backed by a uniform spatial hash grid (`cellSize = tileSize * 2`) with zero per-frame array allocations.
   - Declarative `<Collider shape="box|circle|capsule" layer mask isTrigger />` + `useCollision(ref, { onEnter, onStay, onExit })`, supporting continuous wall sliding for `8dir` and tile elevation masks (`layerMask`) so actors walk _under_ and _over_ bridges without collider conflicts.
3. **Scene Stack & GPU Transition Director (`useScene`)**:
   - Expand `SceneController` (`packages/core/src/reconciler.ts`) from single active scene replacement into a pushdown **Scene Stack** (`pushScene`, `popScene`, `replaceScene`, `preloadScene`): overlays (battles, shops, pause menus) pause underlying overworld simulation ticks cleanly while retaining live Signal state.
   - Add GPU post-process transition shaders (`fade`, `iris-wipe`, `pixel-dissolve`, `diamond-sweep`, `radial-battle-zoom`) driven by `await scene.transitionTo(...)` async promises resolved on animation completion.
4. **Input Action Mapping & Multi-Device Controls (`useInput`)**:
   - Support logical `ActionMap` bindings (`MoveUp`, `Confirm`, `Cancel`, `Menu`), Gamepad API polling (dual analog sticks + deadzone normalization), input buffering (`120 ms` pre-land queue for grid/action inputs), and an auto-generated responsive `<TouchControls>` HUD overlay for mobile viewports.

---

### Track B — Hybrid 2D/2.5D WebGPU Rendering Pipeline (`mochijs`)

_Godot / Unreal parallel: Unified RenderingServer with RenderGraph passes, GPU instancing, and cross-compiled shader IR._

1. **WebGPU Primary + WebGL2 Parity Backend**:
   - Implement `WebGPURenderBackend` (`@webgpu/types` / WGSL) implementing the exact existing `RenderBackend` port (`packages/core/src/ports.ts`) with automatic fallback to `WebGL2RenderBackend` and `Canvas2DRenderBackend`.
   - Maintain shared built-in effect shaders (`crt-retro`, `aurora-ripple`, `diorama-glow`, shadows, LUTs, water reflections, tilt-shift DoF) via modular paired WGSL + GLSL 300 es kernels validated by headless pixel-diff conformance tests in CI.
2. **Render Queue Batching, Dynamic Atlas & Instancing (60 FPS @ 5,000+ Quads)**:
   - Replace per-command `drawArrays` calls (`WebGL2RenderBackend.endFrame`) with a sorted **Instanced Draw Batcher**: sort by `(renderPass, elevationLayer, ySortKey, materialId, textureAtlasId)` and upload a single compacted `Float32Array` instance buffer per batch (`x, y, z, w, h, rot, uvRect, rgba`).
   - Add **Frustum Culling** in `renderSceneGraph` against expanded camera world bounds (`viewport + margin`) before queueing GPU draws.
   - Pack small sprites and tilesheets into dynamic 2048×2048 texture atlas pages at load time to eliminate redundant texture binds.
3. **True 2.5D Diorama Visuals**:
   - `<Camera25D preset="diorama-angled" fov tilt follow splineZone>`: perspective projection matrix in vertex shader, pixel-snapped camera translation stabilization, and smooth spline camera tracks across towns/bridges.
   - `<Prop3D asset={Models.Lighthouse} billboard="none" />`: glTF 2.0 / `.glb` parser with quantized vertex buffers, low-poly directional shadow map pass (single 2048×2048 orthographic PCF shadow cascade), and pixel-texture nearest filtering.
   - `<Sprite billboard="cylindrical|spherical|tilted-retro" normalMap={...} />`: keeps 2D sprites crisp under tilted 2.5D cameras while receiving directional sun + point lights via tangent-space normal maps.
   - `<ShaderMaterial>` & `<PostProcessPass>` custom WGSL/GLSL escape hatch for advanced developers and Mochi Hub shader plugins.

---

### Track C — Asset Pipeline, Audio Graph & Navigation (`mochijs` + `@mochi/typegen`)

_Godot / Unreal parallel: Imported Resource Cache + AudioServer buses + NavigationServer2D._

1. **Compiled Asset Pipeline & `useAsset()`**:
   - Native `.aseprite` parser extracting frames, animation tags (`idle`, `walk-down`, `attack`), durations, and slice anchors directly into `@mochi/workspace` (`Sprites.Hero.animations.*` strict union types!).
   - Build-time Vite asset optimizer (`@mochi/cli` build hook): converts sprites to lossless WebP / GPU KTX2, compresses WAV audio into Opus/Ogg with seamless fallback, and caches decoded GPU textures/audio buffers in IndexedDB keyed by content hash.
   - Map chunk streamer (`ChunkLoader`) preloading adjacent map sectors asynchronously so huge interconnected worlds transition zero-loading-screen.
2. **Audio Bus Mixer & Loop Points (`packages/core/src/adapters/audio.ts`)**:
   - Upgrade `WebAudioAdapter` with hierarchical `GainNode` buses (`Master -> BGM / SFX / Ambience`), sample-accurate `loopStart` / `loopEnd` metadata (RPG intro + infinite loop), crossfading (`crossfadeMusic(src, durationMs)`), and 2.5D distance-attenuated `StereoPannerNode` / spatial falloff.
3. **Pathfinding (`@mochi/nav`)**:
   - Shared deterministic A\* and Dijkstra solvers supporting square grids, 8-dir diagonal corner rules, hex grids, weighted terrain cost layers (swamps, roads, water), and NPC follower schedules.

---

### Track D — First-Class Game Authoring Modules & 4th Starter Template

_Godot / Unreal parallel: High-leverage gameplay subsystems shipped cleanly as optional tree-shakeable packages._

1. **`@mochi/tilemap` + Importers**:
   - Declarative `<TileMap asset={Maps.HarborTown} elevationLayers />` rendering chunked tile meshes, animated tile frames, bitmask auto-tiles, named `SpawnPoints`, `WarpTiles`, `EncounterZones`, and `BridgeElevation` pass-through flags.
   - Official importers converting **LDtk** (`.ldtk`) and **Tiled** (`.tmj`) files cleanly into typed workspace maps.
2. **`@mochi/story` (Branching Dialogue & Cutscene Director)**:
   - Visual graph & `.mochi.story.json` / Yarn-compatible format with story flag conditions, variable interpolation, portrait/voice blip cues, inline effects (`<wave>`, `<shake>`, `<pause>`), and CSV/JSON i18n export.
   - `useDialogue()` + `CutsceneDirector` (`await actor.walkTo(...)`, `await camera.panTo(...)`, `await dialogue.play(...)`) with deterministic cancellation on scene unmount.
3. **`@mochi/combat` + `board-turn` (4th PRD Template)**:
   - Deterministic phase machine (`Setup -> TurnStart -> ActionInput -> PriorityResolution -> Execution -> StatusEffects -> EndTurnCheck`) decoupled from presentation via an immutable `CombatEvent[]` queue so matches replay cleanly and run identically on authoritative servers.
   - Ship the 4th starter template **`board-turn`**: hex/square tactical grid, Dijkstra reachable-tile overlay, turn-order HUD, seeded PRNG, click/drag piece movement, and pass-and-play match loop.
4. **Typed Game Data Tables & Versioned Saves (`@mochi/data`)**:
   - Typed schema tables (`Items`, `Creatures`, `Abilities`, `Quests`, `Shops`) indexed into `@mochi/workspace` (`Data.Items.Potion`) + IndexedDB save manager supporting checksums, playtime/thumbnail metadata, and schema migrations (`v1 -> v2`).

---

### Track E — Mochi Studio Visual Authoring & VS Code Bidirectional Sync

_Godot / Unreal parallel: Inspector ↔ Source 1:1 Code Sync, Visual Editors, and Cross-Platform Desktop._

1. **AST-Safe Bidirectional TSX Sync**:
   - Integrate a TypeScript Compiler API / `ts-morph` patcher inside `@mochi/studio` so editing transform/lighting/camera properties visually in Studio patches **only** the targeted JSX attributes in `.tsx` while preserving formatting, comments, and custom user hooks (`ADR-0003` compliance!).
2. **Integrated Visual Editors in `@mochi/studio`**:
   - **Map & Elevation Editor** (tile brush, auto-tile rules, collision/elevation overlay painting, spawn/trigger zones).
   - **Story Graph & Cutscene Timeline** (drag-and-drop dialogue nodes + live rich-text preview).
   - **Data Table Spreadsheet Editor** (validated schema rows synced with TypeScript types).
   - **Lighting / Shader Lab & Battle Sandbox** (real-time slider tweaking with _"View Equivalent TSX"_ code-peek drawer and plain-language learning tooltips).
3. **`mochi-vscode` Debugger & Diagnostics Completion**:
   - Add live DAP debug adapter (step through `useCombat` turns, inspect `Signal` values, highlight live entity trees), inline audio click-preview on `Audio.*` hover, and Quick-Fix code actions (_"Create missing TriggerZone handler"_).
4. **Cross-Platform Desktop Packaging (`@mochi/desktop`)**:
   - Expand Windows `Mochi-Studio-Setup.exe` (`win-x64`) with **EV/Authenticode signing** (`signtool.exe` in GitHub Release CI) + add **macOS Universal `.dmg`** (notarized) and **Linux `.AppImage` / `.deb`** targets.

---

### Track F — Server-Authoritative Multiplayer (`@mochi/net` & `@mochi/server`)

_Unreal / Large-Scale MMO parallel: Replicated server tick, client prediction/reconciliation, and AOI spatial zoning._

1. **Authoritative Room & Zone Server**:
   - Runs the exact same fixed-timestep TypeScript collision, combat, and RNG packages inside Node/Bun.
   - Clients send signed intents (`MoveIntent`, `AbilityIntent`); server runs 20 Hz tick (`< 50 ms` budget for 250+ concurrent players per zone), validates bounds/cooldowns, broadcasts delta state snapshots over WebSockets / WebTransport.
2. **Client Prediction, Interpolation & AOI Filtering**:
   - `useNetworkState(key, initial)` + spatial grid **Area of Interest (AOI)** culling so large towns only stream entities within view radius.
   - One-command local multi-client harness (`mochi dev --multiplayer --bots 8 --latency 80ms`) + DB persistence connectors (PostgreSQL, Redis, Supabase).

---

### Track G — Public Mochi Hub Registry & Production Quality Gates

1. **Public Mochi Hub Service & Security Pipeline**:
   - Stand up public package index syncing NPM packages tagged `mochi-plugin` with `mochi-plugin.json` validation, automated static AST capability scanning (verifying network/storage/payment permissions), Verified vs Community badges, and automatic plugin `llms.txt` merging on `mochi add`.
2. **Automated `v1.0.0` Release Exit Gates (Hard Metrics)**:
   - **Performance Benchmark CI**: Automated Chromium benchmark enforcing locked `>= 60 FPS` and `<= 16.6 ms` P95 frame time with 50 animated sprites, shadows, bloom, and dynamic lighting on headless SwiftShader/GPU runners.
   - **Bundle Budget Check (`size-limit`)**: Enforce `<= 120 KB` gzipped core runtime (`mochijs`) with tree-shaking checks verifying unused modules add `0 KB`.
   - **Cross-Browser WebGPU/WebGL2 Visual Regression Suite**: Playwright matrix across Chrome, Firefox, Edge, and WebKit comparing deterministic framebuffer screenshots.
   - **Two Flagship Reference Demos**: Open-source _Harbor Town 2.5D RPG_ slice and _Chrono Board Tactics_ multiplayer reference game exercising every v1.0.0 module end-to-end.

---

## 3. Recommended Execution Milestones (`v0.2` → `v1.0.0`)

1. **`v0.2` — Simulation & Physics Core**: Fixed timestep loop, `useCollision` spatial grid, `ActionMap` input buffering, `board-turn` starter template, `AudioAdapter` loop points + mixer buses.
2. **`v0.3` — Instanced Renderer & Asset Pipeline**: Instanced sprite batching, texture atlasing, `.aseprite` importer, WebGPU backend prototype, chunked `@mochi/tilemap` + LDtk/Tiled importers.
3. **`v0.4 – v0.5` — Studio Visual Authoring & 2.5D Diorama**: `<Camera25D>`, `<Prop3D>`, shadows, AST-safe Studio sync, visual Map Editor, Story Writer, Data Tables, signed Windows + macOS + Linux installers.
4. **`v0.6 – v0.8` — Combat & Authoritative Multiplayer**: `@mochi/combat` deterministic rule engine, `@mochi/net` + `@mochi/server` AOI/prediction runtime, `mochi dev --multiplayer`.
5. **`v0.9 – v1.0.0` — Public Ecosystem & Hardening**: Live Mochi Hub web registry + static permission verifier, flagship RPG + Tactical Board demos, bundle/FPS CI gates, and SemVer `1.0.0` stability freeze.
