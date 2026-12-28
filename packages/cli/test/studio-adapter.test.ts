import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startStudioServer, type StudioOpenEditorOptions } from '@mochi/studio';
import { createCliStudioWorkspacePort, resolveCanonicalPath } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('@mochi/cli + @mochi/studio integration seams', () => {
  it('scaffolds projects via Studio port, serves workspace index, guards traversal, opens VS Code seam, and hot-reloads', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-cli-studio-'));
    tempDirs.push(base);
    const vsCodeCalls: StudioOpenEditorOptions[] = [];

    const studio = await startStudioServer({
      port: createCliStudioWorkspacePort({
        defaultWorkspacesRoot: join(base, 'workspaces'),
        directoryPicker: async () => join(base, 'custom-dir'),
        editorLauncher: async (opts) => {
          vsCodeCalls.push(opts);
          return {
            launched: true,
            editor: 'vscode',
            command: `code "${opts.projectDir}"`,
            targetPath: opts.filePath ?? opts.projectDir,
            detail: 'Mocked VS Code launch for test.',
          };
        },
      }),
      serverPort: 0,
      registryFile: join(base, 'studio-registry.json'),
    });

    try {
      const sseAbort = new AbortController();
      const sseRes = await fetch(`${studio.url}api/events`, { signal: sseAbort.signal });
      expect(sseRes.status).toBe(200);
      const sseReader = sseRes.body?.getReader();

      const tplRes = await fetch(`${studio.url}api/templates`);
      const tplJson = (await tplRes.json()) as {
        templates: Array<{ id: string; title: string; description: string }>;
      };
      expect(tplJson.templates.map((t) => t.id)).toEqual(['blank', 'grid-4dir', '8dir']);

      const pickRes = await fetch(`${studio.url}api/system/pick-directory`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      const pickJson = (await pickRes.json()) as { path: string | null };
      expect(pickJson.path).toBe(join(base, 'custom-dir'));

      const createRes = await fetch(`${studio.url}api/projects`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'studio-rpg',
          template: 'grid-4dir',
          install: false,
          local: true,
        }),
      });
      expect(createRes.status).toBe(201);
      const { project } = (await createRes.json()) as {
        project: { id: string; projectDir: string; template: string };
      };

      if (sseReader) {
        // One read may hold only the ": connected" comment, so read on until the event arrives.
        const decoder = new TextDecoder();
        let text = '';
        while (!text.includes('event: progress')) {
          const { done, value } = await sseReader.read();
          if (done) break;
          text += decoder.decode(value, { stream: true });
        }
        expect(text).toContain('event: progress');
        sseAbort.abort();
      }

      const wsRes = await fetch(`${studio.url}api/projects/${encodeURIComponent(project.id)}`);
      expect(wsRes.status).toBe(200);
      const wsJson = (await wsRes.json()) as {
        workspace: { scenes: Record<string, unknown>; audio: Record<string, unknown> };
        hierarchy: Array<{ tag: string; children: Array<{ tag: string }> }>;
      };
      expect(Object.keys(wsJson.workspace.scenes)).toContain('Main');
      expect(Object.keys(wsJson.workspace.audio)).toContain('AmbientTheme');
      expect(wsJson.hierarchy.some((n) => n.tag === 'World')).toBe(true);
      expect(JSON.stringify(wsJson.hierarchy)).toContain('ShaderPass');
      expect(JSON.stringify(wsJson.hierarchy)).toContain('PointLight');
      expect(JSON.stringify(wsJson.hierarchy)).toContain('AudioSource');

      const badFileRes = await fetch(
        `${studio.url}api/projects/${encodeURIComponent(project.id)}/files?path=../../secret.txt`,
      );
      expect(badFileRes.status).toBe(400);

      const vsRes = await fetch(
        `${studio.url}api/projects/${encodeURIComponent(project.id)}/vscode`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ filePath: 'src/scenes/MainScene.tsx', line: 24 }),
        },
      );
      expect(vsRes.status).toBe(200);
      expect(vsCodeCalls).toHaveLength(1);
      expect(vsCodeCalls[0]?.filePath).toBe('src/scenes/MainScene.tsx');
      expect(vsCodeCalls[0]?.line).toBe(24);

      const playRes = await fetch(
        `${studio.url}api/projects/${encodeURIComponent(project.id)}/play`,
        { method: 'POST', body: '{}' },
      );
      expect(playRes.status).toBe(200);
      const { runtime } = (await playRes.json()) as { runtime: { status: string; url: string } };
      expect(runtime.status).toBe('running');

      const mainScenePath = join(project.projectDir, 'src/scenes/MainScene.tsx');
      writeFileSync(
        mainScenePath,
        readFileSync(mainScenePath, 'utf8').replace('Starter Courtyard', 'Studio Reloaded Test'),
        'utf8',
      );
      const reloadRes = await fetch(
        `${studio.url}api/projects/${encodeURIComponent(project.id)}/reload`,
        { method: 'POST', body: '{}' },
      );
      expect(reloadRes.status).toBe(200);

      const compiledScene = await (await fetch(`${runtime.url}src/scenes/MainScene.tsx`)).text();
      expect(compiledScene).toContain('Studio Reloaded Test');

      await fetch(`${studio.url}api/projects/${encodeURIComponent(project.id)}/stop`, {
        method: 'POST',
        body: '{}',
      });
    } finally {
      await studio.close();
    }
  });

  it('expands Windows 8.3 short paths so Vite fs.allow never rejects temp workspaces', () => {
    const baseTmp = resolveCanonicalPath(tmpdir());
    expect(baseTmp.includes('~')).toBe(false);

    if (process.platform === 'win32' && existsSync('C:\\PROGRA~1')) {
      const expanded = resolveCanonicalPath('C:\\PROGRA~1');
      expect(expanded.includes('~')).toBe(false);
      expect(expanded.toLowerCase()).toContain('program files');

      const nestedUncreated = resolveCanonicalPath(join('C:\\PROGRA~1', 'mochi-virtual-sub'));
      expect(nestedUncreated.includes('~')).toBe(false);
      expect(nestedUncreated.toLowerCase()).toContain('program files');
    }
  });
});
