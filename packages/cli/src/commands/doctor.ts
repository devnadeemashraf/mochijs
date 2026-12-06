import { validatePluginManifest } from '@mochi/plugin-sdk';
import { generateWorkspaceIndex } from '@mochi/typegen';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Individual check row returned by {@link runDoctor}. */
export interface DoctorCheck {
  readonly id: string;
  readonly label: string;
  readonly status: 'pass' | 'warn' | 'fail';
  readonly detail: string;
  readonly fixHint?: string;
}

/** Complete diagnostic report returned by `mochi doctor`. */
export interface DoctorReport {
  readonly ok: boolean;
  readonly rootDir: string;
  readonly checks: readonly DoctorCheck[];
}

/** Runs workspace, TypeScript, JSX, plugin, and VS Code integration health checks. */
export async function runDoctor(rootDirInput: string): Promise<DoctorReport> {
  const rootDir = resolve(rootDirInput);
  const checks: DoctorCheck[] = [];

  const nodeMajor = Number(process.versions.node.split('.')[0] ?? 0);
  checks.push({
    id: 'node-version',
    label: 'Node.js runtime (>= 22)',
    status: nodeMajor >= 22 ? 'pass' : 'fail',
    detail: `v${process.versions.node}`,
    ...(nodeMajor < 22 ? { fixHint: 'Upgrade Node.js to v22 LTS or newer.' } : {}),
  });

  const tsconfigPath = join(rootDir, 'tsconfig.json');
  if (!existsSync(tsconfigPath)) {
    checks.push({
      id: 'tsconfig',
      label: 'tsconfig.json Mochi JSX & workspace paths',
      status: 'fail',
      detail: 'tsconfig.json not found',
      fixHint: 'Run "npx create-mochi-app" or add tsconfig.json with jsxImportSource: "mochijs".',
    });
  } else {
    try {
      const ts = JSON.parse(readFileSync(tsconfigPath, 'utf8')) as {
        compilerOptions?: { jsxImportSource?: string; paths?: Record<string, unknown> };
      };
      const hasJsx = ts.compilerOptions?.jsxImportSource === 'mochijs';
      const hasWorkspacePath = Boolean(ts.compilerOptions?.paths?.['@mochi/workspace']);
      checks.push({
        id: 'tsconfig',
        label: 'tsconfig.json Mochi JSX & workspace paths',
        status: hasJsx && hasWorkspacePath ? 'pass' : 'warn',
        detail: `jsxImportSource=${String(ts.compilerOptions?.jsxImportSource)}, @mochi/workspace=${hasWorkspacePath}`,
        ...(!hasJsx || !hasWorkspacePath
          ? {
              fixHint:
                'Set compilerOptions.jsxImportSource="mochijs" and paths["@mochi/workspace"]=[".mochi/workspace.ts"].',
            }
          : {}),
      });
    } catch {
      checks.push({
        id: 'tsconfig',
        label: 'tsconfig.json Mochi JSX & workspace paths',
        status: 'fail',
        detail: 'Invalid JSON in tsconfig.json',
      });
    }
  }

  const configPath = join(rootDir, 'mochi.config.ts');
  checks.push({
    id: 'mochi-config',
    label: 'mochi.config.ts project configuration',
    status: existsSync(configPath) ? 'pass' : 'fail',
    detail: existsSync(configPath) ? 'Found mochi.config.ts' : 'Missing mochi.config.ts',
    ...(!existsSync(configPath) ? { fixHint: 'Create mochi.config.ts in your project root.' } : {}),
  });

  const typegen = await generateWorkspaceIndex({ rootDir });
  checks.push({
    id: 'workspace-typegen',
    label: '@mochi/workspace typegen sync',
    status: 'pass',
    detail: `Indexed ${Object.keys(typegen.index.sprites).length} sprites, ${Object.keys(typegen.index.maps).length} maps, ${Object.keys(typegen.index.scenes).length} scenes in ${typegen.durationMs}ms`,
  });

  // Validate installed plugin manifests if package.json declares any
  const pkgJsonPath = join(rootDir, 'package.json');
  if (existsSync(pkgJsonPath)) {
    const pkg = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const deps = Object.keys(pkg.dependencies ?? {}).filter((name) => name !== 'mochijs');
    for (const dep of deps) {
      const manifestPath = join(rootDir, 'node_modules', dep, 'mochi-plugin.json');
      const vendorManifest = join(
        rootDir,
        '.mochi/vendor',
        dep.replace(/^@[^/]+\//, ''),
        'mochi-plugin.json',
      );
      const targetPath = existsSync(manifestPath)
        ? manifestPath
        : existsSync(vendorManifest)
          ? vendorManifest
          : undefined;
      if (!targetPath) continue;
      try {
        const manifest = validatePluginManifest(JSON.parse(readFileSync(targetPath, 'utf8')));
        checks.push({
          id: `plugin:${dep}`,
          label: `Plugin ${manifest.name}`,
          status: 'pass',
          detail: `v${manifest.version} [${manifest.tier}] (${manifest.permissions.join(', ') || 'no permissions'})`,
        });
      } catch (err) {
        checks.push({
          id: `plugin:${dep}`,
          label: `Plugin ${dep}`,
          status: 'fail',
          detail: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  const vscodeExtJson = join(rootDir, '.vscode/extensions.json');
  checks.push({
    id: 'vscode-workspace',
    label: 'VS Code workspace recommendations & settings',
    status: existsSync(vscodeExtJson) ? 'pass' : 'warn',
    detail: existsSync(vscodeExtJson) ? '.vscode/ configured' : '.vscode/extensions.json missing',
    ...(!existsSync(vscodeExtJson)
      ? { fixHint: 'Add .vscode/extensions.json recommending mochijs.mochi-vscode.' }
      : {}),
  });

  const ok = checks.every((c) => c.status !== 'fail');
  return { ok, rootDir, checks };
}
