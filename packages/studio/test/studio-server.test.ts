import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  StudioProjectRegistry,
  buildStudioProjectId,
  startStudioServer,
  type StudioProjectSummary,
  type StudioTemplateMeta,
  type StudioWorkspacePort,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d && existsSync(d)) {
      rmSync(d, { recursive: true, force: true });
    }
  }
});

const MOCK_TEMPLATES: readonly StudioTemplateMeta[] = [
  {
    id: 'blank',
    title: 'Blank Hello World',
    badge: 'Minimal',
    category: 'Sandbox',
    tagline: 'Minimal starter.',
    description: 'Minimal Hello World workspace with World, Camera2D, and Sprite.',
    movementModel: 'Custom',
    visualsAndShaders: 'Basic 2D',
    audioAndHud: 'Minimal HUD',
    features: ['Hello World'],
  },
  {
    id: 'grid-4dir',
    title: '4-Dir Grid RPG',
    badge: 'Grid RPG',
    category: 'RPG',
    tagline: 'Tile-locked movement.',
    description: 'Tile-locked grid movement with lighting, shader pass, audio, and Menu HUD.',
    movementModel: '4-Dir Grid',
    visualsAndShaders: 'CRT-Retro',
    audioAndHud: 'WAVs + Menu HUD',
    features: ['Grid movement'],
  },
];

function createStubWorkspacePort(workspacesRoot: string): StudioWorkspacePort {
  const vsCodeCalls: Array<{ projectDir: string; filePath?: string }> = [];
  let reloaded = 0;

  return {
    listTemplates: () => MOCK_TEMPLATES,
    getDefaultWorkspacesRoot: () => workspacesRoot,
    isLocalMonorepoAvailable: () => true,
    async createProject(input) {
      const dir = join(workspacesRoot, input.name);
      mkdirSync(join(dir, 'src/scenes'), { recursive: true });
      mkdirSync(join(dir, 'dist'), { recursive: true });
      writeFileSync(
        join(dir, 'mochi.config.ts'),
        `export default { template: '${input.template}' };\n`,
        'utf8',
      );
      writeFileSync(join(dir, 'src/scenes/MainScene.tsx'), '// MainScene stub\n', 'utf8');
      writeFileSync(
        join(dir, 'dist/index.html'),
        '<!doctype html><html><body>Built Game</body></html>',
        'utf8',
      );
      const now = new Date().toISOString();
      return {
        id: buildStudioProjectId(dir, input.name),
        name: input.name,
        projectDir: dir,
        template: input.template,
        createdAt: now,
        lastOpenedAt: now,
      };
    },
    async inspectProjectMetadata(projectDir) {
      const now = new Date().toISOString();
      return {
        id: buildStudioProjectId(projectDir, 'opened-game'),
        name: 'opened-game',
        projectDir,
        template: 'blank',
        createdAt: now,
        lastOpenedAt: now,
      };
    },
    async inspectWorkspace(project: StudioProjectSummary) {
      return {
        workspace: {
          generatedAt: new Date().toISOString(),
          rootDir: project.projectDir,
          sprites: {},
          maps: {},
          audio: {},
          scenes: { Main: { key: 'Main', name: 'main', file: 'src/scenes/MainScene.tsx' } },
        },
        files: [{ path: 'src/scenes/MainScene.tsx', name: 'MainScene.tsx', kind: 'scene' }],
        doctor: {
          ok: true,
          checks: [{ id: 'ts', label: 'TypeScript', status: 'pass', detail: 'OK' }],
        },
        plugins: [],
      };
    },
    async inspectHierarchy() {
      return [
        {
          id: 'world-1',
          kind: 'world',
          tag: 'World',
          label: 'StubWorld',
          sourceFile: 'src/scenes/MainScene.tsx',
          line: 10,
          props: { title: 'StubWorld' },
          children: [],
        },
      ];
    },
    async pickDirectory(opts) {
      return join(workspacesRoot, opts?.title ? 'picked-folder' : 'default-picked');
    },
    async readProjectFile(projectDir, relativePath) {
      if (relativePath.includes('..')) {
        throw new Error('Blocked traversal');
      }
      return `// ${projectDir}/${relativePath}`;
    },
    async startRuntime(_projectDir, onLog) {
      onLog('stub runtime started');
      return {
        url: 'http://127.0.0.1:5999/',
        port: 5999,
        triggerReload: async () => {
          reloaded++;
        },
        stop: async () => {},
      };
    },
    async syncWorkspaceTypes() {
      return { durationMs: 4 + reloaded * 0 };
    },
    async openInVsCode(opts) {
      vsCodeCalls.push(opts);
      return {
        launched: true,
        editor: 'vscode',
        command: `code "${opts.projectDir}"`,
        targetPath: opts.filePath ?? opts.projectDir,
        detail: `Opened (${vsCodeCalls.length})`,
      };
    },
    async prepareRelease(project) {
      return {
        ok: true,
        projectName: project.name,
        projectDir: project.projectDir,
        distDir: join(project.projectDir, 'dist'),
        generatedAt: new Date().toISOString(),
        totalBytes: 42,
        assetCount: 1,
        steps: [{ id: 'build', label: 'Build', status: 'pass', durationMs: 10, detail: 'OK' }],
        artifacts: [{ path: 'index.html', bytes: 42 }],
        deployCommands: [{ target: 'Static', command: 'npx vite preview --outDir dist' }],
      };
    },
    async installPlugin(_dir, pluginQuery) {
      return { pluginName: pluginQuery, version: '0.1.0' };
    },
  };
}

