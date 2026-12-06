export { AVAILABLE_TEMPLATES, TEMPLATE_DESCRIPTIONS, scaffoldProject } from './templates.js';
export { TEMPLATE_STUDIO_META } from './templates/index.js';
export type { ScaffoldOptions, ScaffoldResult, TemplateId } from './templates.js';
export {
  createCliStudioWorkspacePort,
  type CliStudioAdapterOptions,
  type EditorLauncherFn,
} from './studio-adapter.js';
export { findMonorepoRoot, stageLocalPackages } from './local-packages.js';
export type { LocalPackageMapping } from './local-packages.js';
export {
  createMochiVitePlugin,
  resolveCanonicalPath,
  runProductionBuild,
  startDevServer,
} from './vite-plugin.js';
export { installPluginInProject } from './commands/add.js';
export type { InstallPluginOptions, InstallPluginResult } from './commands/add.js';
export { runDoctor } from './commands/doctor.js';
export type { DoctorCheck, DoctorReport } from './commands/doctor.js';
export { handleMcpJsonRpc, startStdioMcpServer } from './mcp-server.js';
export type { JsonRpcRequest, JsonRpcResponse } from './mcp-server.js';
