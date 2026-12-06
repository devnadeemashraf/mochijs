import { MochiError } from '@mochi/plugin-sdk';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  handleMcpJsonRpc,
  installPluginInProject,
  runDoctor,
  scaffoldProject,
} from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('@mochi/cli seams', () => {
  it('scaffolds the minimal blank template with VS Code config and generated @mochi/workspace', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-cli-'));
    tempDirs.push(base);
    const projectDir = join(base, 'hello-mochi');

    const result = await scaffoldProject({
      targetDir: projectDir,
      template: 'blank',
      install: false,
      local: true,
    });

    expect(result.template).toBe('blank');
    expect(existsSync(join(projectDir, 'package.json'))).toBe(true);
    expect(existsSync(join(projectDir, 'tsconfig.json'))).toBe(true);
    expect(existsSync(join(projectDir, 'mochi.config.ts'))).toBe(true);
    expect(existsSync(join(projectDir, 'src/App.tsx'))).toBe(true);
    expect(existsSync(join(projectDir, 'src/scenes/MainScene.tsx'))).toBe(true);
    expect(existsSync(join(projectDir, '.vscode/settings.json'))).toBe(true);
    expect(existsSync(join(projectDir, '.vscode/extensions.json'))).toBe(true);
    expect(existsSync(join(projectDir, '.mochi/workspace.ts'))).toBe(true);

    const workspaceTs = readFileSync(join(projectDir, '.mochi/workspace.ts'), 'utf8');
    expect(workspaceTs).toContain('"Mochi"');
    expect(workspaceTs).toContain('"Main"');
  });

  it('rejects unknown template names with prescriptive MOCHI_C001_UNKNOWN_TEMPLATE', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-cli-err-'));
    tempDirs.push(base);

    let caught: unknown;
    try {
      await scaffoldProject({
        targetDir: join(base, 'bad-game'),
        template: '3d-mmo',
        install: false,
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(MochiError);
    const err = caught as MochiError;
    expect(err.code).toBe('MOCHI_C001_UNKNOWN_TEMPLATE');
    expect(err.availableOptions).toContain('blank');
    expect(err.availableOptions).toContain('grid-4dir');
    expect(err.availableOptions).toContain('8dir');
  });

  it('installs animated-text plugin idempotently into package.json, mochi.config.ts, and .mochi/llms-plugins.txt', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-add-'));
    tempDirs.push(base);
    const projectDir = join(base, 'plugin-game');

    await scaffoldProject({
      targetDir: projectDir,
      template: 'blank',
      install: false,
      local: true,
    });

    const install1 = await installPluginInProject({
      rootDir: projectDir,
      pluginQuery: 'animated-text',
      local: true,
      skipPackageManagerRun: true,
    });
    expect(install1.pluginName).toBe('@community/mochi-animated-text');
    expect(install1.permissions).toEqual(['ui:overlay', 'runtime:hooks']);

    // Idempotent second install should not duplicate imports or entries
    await installPluginInProject({
      rootDir: projectDir,
      pluginQuery: '@community/mochi-animated-text',
      local: true,
      skipPackageManagerRun: true,
    });

    const configText = readFileSync(join(projectDir, 'mochi.config.ts'), 'utf8');
    expect(configText.match(/animatedTextPlugin/g)?.length).toBe(2); // 1 import + 1 array entry
    expect(existsSync(join(projectDir, '.mochi/llms-plugins.txt'))).toBe(true);
    expect(readFileSync(join(projectDir, '.mochi/llms-plugins.txt'), 'utf8')).toContain(
      '<AnimatedText',
    );
  });

  it('runs mochi doctor checks and MCP JSON-RPC workspace/simulation tools cleanly', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-doc-'));
    tempDirs.push(base);
    const projectDir = join(base, 'doctor-game');

    await scaffoldProject({
      targetDir: projectDir,
      template: 'blank',
      install: false,
      local: true,
    });

    const report = await runDoctor(projectDir);
    expect(report.ok).toBe(true);
    expect(report.checks.every((c) => c.status !== 'fail')).toBe(true);

    const toolsResp = await handleMcpJsonRpc(
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      projectDir,
    );
    expect((toolsResp?.result as { tools?: unknown[] })?.tools?.length).toBeGreaterThanOrEqual(4);

    const simResp = await handleMcpJsonRpc(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'mochi_simulate_scene', arguments: { frames: 3 } },
      },
      projectDir,
    );
    const textContent = (simResp?.result as { content?: Array<{ text: string }> })?.content?.[0]
      ?.text;
    expect(textContent).toContain('"frameCount": 3');
  });
});