describe('@mochi/studio server & registry seams', () => {
  it('persists projects cleanly in StudioProjectRegistry and prunes missing directories', () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-reg-'));
    tempDirs.push(base);

    const regFile = join(base, 'registry.json');
    const registry = new StudioProjectRegistry(regFile);
    const createdDir = mkdtempSync(join(base, 'existing-'));

    const p1 = registry.upsert({ name: 'Game One', projectDir: createdDir, template: 'grid-4dir' });
    registry.upsert({ name: 'Missing', projectDir: join(base, 'nonexistent'), template: 'blank' });
    expect(p1.id).toContain('game-one-');
    expect(registry.list().map((p) => p.name)).toEqual(['Game One']);

    const reloaded = new StudioProjectRegistry(regFile);
    expect(reloaded.list()).toHaveLength(1);
    expect(reloaded.remove(p1.id)).toBe(true);
    expect(reloaded.list()).toHaveLength(0);
  });

  it('serves built Studio UI, routes templates/projects/play/reload/vscode, and mounts release preview server', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-srv-'));
    tempDirs.push(base);

    const studio = await startStudioServer({
      port: createStubWorkspacePort(join(base, 'projects')),
      serverPort: 0,
      registryFile: join(base, 'registry.json'),
    });

    try {
      const html = await (await fetch(studio.url)).text();
      expect(html).toContain('Mochi Studio');

      const tplJson = (await (await fetch(`${studio.url}api/templates`)).json()) as {
        templates: StudioTemplateMeta[];
      };
      expect(tplJson.templates.map((t) => t.id)).toEqual(['blank', 'grid-4dir']);

      const created = (await (
        await fetch(`${studio.url}api/projects`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'my-rpg', template: 'grid-4dir' }),
        })
      ).json()) as { project: StudioProjectSummary };
      expect(created.project.name).toBe('my-rpg');

      const releaseJson = (await (
        await fetch(`${studio.url}api/projects/${encodeURIComponent(created.project.id)}/release`, {
          method: 'POST',
          body: '{}',
        })
      ).json()) as { ok: boolean; previewUrl?: string };
      expect(releaseJson.ok).toBe(true);
      expect(releaseJson.previewUrl).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/);
      const previewBody = await (await fetch(releaseJson.previewUrl!)).text();
      expect(previewBody).toContain('Built Game');

      const pickJson = (await (
        await fetch(`${studio.url}api/system/pick-directory`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: 'Pick Game Root' }),
        })
      ).json()) as { path: string | null };
      expect(pickJson.path).toContain('picked-folder');

      const detailJson = (await (
        await fetch(`${studio.url}api/projects/${encodeURIComponent(created.project.id)}`)
      ).json()) as { hierarchy: Array<{ tag: string }> };
      expect(detailJson.hierarchy[0]?.tag).toBe('World');

      // Asset route strictly blocks non-assets paths like TypeScript sources
      const blockedSrcRes = await fetch(
        `${studio.url}api/projects/${encodeURIComponent(created.project.id)}/assets?path=src/scenes/MainScene.tsx`,
      );
      expect(blockedSrcRes.status).toBe(400);

      const otaRes = (await (await fetch(`${studio.url}api/ota/status`)).json()) as {
        status: { currentVersion: string; supported: boolean };
      };
      expect(otaRes.status.currentVersion).toBe('0.1.0');
    } finally {
      await studio.close();
    }
  });
});
