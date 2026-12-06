import { type HubRegistryAdapter, LocalCatalogAdapter, resolvePluginInstallPlan } from '@mochi/hub';
import { MochiError, type PluginPermission } from '@mochi/plugin-sdk';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { findMonorepoRoot, runPackageInstall, stageLocalPackages } from '../local-packages.js';

/** Progress callback emitted while resolving and installing a Mochi Hub plugin. */
export type PluginInstallProgressCallback = (update: {
  readonly phase: string;
  readonly percent: number;
  readonly message: string;
}) => void;

/** Options for installing a community or official plugin into a Mochi project. */
export interface InstallPluginOptions {
  readonly rootDir: string;
  readonly pluginQuery: string;
  readonly local?: boolean;
  readonly registry?: HubRegistryAdapter;
  readonly skipPackageManagerRun?: boolean;
  readonly packageManager?: 'npm' | 'pnpm';
  readonly silentInstall?: boolean;
  readonly onProgress?: PluginInstallProgressCallback;
}

/** Result returned after installing and registering a plugin. */
export interface InstallPluginResult {
  readonly pluginName: string;
  readonly version: string;
  readonly tier: string;
  readonly permissions: readonly PluginPermission[];
  readonly exportSymbol: string;
  readonly configUpdated: boolean;
  readonly exampleUsage: string;
}

function toPluginExportSymbol(packageName: string): string {
  const short = packageName.replace(/^@[^/]+\/(?:mochi-)?/, '');
  const camel = short
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part, idx) =>
      idx === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase(),
    )
    .join('');
  return `${camel || 'mochi'}Plugin`;
}

function registerPluginInConfig(
  configContent: string,
  packageName: string,
  symbolName: string,
): { nextContent: string; updated: boolean } {
  const importLine = `import { ${symbolName} } from '${packageName}';`;
  let updated = false;
  let next = configContent;

  if (!next.includes(packageName)) {
    next = `${importLine}\n${next}`;
    updated = true;
  }

  if (!new RegExp(`plugins:\\s*\\[[^\\]]*\\b${symbolName}\\b`).test(next)) {
    const emptyArrMatch = /plugins:\s*\[\s*\]/.exec(next);
    if (emptyArrMatch) {
      next = next.replace(/plugins:\s*\[\s*\]/, `plugins: [${symbolName}]`);
      updated = true;
    } else {
      const nonEmptyMatch = /(plugins:\s*\[)([^\]]*)(\])/.exec(next);
      if (nonEmptyMatch) {
        const inner = nonEmptyMatch[2]?.trim() ?? '';
        const separator = inner.endsWith(',') || inner.length === 0 ? ' ' : ', ';
        next = next.replace(/(plugins:\s*\[)([^\]]*)(\])/, `$1${inner}${separator}${symbolName}$3`);
        updated = true;
      }
    }
  }

  return { nextContent: next, updated };
}

/**
 * Resolves a plugin from Mochi Hub, verifies compatibility and permissions, installs it
 * into `package.json`, wires it into `mochi.config.ts`, and updates `.mochi/llms-plugins.txt`.
 */
export async function installPluginInProject(
  options: InstallPluginOptions,
): Promise<InstallPluginResult> {
  const rootDir = resolve(options.rootDir);
  const registry = options.registry ?? new LocalCatalogAdapter();
  const plan = await resolvePluginInstallPlan(registry, options.pluginQuery, '0.1.0');

  if (!plan.compatible) {
    throw new MochiError({
      code: 'MOCHI_H003_INCOMPATIBLE_ENGINE',
      message:
        plan.compatibilityReason ??
        `Plugin ${plan.manifest.name} is incompatible with mochijs 0.1.0.`,
      hint: `Upgrade mochijs or pick a plugin version targeting ^0.1.0.`,
    });
  }

  const pkgJsonPath = join(rootDir, 'package.json');
  const pkgJson = JSON.parse(readFileSync(pkgJsonPath, 'utf8')) as {
    dependencies?: Record<string, string>;
    [key: string]: unknown;
  };
  pkgJson.dependencies = pkgJson.dependencies ?? {};

  options.onProgress?.({
    phase: 'stage',
    percent: 25,
    message: `Staging ${plan.manifest.name}@${plan.manifest.version}...`,
  });

  const monorepoRoot = findMonorepoRoot(rootDir);
  const useLocal = Boolean(options.local ?? monorepoRoot);
  if (useLocal && monorepoRoot) {
    const staged = stageLocalPackages(monorepoRoot, rootDir, [plan.manifest.name]);
    pkgJson.dependencies[plan.manifest.name] =
      staged[plan.manifest.name] ?? `^${plan.manifest.version}`;
  } else {
    pkgJson.dependencies[plan.manifest.name] = `^${plan.manifest.version}`;
  }
  writeFileSync(pkgJsonPath, JSON.stringify(pkgJson, null, 2) + '\n', 'utf8');

  if (!options.skipPackageManagerRun) {
    const pm = options.packageManager ?? 'npm';
    options.onProgress?.({
      phase: 'install',
      percent: 45,
      message: `Installing ${plan.manifest.name} silently (${pm})...`,
    });
    let progressTick = 50;
    await runPackageInstall(rootDir, pm, {
      silent: options.silentInstall ?? false,
      onLog: (line) => {
        progressTick = Math.min(88, progressTick + 4);
        options.onProgress?.({
          phase: 'install',
          percent: progressTick,
          message: line.slice(0, 120),
        });
      },
    });
  }

  options.onProgress?.({
    phase: 'register',
    percent: 92,
    message: 'Registering plugin in mochi.config.ts and AI context...',
  });

  const symbolName = toPluginExportSymbol(plan.manifest.name);
  const configPath = join(rootDir, 'mochi.config.ts');
  let configUpdated = false;
  if (existsSync(configPath)) {
    const currentConfig = readFileSync(configPath, 'utf8');
    const reg = registerPluginInConfig(currentConfig, plan.manifest.name, symbolName);
    if (reg.updated) {
      writeFileSync(configPath, reg.nextContent, 'utf8');
      configUpdated = true;
    }
  }

  // Append plugin AI docs into .mochi/llms-plugins.txt
  const mochiDir = join(rootDir, '.mochi');
  mkdirSync(mochiDir, { recursive: true });
  const llmsPath = join(mochiDir, 'llms-plugins.txt');
  const existingLlms = existsSync(llmsPath)
    ? readFileSync(llmsPath, 'utf8')
    : '# Installed Mochi Plugins\n';
  if (!existingLlms.includes(plan.manifest.name)) {
    const snippet = [
      '',
      `## ${plan.manifest.name}@${plan.manifest.version} (${plan.manifest.tier})`,
      `Permissions: ${plan.permissions.join(', ') || 'none'}`,
      plan.entry.llmsDoc ?? plan.entry.exampleUsage,
    ].join('\n');
    writeFileSync(llmsPath, `${existingLlms.trimEnd()}\n${snippet}\n`, 'utf8');
  }

  return {
    pluginName: plan.manifest.name,
    version: plan.manifest.version,
    tier: plan.manifest.tier,
    permissions: plan.permissions,
    exportSymbol: symbolName,
    configUpdated,
    exampleUsage: plan.entry.exampleUsage,
  };
}
