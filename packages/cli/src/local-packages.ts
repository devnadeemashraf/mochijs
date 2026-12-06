import { MochiError } from '@mochi/plugin-sdk';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Options controlling silent vs interactive execution of npm/pnpm install. */
export interface PackageInstallOptions {
  readonly silent?: boolean;
  readonly onLog?: (line: string) => void;
}

/**
 * Executes `npm install` or `pnpm install` without triggering Windows DEP0190 shell warnings
 * or flashing a console window when invoked from Studio GUI flows.
 */
export function runPackageInstall(
  cwd: string,
  pm: 'npm' | 'pnpm',
  options?: PackageInstallOptions,
): Promise<void> {
  return new Promise((resolvePromise, rejectPromise) => {
    const silent = Boolean(options?.silent);
    const args = pm === 'pnpm' ? ['install', '--no-frozen-lockfile'] : ['install'];
    const stdio: ('inherit' | 'ignore' | 'pipe')[] = silent
      ? ['ignore', 'pipe', 'pipe']
      : ['inherit', 'inherit', 'inherit'];

    const child =
      process.platform === 'win32'
        ? spawn('cmd.exe', ['/d', '/c', `${pm}.cmd`, ...args], {
            cwd,
            stdio,
            windowsHide: true,
          })
        : spawn(pm, args, { cwd, stdio, windowsHide: true });

    const outputLines: string[] = [];
    if (silent) {
      let buffer = '';
      const pushChunk = (chunk: Buffer): void => {
        buffer += chunk.toString('utf8');
        const parts = buffer.split(/\r?\n/);
        buffer = parts.pop() ?? '';
        for (const raw of parts) {
          const clean = raw.trim();
          if (clean.length === 0) continue;
          outputLines.push(clean);
          if (outputLines.length > 40) outputLines.shift();
          options?.onLog?.(clean);
        }
      };
      child.stdout?.on('data', pushChunk);
      child.stderr?.on('data', pushChunk);
    }

    child.on('error', rejectPromise);
    child.on('exit', (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        const tail = outputLines.slice(-6).join(' | ');
        rejectPromise(
          new MochiError({
            code: 'MOCHI_C005_INSTALL_FAILED',
            message: `${pm} install exited with code ${code ?? 1}.${tail ? ` (${tail})` : ''}`,
            hint: `Check network/registry connectivity or run "${pm} install" manually inside ${cwd}.`,
          }),
        );
      }
    });
  });
}

/** Workspace package mapping for local pre-publish staging. */
export interface LocalPackageMapping {
  readonly pkgName: string;
  readonly sourceDir: string;
  readonly vendorFolder: string;
}

const PACKAGE_FOLDER_MAP: ReadonlyArray<{ pkgName: string; relDir: string; vendorFolder: string }> =
  [
    { pkgName: '@mochi/plugin-sdk', relDir: 'packages/plugin-sdk', vendorFolder: 'plugin-sdk' },
    { pkgName: 'mochijs', relDir: 'packages/core', vendorFolder: 'mochijs' },
    { pkgName: '@mochi/typegen', relDir: 'packages/typegen', vendorFolder: 'typegen' },
    { pkgName: '@mochi/hub', relDir: 'packages/hub', vendorFolder: 'hub' },
    {
      pkgName: '@mochi/eslint-plugin',
      relDir: 'packages/eslint-plugin',
      vendorFolder: 'eslint-plugin',
    },
    { pkgName: '@mochi/cli', relDir: 'packages/cli', vendorFolder: 'cli' },
    { pkgName: '@mochi/studio', relDir: 'packages/studio', vendorFolder: 'studio' },
    {
      pkgName: '@community/mochi-animated-text',
      relDir: 'packages/plugins/animated-text',
      vendorFolder: 'mochi-animated-text',
    },
  ];

/**
 * Walks up from this module, `startDir`, `<startDir>/.mochi/local-source.json`,
 * `MOCHI_MONOREPO_ROOT`, or `MOCHI_ENGINE_ROOT` to locate a local MochiJS source
 * checkout OR packaged portable engine directory.
 */
