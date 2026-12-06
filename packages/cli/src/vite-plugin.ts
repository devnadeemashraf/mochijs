import { LocalCatalogAdapter } from '@mochi/hub';
import { generateWorkspaceIndex, watchWorkspaceIndex } from '@mochi/typegen';
import { cpSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { type Plugin, type ViteDevServer, build as viteBuild, createServer } from 'vite';

/**
 * Resolves a canonical OS path with native realpath expansion on existing ancestors
 * so Windows 8.3 short paths (e.g. `RUNNER~1`) never break Vite's strict `~` guard.
 */
export function resolveCanonicalPath(targetPath: string): string {
  let current = resolve(targetPath);
  const trailingSegments: string[] = [];

  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) {
      return resolve(targetPath);
    }
    trailingSegments.unshift(basename(current));
    current = parent;
  }

  let canonicalBase: string;
  try {
    canonicalBase = realpathSync.native(current);
  } catch {
    canonicalBase = current;
  }

  return trailingSegments.length > 0 ? join(canonicalBase, ...trailingSegments) : canonicalBase;
}

/** Vite plugin integrating `@mochi/workspace`, JSX transform, asset copying, and dev hub endpoints. */
export function createMochiVitePlugin(rootDir: string): Plugin {
  const absRoot = resolveCanonicalPath(rootDir);
  const workspaceTsPath = join(absRoot, '.mochi/workspace.ts');
  const workspaceJsonPath = join(absRoot, '.mochi/workspace.json');
  let outDir = 'dist';

  return {
    name: 'mochi-vite-plugin',
    config(userConfig, env) {
      if (userConfig.build?.outDir) {
        outDir = userConfig.build.outDir;
      }
      return {
        root: absRoot,
        resolve: {
          alias: {
            '@mochi/workspace': workspaceTsPath,
          },
        },
        oxc: {
          jsx: {
            runtime: 'automatic',
            importSource: 'mochijs',
            development: env.mode === 'development',
          },
        },
        optimizeDeps: {
          exclude: ['@mochi/workspace'],
        },
      };
    },
    closeBundle() {
      const assetsSrc = join(absRoot, 'assets');
      const assetsDest = resolve(absRoot, outDir, 'assets');
      if (existsSync(assetsSrc)) {
        cpSync(assetsSrc, assetsDest, { recursive: true });
      }
    },
    configureServer(server) {
      server.middlewares.use('/__mochi/workspace.json', (_req, res) => {
        res.setHeader('content-type', 'application/json');
        if (existsSync(workspaceJsonPath)) {
          res.end(readFileSync(workspaceJsonPath, 'utf8'));
        } else {
          res.end(JSON.stringify({ sprites: {}, maps: {}, audio: {}, scenes: {} }));
        }
      });

      server.middlewares.use('/__mochi/hub.json', (_req, res) => {
        void (async () => {
          const catalog = await new LocalCatalogAdapter().listAll();
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(catalog, null, 2));
        })();
      });
    },
  };
}

/** Starts Vite dev server with stateful HMR and `<150ms` incremental typegen. */
export async function startDevServer(options: {
  rootDir: string;
  port?: number;
  host?: string | boolean;
  open?: boolean;
  silent?: boolean;
  onLog?: (line: string) => void;
}): Promise<{ server: ViteDevServer; url: string; close: () => Promise<void> }> {
  const rootDir = resolveCanonicalPath(options.rootDir);
  const initialTypegen = await generateWorkspaceIndex({ rootDir });
  const initMsg = `[mochi] Indexed workspace in ${initialTypegen.durationMs}ms (.mochi/workspace.ts)`;
  if (options.silent) options.onLog?.(initMsg);
  else console.info(initMsg);

  const watcher = await watchWorkspaceIndex({ rootDir }, (res) => {
    const msg = `[mochi] Regenerated @mochi/workspace in ${res.durationMs}ms`;
    if (options.silent) options.onLog?.(msg);
    else console.info(msg);
  });

  const host = options.host ?? '127.0.0.1';
  const server = await createServer({
    root: rootDir,
    clearScreen: false,
    ...(options.silent ? { logLevel: 'silent' as const } : {}),
    plugins: [createMochiVitePlugin(rootDir)],
    server: {
      host,
      port: options.port ?? 5173,
      open: options.open ?? false,
    },
  });

  await server.listen();
  const resolvedUrls = server.resolvedUrls;
  const fallbackHost = typeof host === 'string' ? host : '127.0.0.1';
  const url = resolvedUrls?.local[0] ?? `http://${fallbackHost}:${options.port ?? 5173}`;

  return {
    server,
    url,
    close: async () => {
      await watcher.close();
      await server.close();
    },
  };
}

/** Runs workspace typegen followed by a production Vite build into `dist/`. */
export async function runProductionBuild(
  rootDir: string,
  options: { readonly silent?: boolean } = {},
): Promise<void> {
  const absRoot = resolveCanonicalPath(rootDir);
  await generateWorkspaceIndex({ rootDir: absRoot });
  await viteBuild({
    root: absRoot,
    clearScreen: false,
    ...(options.silent ? { logLevel: 'silent' as const } : {}),
    plugins: [createMochiVitePlugin(absRoot)],
  });
}
