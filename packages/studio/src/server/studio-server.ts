import { LocalCatalogAdapter, type HubRegistryAdapter, searchHubPlugins } from '@mochi/hub';
import { MochiError } from '@mochi/plugin-sdk';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { type IncomingMessage, type Server, type ServerResponse, createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import type {
  StudioCreateProjectInput,
  StudioHealthInfo,
  StudioHubEntry,
  StudioOtaManifest,
  StudioPickDirectoryOptions,
  StudioProgressEvent,
  StudioProgressReporter,
  StudioProjectRuntimeHandle,
  StudioProjectSummary,
  StudioReleaseReport,
  StudioRuntimeStatus,
  StudioTaskScope,
  StudioWorkspaceDetail,
  StudioWorkspacePort,
} from '../shared/contracts.js';
import { OtaUpdateService } from './ota-service.js';
import { StudioProjectRegistry } from './registry.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** Options accepted by {@link startStudioServer}. */
export interface StudioServerOptions {
  readonly port: StudioWorkspacePort;
  readonly serverPort?: number;
  readonly host?: string;
  readonly registryFile?: string;
  readonly initialProjectDir?: string;
  readonly webDistDir?: string;
  readonly hubRegistry?: HubRegistryAdapter;
  readonly otaService?: OtaUpdateService;
  readonly onOtaRestartRequested?: (helperScriptPath?: string) => void;
}

/** Running Mochi Studio HTTP server handle. */
export interface StudioServerHandle {
  readonly url: string;
  readonly port: number;
  readonly registry: StudioProjectRegistry;
  readonly otaService: OtaUpdateService;
  close(): Promise<void>;
}

interface ManagedRuntimeState {
  status: StudioRuntimeStatus['status'];
  handle?: StudioProjectRuntimeHandle;
  url?: string;
  port?: number;
  startedAt?: string;
  lastReloadAt?: string;
  typegenDurationMs?: number;
  logs: string[];
  error?: string;
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.writeHead(statusCode, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload, null, 2));
}

function sendMochiError(res: ServerResponse, statusCode: number, err: unknown): void {
  if (err instanceof MochiError) {
    sendJson(res, statusCode, {
      error: {
        code: err.code,
        message: err.message,
        ...(err.hint !== undefined ? { hint: err.hint } : {}),
        ...(err.availableOptions !== undefined ? { availableOptions: err.availableOptions } : {}),
      },
    });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  sendJson(res, statusCode, {
    error: { code: 'MOCHI_S500_STUDIO_ERROR', message },
  });
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    total += buf.length;
    if (total > 1024 * 1024) {
      throw new MochiError({
        code: 'MOCHI_S400_BODY_TOO_LARGE',
        message: 'Studio API request payload exceeded 1 MB limit.',
      });
    }
    chunks.push(buf);
  }
  if (chunks.length === 0) return {};
  const text = Buffer.concat(chunks).toString('utf8').trim();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new MochiError({
      code: 'MOCHI_S400_INVALID_JSON',
      message: 'Invalid JSON request body sent to Studio API.',
    });
  }
}