export function findMonorepoRoot(startDir?: string): string | undefined {
  const envEngine = process.env['MOCHI_ENGINE_ROOT'];
  if (
    envEngine &&
    (existsSync(join(envEngine, 'packages/core/package.json')) ||
      existsSync(join(envEngine, 'engine-manifest.json')))
  ) {
    return resolve(envEngine);
  }

  const envRoot = process.env['MOCHI_MONOREPO_ROOT'];
  if (envRoot && existsSync(join(envRoot, 'packages/core/package.json'))) {
    return resolve(envRoot);
  }

  if (startDir) {
    const markerPath = join(resolve(startDir), '.mochi', 'local-source.json');
    if (existsSync(markerPath)) {
      try {
        const parsed = JSON.parse(readFileSync(markerPath, 'utf8')) as { monorepoRoot?: string };
        if (
          parsed.monorepoRoot &&
          (existsSync(join(parsed.monorepoRoot, 'packages/core/package.json')) ||
            existsSync(join(parsed.monorepoRoot, 'engine-manifest.json')))
        ) {
          return resolve(parsed.monorepoRoot);
        }
      } catch {
        // Ignore malformed local-source marker and fall back to directory walk.
      }
    }
  }

  const roots = [dirname(fileURLToPath(import.meta.url)), ...(startDir ? [resolve(startDir)] : [])];
  for (const seed of roots) {
    let cursor = seed;
    for (let i = 0; i < 8; i++) {
      if (
        (existsSync(join(cursor, 'pnpm-workspace.yaml')) &&
          existsSync(join(cursor, 'packages/core/package.json'))) ||
        existsSync(join(cursor, 'engine-manifest.json'))
      ) {
        return cursor;
      }
      const parent = dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
  }
  return undefined;
}

function rewriteWorkspaceDeps(
  deps: Record<string, string> | undefined,
  vendorMap: ReadonlyMap<string, string>,
): Record<string, string> | undefined {
  if (!deps) return undefined;
  const out: Record<string, string> = {};
  for (const [name, spec] of Object.entries(deps)) {
    const targetFolder = vendorMap.get(name);
    if (spec.startsWith('workspace:') && targetFolder) {
      out[name] = `file:../${targetFolder}`;
    } else {
      out[name] = spec;
    }
  }
  return out;
}

function stageSinglePackage(
  sourceDir: string,
  destDir: string,
  vendorMap: ReadonlyMap<string, string>,
): void {
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });

  const filesToCopy = ['dist', 'docs', 'mochi-plugin.json', 'README.md'];
  for (const rel of filesToCopy) {
    const src = join(sourceDir, rel);
    if (existsSync(src)) {
      cpSync(src, join(destDir, rel), { recursive: true });
    }
  }

  const rawPkg = JSON.parse(readFileSync(join(sourceDir, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    [key: string]: unknown;
  };

  const rewrittenDeps = rewriteWorkspaceDeps(rawPkg.dependencies, vendorMap);
  const nextPkg: Record<string, unknown> = {
    ...rawPkg,
    ...(rewrittenDeps ? { dependencies: rewrittenDeps } : {}),
  };
  delete nextPkg['devDependencies'];

  writeFileSync(join(destDir, 'package.json'), JSON.stringify(nextPkg, null, 2) + '\n', 'utf8');
}

function resolveSourcePackageDir(
  engineOrMonorepoRoot: string,
  item: { relDir: string; vendorFolder: string },
): string | undefined {
  const monorepoCandidate = join(engineOrMonorepoRoot, item.relDir);
  if (existsSync(join(monorepoCandidate, 'dist'))) {
    return monorepoCandidate;
  }
  const portableCandidate = join(engineOrMonorepoRoot, item.vendorFolder);
  if (existsSync(join(portableCandidate, 'dist'))) {
    return portableCandidate;
  }
  return undefined;
}

/**
 * Stages built local MochiJS packages into `<projectDir>/.mochi/vendor/` with
 * `workspace:*` references rewritten to relative `file:../` paths so both
 * `npm install` and `pnpm install` work cleanly offline before npm publish.
 */
export function stageLocalPackages(
  monorepoRoot: string,
  projectDir: string,
  packageNames: readonly string[],
): Record<string, string> {
  const vendorRoot = join(projectDir, '.mochi', 'vendor');
  mkdirSync(vendorRoot, { recursive: true });

  const vendorMap = new Map<string, string>();
  for (const item of PACKAGE_FOLDER_MAP) {
    vendorMap.set(item.pkgName, item.vendorFolder);
  }

  const needed = new Set<string>(packageNames);
  // Ensure transitive workspace deps are included
  if (needed.has('@mochi/cli')) {
    needed.add('@mochi/hub');
    needed.add('@mochi/studio');
    needed.add('@mochi/typegen');
    needed.add('mochijs');
    needed.add('@mochi/plugin-sdk');
  }
  if (needed.has('@mochi/studio')) {
    needed.add('@mochi/hub');
    needed.add('@mochi/typegen');
    needed.add('@mochi/plugin-sdk');
  }
  if (needed.has('mochijs') || needed.has('@mochi/hub') || needed.has('@mochi/typegen')) {
    needed.add('@mochi/plugin-sdk');
  }
  if (needed.has('@community/mochi-animated-text')) {
    needed.add('@mochi/plugin-sdk');
  }

  const specifiers: Record<string, string> = {};
  for (const item of PACKAGE_FOLDER_MAP) {
    if (!needed.has(item.pkgName)) continue;
    const srcDir = resolveSourcePackageDir(monorepoRoot, item);
    if (!srcDir) continue;
    const destDir = join(vendorRoot, item.vendorFolder);
    stageSinglePackage(srcDir, destDir, vendorMap);
    specifiers[item.pkgName] = `file:.mochi/vendor/${item.vendorFolder}`;
  }
  return specifiers;
}
