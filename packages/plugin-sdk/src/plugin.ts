import { type PluginManifest, validatePluginManifest } from './manifest.js';

/** Minimal diagnostics sink and event stream exposed to plugins at runtime. */
export interface PluginDiagnosticsHandle {
  emit(event: {
    type: string;
    source: string;
    message: string;
    data?: Record<string, unknown>;
  }): void;
  subscribe?(
    listener: (event: { code: string; message: string; data?: Record<string, unknown> }) => void,
    options?: { replay?: boolean },
  ): () => void;
}

/** Shared context provided to plugin `init` and `dispose` lifecycle hooks. */
export interface PluginRuntimeContext {
  engineVersion: string;
  diagnostics: PluginDiagnosticsHandle;
  getState<T>(key: string): T | undefined;
  setState<T>(key: string, value: T): void;
}

/** Frame-step context provided to `preUpdate` and `postUpdate` plugin hooks. */
export interface PluginFrameContext extends PluginRuntimeContext {
  dt: number;
  elapsed: number;
  frameCount: number;
}

/** Lifecycle hooks a Mochi plugin can subscribe to. */
export interface MochiPluginHooks {
  init?: (ctx: PluginRuntimeContext) => void | Promise<void>;
  preUpdate?: (ctx: PluginFrameContext) => void;
  postUpdate?: (ctx: PluginFrameContext) => void;
  dispose?: (ctx: PluginRuntimeContext) => void | Promise<void>;
}

/** Lightweight inspector entry surfaced inside Mochi DevTools / Studio. */
export interface PluginDevPanelMetadata {
  title: string;
  summary: string;
  inspect?: (ctx: PluginRuntimeContext) => Record<string, unknown>;
}

/** Complete MochiJS plugin definition registered in `mochi.config.ts`. */
export interface MochiPlugin {
  readonly manifest: PluginManifest;
  readonly hooks?: MochiPluginHooks;
  readonly devPanel?: PluginDevPanelMetadata;
  readonly llmsDoc?: string;
}

/**
 * Validates and freezes a {@link MochiPlugin} definition.
 * Calling this helper gives TypeScript autocomplete and catches manifest errors immediately.
 */
export function defineMochiPlugin(plugin: MochiPlugin): MochiPlugin {
  const validatedManifest = validatePluginManifest(plugin.manifest);
  return {
    ...plugin,
    manifest: validatedManifest,
  };
}
