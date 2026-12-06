export { MochiError, findClosestMatches } from './errors.js';
export type { MochiErrorOptions, SourceLocation } from './errors.js';
export { PLUGIN_PERMISSIONS, PLUGIN_TIERS, validatePluginManifest } from './manifest.js';
export type { PluginExports, PluginManifest, PluginPermission, PluginTier } from './manifest.js';
export { defineMochiPlugin } from './plugin.js';
export type {
  MochiPlugin,
  MochiPluginHooks,
  PluginDevPanelMetadata,
  PluginDiagnosticsHandle,
  PluginFrameContext,
  PluginRuntimeContext,
} from './plugin.js';
