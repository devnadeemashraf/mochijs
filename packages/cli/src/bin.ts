#!/usr/bin/env node
import {
  HttpRegistryAdapter,
  type HubRegistryAdapter,
  LocalCatalogAdapter,
  resolvePluginInstallPlan,
  searchHubPlugins,
} from '@mochi/hub';
import { MochiError } from '@mochi/plugin-sdk';
import { startStudioServer } from '@mochi/studio';
import { generateWorkspaceIndex, watchWorkspaceIndex } from '@mochi/typegen';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPluginInProject } from './commands/add.js';
import { runDoctor } from './commands/doctor.js';
import { startStdioMcpServer } from './mcp-server.js';
import { createCliStudioWorkspacePort } from './studio-adapter.js';
import { AVAILABLE_TEMPLATES, TEMPLATE_DESCRIPTIONS, scaffoldProject } from './templates.js';
import { runProductionBuild, startDevServer } from './vite-plugin.js';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | boolean>;
}

const VALUE_FLAGS = new Set(['template', 'port', 'host', 'registry', 'dir']);

function parseCliArgs(argv: readonly string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token.startsWith('--')) {
      const raw = token.slice(2);
      const eq = raw.indexOf('=');
      if (eq !== -1) {
        flags[raw.slice(0, eq)] = raw.slice(eq + 1);
      } else if (VALUE_FLAGS.has(raw) && argv[i + 1] && !argv[i + 1]!.startsWith('-')) {
        flags[raw] = argv[i + 1]!;
        i++;
      } else {
        flags[raw] = true;
      }
    } else if (token === '-h') {
      flags['help'] = true;
    } else if (token === '-v') {
      flags['version'] = true;
    } else if (token === '-y') {
      flags['yes'] = true;
    } else if (token === '-t' && argv[i + 1]) {
      flags['template'] = argv[i + 1]!;
      i++;
    } else {
      positional.push(token);
    }
  }

  return { positional, flags };
}

function createRegistryFromFlags(flags: Record<string, string | boolean>): HubRegistryAdapter {
  const registryUrl = typeof flags['registry'] === 'string' ? flags['registry'] : undefined;
  return registryUrl ? new HttpRegistryAdapter(registryUrl) : new LocalCatalogAdapter();
}

function formatTemplateLines(): string {
  return AVAILABLE_TEMPLATES.map((id) => `  ${id.padEnd(10)} ${TEMPLATE_DESCRIPTIONS[id]}`).join(
    '\n',
  );
}

function printHelp(): void {
  console.info(`MochiJS CLI v0.1.0 — Declarative 2D/2.5D Web Game Engine

Usage:
  mochi studio [--port 4400] [--dir <workspaces-dir>] [--open]
  mochi create <dir> [--template blank|grid-4dir|8dir] [--local] [--no-install]
  mochi dev [--port 5173] [--open] [--mcp]
  mochi build
  mochi typegen [--watch]
  mochi hub search [query] [--json]
  mochi hub list [--json]
  mochi hub info <plugin> [--json]
  mochi add <plugin> [--local] [--yes]
  mochi doctor [--json]
  mochi llms [--full]

Templates:
${formatTemplateLines()}
`);
}

function readLlmsDoc(full: boolean): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, '../../core/docs', full ? 'llms-full.txt' : 'llms.txt'),
    join(process.cwd(), 'node_modules/mochijs/docs', full ? 'llms-full.txt' : 'llms.txt'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return readFileSync(candidate, 'utf8');
    }
  }
  return 'Run inside a MochiJS workspace or inspect mochijs/llms.txt.';
}

