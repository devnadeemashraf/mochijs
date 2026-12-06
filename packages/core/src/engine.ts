import type { MochiPlugin, PluginRuntimeContext } from '@mochi/plugin-sdk';
import { MochiError } from '@mochi/plugin-sdk';
import { HeadlessAudioAdapter, WebAudioAdapter } from './adapters/audio.js';
import { BrowserRafClock } from './adapters/clock.js';
import { DomInputAdapter } from './adapters/input.js';
import { DomOverlayAdapter } from './adapters/overlay.js';
import { createAutoRenderBackend } from './adapters/renderer.js';
import { DiagnosticsBus } from './diagnostics.js';
import type { MochiElement } from './jsx.js';
import type {
  AudioAdapter,
  AudioStateSnapshot,
  ClockAdapter,
  InputAdapter,
  OverlayAdapter,
  RenderBackend,
  RenderStats,
} from './ports.js';
import { MochiReconciler } from './reconciler.js';
import {
  type SceneGraphNode,
  type SerializedSceneNode,
  collectHudOverlayNodes,
  renderSceneGraph,
  serializeSceneGraph,
} from './scene-graph.js';

/** Current MochiJS core runtime version. */
export const MOCHI_ENGINE_VERSION = '0.1.0';

/** Telemetry recorded per loaded plugin. */
export interface PluginMetricSnapshot {
  readonly name: string;
  readonly version: string;
  readonly tier: string;
  readonly permissions: readonly string[];
  readonly lastHookMs: number;
  readonly devPanel?: {
    title: string;
    summary: string;
    state?: Record<string, unknown>;
  };
}

/** Live snapshot exposed by {@link MochiEngine.inspect} for DevTools, tests, and MCP. */
export interface EngineSnapshot {
  readonly version: string;
  readonly running: boolean;
  readonly frameCount: number;
  readonly elapsedSeconds: number;
  readonly lastFrameMs: number;
  readonly fps: number;
  readonly structuralCommits: number;
  readonly showGizmos: boolean;
  readonly audio: AudioStateSnapshot;
  readonly renderStats: RenderStats;
  readonly sceneTree: readonly SerializedSceneNode[];
  readonly plugins: readonly PluginMetricSnapshot[];
}

/** Options accepted by {@link createEngine}. */
export interface CreateEngineOptions {
  clock?: ClockAdapter;
  renderer?: RenderBackend;
  input?: InputAdapter;
  overlay?: OverlayAdapter;
  audio?: AudioAdapter;
  diagnostics?: DiagnosticsBus;
  plugins?: readonly MochiPlugin[];
  showGizmos?: boolean;
}

/** Public control interface of a running MochiJS {@link createEngine} instance. */
export interface MochiEngine {
  readonly diagnostics: DiagnosticsBus;
  readonly input: InputAdapter;
  readonly clock: ClockAdapter;
  readonly renderer: RenderBackend;
  readonly audio: AudioAdapter;
  mount(element: MochiElement): void;
  hotUpdate(element: MochiElement): void;
  start(): Promise<void>;
  pause(): void;
  resume(): void;
  step(dtSeconds?: number): void;
  setGizmos(enabled: boolean): void;
  registerPlugin(plugin: MochiPlugin): Promise<void>;
  inspect(): EngineSnapshot;
  subscribeFrame(listener: (snapshot: EngineSnapshot) => void): () => void;
  dispose(): Promise<void>;
}

interface RegisteredPluginRecord {
  readonly plugin: MochiPlugin;
  readonly context: PluginRuntimeContext;
  initialized: boolean;
  lastHookMs: number;
}

/**
 * Creates a MochiJS {@link MochiEngine} wired with explicit clock, render, input,
 * overlay, and plugin ports.
 */
