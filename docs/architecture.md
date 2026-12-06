# MochiJS System Architecture

**Core Idea:** MochiJS was built to learn and demystify how React works—applied to building real 2D & 2.5D web games. If you understand React components, props, hooks, and JSX composition, you already understand how a MochiJS game is structured.

---

## 1. Why React Architecture Fits Games (And Where It Usually Breaks)

Traditional React reconciles a tree to the DOM whenever state changes. If a game calls `setState` on every `requestAnimationFrame` tick (60–120 times per second), virtual-DOM tree allocation causes GC pauses and dropped frames.

MochiJS preserves React's mental model while solving the 60–120 FPS bottleneck through **Strict State Separation** ([ADR-0001](./adr/0001-custom-reconciler-and-signals.md)):

```text
+-------------------------------------------------------------------+
|  Declarative JSX Scene Graph  (Structural State — changes rarely) |
|  <World> -> <Scene> -> <Entity> / <PointLight> / <AudioSource>    |
+---------------------------------+---------------------------------+
                                  | Mount / Unmount / Structural Diff
                                  v
+-------------------------------------------------------------------+
|  Zero-Stall Signal Graph      (Transient State — 60-120 FPS hot)  |
|  useSignal(x) + useFrame(dt) -> mutates transform/uniform directly|
+---------------------------------+---------------------------------+
                                  | Bound Port Dispatch
                                  v
+-------------------------------------------------------------------+
|  Pluggable Adapter Backends                                       |
|  RenderBackend (WebGL2/Canvas2D/Headless) | Clock | Input | Audio |
+-------------------------------------------------------------------+
```

1. **Structural State** mounts scenes, swaps levels, spawns menus, or adds entities via our custom TSX reconciler (`packages/core/src/reconciler.ts`).
2. **Transient Frame State** runs inside `useFrame((dt) => ...)` mutating lock-free `Signal<T>` containers (`packages/core/src/signals.ts`), updating WebGL2/Canvas2D positions, shaders, cameras, and animations with **zero tree re-renders**.
3. **Compile-Time + Runtime Guardrails:** `@mochi/eslint-plugin` flags structural `useState` setters inside `useFrame` before code ever hits the browser.

---

## 2. Hexagonal Port & Adapter Seams

Every platform interaction sits behind an injected port ([ADR-0002](./adr/0002-ports-and-adapters-runtime.md)) so the entire engine runs identically inside Chrome/Edge browsers, Electron Windows desktop shells, and sub-millisecond headless Vitest suites:

| Port Interface        | Production Adapter                             | Headless / Test Adapter                          |
| :-------------------- | :--------------------------------------------- | :----------------------------------------------- |
| `ClockAdapter`        | `BrowserRafClock`                              | `ManualClock` (`engine.tick(ms)`)                |
| `RenderBackend`       | `WebGL2RenderBackend`, `Canvas2DRenderBackend` | `HeadlessRenderBackend` (draw command log)       |
| `InputAdapter`        | `KeyboardInputAdapter`                         | `VirtualInputAdapter` (synthetic key/axis press) |
| `AudioAdapter`        | Web Audio API mixer                            | Headless no-op capture                           |
| `OverlayAdapter`      | DOM `<Hud>` + `F2` DevTools                    | No-op / test inspector                           |
| `HubRegistry`         | `HttpRegistryAdapter`                          | `LocalCatalogAdapter`                            |
| `StudioWorkspacePort` | `createCliStudioWorkspacePort`                 | Stub filesystem / HTTP adapters                  |

---

## 3. Text-First Workspace & Sub-150ms Typegen (`@mochi/typegen`)

Unlike desktop engines that lock levels inside opaque binary files, MochiJS workspaces are 100% version-controllable text + open assets ([ADR-0003](./adr/0003-text-workspace-and-typegen.md)):

- Dropping a sprite into `assets/sprites/hero.svg`, map JSON into `assets/maps/town.json`, or audio `.wav` into `assets/audio/` automatically regenerates `.mochi/workspace.ts` (`Sprites.*`, `Maps.*`, `Audio.*`, `Scenes.*`).
- Both **VS Code** (`mochi-vscode`) and **AI agents** (`mochi dev --mcp`, `llms.txt`) consume the exact same generated workspace contract—eliminating broken string-path typos.

---

## 4. Dual-Tool Studio & VS Code Workflow

Inspired by Unity, Unreal, and Godot, without cluttering the game editor with a half-baked text editor:

- **Mochi Studio (`@mochi/studio` + `@mochi/desktop`):** Launches projects silently via SSE progress streams, previews rendered scenes/shaders/audio, inspects parsed JSX Scene Hierarchy (`World`, `Scene`, `Camera2D`, `Environment`, `ShaderPass`, `PointLight`, `AudioSource`), installs Mochi Hub plugins, verifies 5-step release readiness, and applies clean SHA-256 verified OTA updates.
- **VS Code (`mochi-vscode`):** Owns strictly all file navigation, TypeScript coding, shader edits, and folder structure—jump-linked directly from any node inside Studio (`Edit Node in VS Code (Line N)`) or DevTools (`F2`).

---

## 5. Strict Monorepo Dependency DAG

```text
@mochi/plugin-sdk  (zero workspace dependencies)
   ├── mochijs (@mochi/core)
   ├── @mochi/typegen
   ├── @mochi/hub
   ├── @mochi/eslint-plugin
   └── @mochi/studio (+ @mochi/typegen, @mochi/hub)
          └── @mochi/cli (+ mochijs)
                 ├── @mochi/desktop (+ @mochi/studio, @mochi/plugin-sdk)
                 └── create-mochi-app
mochi-vscode (+ @mochi/typegen, @mochi/hub)
@community/mochi-animated-text (+ @mochi/plugin-sdk, peer mochijs)
```

Enforced continuously via TypeScript project references and `.gortex.yaml` boundary rules.
