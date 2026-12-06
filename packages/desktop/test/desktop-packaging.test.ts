import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findMonorepoRoot, stageLocalPackages } from '@mochi/cli';
import {
  buildMochiIcoBuffer,
  renderCliShimCSharpSource,
  renderInstallerCSharpSource,
} from '../scripts/win-sources.mjs';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('@mochi/desktop Windows packaging seams', () => {
  it('generates a valid multi-resolution Windows .ico asset containing PNG payloads', () => {
    const ico = buildMochiIcoBuffer();
    // ICO header: reserved(0), type(1), count(2 images)
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(2);
    // First entry points to PNG signature at offset 6 + 2*16 = 38
    expect(ico.subarray(38, 42).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
  });

  it('emits Windows C# CLI shim & Setup installer configuring PATH safely', () => {
    const cliCs = renderCliShimCSharpSource(
      'resources\\app\\node_modules\\@mochi\\cli\\dist\\bin.js',
    );
    expect(cliCs).toContain('ELECTRON_RUN_AS_NODE');
    expect(cliCs).toContain('MOCHI_ENGINE_ROOT');

    const setupCs = renderInstallerCSharpSource('0.1.0');
    expect(setupCs).toContain('RegistryValueOptions.DoNotExpandEnvironmentNames');
    expect(setupCs).toContain('BroadcastEnvironmentChange');
    expect(setupCs).toContain('Uninstall-MochiStudio.exe');
    expect(setupCs).toContain('FindVsCodeExe');
    expect(setupCs).toContain(
      'https://code.visualstudio.com/sha/download?build=stable&os=win32-x64-user',
    );
    expect(setupCs).toContain('/VERYSILENT /NORESTART /MERGETASKS=!runcode,addtopath');
    expect(setupCs).toContain('mochi-vscode-0.1.0.vsix');
  });

  it('resolves and stages portable engine packages outside a monorepo checkout', () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-portable-eng-'));
    tempDirs.push(base);
    const engineDir = join(base, 'engine');
    const targetProject = join(base, 'user-game');
    mkdirSync(engineDir, { recursive: true });
    mkdirSync(targetProject, { recursive: true });

    writeFileSync(
      join(engineDir, 'engine-manifest.json'),
      JSON.stringify({ portableEngine: true }),
      'utf8',
    );
    for (const [pkgName, folder] of [
      ['@mochi/plugin-sdk', 'plugin-sdk'],
      ['mochijs', 'mochijs'],
    ]) {
      const dir = join(engineDir, folder);
      mkdirSync(join(dir, 'dist'), { recursive: true });
      writeFileSync(join(dir, 'dist/index.js'), 'export {};\n', 'utf8');
      writeFileSync(
        join(dir, 'package.json'),
        JSON.stringify({ name: pkgName, version: '0.1.0' }),
        'utf8',
      );
    }

    const prevEnv = process.env['MOCHI_ENGINE_ROOT'];
    process.env['MOCHI_ENGINE_ROOT'] = engineDir;
    try {
      expect(findMonorepoRoot()).toBe(engineDir);
      const specs = stageLocalPackages(engineDir, targetProject, ['mochijs']);
      expect(specs['mochijs']).toBe('file:.mochi/vendor/mochijs');
      expect(existsSync(join(targetProject, '.mochi/vendor/mochijs/dist/index.js'))).toBe(true);
    } finally {
      if (prevEnv === undefined) delete process.env['MOCHI_ENGINE_ROOT'];
      else process.env['MOCHI_ENGINE_ROOT'] = prevEnv;
    }
  });
});
