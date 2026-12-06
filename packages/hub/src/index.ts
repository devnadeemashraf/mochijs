import {
  MochiError,
  type PluginManifest,
  type PluginPermission,
  type PluginTier,
  findClosestMatches,
  validatePluginManifest,
} from '@mochi/plugin-sdk';

/** Public catalog record returned by Mochi Hub queries. */
export interface HubPluginEntry {
  readonly manifest: PluginManifest;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly installCommand: string;
  readonly exampleUsage: string;
  readonly llmsDoc?: string;
}

/** Filter parameters accepted when searching Mochi Hub. */
export interface HubSearchOptions {
  readonly tier?: PluginTier;
  readonly permission?: PluginPermission;
}

/** Resolved plan produced before installing a plugin into a user project. */
export interface PluginInstallPlan {
  readonly manifest: PluginManifest;
  readonly permissions: readonly PluginPermission[];
  readonly compatible: boolean;
  readonly compatibilityReason?: string;
  readonly entry: HubPluginEntry;
}

/** Port seam for querying Mochi Hub catalogs (local built-in catalog or remote HTTP). */
export interface HubRegistryAdapter {
  listAll(): Promise<readonly HubPluginEntry[]>;
  search(query?: string, options?: HubSearchOptions): Promise<readonly HubPluginEntry[]>;
  getByName(nameOrAlias: string): Promise<HubPluginEntry | undefined>;
}

const BUILTIN_CATALOG: readonly HubPluginEntry[] = [
  {
    manifest: validatePluginManifest({
      name: '@community/mochi-animated-text',
      version: '0.1.0',
      displayName: 'Animated Text',
      description:
        'Community text-animation plugin supporting wave, typewriter, bounce, rainbow, and shake effects for MochiJS worlds and HUDs.',
      tier: 'community',
      engineVersion: '^0.1.0',
      permissions: ['ui:overlay', 'runtime:hooks'],
      author: 'Mochi Community Contributors',
      repository: 'https://github.com/mochijs/mochi-js/tree/main/packages/plugins/animated-text',
      keywords: ['text', 'animation', 'wave', 'typewriter', 'ui', 'hud'],
      exports: {
        client: './dist/index.js',
        llmsDoc: './docs/llms.txt',
      },
    }),
    summary:
      'Animate dialog, banners, and world labels at 60 FPS with wave, typewriter, bounce, rainbow, and shake modes.',
    tags: ['text', 'animate', 'animation', 'wave', 'typewriter', 'ui'],
    installCommand: 'npx mochi add @community/mochi-animated-text',
    exampleUsage: `import { AnimatedText } from '@community/mochi-animated-text';\n<AnimatedText text="Hello, Mochi!" effect="wave" speed={3} />`,
    llmsDoc:
      'Use <AnimatedText text="..." effect="wave" | "typewriter" | "bounce" | "rainbow" | "shake" /> inside <World> or <Hud>.',
  },
];

function matchesQuery(entry: HubPluginEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystacks = [
    entry.manifest.name,
    entry.manifest.displayName ?? '',
    entry.manifest.description,
    entry.summary,
    ...entry.tags,
    ...(entry.manifest.keywords ?? []),
  ];
  return haystacks.some((h) => h.toLowerCase().includes(q));
}

function matchesFilters(entry: HubPluginEntry, options?: HubSearchOptions): boolean {
  if (options?.tier && entry.manifest.tier !== options.tier) return false;
  if (options?.permission && !entry.manifest.permissions.includes(options.permission)) return false;
  return true;
}

function resolveAlias(
  entries: readonly HubPluginEntry[],
  query: string,
): HubPluginEntry | undefined {
  const q = query.trim().toLowerCase();
  const exact = entries.find((e) => e.manifest.name.toLowerCase() === q);
  if (exact) return exact;
  return entries.find((e) => {
    const short = e.manifest.name.replace(/^@[^/]+\/(?:mochi-)?/, '').toLowerCase();
    return short === q || e.manifest.name.toLowerCase().endsWith(`/${q}`);
  });
}

/**
 * Offline-first curated Mochi Hub registry shipping built-in community plugins
 * (and optional custom entries for tests or workspace catalogs).
 */
export class LocalCatalogAdapter implements HubRegistryAdapter {
  private readonly entries: readonly HubPluginEntry[];

  constructor(extraEntries: readonly HubPluginEntry[] = []) {
    const byName = new Map<string, HubPluginEntry>();
    for (const entry of [...BUILTIN_CATALOG, ...extraEntries]) {
      byName.set(entry.manifest.name, entry);
    }
    this.entries = [...byName.values()];
  }

  listAll(): Promise<readonly HubPluginEntry[]> {
    return Promise.resolve(this.entries);
  }

  search(query = '', options?: HubSearchOptions): Promise<readonly HubPluginEntry[]> {
    return Promise.resolve(
      this.entries.filter((entry) => matchesQuery(entry, query) && matchesFilters(entry, options)),
    );
  }

  getByName(nameOrAlias: string): Promise<HubPluginEntry | undefined> {
    return Promise.resolve(resolveAlias(this.entries, nameOrAlias));
  }
}

