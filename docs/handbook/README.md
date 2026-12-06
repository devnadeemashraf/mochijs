# MochiJS Handbook

This handbook follows the **Diátaxis** documentation architecture (`Tutorials`, `How-To Guides`, `Explanations`, `Reference`) used by Rust, Django, Godot, and Svelte. Every shipped feature belongs in exactly one quadrant below.

---

## Quick Navigation

- **Want to learn step by step?** Jump to [1. Tutorials](#1-tutorials-learning-oriented)
- **Want to solve a concrete task?** Jump to [2. How-To Guides](#2-how-to-guides-task-oriented)
- **Want to understand the internals?** Jump to [3. Explanations](#3-explanations-understanding-oriented)
- **Need exact props, hooks, CLI flags, or error codes?** Jump to [4. Technical Reference](#4-technical-reference)

---

## 1. Tutorials (Learning-Oriented)

### Tutorial A — Your First React-Style Game in 5 Minutes (`blank`)

MochiJS began as an exploration of **how React works internally**—reconciliation, props, hooks, and component composition—applied to rendering 60–120 FPS 2D/2.5D worlds instead of DOM nodes.

1. Scaffold a minimal Hello World project:
   ```bash
   npx create-mochi-app hello-mochi --template blank
   cd hello-mochi
   npm run dev
   ```
2. Open `src/scenes/MainScene.tsx` in VS Code and inspect the scene tree:
   ```tsx
   import { Camera2D, Entity, Hud, Scene, Sprite, Text } from 'mochijs';
   import { Sprites } from '@mochi/workspace';

   export function MainScene() {
     return (
       <Scene name="main">
         <Camera2D x={0} y={0} />
         <Entity id="mochi-mascot" x={0} y={0}>
           <Sprite src={'/' + Sprites.Mochi.path} width={64} height={64} />
         </Entity>
         <Text text="Hello, MochiJS!" x={0} y={-110} color="#f8fafc" fontSize={24} />
         <Hud>
           <div>Press F2 for Mochi DevTools</div>
         </Hud>
       </Scene>
     );
   }
   ```
3. Notice `Sprites.Mochi.path` comes from `@mochi/typegen` (`.mochi/workspace.ts`) automatically as you save assets.

### Tutorial B — Starter Worlds (`grid-4dir` & `8dir`)

- **Pokémon-Style 4-Directional Grid RPG (`--template grid-4dir`):** Tile-locked movement with turn-in-place delay on brief key taps, immediate turn-and-step when holding a direction, warm `<PointLight>`, `<Environment>` bloom/vignette, retro `<ShaderPass preset="crt-retro" />`, procedural `.wav` soundtrack + SFX, and pause/mute `<MenuHud>`.
- **8-Directional Smooth Action (`--template 8dir`):** Normalized diagonal velocity (`normalizeInputAxes`), smooth camera follow, atmospheric shader/lighting rig, and audio controls.

### Tutorial C — Adding Your First Community Plugin (`@community/mochi-animated-text`)

```bash
npx mochi hub search animate
npx mochi add @community/mochi-animated-text
```

Then mount `<AnimatedText />` in `src/scenes/MainScene.tsx`:

```tsx
import { AnimatedText } from '@community/mochi-animated-text';

<AnimatedText text="Level Clear!" effect="wave" speed={4} y={-110} />;
```

---

## 2. How-To Guides (Task-Oriented)

### How to Animate at 60–120 FPS Without Reconciler Stalls

Create lock-free `Signal`s with `useSignal()` and update `.value` inside `useFrame((dt) => ...)`:

```tsx
const playerX = useSignal(0);
const input = useInput();

useFrame((dt) => {
  playerX.value += input.getAxis('KeyA', 'KeyD') * 160 * dt;
});

return <Entity x={playerX}>...</Entity>;
```

Calling structural `useState` setters inside `useFrame` is blocked by `@mochi/eslint-plugin` (`mochi/no-structural-state-in-frame`).

### How to Work With Mochi Studio + VS Code Together

Mochi Studio follows Unity/Unreal/Godot separation without embedding a duplicate code editor inside Studio:

1. Open **Mochi Studio** (`npx mochi studio` or `Mochi Studio.exe` on Windows).
2. Use **Create New Project** + native folder **Browse** picker to choose a workspace parent directory.
3. Click **Play** to launch the interactive WebGL2/Canvas2D viewport; use **Hierarchy** to inspect `<World>`, `<Scene>`, `<Camera2D>`, `<ShaderPass>`, `<PointLight>`, and `<AudioSource>`.
4. Click **Edit Node in VS Code (Line N)** or **Open VSCode** for all TypeScript, folder, and shader edits, then click **Hot Reload** in Studio to sync types and update the running stage.
5. Click **Prepare for Release** to run the 5-step silent gate (`typegen`, `tsc --noEmit`, `eslint`, `mochi doctor`, Vite `dist/` bundle) and preview the production output.
6. Use **Updates** (`OtaModal`) in Studio to check, verify SHA-256 checksums, apply clean delta packages, and sweep staging caches automatically.

### How to Debug Like a Walk in the Park

- **In-Browser DevTools (`F2` or `` ` ``):** Inspect live FPS, draw calls, structural commit count, toggle **Pause / Step +1 Frame**, view entity bounds gizmos, and click `vscode://file/...` source links on any node.
- **Health Diagnostics:** Run `npx mochi doctor` to validate Node, TypeScript config, `@mochi/workspace`, plugins, and VS Code integration.
- **AI MCP Inspection:** Run `npx mochi dev --mcp` to expose scene hierarchy and runtime ticks over stdio JSON-RPC.

### How to Keep This Handbook Updated (Maintainer Rule)

Whenever a PR introduces or alters a component, CLI flag, Studio capability, plugin contract, or architectural boundary:

1. Update the corresponding Tutorial, How-To, or Reference table in this file.
2. Record user-visible changes under `## [Unreleased]` in [CHANGELOG.md](../../CHANGELOG.md).
3. Add an ADR under [docs/adr/](../adr/) if altering core runtime seams or state contracts.

---

## 3. Explanations (Understanding-Oriented)

- **Why React Mental Models?** Standard React reconciles a tree to DOM nodes. MochiJS replaces DOM mutations with scene graph node allocation + `Signal` subscriptions so developers leverage familiar JSX components while avoiding virtual DOM churn inside `requestAnimationFrame`. Read [docs/architecture.md](../architecture.md) and [ADR-0001](../adr/0001-custom-reconciler-and-signals.md).
- **Ports & Adapters (`v0.1.0`):** Decoupling rendering, clock stepping, keyboard input, audio, Hub registries, and Studio OS dialogs behind injected interfaces ensures every subsystem tests cleanly in milliseconds under Vitest ([ADR-0002](../adr/0002-ports-and-adapters-runtime.md)).
- **Shipped (`v0.1.0`) vs. Planned (`v1.0.0`):** `v0.1.0` ships the core TSX/Signal engine, WebGL2/Canvas2D/Headless backends, `blank`/`grid-4dir`/`8dir` starters, `@mochi/typegen`, `@mochi/hub`, Mochi Studio, `mochi-vscode`, and Windows Setup/CLI/OTA tooling. Native WebGPU, `board-turn` tactical template, fixed physics colliders, visual tilemap painting, story/combat modules, multiplayer (`@mochi/net`), and macOS/Linux binaries belong to [docs/roadmap-v1.0.0.md](../roadmap-v1.0.0.md).

---

## 4. Technical Reference

### Core JSX Primitives (`mochijs`)

| Component             | Role                                            | Common Props                                             |
| :-------------------- | :---------------------------------------------- | :------------------------------------------------------- |
| `<World>`             | Root engine configuration & background surface  | `width`, `height`, `backgroundColor`                     |
| `<Scene>`             | Active declarative game scene container         | `name`                                                   |
| `<Camera2D>`          | Viewport transform & zoom controller            | `x`, `y`, `zoom` (numbers or `Signal<number>`)           |
| `<Environment>`       | Ambient mood, bloom, and vignette post settings | `ambientColor`, `ambientIntensity`, `bloom`, `vignette`  |
| `<PointLight>`        | Additive 2D dynamic light emitter               | `x`, `y`, `radius`, `color`, `intensity`, `flicker`      |
| `<ShaderPass>`        | Full-screen WebGL2 post-processing shader stage | `preset` (`'crt-retro'`, etc.), `intensity`              |
| `<Entity>`            | Grouped transform container for game objects    | `id`, `x`, `y`, `rotation`, `scaleX`, `scaleY`, `zIndex` |
| `<Sprite>`            | Textured/SVG quad renderer                      | `src`, `width`, `height`, `x`, `y`, `alpha`, `zIndex`    |
| `<Rect>` / `<Circle>` | Primitive vector geometry                       | `width`/`height` or `radius`, `color`, `zIndex`          |
| `<Text>`              | Canvas vector text primitive                    | `text`, `x`, `y`, `color`, `fontSize`, `zIndex`          |
| `<AudioSource>`       | Declarative audio playback source               | `src`, `loop`, `autoPlay`, `volume`                      |
| `<Hud>`               | DOM overlay anchored cleanly above the stage    | `children`                                               |

### Core Hooks (`mochijs`)

| Hook                    | Purpose                                                                         |
| :---------------------- | :------------------------------------------------------------------------------ |
| `useSignal(initial)`    | Allocates a lock-free mutable signal usable directly inside JSX transform props |
| `useFrame(callback)`    | Registers per-frame callback receiving `dt` (seconds) and elapsed time          |
| `useInput()`            | Reads live keyboard/virtual axes cleanly inside frame callbacks                 |
| `useGridMovement(opts)` | 4-directional Pokémon-style tile stepper with turn delay & collision callback   |
| `useAudio()`            | Plays BGM/SFX and exposes mute/volume toggles                                   |
| `useEngine()`           | Accesses runtime controls (pause, resume, ticks, diagnostics)                   |
| `useScene()`            | Reads active scene metadata & transitions                                       |

### CLI Commands (`npx mochi ...`)

| Command                                                           | Action                                                                   |
| :---------------------------------------------------------------- | :----------------------------------------------------------------------- |
| `npx create-mochi-app <name> --template <blank\|grid-4dir\|8dir>` | Scaffold runnable workspace (`--local` for monorepo/portable mode)       |
| `npx mochi studio [--open\|--no-open] [--dir <path>]`             | Launch Mochi Studio visual Game Editor                                   |
| `npx mochi dev [--mcp] [--port <n>]`                              | Run Vite HMR + sub-150ms typegen (`--mcp` starts stdio MCP bridge)       |
| `npx mochi build`                                                 | Compile production static bundle into `dist/`                            |
| `npx mochi hub search <query>`                                    | Search Mochi Hub plugin catalog (`--json`)                               |
| `npx mochi add <plugin>`                                          | Install plugin, wire `mochi.config.ts`, update `.mochi/llms-plugins.txt` |
| `npx mochi doctor`                                                | Audit Node, TypeScript, `@mochi/workspace`, plugins, and VS Code setup   |
| `npx mochi typegen`                                               | Regenerate `.mochi/workspace.ts` and `.mochi/workspace.json`             |
| `npx mochi llms [--full]`                                         | Print bundled AI reference specifications                                |

### Error Code Prefixes (`MochiError`)

| Prefix     | Subsystem                                                       |
| :--------- | :-------------------------------------------------------------- |
| `MOCHI_E*` | Core runtime, engine lifecycle, reconciler, rendering           |
| `MOCHI_C*` | CLI scaffolding, npm/pnpm package installs, invalid templates   |
| `MOCHI_H*` | Mochi Hub catalog & plugin manifest resolution                  |
| `MOCHI_T*` | Workspace typegen & asset indexing                              |
| `MOCHI_S*` | Mochi Studio API routes, workspace validation, path security    |
| `MOCHI_O*` | Studio OTA updater, SHA-256 verification, ZIP extraction safety |
