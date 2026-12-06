export { MochiError, defineMochiPlugin } from '@mochi/plugin-sdk';
export type {
  MochiPlugin,
  MochiPluginHooks,
  PluginFrameContext,
  PluginManifest,
  PluginPermission,
  PluginRuntimeContext,
  PluginTier,
} from '@mochi/plugin-sdk';

export { createSignal, computed, isSignal, resolveSignal } from './signals.js';
export type { MaybeSignal, ReadonlySignal, Signal } from './signals.js';

export { DiagnosticsBus } from './diagnostics.js';
export type {
  DiagnosticCategory,
  DiagnosticEvent,
  DiagnosticInput,
  DiagnosticSeverity,
} from './diagnostics.js';

export type {
  AudioAdapter,
  AudioPlayOptions,
  AudioStateSnapshot,
  CircleCommand,
  ClockAdapter,
  ClockTickHandler,
  DrawCommand,
  EngineControl,
  FrameLightingState,
  InputAdapter,
  LineCommand,
  OverlayAdapter,
  OverlayChild,
  OverlayVNode,
  PointLightState,
  PointerSnapshot,
  RectCommand,
  RenderBackend,
  RenderStats,
  RenderViewport,
  ShaderPreset,
  SpriteCommand,
  TextCommand,
} from './ports.js';

export { HeadlessAudioAdapter, WebAudioAdapter } from './adapters/audio.js';
export type { RecordedMusicTrack, RecordedSfxPlay } from './adapters/audio.js';
export { BrowserRafClock, ManualClock } from './adapters/clock.js';
export { DomInputAdapter, VirtualInputAdapter } from './adapters/input.js';
export {
  Canvas2DRenderBackend,
  HeadlessRenderBackend,
  WebGL2RenderBackend,
  createAutoRenderBackend,
} from './adapters/renderer.js';
export type { HeadlessFrameSnapshot } from './adapters/renderer.js';
export { DomOverlayAdapter, HeadlessOverlayAdapter } from './adapters/overlay.js';

export { Fragment, isMochiElement } from './jsx.js';
export type {
  HtmlElementProps,
  JSX,
  MochiChild,
  MochiComponent,
  MochiElement,
  MochiKey,
} from './jsx.js';
export { jsx, jsxs, jsxDEV } from './jsx-runtime.js';

export {
  HudContext,
  MochiReconciler,
  SceneControllerContext,
  createContext,
  useAudio,
  useCallback,
  useContext,
  useDiagnostics,
  useEffect,
  useEngine,
  useFrame,
  useInput,
  useMemo,
  usePostFrameScheduler,
  useRef,
  useScene,
  useSignal,
  useState,
} from './reconciler.js';
export type {
  FrameCallback,
  MochiContext,
  ReconcilerServices,
  SceneController,
} from './reconciler.js';

export { createGridMovement, normalizeInputAxes, useGridMovement } from './movement.js';
export type { CardinalDirection, GridMovementController, GridMovementOptions } from './movement.js';

export {
  AudioSource,
  Camera2D,
  Circle,
  Entity,
  Environment,
  Hud,
  PointLight,
  Rect,
  Scene,
  ShaderPass,
  Sprite,
  Text,
  World,
} from './components.js';
export type {
  AudioSourceProps,
  Camera2DProps,
  CircleProps,
  EntityProps,
  EnvironmentProps,
  HudProps,
  PointLightProps,
  RectProps,
  SceneProps,
  ShaderPassProps,
  SpriteProps,
  TextProps,
  WorldProps,
} from './components.js';

export { attachDevToolsOverlay } from './devtools.js';
export type { DevToolsHubListing } from './devtools.js';

export { MOCHI_ENGINE_VERSION, createEngine, mountGame } from './engine.js';
export type {
  CreateEngineOptions,
  EngineSnapshot,
  MochiEngine,
  MountGameOptions,
  MountedGameHandle,
  PluginMetricSnapshot,
} from './engine.js';
export type { SerializedSceneNode } from './scene-graph.js';