export function createEngine(options: CreateEngineOptions = {}): MochiEngine {
  const diagnostics = options.diagnostics ?? new DiagnosticsBus();
  const clock = options.clock ?? new BrowserRafClock();
  const input = options.input ?? {
    isKeyDown: () => false,
    wasKeyPressed: () => false,
    getAxis: () => 0,
    getPointer: () => ({ x: 0, y: 0, isDown: false }),
    beginFrame: () => {},
    endFrame: () => {},
    dispose: () => {},
  };
  const overlay = options.overlay ?? {
    commit: () => {},
    serializeText: () => '',
    dispose: () => {},
  };
  const audio = options.audio ?? new HeadlessAudioAdapter();
  const statusListeners = new Set<(running: boolean) => void>();
  const notifyStatus = (running: boolean): void => {
    for (const listener of statusListeners) listener(running);
  };
  const renderer = options.renderer;
  if (!renderer) {
    throw new MochiError({
      code: 'MOCHI_E100_MISSING_RENDERER',
      message: 'createEngine() requires a RenderBackend adapter.',
      hint: 'Pass HeadlessRenderBackend in Node tests, or use mountGame(container, App) in the browser.',
    });
  }

  let inFrameTick = false;
  let frameCount = 0;
  let elapsedSeconds = 0;
  let lastFrameMs = 0;
  let fps = 0;
  let showGizmos = options.showGizmos ?? false;
  let disposed = false;
  let started = false;
  let sceneRoots: SceneGraphNode[] = [];
  const postFrameQueue: Array<() => void> = [];
  const frameListeners = new Set<(snapshot: EngineSnapshot) => void>();
  const pluginStateStore = new Map<string, unknown>();
  const registeredPlugins: RegisteredPluginRecord[] = [];

  const pluginDiagnosticsUnsubs: Array<() => void> = [];

  const createPluginContext = (pluginName: string): PluginRuntimeContext => ({
    engineVersion: MOCHI_ENGINE_VERSION,
    diagnostics: {
      emit: (event) => {
        diagnostics.emit({
          severity: 'info',
          category: 'plugin',
          code: `PLUGIN_${event.type.toUpperCase()}`,
          message: `[${pluginName}] ${event.message}`,
          ...(event.data !== undefined ? { data: event.data } : {}),
        });
      },
      subscribe: (listener, options) => {
        if (options?.replay) {
          for (const past of diagnostics.getEvents()) {
            listener({
              code: past.code,
              message: past.message,
              ...(past.data !== undefined ? { data: past.data } : {}),
            });
          }
        }
        const unsub = diagnostics.subscribe((ev) => {
          listener({
            code: ev.code,
            message: ev.message,
            ...(ev.data !== undefined ? { data: ev.data } : {}),
          });
        });
        pluginDiagnosticsUnsubs.push(unsub);
        return unsub;
      },
    },
    getState: <T>(key: string) => pluginStateStore.get(`${pluginName}:${key}`) as T | undefined,
    setState: <T>(key: string, value: T) => {
      pluginStateStore.set(`${pluginName}:${key}`, value);
    },
  });

  const reconciler = new MochiReconciler({
    diagnostics,
    input,
    audio,
    engineControl: {
      pause: () => engine.pause(),
      resume: () => engine.resume(),
      isRunning: () => clock.isRunning(),
      step: (dtSeconds?: number) => engine.step(dtSeconds),
      setGizmos: (enabled: boolean) => engine.setGizmos(enabled),
      subscribeStatus: (listener: (running: boolean) => void) => {
        statusListeners.add(listener);
        return () => {
          statusListeners.delete(listener);
        };
      },
    },
    isInFrameTick: () => inFrameTick,
    schedulePostFrame: (task) => {
      postFrameQueue.push(task);
    },
    onCommit: (roots, commitMs) => {
      sceneRoots = roots;
      overlay.commit(collectHudOverlayNodes(roots));
      diagnostics.emit({
        severity: 'info',
        category: 'reconciler',
        code: 'MOCHI_I101_COMMIT',
        message: `Committed scene graph in ${commitMs.toFixed(2)}ms`,
        data: { commitMs, totalCommits: reconciler.getStructuralCommitCount() },
      });
    },
  });

  const initPluginRecord = async (record: RegisteredPluginRecord): Promise<void> => {
    if (record.initialized) return;
    record.initialized = true;
    if (record.plugin.hooks?.init) {
      try {
        await record.plugin.hooks.init(record.context);
      } catch (err) {
        diagnostics.emit({
          severity: 'error',
          category: 'plugin',
          code: 'MOCHI_E301_PLUGIN_HOOK_ERROR',
          message: `Plugin ${record.plugin.manifest.name} failed in init: ${err instanceof Error ? err.message : String(err)}`,
          hint: 'Verify plugin initialization logic or inspect its mochi-plugin.json configuration.',
        });
      }
    }
    diagnostics.emit({
      severity: 'info',
      category: 'plugin',
      code: 'MOCHI_I200_PLUGIN_LOADED',
      message: `Loaded plugin ${record.plugin.manifest.name}@${record.plugin.manifest.version}`,
      data: {
        tier: record.plugin.manifest.tier,
        permissions: [...record.plugin.manifest.permissions],
      },
    });
  };

  for (const plugin of options.plugins ?? []) {
    registeredPlugins.push({
      plugin,
      context: createPluginContext(plugin.manifest.name),
      initialized: false,
      lastHookMs: 0,
    });
  }

  const runTick = (dtSeconds: number): void => {
    if (disposed) return;
    const frameStart = performance.now();
    frameCount++;
    elapsedSeconds += dtSeconds;
    diagnostics.setFrame(frameCount);
    input.beginFrame();

    // Execute plugin preUpdate hooks
    for (const record of registeredPlugins) {
      if (!record.plugin.hooks?.preUpdate) continue;
      const t0 = performance.now();
      try {
        record.plugin.hooks.preUpdate({
          ...record.context,
          dt: dtSeconds,
          elapsed: elapsedSeconds,
          frameCount,
        });
      } catch (err) {
        diagnostics.emit({
          severity: 'error',
          category: 'plugin',
          code: 'MOCHI_E301_PLUGIN_HOOK_ERROR',
          message: `Plugin ${record.plugin.manifest.name} failed in preUpdate: ${err instanceof Error ? err.message : String(err)}`,
          hint: 'Check plugin hook implementation or disable the plugin in mochi.config.ts.',
        });
      }
      record.lastHookMs = performance.now() - t0;
    }

    // Execute mounted component useFrame callbacks
    inFrameTick = true;
    try {
      const callbacks = reconciler.collectFrameCallbacks();
      for (const cb of callbacks) {
        cb(dtSeconds, elapsedSeconds, frameCount);
      }
    } finally {
      inFrameTick = false;
    }

    // Execute plugin postUpdate hooks
    for (const record of registeredPlugins) {
      if (!record.plugin.hooks?.postUpdate) continue;
      const t0 = performance.now();
      try {
        record.plugin.hooks.postUpdate({
          ...record.context,
          dt: dtSeconds,
          elapsed: elapsedSeconds,
          frameCount,
        });
      } catch (err) {
        diagnostics.emit({
          severity: 'error',
          category: 'plugin',
          code: 'MOCHI_E301_PLUGIN_HOOK_ERROR',
          message: `Plugin ${record.plugin.manifest.name} failed in postUpdate: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      record.lastHookMs += performance.now() - t0;
    }

    // Drain structural transitions queued safely during the frame (e.g. scene.transitionTo)
    if (postFrameQueue.length > 0) {
      const tasks = postFrameQueue.splice(0, postFrameQueue.length);
      for (const task of tasks) {
        task();
      }
    }
    reconciler.flush();

    renderSceneGraph(sceneRoots, renderer, showGizmos, elapsedSeconds);
    input.endFrame();

    lastFrameMs = performance.now() - frameStart;
    if (lastFrameMs > 16.67 && frameCount > 1) {
      diagnostics.emit({
        severity: 'warn',
        category: 'engine',
        code: 'MOCHI_W102_FRAME_BUDGET_EXCEEDED',
        message: `Frame #${frameCount} took ${lastFrameMs.toFixed(2)}ms (target 16.67ms for 60 FPS).`,
        hint: 'Check per-frame allocations or plugin preUpdate timings in Mochi DevTools.',
        data: { lastFrameMs: Number(lastFrameMs.toFixed(2)) },
      });
    }
    if (dtSeconds > 0) {
      fps = Math.round(1 / dtSeconds);
    }

    if (frameListeners.size > 0) {
      const snap = engine.inspect();
      for (const listener of frameListeners) {
        listener(snap);
      }
    }
  };

  const engine: MochiEngine = {
    diagnostics,
    input,
    clock,
    renderer,
    audio,

    mount(element: MochiElement): void {
      reconciler.mount(element);
      renderSceneGraph(sceneRoots, renderer, showGizmos, elapsedSeconds);
    },

    hotUpdate(element: MochiElement): void {
      reconciler.hotUpdate(element);
      renderSceneGraph(sceneRoots, renderer, showGizmos, elapsedSeconds);
    },

    async start(): Promise<void> {
      if (disposed || started) return;
      started = true;
      for (const record of registeredPlugins) {
        await initPluginRecord(record);
      }
      clock.start(runTick);
      notifyStatus(true);
      diagnostics.emit({
        severity: 'info',
        category: 'engine',
        code: 'MOCHI_I100_ENGINE_STARTED',
        message: `MochiJS v${MOCHI_ENGINE_VERSION} started (${renderer.name} backend).`,
      });
    },

    pause(): void {
      clock.stop();
      notifyStatus(false);
      diagnostics.emit({
        severity: 'info',
        category: 'clock',
        code: 'MOCHI_I103_PAUSED',
        message: `Simulation paused at frame ${frameCount}.`,
      });
    },

    resume(): void {
      if (disposed) return;
      clock.start(runTick);
      notifyStatus(true);
    },

    step(dtSeconds = 1 / 60): void {
      clock.stop();
      clock.start(runTick);
      clock.stop();
      notifyStatus(false);
      clock.step(dtSeconds);
    },

    setGizmos(enabled: boolean): void {
      showGizmos = enabled;
      renderSceneGraph(sceneRoots, renderer, showGizmos, elapsedSeconds);
    },

    async registerPlugin(plugin: MochiPlugin): Promise<void> {
      if (registeredPlugins.some((r) => r.plugin.manifest.name === plugin.manifest.name)) {
        return;
      }
      const record: RegisteredPluginRecord = {
        plugin,
        context: createPluginContext(plugin.manifest.name),
        initialized: false,
        lastHookMs: 0,
      };
      registeredPlugins.push(record);
      if (started) {
        await initPluginRecord(record);
      }
    },

    inspect(): EngineSnapshot {
      return {
        version: MOCHI_ENGINE_VERSION,
        running: clock.isRunning(),
        frameCount,
        elapsedSeconds,
        lastFrameMs,
        fps,
        structuralCommits: reconciler.getStructuralCommitCount(),
        showGizmos,
        audio: audio.getState(),
        renderStats: renderer.getStats(),
        sceneTree: serializeSceneGraph(sceneRoots),
        plugins: registeredPlugins.map((record) => ({
          name: record.plugin.manifest.name,
          version: record.plugin.manifest.version,
          tier: record.plugin.manifest.tier,
          permissions: record.plugin.manifest.permissions,
          lastHookMs: Number(record.lastHookMs.toFixed(3)),
          ...(record.plugin.devPanel
            ? {
                devPanel: {
                  title: record.plugin.devPanel.title,
                  summary: record.plugin.devPanel.summary,
                  ...(record.plugin.devPanel.inspect
                    ? { state: record.plugin.devPanel.inspect(record.context) }
                    : {}),
                },
              }
            : {}),
        })),
      };
    },

    subscribeFrame(listener: (snapshot: EngineSnapshot) => void): () => void {
      frameListeners.add(listener);
      return () => {
        frameListeners.delete(listener);
      };
    },

    async dispose(): Promise<void> {
      if (disposed) return;
      disposed = true;
      clock.dispose();
      reconciler.unmount();
      for (const record of registeredPlugins) {
        if (record.initialized && record.plugin.hooks?.dispose) {
          try {
            await record.plugin.hooks.dispose(record.context);
          } catch (err) {
            diagnostics.emit({
              severity: 'error',
              category: 'plugin',
              code: 'MOCHI_E301_PLUGIN_HOOK_ERROR',
              message: `Plugin ${record.plugin.manifest.name} failed in dispose: ${err instanceof Error ? err.message : String(err)}`,
            });
          }
        }
      }
      overlay.dispose();
      input.dispose();
      audio.dispose();
      renderer.dispose();
      statusListeners.clear();
      for (const unsub of pluginDiagnosticsUnsubs) unsub();
      pluginDiagnosticsUnsubs.length = 0;
      frameListeners.clear();
    },
  };

  // Bind clock handler immediately so ManualClock.step() works even before start()
  clock.start(runTick);
  clock.stop();

  return engine;
}

/** Browser mount helper options for {@link mountGame}. */
export interface MountGameOptions {
  plugins?: readonly MochiPlugin[];
  backend?: 'auto' | 'webgl2' | 'canvas2d';
  devtools?: boolean;
  showGizmos?: boolean;
  onDevToolsAttach?: (engine: MochiEngine, container: HTMLElement) => () => void;
}

/** Convenience handle returned by {@link mountGame}. */
export interface MountedGameHandle {
  readonly engine: MochiEngine;
  hotUpdate(nextElement: MochiElement): void;
  dispose(): Promise<void>;
}

/**
 * Mounts a MochiJS game into a DOM container with automatic WebGL2/Canvas2D rendering,
 * DOM `<Hud>` overlay, keyboard/pointer input, responsive resize observer, and DevTools hook.
 */
export function mountGame(
  container: HTMLElement,
  rootElement: MochiElement,
  options: MountGameOptions = {},
): MountedGameHandle {
  container.style.position = container.style.position || 'relative';
  container.style.overflow = 'hidden';

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';

  const hudLayer = document.createElement('div');
  hudLayer.setAttribute('data-mochi-hud', 'true');
  hudLayer.style.position = 'absolute';
  hudLayer.style.inset = '0';
  hudLayer.style.pointerEvents = 'none';

  container.replaceChildren(canvas, hudLayer);

  const renderer = createAutoRenderBackend(canvas, options.backend ?? 'auto');
  const input = new DomInputAdapter(canvas);
  const overlay = new DomOverlayAdapter(hudLayer);
  const audio = new WebAudioAdapter();
  const clock = new BrowserRafClock();

  const engine = createEngine({
    clock,
    renderer,
    input,
    overlay,
    audio,
    ...(options.plugins !== undefined ? { plugins: options.plugins } : {}),
    ...(options.showGizmos !== undefined ? { showGizmos: options.showGizmos } : {}),
  });

  const resizeToContainer = (): void => {
    const w = container.clientWidth || window.innerWidth || 800;
    const h = container.clientHeight || window.innerHeight || 600;
    renderer.resize(w, h);
  };
  resizeToContainer();

  let resizeObserver: ResizeObserver | undefined;
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(resizeToContainer);
    resizeObserver.observe(container);
  }
  window.addEventListener('resize', resizeToContainer);

  engine.mount(rootElement);
  void engine.start();

  const detachDevTools = options.onDevToolsAttach
    ? options.onDevToolsAttach(engine, container)
    : undefined;

  if (typeof window !== 'undefined') {
    const devGlobal = window as unknown as Record<string, unknown>;
    devGlobal['__MOCHI_DEVTOOLS__'] = {
      inspect: () => engine.inspect(),
      pause: () => engine.pause(),
      resume: () => engine.resume(),
      step: (dt?: number) => engine.step(dt),
      setGizmos: (enabled: boolean) => engine.setGizmos(enabled),
      diagnostics: () => engine.diagnostics.getEvents(),
    };
  }

  return {
    engine,
    hotUpdate: (nextElement) => engine.hotUpdate(nextElement),
    dispose: async () => {
      detachDevTools?.();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resizeToContainer);
      if (typeof window !== 'undefined') {
        const devGlobal = window as unknown as Record<string, unknown>;
        delete devGlobal['__MOCHI_DEVTOOLS__'];
      }
      container.replaceChildren();
      await engine.dispose();
    },
  };
}
