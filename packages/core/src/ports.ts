/** Viewport dimensions and camera projection applied to a render pass. */
export interface RenderViewport {
  width: number;
  height: number;
  cameraX: number;
  cameraY: number;
  zoom: number;
}

/** Rectangle draw instruction. */
export interface RectCommand {
  kind: 'rect';
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  alpha?: number;
  rotation?: number;
  zIndex?: number;
}

/** Circle draw instruction. */
export interface CircleCommand {
  kind: 'circle';
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha?: number;
  zIndex?: number;
}

/** Sprite draw instruction. */
export interface SpriteCommand {
  kind: 'sprite';
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tint?: string;
  alpha?: number;
  rotation?: number;
  zIndex?: number;
}

/** Canvas text draw instruction. */
export interface TextCommand {
  kind: 'text';
  text: string;
  x: number;
  y: number;
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  align?: 'left' | 'center' | 'right';
  alpha?: number;
  zIndex?: number;
}

/** Line gizmo draw instruction. */
export interface LineCommand {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  lineWidth?: number;
  zIndex?: number;
}

/** Union of all primitive draw commands submitted to a {@link RenderBackend}. */
export type DrawCommand = RectCommand | CircleCommand | SpriteCommand | TextCommand | LineCommand;

/** Per-frame rendering telemetry returned by {@link RenderBackend.getStats}. */
export interface RenderStats {
  backend: 'webgl2' | 'canvas2d' | 'headless';
  drawCalls: number;
  width: number;
  height: number;
}

/** Built-in level post-processing shader presets. */
export type ShaderPreset = 'none' | 'diorama-glow' | 'crt-retro' | 'aurora-ripple';

/** World-space point light source evaluated per pixel in the lighting pass. */
export interface PointLightState {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: string;
  readonly intensity: number;
}

/** Per-frame level atmosphere, lighting, and post-processing shader configuration. */
export interface FrameLightingState {
  readonly ambientColor: string;
  readonly ambientIntensity: number;
  readonly bloom: number;
  readonly vignette: number;
  readonly shaderPreset: ShaderPreset;
  readonly shaderIntensity: number;
  readonly elapsedSeconds: number;
  readonly lights: readonly PointLightState[];
}

/** Default neutral unlit frame state when no `<Environment>` or `<PointLight>` is mounted. */
export const DEFAULT_FRAME_LIGHTING: FrameLightingState = {
  ambientColor: '#ffffff',
  ambientIntensity: 1,
  bloom: 0,
  vignette: 0,
  shaderPreset: 'none',
  shaderIntensity: 0,
  elapsedSeconds: 0,
  lights: [],
};

/** Port seam for rendering Mochi scene primitives across GPU, Canvas2D, and headless tests. */
export interface RenderBackend {
  readonly name: 'webgl2' | 'canvas2d' | 'headless';
  beginFrame(viewport: RenderViewport, clearColor: string, lighting?: FrameLightingState): void;
  submit(command: DrawCommand): void;
  endFrame(): void;
  resize(width: number, height: number): void;
  getStats(): RenderStats;
  dispose(): void;
}

/** Callback invoked by a {@link ClockAdapter} on each simulation step (dt in seconds). */
export type ClockTickHandler = (dtSeconds: number) => void;

/** Port seam for driving engine frame timing (RAF in browser, manual steps in tests/debugger). */
export interface ClockAdapter {
  start(onTick: ClockTickHandler): void;
  stop(): void;
  step(dtSeconds?: number): void;
  isRunning(): boolean;
  dispose(): void;
}

/** Snapshot of pointer position and button state in canvas coordinates. */
export interface PointerSnapshot {
  x: number;
  y: number;
  isDown: boolean;
}

/** Port seam for reading keyboard, directional axes, and pointer state. */
export interface InputAdapter {
  isKeyDown(code: string): boolean;
  wasKeyPressed(code: string): boolean;
  getAxis(negativeKey: string, positiveKey: string): number;
  getPointer(): PointerSnapshot;
  beginFrame(): void;
  endFrame(): void;
  dispose(): void;
}

import type { ReadonlySignal } from './signals.js';

/** Descriptor for an HTML/DOM overlay element mounted inside `<Hud>`. */
export interface OverlayVNode {
  tag: string;
  props: Record<string, unknown>;
  children: readonly OverlayChild[];
}

/** Valid child inside an overlay tree. */
export type OverlayChild = OverlayVNode | string | number | ReadonlySignal<string | number>;

/** Port seam for mounting `<Hud>` overlay nodes over the game canvas or in headless tests. */
export interface OverlayAdapter {
  commit(nodes: readonly OverlayChild[]): void;
  serializeText(): string;
  dispose(): void;
}

/** Options accepted by {@link AudioAdapter.playMusic}. */
export interface AudioPlayOptions {
  readonly loop?: boolean;
  readonly volume?: number;
}

/** Snapshot of active audio mixer state exposed in engine telemetry and DevTools. */
export interface AudioStateSnapshot {
  readonly muted: boolean;
  readonly masterVolume: number;
  readonly activeTrack?: string;
  readonly unlocked: boolean;
}

/** Port seam for playing background music and sound effects across Web Audio and headless tests. */
export interface AudioAdapter {
  playMusic(src: string, options?: AudioPlayOptions): Promise<void>;
  stopMusic(): void;
  playSfx(src: string, options?: { readonly volume?: number }): Promise<void>;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  setMasterVolume(volume: number): void;
  getMasterVolume(): number;
  isUnlocked(): boolean;
  getState(): AudioStateSnapshot;
  subscribe(listener: (state: AudioStateSnapshot) => void): () => void;
  dispose(): void;
}

/** Engine lifecycle control surface exposed to components via `useEngine()`. */
export interface EngineControl {
  pause(): void;
  resume(): void;
  isRunning(): boolean;
  step(dtSeconds?: number): void;
  setGizmos(enabled: boolean): void;
  subscribeStatus(listener: (running: boolean) => void): () => void;
}