async function run(): Promise<void> {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  const command = positional[0];

  if (flags['version']) {
    console.info('0.1.0');
    return;
  }
  if (!command || flags['help'] || command === 'help') {
    printHelp();
    return;
  }

  const cwd = process.cwd();

  switch (command) {
    case 'create': {
      const target = positional[1] ?? 'my-mochi-game';
      const template = typeof flags['template'] === 'string' ? flags['template'] : 'blank';
      const pm = flags['pnpm'] ? 'pnpm' : 'npm';
      const result = await scaffoldProject({
        targetDir: resolve(cwd, target),
        template,
        install: flags['no-install'] ? false : true,
        ...(flags['local'] !== undefined ? { local: Boolean(flags['local']) } : {}),
        packageManager: pm,
      });

      console.info(
        `\nCreated MochiJS project "${result.projectName}" (${result.template} template)`,
      );
      console.info(`Location: ${result.projectDir}`);
      if (result.localMode) {
        console.info('Mode: local workspace packages linked under .mochi/vendor/');
      }
      console.info('\nNext steps:');
      console.info(`  cd ${target}`);
      if (flags['no-install']) {
        console.info('  npm install');
      }
      console.info('  npm run dev');
      console.info('  code .');
      console.info('  npx mochi hub search animate\n');
      return;
    }

    case 'dev': {
      if (flags['mcp']) {
        startStdioMcpServer(cwd);
        console.error('[mochi] MCP stdio inspection bridge ready.');
        return;
      }
      const port = typeof flags['port'] === 'string' ? Number(flags['port']) : 5173;
      const host =
        typeof flags['host'] === 'string'
          ? flags['host']
          : flags['host'] === true
            ? true
            : '127.0.0.1';
      const dev = await startDevServer({
        rootDir: cwd,
        port,
        host,
        open: Boolean(flags['open']),
      });
      console.info(`[mochi] Dev server running at ${dev.url}`);
      console.info('[mochi] Press F2 in browser to open Mochi DevTools.');
      return;
    }

    case 'build': {
      await runProductionBuild(cwd);
      console.info('[mochi] Production build complete in dist/');
      return;
    }

    case 'typegen': {
      if (flags['watch']) {
        await watchWorkspaceIndex({ rootDir: cwd }, (res) => {
          console.info(`[mochi] Updated @mochi/workspace in ${res.durationMs}ms`);
        });
        console.info('[mochi] Watching assets/ and src/scenes/ for changes...');
        return;
      }
      const res = await generateWorkspaceIndex({ rootDir: cwd });
      console.info(`[mochi] Generated .mochi/workspace.ts in ${res.durationMs}ms`);
      return;
    }

    case 'hub': {
      const sub = positional[1] ?? 'list';
      const registry = createRegistryFromFlags(flags);
      const asJson = Boolean(flags['json']);

      if (sub === 'info') {
        const target = positional[2];
        if (!target) {
          throw new MochiError({
            code: 'MOCHI_C003_MISSING_ARGUMENT',
            message: 'Missing plugin name for "mochi hub info <plugin>".',
            hint: 'Example: npx mochi hub info @community/mochi-animated-text',
          });
        }
        const plan = await resolvePluginInstallPlan(registry, target, '0.1.0');
        if (asJson) {
          console.info(JSON.stringify(plan.entry, null, 2));
        } else {
          console.info(`${plan.manifest.name}@${plan.manifest.version} [${plan.manifest.tier}]`);
          console.info(`  ${plan.manifest.description}`);
          console.info(`  Permissions: ${plan.permissions.join(', ') || 'none'}`);
          console.info(`  Install:     ${plan.entry.installCommand}`);
          console.info(`\nExample:\n${plan.entry.exampleUsage}`);
        }
        return;
      }

      const query = sub === 'search' ? (positional[2] ?? '') : '';
      const matches = await searchHubPlugins(registry, query);
      if (asJson) {
        console.info(JSON.stringify(matches, null, 2));
        return;
      }
      if (matches.length === 0) {
        console.info(`No Mochi Hub plugins matched "${query}".`);
        return;
      }
      console.info('Mochi Hub Plugins:\n');
      for (const item of matches) {
        console.info(`  ${item.manifest.name}@${item.manifest.version} [${item.manifest.tier}]`);
        console.info(`    ${item.summary}`);
        console.info(`    Permissions: ${item.manifest.permissions.join(', ') || 'none'}`);
        console.info(`    Install: ${item.installCommand}\n`);
      }
      return;
    }

    case 'add': {
      const pluginQuery = positional[1];
      if (!pluginQuery) {
        throw new MochiError({
          code: 'MOCHI_C003_MISSING_ARGUMENT',
          message: 'Missing plugin identifier for "mochi add <plugin>".',
          hint: 'Run "npx mochi hub search" to browse plugins, then run "npx mochi add @community/mochi-animated-text".',
        });
      }
      const pm = flags['pnpm'] ? 'pnpm' : 'npm';
      const registry = createRegistryFromFlags(flags);
      const result = await installPluginInProject({
        rootDir: cwd,
        pluginQuery,
        registry,
        ...(flags['local'] !== undefined ? { local: Boolean(flags['local']) } : {}),
        skipPackageManagerRun: Boolean(flags['no-install']),
        packageManager: pm,
      });
      console.info(`\nInstalled ${result.pluginName}@${result.version} [${result.tier}]`);
      console.info(`Declared permissions: ${result.permissions.join(', ') || 'none'}`);
      if (result.configUpdated) {
        console.info(`Registered ${result.exportSymbol} in mochi.config.ts`);
      }
      console.info('\nUsage example:\n' + result.exampleUsage + '\n');
      return;
    }

    case 'doctor': {
      const report = await runDoctor(cwd);
      if (flags['json']) {
        console.info(JSON.stringify(report, null, 2));
      } else {
        console.info(`Mochi Doctor (${report.rootDir})\n`);
        for (const check of report.checks) {
          const icon =
            check.status === 'pass' ? '[OK]' : check.status === 'warn' ? '[WARN]' : '[FAIL]';
          console.info(`  ${icon} ${check.label}: ${check.detail}`);
          if (check.fixHint) {
            console.info(`       Fix: ${check.fixHint}`);
          }
        }
        console.info('');
      }
      if (!report.ok) process.exitCode = 1;
      return;
    }

    case 'studio': {
      const studioPort = typeof flags['port'] === 'string' ? Number(flags['port']) : 4400;
      const host = typeof flags['host'] === 'string' ? flags['host'] : '127.0.0.1';
      const defaultRoot = typeof flags['dir'] === 'string' ? resolve(cwd, flags['dir']) : undefined;
      const studioPortAdapter = createCliStudioWorkspacePort(
        defaultRoot !== undefined ? { defaultWorkspacesRoot: defaultRoot } : {},
      );
      const studio = await startStudioServer({
        port: studioPortAdapter,
        serverPort: studioPort,
        host,
        ...(existsSync(join(cwd, 'mochi.config.ts')) ? { initialProjectDir: cwd } : {}),
      });
      console.info(`\n[mochi] Mochi Studio running at ${studio.url}`);
      console.info(
        `[mochi] Default projects root: ${studioPortAdapter.getDefaultWorkspacesRoot()}`,
      );
      if (flags['open']) {
        const openCmd =
          process.platform === 'win32'
            ? spawn('cmd.exe', ['/d', '/c', 'start', '', studio.url], {
                detached: true,
                stdio: 'ignore',
              })
            : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [studio.url], {
                detached: true,
                stdio: 'ignore',
              });
        openCmd.unref();
      }
      return;
    }

    case 'llms': {
      console.info(readLlmsDoc(Boolean(flags['full'])));
      return;
    }

    default:
      throw new MochiError({
        code: 'MOCHI_C004_UNKNOWN_COMMAND',
        message: `Unknown Mochi CLI command "${command}".`,
        hint: 'Run "mochi --help" to see supported commands.',
        availableOptions: [
          'studio',
          'create',
          'dev',
          'build',
          'typegen',
          'hub',
          'add',
          'doctor',
          'llms',
        ],
      });
  }
}

run().catch((err: unknown) => {
  if (err instanceof MochiError) {
    console.error(err.format());
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exitCode = 1;
});
