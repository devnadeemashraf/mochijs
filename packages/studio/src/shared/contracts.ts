import type { WorkspaceIndex } from '@mochi/typegen';

/** Rich metadata descriptor for a project starter template shown in Mochi Studio. */
export interface StudioTemplateMeta {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly category: string;
  readonly tagline: string;
  readonly description: string;
  readonly movementModel: string;
  readonly visualsAndShaders: string;
  readonly audioAndHud: string;
  readonly features: readonly string[];
  readonly recommended?: boolean;
}

/** Registered workspace project tracked by Mochi Studio. */
export interface StudioProjectSummary {
  readonly id: string;
  readonly name: string;
  readonly projectDir: string;
  readonly template: string;
  readonly createdAt: string;
  readonly lastOpenedAt: string;
}

/** Editable or inspectable project source/asset entry displayed in Studio Explorer. */
export interface StudioFileEntry {
  readonly path: string;
  readonly name: string;
  readonly kind: 'scene' | 'component' | 'config' | 'sprite' | 'map' | 'audio' | 'doc';
}

/** Health diagnostic row mirrored from `mochi doctor`. */
export interface StudioDoctorCheck {
  readonly id: string;
  readonly label: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly detail: string;
  readonly fixHint?: string;
}

/** Complete `mochi doctor` summary shown in the Studio inspector. */
export interface StudioDoctorSummary {
  readonly ok: boolean;
  readonly checks: readonly StudioDoctorCheck[];
}

/** Plugin installation state shown inside Studio workspace and Hub browser. */
export interface StudioPluginSummary {
  readonly name: string;
  readonly version: string;
  readonly tier: string;
  readonly permissions: readonly string[];
}

/** Live runtime server status for one open Mochi project. */
export interface StudioRuntimeStatus {
  readonly status: 'stopped' | 'starting' | 'running' | 'error';
  readonly url?: string;
  readonly port?: number;
  readonly startedAt?: string;
  readonly lastReloadAt?: string;
  readonly typegenDurationMs?: number;
  readonly logs: readonly string[];
  readonly error?: string;
}

/** Result returned when asking Studio to open a workspace or file in VS Code. */
export interface StudioEditorLaunchResult {
  readonly launched: boolean;
  readonly editor: 'vscode';
  readonly command: string;
  readonly targetPath: string;
  readonly detail: string;
  readonly fallbackHint?: string;
}

/** Individual validation or build step inside `Prepare for Release`. */
export interface StudioReleaseStep {
  readonly id: string;
  readonly label: string;
  readonly status: 'pass' | 'fail' | 'skipped';
  readonly durationMs: number;
  readonly detail: string;
  readonly fixHint?: string;
}

/** Built file entry inside `dist/` emitted during release preparation. */
export interface StudioReleaseArtifact {
  readonly path: string;
  readonly bytes: number;
}

/** Complete pre-release report returned by Studio `Prepare for Release`. */
export interface StudioReleaseReport {
  readonly ok: boolean;
  readonly projectName: string;
  readonly projectDir: string;
  readonly distDir: string;
  readonly generatedAt: string;
  readonly totalBytes: number;
  readonly assetCount: number;
  readonly previewUrl?: string;
  readonly steps: readonly StudioReleaseStep[];
  readonly artifacts: readonly StudioReleaseArtifact[];
  readonly deployCommands: readonly { readonly target: string; readonly command: string }[];
}

/** Background workflow scopes surfaced through Studio live SSE progress indicators. */
export type StudioTaskScope = 'create' | 'play' | 'reload' | 'release' | 'plugin' | 'ota';

/** Real-time silent background execution event streamed over `/api/events`. */
export interface StudioProgressEvent {
  readonly taskId: string;
  readonly scope: StudioTaskScope;
  readonly projectId?: string;
  readonly phase: string;
  readonly percent: number;
  readonly message: string;
  readonly active: boolean;
  readonly stepId?: string;
  readonly stepStatus?: 'pending' | 'running' | 'pass' | 'fail';
  readonly error?: string;
}

/** Progress callback passed from Studio server tasks to workspace/CLI port operations. */
export type StudioProgressReporter = (update: {
  readonly phase: string;
  readonly percent: number;
  readonly message: string;
  readonly stepId?: string;
  readonly stepStatus?: 'pending' | 'running' | 'pass' | 'fail';
}) => void;

/** Node classification inside Studio's game-only Scene Hierarchy outliner. */
export type StudioSceneNodeKind =
  | 'world'
  | 'scene'
  | 'camera'
  | 'environment'
  | 'shader'
  | 'light'
  | 'entity'
  | 'sprite'
  | 'audio'
  | 'ui';

/** Parsed scene node displayed in Studio's Hierarchy & Game Inspector (code stays in VS Code). */
export interface StudioSceneNodeSummary {
  readonly id: string;
  readonly kind: StudioSceneNodeKind;
  readonly tag: string;
  readonly label: string;
  readonly sourceFile: string;
  readonly line: number;
  readonly props: Readonly<Record<string, string>>;
  readonly children: readonly StudioSceneNodeSummary[];
}