function serveStaticFile(
  rootDir: string,
  reqPath: string,
  res: ServerResponse,
  spaFallback: boolean,
): void {
  const cleanPath = reqPath.split('?')[0] ?? '/';
  const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
  const resolvedRoot = resolve(rootDir);
  let target = resolve(resolvedRoot, rel);
  if (!target.startsWith(resolvedRoot)) {
    res.writeHead(403, { 'content-type': 'text/plain' });
    res.end('Forbidden');
    return;
  }

  if (existsSync(target) && statSync(target).isDirectory()) {
    target = join(target, 'index.html');
  }

  if (!existsSync(target)) {
    if (spaFallback && !extname(cleanPath)) {
      const indexFile = join(resolvedRoot, 'index.html');
      if (existsSync(indexFile)) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(readFileSync(indexFile));
        return;
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found');
    return;
  }

  const ext = extname(target).toLowerCase();
  res.writeHead(200, {
    'content-type': MIME_TYPES[ext] ?? 'application/octet-stream',
  });
  res.end(readFileSync(target));
}

function resolveDefaultWebDistDir(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [join(here, 'web'), join(here, '../dist/web'), join(here, '../../dist/web')];
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return candidates[0]!;
}

function toRuntimeSnapshot(state?: ManagedRuntimeState): StudioRuntimeStatus {
  if (!state) {
    return { status: 'stopped', logs: [] };
  }
  return {
    status: state.status,
    ...(state.url !== undefined ? { url: state.url } : {}),
    ...(state.port !== undefined ? { port: state.port } : {}),
    ...(state.startedAt !== undefined ? { startedAt: state.startedAt } : {}),
    ...(state.lastReloadAt !== undefined ? { lastReloadAt: state.lastReloadAt } : {}),
    ...(state.typegenDurationMs !== undefined
      ? { typegenDurationMs: state.typegenDurationMs }
      : {}),
    logs: [...state.logs],
    ...(state.error !== undefined ? { error: state.error } : {}),
  };
}

/**
 * Starts the local **Mochi Studio** HTTP API, live project runner controller,
 * production bundle preview servers, and Radix UI frontend host.
 */
export async function startStudioServer(options: StudioServerOptions): Promise<StudioServerHandle> {
  const { port } = options;
  const host = options.host ?? '127.0.0.1';
  const registry = new StudioProjectRegistry(options.registryFile);
  const webDistDir = resolve(options.webDistDir ?? resolveDefaultWebDistDir());
  const hubRegistry = options.hubRegistry ?? new LocalCatalogAdapter();
  const otaService =
    options.otaService ??
    new OtaUpdateService({
      currentVersion: '0.1.0',
      ...(process.env['MOCHI_OTA_INSTALL_ROOT']
        ? { installRoot: process.env['MOCHI_OTA_INSTALL_ROOT'] }
        : {}),
    });

  let initialProject: StudioProjectSummary | undefined;
  if (options.initialProjectDir && existsSync(join(options.initialProjectDir, 'mochi.config.ts'))) {
    const inspected = await port.inspectProjectMetadata(options.initialProjectDir);
    initialProject = registry.upsert(inspected);
  }

  const runtimes = new Map<string, ManagedRuntimeState>();
  const releases = new Map<string, StudioReleaseReport>();
  const previewServers = new Map<string, { server: Server; url: string }>();
  const eventClients = new Set<ServerResponse>();
  const activeTasks = new Map<string, StudioProgressEvent>();

  const emitProgress = (event: StudioProgressEvent): void => {
    if (event.active) {
      activeTasks.set(event.taskId, event);
    } else {
      activeTasks.delete(event.taskId);
    }
    const payload = `event: progress\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of eventClients) {
      if (!client.writableEnded) {
        client.write(payload);
      }
    }
  };

  const createTaskReporter = (
    taskId: string,
    scope: StudioTaskScope,
    projectId?: string,
  ): StudioProgressReporter => {
    return (update) => {
      emitProgress({
        taskId,
        scope,
        ...(projectId !== undefined ? { projectId } : {}),
        phase: update.phase,
        percent: update.percent,
        message: update.message,
        active: true,
        ...(update.stepId !== undefined ? { stepId: update.stepId } : {}),
        ...(update.stepStatus !== undefined ? { stepStatus: update.stepStatus } : {}),
      });
    };
  };

  const finishTask = (
    taskId: string,
    scope: StudioTaskScope,
    message: string,
    projectId?: string,
    error?: string,
  ): void => {
    emitProgress({
      taskId,
      scope,
      ...(projectId !== undefined ? { projectId } : {}),
      phase: error ? 'error' : 'complete',
      percent: 100,
      message,
      active: false,
      ...(error !== undefined ? { error } : {}),
    });
  };

  const ensurePreviewServer = async (projectId: string, distDir: string): Promise<string> => {
    const existing = previewServers.get(projectId);
    if (existing) {
      return existing.url;
    }
    const srv = createServer((req, res) => {
      serveStaticFile(distDir, req.url ?? '/', res, true);
    });
    await new Promise<void>((resolveListen, rejectListen) => {
      srv.once('error', rejectListen);
      srv.listen(0, host, () => resolveListen());
    });
    const addr = srv.address();
    const previewPort = typeof addr === 'object' && addr ? addr.port : 0;
    const previewUrl = `http://${host}:${previewPort}/`;
    previewServers.set(projectId, { server: srv, url: previewUrl });
    return previewUrl;
  };

  const stopProjectRuntime = async (projectId: string): Promise<StudioRuntimeStatus> => {
    const entry = runtimes.get(projectId);
    if (!entry) return { status: 'stopped', logs: [] };
    if (entry.handle) {
      await entry.handle.stop();
      entry.handle = undefined;
    }
    entry.status = 'stopped';
    delete entry.url;
    delete entry.port;
    entry.logs.push(`[studio] Stopped runtime server.`);
    return toRuntimeSnapshot(entry);
  };

  const requireProject = (projectId: string): StudioProjectSummary => {
    const found = registry.getById(projectId);
    if (!found) {
      throw new MochiError({
        code: 'MOCHI_S401_WORKSPACE_NOT_FOUND',
        message: `Studio project "${projectId}" was not found or its directory was removed.`,
        hint: 'Return to Mochi Studio Launcher and select or create a valid project.',
      });
    }
    return found;
  };

  const server = createServer((req, res) => {
    void (async () => {
      const method = req.method ?? 'GET';
      const parsedUrl = new URL(req.url ?? '/', `http://${host}`);
      const pathname = parsedUrl.pathname;

      try {
        if (pathname === '/api/events' && method === 'GET') {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache, no-transform',
            connection: 'keep-alive',
          });
          res.write(': connected\n\n');
          for (const task of activeTasks.values()) {
            res.write(`event: progress\ndata: ${JSON.stringify(task)}\n\n`);
          }
          eventClients.add(res);
          req.on('close', () => {
            eventClients.delete(res);
          });
          return;
        }

        if (pathname === '/api/health' && method === 'GET') {
          const otaSnapshot = otaService.getStatus();
          const info: StudioHealthInfo = {
            name: 'Mochi Studio',
            version: otaSnapshot.currentVersion,
            defaultWorkspacesRoot: port.getDefaultWorkspacesRoot(),
            monorepoMode: port.isLocalMonorepoAvailable(),
            otaSupported: otaSnapshot.supported,
            ...(initialProject !== undefined ? { initialProject } : {}),
          };
          sendJson(res, 200, info);
          return;
        }

        if (pathname === '/api/system/pick-directory' && method === 'POST') {
          if (!port.pickDirectory) {
            throw new MochiError({
              code: 'MOCHI_S400_PICKER_UNAVAILABLE',
              message: 'Directory picker is not configured on this Studio runtime.',
              hint: 'Enter the workspace directory path manually.',
            });
          }
          const body = await readJsonBody(req);
          const pickOpts: StudioPickDirectoryOptions = {
            ...(typeof body['title'] === 'string' && body['title'].trim()
              ? { title: body['title'].trim() }
              : {}),
            ...(typeof body['defaultPath'] === 'string' && body['defaultPath'].trim()
              ? { defaultPath: body['defaultPath'].trim() }
              : {}),
          };
          const selected = await port.pickDirectory(pickOpts);
          sendJson(res, 200, { path: selected });
          return;
        }

        if (pathname === '/api/ota/status' && method === 'GET') {
          sendJson(res, 200, { status: otaService.getStatus() });
          return;
        }

        if (pathname === '/api/ota/check' && method === 'POST') {
          const body = await readJsonBody(req);
          const feedUrl = typeof body['feedUrl'] === 'string' ? body['feedUrl'].trim() : undefined;
          const taskId = randomUUID();
          emitProgress({
            taskId,
            scope: 'ota',
            phase: 'check',
            percent: 30,
            message: 'Checking for Mochi Studio updates...',
            active: true,
          });
          try {
            const status = await otaService.checkForUpdates(feedUrl ? { feedUrl } : undefined);
            finishTask(
              taskId,
              'ota',
              status.updateAvailable
                ? `Update v${status.updateAvailable.version} available`
                : 'Studio is up to date',
            );
            sendJson(res, 200, { status });
          } catch (err) {
            finishTask(taskId, 'ota', 'Update check failed', undefined, String(err));
            throw err;
          }
          return;
        }

        if (pathname === '/api/ota/apply' && method === 'POST') {
          const body = await readJsonBody(req);
          const feedUrl = typeof body['feedUrl'] === 'string' ? body['feedUrl'].trim() : undefined;
          const rawManifest = body['manifest'];
          const taskId = randomUUID();
          const reporter = createTaskReporter(taskId, 'ota');
          try {
            const result = await otaService.applyUpdate({
              ...(feedUrl ? { feedUrl } : {}),
              ...(typeof rawManifest === 'object' && rawManifest !== null
                ? { manifest: rawManifest as StudioOtaManifest }
                : {}),
              onProgress: reporter,
            });
            finishTask(taskId, 'ota', `Updated cleanly to v${result.appliedVersion}`);
            sendJson(res, 200, result);
            if (body['restart'] === true && result.restartRequired) {
              setTimeout(() => {
                options.onOtaRestartRequested?.(result.helperScriptPath);
              }, 200);
            }
          } catch (err) {
            finishTask(taskId, 'ota', 'Update failed cleanly', undefined, String(err));
            throw err;
          }
          return;
        }

        if (pathname === '/api/ota/clean' && method === 'POST') {
          const cleanup = otaService.cleanupJunk();
          sendJson(res, 200, { ...cleanup, status: otaService.getStatus() });
          return;
        }

        if (pathname === '/api/templates' && method === 'GET') {
          sendJson(res, 200, { templates: port.listTemplates() });
          return;
        }

        if (pathname === '/api/projects' && method === 'GET') {
          sendJson(res, 200, { projects: registry.list() });
          return;
        }

        if (pathname === '/api/projects' && method === 'POST') {
          const body = await readJsonBody(req);
          const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
          if (!name) {
            throw new MochiError({
              code: 'MOCHI_S402_INVALID_PROJECT_DIR',
              message: 'Project name is required to create a new MochiJS project.',
              hint: 'Enter a valid folder-safe project name such as "my-rpg".',
            });
          }
          const createInput: StudioCreateProjectInput = {
            name,
            template: typeof body['template'] === 'string' ? body['template'] : 'blank',
            ...(typeof body['parentDir'] === 'string' && body['parentDir'].trim()
              ? { parentDir: body['parentDir'].trim() }
              : {}),
            ...(typeof body['targetDir'] === 'string' && body['targetDir'].trim()
              ? { targetDir: body['targetDir'].trim() }
              : {}),
            ...(body['packageManager'] === 'pnpm' || body['packageManager'] === 'npm'
              ? { packageManager: body['packageManager'] }
              : {}),
            ...(typeof body['local'] === 'boolean' ? { local: body['local'] } : {}),
            ...(typeof body['install'] === 'boolean' ? { install: body['install'] } : {}),
          };
          const taskId = randomUUID();
          const reporter = createTaskReporter(taskId, 'create');
          reporter({ phase: 'init', percent: 5, message: `Creating "${name}"...` });
          try {
            const created = await port.createProject(createInput, reporter);
            const saved = registry.upsert(created);
            finishTask(taskId, 'create', `Created ${saved.name}`, saved.id);
            sendJson(res, 201, { project: saved });
          } catch (err) {
            finishTask(taskId, 'create', 'Project creation failed', undefined, String(err));
            throw err;
          }
          return;
        }

        if (pathname === '/api/projects/open' && method === 'POST') {
          const body = await readJsonBody(req);
          const projectDir =
            typeof body['projectDir'] === 'string' ? body['projectDir'].trim() : '';
          if (!projectDir) {
            throw new MochiError({
              code: 'MOCHI_S402_INVALID_PROJECT_DIR',
              message: 'A workspace folder path is required to open an existing project.',
              hint: 'Provide the path to a folder containing mochi.config.ts.',
            });
          }
          const inspected = await port.inspectProjectMetadata(projectDir);
          const saved = registry.upsert(inspected);
          sendJson(res, 200, { project: saved });
          return;
        }

        if (pathname === '/api/hub' && method === 'GET') {
          const q = parsedUrl.searchParams.get('q') ?? '';
          const matches = await searchHubPlugins(hubRegistry, q);
          const entries: StudioHubEntry[] = matches.map((m) => ({
            name: m.manifest.name,
            version: m.manifest.version,
            tier: m.manifest.tier,
            summary: m.summary,
            permissions: m.manifest.permissions,
            exampleUsage: m.exampleUsage,
            installCommand: m.installCommand,
          }));
          sendJson(res, 200, { plugins: entries });
          return;
        }

        const projMatch = /^\/api\/projects\/([^/]+)(?:\/(.+))?$/.exec(pathname);
        if (projMatch) {
          const projectId = decodeURIComponent(projMatch[1]!);
          const sub = projMatch[2];

          if (!sub && method === 'GET') {
            const project = requireProject(projectId);
            const touched = registry.touch(project.id) ?? project;
            const [inspected, hierarchy] = await Promise.all([
              port.inspectWorkspace(touched),
              port.inspectHierarchy
                ? port.inspectHierarchy(touched.projectDir)
                : Promise.resolve([]),
            ]);
            const lastRelease = releases.get(project.id);
            const detail: StudioWorkspaceDetail = {
              project: touched,
              workspace: inspected.workspace,
              hierarchy,
              doctor: inspected.doctor,
              plugins: inspected.plugins,
              runtime: toRuntimeSnapshot(runtimes.get(project.id)),
              ...(lastRelease !== undefined ? { lastRelease } : {}),
            };
            sendJson(res, 200, detail);
            return;
          }

          if (!sub && method === 'DELETE') {
            await stopProjectRuntime(projectId);
            const removed = registry.remove(projectId);
            sendJson(res, 200, { removed });
            return;
          }

          if (sub === 'files' && method === 'GET') {
            const project = requireProject(projectId);
            const filePath = parsedUrl.searchParams.get('path') ?? '';
            if (!filePath) {
              throw new MochiError({
                code: 'MOCHI_S402_INVALID_PROJECT_DIR',
                message: 'Missing ?path= query parameter for Studio file read.',
              });
            }
            const content = await port.readProjectFile(project.projectDir, filePath);
            sendJson(res, 200, { path: filePath, content });
            return;
          }

          if (sub === 'assets' && method === 'GET') {
            const project = requireProject(projectId);
            const rawAssetPath = (parsedUrl.searchParams.get('path') ?? '').replace(/\\/g, '/');
            if (
              !rawAssetPath ||
              !rawAssetPath.startsWith('assets/') ||
              rawAssetPath.includes('..')
            ) {
              throw new MochiError({
                code: 'MOCHI_S402_INVALID_PROJECT_DIR',
                message: 'Asset preview endpoint strictly serves files under assets/.',
                hint: 'Edit TypeScript source files inside VS Code.',
              });
            }
            const assetsRoot = resolve(project.projectDir, 'assets');
            serveStaticFile(assetsRoot, `/${rawAssetPath.slice('assets/'.length)}`, res, false);
            return;
          }

          if (sub === 'play' && method === 'POST') {
            const project = requireProject(projectId);
            const existing = runtimes.get(project.id);
            if (existing?.status === 'running' && existing.handle) {
              sendJson(res, 200, { runtime: toRuntimeSnapshot(existing) });
              return;
            }
            const state: ManagedRuntimeState = {
              status: 'starting',
              logs: [`[studio] Starting Vite runtime server for ${project.name}...`],
            };
            runtimes.set(project.id, state);
            const taskId = randomUUID();
            emitProgress({
              taskId,
              scope: 'play',
              projectId: project.id,
              phase: 'boot',
              percent: 35,
              message: `Launching game runtime for ${project.name}...`,
              active: true,
            });
            try {
              const handle = await port.startRuntime(project.projectDir, (line) => {
                state.logs.push(line);
                if (state.logs.length > 120) state.logs.splice(0, state.logs.length - 120);
              });
              state.handle = handle;
              state.status = 'running';
              state.url = handle.url;
              state.port = handle.port;
              state.startedAt = new Date().toISOString();
              state.logs.push(`[studio] Live at ${handle.url}`);
              finishTask(taskId, 'play', `Game live on port ${handle.port}`, project.id);
              sendJson(res, 200, { runtime: toRuntimeSnapshot(state) });
            } catch (err) {
              state.status = 'error';
              state.error = err instanceof Error ? err.message : String(err);
              state.logs.push(`[studio] Error: ${state.error}`);
              finishTask(taskId, 'play', 'Game start failed', project.id, state.error);
              throw err;
            }
            return;
          }

          if (sub === 'stop' && method === 'POST') {
            requireProject(projectId);
            const runtime = await stopProjectRuntime(projectId);
            sendJson(res, 200, { runtime });
            return;
          }

          if (sub === 'reload' && method === 'POST') {
            const project = requireProject(projectId);
            const taskId = randomUUID();
            emitProgress({
              taskId,
              scope: 'reload',
              projectId: project.id,
              phase: 'sync',
              percent: 45,
              message: 'Syncing @mochi/workspace & hot reloading scene...',
              active: true,
            });
            const sync = await port.syncWorkspaceTypes(project.projectDir);
            let state = runtimes.get(project.id);
            if (!state) {
              state = { status: 'stopped', logs: [] };
              runtimes.set(project.id, state);
            }
            if (state.handle) {
              await state.handle.triggerReload();
            }
            state.lastReloadAt = new Date().toISOString();
            state.typegenDurationMs = sync.durationMs;
            state.logs.push(
              `[studio] Hot reloaded workspace (@mochi/workspace synced in ${sync.durationMs}ms).`,
            );
            finishTask(taskId, 'reload', `Synced in ${sync.durationMs}ms`, project.id);
            sendJson(res, 200, {
              runtime: toRuntimeSnapshot(state),
              typegenDurationMs: sync.durationMs,
            });
            return;
          }

          if (sub === 'vscode' && method === 'POST') {
            const project = requireProject(projectId);
            const body = await readJsonBody(req);
            const filePath = typeof body['filePath'] === 'string' ? body['filePath'] : undefined;
            const line = typeof body['line'] === 'number' ? body['line'] : undefined;
            const launch = await port.openInVsCode({
              projectDir: project.projectDir,
              ...(filePath !== undefined ? { filePath } : {}),
              ...(line !== undefined ? { line } : {}),
            });
            sendJson(res, 200, launch);
            return;
          }

          if (sub === 'release' && method === 'POST') {
            const project = requireProject(projectId);
            const taskId = randomUUID();
            const reporter = createTaskReporter(taskId, 'release', project.id);
            try {
              const report = await port.prepareRelease(project, reporter);
              let previewUrl: string | undefined;
              if (report.ok && existsSync(join(report.distDir, 'index.html'))) {
                previewUrl = await ensurePreviewServer(project.id, report.distDir);
              }
              const enriched: StudioReleaseReport = {
                ...report,
                ...(previewUrl !== undefined ? { previewUrl } : {}),
              };
              releases.set(project.id, enriched);
              finishTask(
                taskId,
                'release',
                enriched.ok ? 'Release package ready' : 'Release verification finished with errors',
                project.id,
              );
              sendJson(res, 200, enriched);
            } catch (err) {
              finishTask(taskId, 'release', 'Release verification failed', project.id, String(err));
              throw err;
            }
            return;
          }

          if (sub === 'plugins' && method === 'POST') {
            const project = requireProject(projectId);
            const body = await readJsonBody(req);
            const plugin = typeof body['plugin'] === 'string' ? body['plugin'].trim() : '';
            if (!plugin) {
              throw new MochiError({
                code: 'MOCHI_S400_INVALID_PLUGIN',
                message: 'Plugin name is required to install from Mochi Hub.',
              });
            }
            const taskId = randomUUID();
            const reporter = createTaskReporter(taskId, 'plugin', project.id);
            try {
              const installed = await port.installPlugin(project.projectDir, plugin, reporter);
              await port.syncWorkspaceTypes(project.projectDir);
              finishTask(taskId, 'plugin', `Installed ${installed.pluginName}`, project.id);
              sendJson(res, 200, { installed });
            } catch (err) {
              finishTask(taskId, 'plugin', 'Plugin installation failed', project.id, String(err));
              throw err;
            }
            return;
          }
        }

        if (pathname.startsWith('/api/')) {
          sendJson(res, 404, {
            error: {
              code: 'MOCHI_S404_ROUTE_NOT_FOUND',
              message: `Unknown Studio API endpoint: ${method} ${pathname}`,
            },
          });
          return;
        }

        // Serve bundled Radix Studio UI frontend
        serveStaticFile(webDistDir, pathname, res, true);
      } catch (err) {
        const statusCode =
          err instanceof MochiError && err.code.startsWith('MOCHI_S404')
            ? 404
            : err instanceof MochiError && err.code.startsWith('MOCHI_S40')
              ? 400
              : 500;
        sendMochiError(res, statusCode, err);
      }
    })();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(options.serverPort ?? 4400, host, () => resolveListen());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : (options.serverPort ?? 4400);
  const url = `http://${host}:${actualPort}/`;

  return {
    url,
    port: actualPort,
    registry,
    otaService,
    close: async () => {
      for (const client of eventClients) {
        if (!client.writableEnded) client.end();
      }
      eventClients.clear();
      await Promise.all([...runtimes.keys()].map((id) => stopProjectRuntime(id)));
      for (const preview of previewServers.values()) {
        await new Promise<void>((resolveClose) => preview.server.close(() => resolveClose()));
      }
      previewServers.clear();
      await new Promise<void>((resolveClose, rejectClose) =>
        server.close((err) => (err ? rejectClose(err) : resolveClose())),
      );
    },
  };
}