/**
 * HTTP-backed Mochi Hub registry consuming a JSON catalog endpoint via an injected `fetch` port.
 */
export class HttpRegistryAdapter implements HubRegistryAdapter {
  private readonly endpointUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(endpointUrl: string, fetchImpl: typeof fetch = globalThis.fetch) {
    this.endpointUrl = endpointUrl;
    this.fetchImpl = fetchImpl;
  }

  async listAll(): Promise<readonly HubPluginEntry[]> {
    const res = await this.fetchImpl(this.endpointUrl);
    if (!res.ok) {
      throw new MochiError({
        code: 'MOCHI_H002_REGISTRY_UNAVAILABLE',
        message: `Failed to fetch Mochi Hub catalog (${res.status} ${res.statusText}).`,
        hint: 'Check network connectivity or omit --remote to search the local catalog.',
      });
    }
    const raw = (await res.json()) as unknown;
    if (!Array.isArray(raw)) {
      throw new MochiError({
        code: 'MOCHI_H002_REGISTRY_UNAVAILABLE',
        message: 'Mochi Hub catalog endpoint returned invalid payload (expected JSON array).',
      });
    }
    return raw.map((item) => {
      const obj = item as Record<string, unknown>;
      const manifest = validatePluginManifest(obj['manifest']);
      return {
        manifest,
        summary: typeof obj['summary'] === 'string' ? obj['summary'] : manifest.description,
        tags: Array.isArray(obj['tags'])
          ? (obj['tags'] as string[])
          : [...(manifest.keywords ?? [])],
        installCommand:
          typeof obj['installCommand'] === 'string'
            ? obj['installCommand']
            : `npx mochi add ${manifest.name}`,
        exampleUsage: typeof obj['exampleUsage'] === 'string' ? obj['exampleUsage'] : '',
      };
    });
  }

  async search(query = '', options?: HubSearchOptions): Promise<readonly HubPluginEntry[]> {
    const all = await this.listAll();
    return all.filter((entry) => matchesQuery(entry, query) && matchesFilters(entry, options));
  }

  async getByName(nameOrAlias: string): Promise<HubPluginEntry | undefined> {
    const all = await this.listAll();
    return resolveAlias(all, nameOrAlias);
  }
}

function isEngineVersionCompatible(requiredRange: string, currentVersion: string): boolean {
  const cleanReq = requiredRange.replace(/^[^\d]*/, '');
  const reqParts = cleanReq.split('.').map((n) => Number(n));
  const curParts = currentVersion.split('.').map((n) => Number(n));
  const reqMajor = reqParts[0] ?? 0;
  const reqMinor = reqParts[1] ?? 0;
  const curMajor = curParts[0] ?? 0;
  const curMinor = curParts[1] ?? 0;
  if (requiredRange.startsWith('^')) {
    if (reqMajor === 0) {
      return curMajor === 0 && curMinor >= reqMinor;
    }
    return curMajor === reqMajor && curMinor >= reqMinor;
  }
  return curMajor === reqMajor && curMinor === reqMinor;
}

/** Searches plugins from the supplied {@link HubRegistryAdapter}. */
export async function searchHubPlugins(
  registry: HubRegistryAdapter,
  query = '',
  options?: HubSearchOptions,
): Promise<readonly HubPluginEntry[]> {
  return registry.search(query, options);
}

/**
 * Resolves a plugin by exact name or short alias (`animated-text` -> `@community/mochi-animated-text`),
 * audits manifest permissions, and checks compatibility with `currentEngineVersion`.
 */
export async function resolvePluginInstallPlan(
  registry: HubRegistryAdapter,
  pluginNameOrAlias: string,
  currentEngineVersion: string,
): Promise<PluginInstallPlan> {
  const entry = await registry.getByName(pluginNameOrAlias);
  if (!entry) {
    const all = await registry.listAll();
    const allNames = all.map((e) => e.manifest.name);
    const shortNames = all.map((e) => e.manifest.name.replace(/^@[^/]+\/(?:mochi-)?/, ''));
    const fuzzyShort = findClosestMatches(pluginNameOrAlias, shortNames);
    const fuzzyFull = findClosestMatches(pluginNameOrAlias, allNames);
    const matched = fuzzyFull[0]
      ? fuzzyFull
      : fuzzyShort.map(
          (short) => all.find((e) => e.manifest.name.endsWith(short))?.manifest.name ?? short,
        );

    throw new MochiError({
      code: 'MOCHI_H001_PLUGIN_NOT_FOUND',
      message: `Plugin "${pluginNameOrAlias}" was not found in Mochi Hub.`,
      hint:
        matched.length > 0
          ? `Did you mean "${matched[0]}"? Run "npx mochi hub search" to browse available plugins.`
          : 'Run "npx mochi hub search" to browse available community plugins.',
      availableOptions: allNames,
    });
  }

  const compatible = isEngineVersionCompatible(entry.manifest.engineVersion, currentEngineVersion);
  return {
    manifest: entry.manifest,
    permissions: entry.manifest.permissions,
    compatible,
    ...(!compatible
      ? {
          compatibilityReason: `Requires mochijs ${entry.manifest.engineVersion}, found ${currentEngineVersion}.`,
        }
      : {}),
    entry,
  };
}