/** Complete Studio workspace detail payload hydrated when entering `#/studio/:id`. */
export interface StudioWorkspaceDetail {
  readonly project: StudioProjectSummary;
  readonly workspace: WorkspaceIndex;
  readonly hierarchy: readonly StudioSceneNodeSummary[];
  readonly doctor: StudioDoctorSummary;
  readonly plugins: readonly StudioPluginSummary[];
  readonly runtime: StudioRuntimeStatus;
  readonly lastRelease?: StudioReleaseReport;
}

/** Running project dev server handle controlled by Studio backend. */
export interface StudioProjectRuntimeHandle {
  readonly url: string;
  readonly port: number;
  triggerReload(): Promise<void>;
  stop(): Promise<void>;
}

/** Options accepted when creating a new project from Studio modal. */
export interface StudioCreateProjectInput {
  readonly name: string;
  readonly parentDir?: string;
  readonly targetDir?: string;
  readonly template: string;
  readonly packageManager?: 'npm' | 'pnpm';
  readonly local?: boolean;
  readonly install?: boolean;
}

/** Options accepted by {@link StudioWorkspacePort.openInVsCode}. */
export interface StudioOpenEditorOptions {
  readonly projectDir: string;
  readonly filePath?: string;
  readonly line?: number;
}

/** Options passed when prompting the native OS directory chooser. */
export interface StudioPickDirectoryOptions {
  readonly title?: string;
  readonly defaultPath?: string;
}

/** Distribution package type referenced in an OTA update manifest. */
export type StudioOtaPackageKind = 'delta-app' | 'full-portable';

/** Signed-digest release manifest fetched by Studio's OTA update service. */
export interface StudioOtaManifest {
  readonly version: string;
  readonly channel: string;
  readonly platform: 'win32-x64';
  readonly publishedAt: string;
  readonly releaseNotes: string;
  readonly packageKind: StudioOtaPackageKind;
  readonly archiveUrl: string;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly minAppBinaryVersion?: string;
  readonly obsoletePaths?: readonly string[];
}

/** Current OTA updater state surfaced to Studio's header badge and update modal. */
export interface StudioOtaStatus {
  readonly currentVersion: string;
  readonly supported: boolean;
  readonly feedUrl: string;
  readonly installRoot?: string;
  readonly checking: boolean;
  readonly applying: boolean;
  readonly updateAvailable?: StudioOtaManifest;
  readonly lastCheckedAt?: string;
  readonly lastAppliedVersion?: string;
  readonly cleanedBytes?: number;
  readonly error?: string;
}

/** Port seam bridging `@mochi/studio` server to CLI, Typegen, Vite runtime, VS Code, OS dialogs, and Release tools. */
export interface StudioWorkspacePort {
  listTemplates(): readonly StudioTemplateMeta[];
  getDefaultWorkspacesRoot(): string;
  isLocalMonorepoAvailable(): boolean;
  createProject(
    input: StudioCreateProjectInput,
    onProgress?: StudioProgressReporter,
  ): Promise<StudioProjectSummary>;
  inspectProjectMetadata(projectDir: string): Promise<StudioProjectSummary>;
  inspectWorkspace(project: StudioProjectSummary): Promise<{
    readonly workspace: WorkspaceIndex;
    readonly files: readonly StudioFileEntry[];
    readonly doctor: StudioDoctorSummary;
    readonly plugins: readonly StudioPluginSummary[];
  }>;
  inspectHierarchy?(projectDir: string): Promise<readonly StudioSceneNodeSummary[]>;
  pickDirectory?(options?: StudioPickDirectoryOptions): Promise<string | null>;
  readProjectFile(projectDir: string, relativePath: string): Promise<string>;
  startRuntime(
    projectDir: string,
    onLog: (line: string) => void,
  ): Promise<StudioProjectRuntimeHandle>;
  syncWorkspaceTypes(projectDir: string): Promise<{ readonly durationMs: number }>;
  openInVsCode(options: StudioOpenEditorOptions): Promise<StudioEditorLaunchResult>;
  prepareRelease(
    project: StudioProjectSummary,
    onProgress?: StudioProgressReporter,
  ): Promise<StudioReleaseReport>;
  installPlugin(
    projectDir: string,
    pluginQuery: string,
    onProgress?: StudioProgressReporter,
  ): Promise<{ readonly pluginName: string; readonly version: string }>;
}

/** Initial bootstrap metadata served at `GET /api/health`. */
export interface StudioHealthInfo {
  readonly name: string;
  readonly version: string;
  readonly defaultWorkspacesRoot: string;
  readonly monorepoMode: boolean;
  readonly otaSupported: boolean;
  readonly initialProject?: StudioProjectSummary;
}

/** Community or official plugin listing shown in Studio Mochi Hub browser. */
export interface StudioHubEntry {
  readonly name: string;
  readonly version: string;
  readonly tier: string;
  readonly summary: string;
  readonly permissions: readonly string[];
  readonly exampleUsage: string;
  readonly installCommand: string;
}
