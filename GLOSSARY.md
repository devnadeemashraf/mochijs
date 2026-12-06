# MochiJS Domain Glossary

Canonical language for the MochiJS game engine, developer tooling, and plugin ecosystem. Every package, test, error message, and doc uses these terms consistently.

## Runtime & Scene Model

**Engine**:
The top-level runtime coordinator that owns the `FrameClock`, `Reconciler`, `RenderBackend`, `InputState`, `PluginHost`, and `DiagnosticsBus`.
_Avoid_: GameLoopManager, AppRunner, ContextController

**World**:
The root declarative container (`<World>`) representing a playable simulation space, its coordinate unit (`tileSize`), and active child scenes or entities.
_Avoid_: Stage, RootCanvas, LevelContainer

**Scene**:
A named, mountable subtree (`<Scene>`) inside a `World` representing a discrete screen, map, or additive overlay.
_Avoid_: Screen, View, Page

**Entity**:
An object placed inside a `World` or `Scene` with a transform (`x`, `y`, optional `z`/rotation/scale) and child visuals or behaviors.
_Avoid_: GameObject, ActorInstance, NodeObj

**Signal**:
A lock-free mutable reactive value (`Signal<T>`) representing **Transient Frame State** (positions, velocities, animation phase) that updates inside `useFrame` without triggering structural reconciliation.
_Avoid_: ReactiveRef, FrameState,ObservableValue

**Structural State**:
Tree membership, component mounting, scene swaps, and static configuration managed declaratively via JSX reconciliation outside per-frame ticks.
_Avoid_: SceneData, StaticState

**Transient Frame State**:
Per-frame continuous values (`x`, `y`, `dt`, animation timers, uniforms) updated via `Signal` or refs inside `useFrame` with zero tree re-renders.
_Avoid_: RenderState, TickProps

**FrameClock**:
The time-stepping adapter that drives simulation ticks (`dt`, `elapsed`, `frameCount`) and supports pause, resume, and single-frame stepping.
_Avoid_: Ticker, TimerLoop

**RenderBackend**:
The adapter behind the renderer seam (`WebGL2RenderBackend`, `Canvas2DRenderBackend`, `HeadlessRenderBackend`) that translates a `RenderList` into pixels or test snapshots.
_Avoid_: CanvasDriver, GraphicsContext

**Hud**:
The HTML/CSS overlay layer (`<Hud>`) synchronized above the game canvas for accessible typography, menus, and debug panels.
_Avoid_: DomLayer, UIOverlayRoot

## Tooling, Diagnostics & Ecosystem

**WorkspaceIndex**:
The generated metadata graph (`.mochi/workspace.ts` and `.mochi/workspace.json`) indexing scenes, sprites, maps, and audio into `@mochi/workspace` for compile-time validation.
_Avoid_: AssetManifest, ProjectIndex

**DiagnosticsBus**:
The structured event stream recording frame timings, structural commits, plugin timings, HMR reloads, and prescriptive `MochiError` events for DevTools, CLI, and MCP inspection.
_Avoid_: Logger, DebugStream, EventBus

**PluginManifest**:
The validated `mochi-plugin.json` descriptor declaring a plugin's id, version, verification tier, engine compatibility, capabilities (`permissions`), and entry surfaces.
_Avoid_: ExtensionConfig, AddonSpec

**HubRegistry**:
The adapter seam (`LocalCatalogAdapter`, `HttpRegistryAdapter`) through which the CLI and Studio/DevTools discover, inspect, and resolve community plugins.
_Avoid_: MarketplaceClient, StoreAPI
