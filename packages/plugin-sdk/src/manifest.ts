import { MochiError, findClosestMatches } from './errors.js';

/** Capability permissions a plugin can request in `mochi-plugin.json`. */
export const PLUGIN_PERMISSIONS = [
  'ui:overlay',
  'runtime:hooks',
  'render:pass',
  'storage:local',
  'network:outbound',
  'server:routes',
] as const;

/** Valid capability permission string declared in `mochi-plugin.json`. */
export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];

/** Trust verification tiers surfaced in Mochi Hub and CLI installers. */
export const PLUGIN_TIERS = ['official', 'verified', 'community'] as const;

/** Trust tier of a plugin in Mochi Hub. */
export type PluginTier = (typeof PLUGIN_TIERS)[number];

/** Entry points exposed by a plugin package. */
export interface PluginExports {
  client?: string;
  server?: string;
  studioPanel?: string;
  llmsDoc?: string;
}

/** Validated `mochi-plugin.json` descriptor. */
export interface PluginManifest {
  name: string;
  version: string;
  displayName?: string;
  description: string;
  tier: PluginTier;
  engineVersion: string;
  permissions: readonly PluginPermission[];
  author?: string;
  repository?: string;
  keywords?: readonly string[];
  exports: PluginExports;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readNonEmptyString(
  obj: Record<string, unknown>,
  field: string,
  manifestName?: string,
): string {
  const value = obj[field];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: `Plugin manifest${manifestName ? ` (${manifestName})` : ''} has invalid or missing "${field}".`,
      hint: `Set "${field}" to a non-empty string in mochi-plugin.json.`,
    });
  }
  return value.trim();
}

function readOptionalString(obj: Record<string, unknown>, field: string): string | undefined {
  const value = obj[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: `Plugin manifest field "${field}" must be a string when specified.`,
      hint: `Remove "${field}" or provide a string value in mochi-plugin.json.`,
    });
  }
  return value;
}

function validateTier(rawTier: unknown, name: string): PluginTier {
  if (typeof rawTier === 'string' && (PLUGIN_TIERS as readonly string[]).includes(rawTier)) {
    return rawTier as PluginTier;
  }
  throw new MochiError({
    code: 'MOCHI_P001_INVALID_MANIFEST',
    message: `Plugin manifest (${name}) has invalid tier "${String(rawTier)}".`,
    hint: `Choose one of the supported verification tiers.`,
    availableOptions: PLUGIN_TIERS,
  });
}

function validatePermissions(rawPermissions: unknown, name: string): readonly PluginPermission[] {
  if (!Array.isArray(rawPermissions)) {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: `Plugin manifest (${name}) must declare "permissions" as an array.`,
      hint: `Set "permissions": [] or list required capabilities from: ${PLUGIN_PERMISSIONS.join(', ')}.`,
      availableOptions: PLUGIN_PERMISSIONS,
    });
  }

  const seen = new Set<PluginPermission>();
  for (const item of rawPermissions) {
    if (typeof item !== 'string' || !(PLUGIN_PERMISSIONS as readonly string[]).includes(item)) {
      const suggestions =
        typeof item === 'string' ? findClosestMatches(item, PLUGIN_PERMISSIONS) : [];
      const suggestionText = suggestions.length > 0 ? ` Did you mean "${suggestions[0]}"?` : '';
      throw new MochiError({
        code: 'MOCHI_P001_INVALID_MANIFEST',
        message: `Plugin manifest (${name}) declares unknown permission "${String(item)}".`,
        hint: `Use only documented Mochi plugin permissions.${suggestionText}`,
        availableOptions: PLUGIN_PERMISSIONS,
      });
    }
    seen.add(item as PluginPermission);
  }
  return [...seen];
}

function validateExports(rawExports: unknown, name: string): PluginExports {
  if (!isRecord(rawExports)) {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: `Plugin manifest (${name}) must declare an "exports" object.`,
      hint: `Add at least one entry such as { "client": "./dist/index.js" }.`,
    });
  }

  const exportsObj: PluginExports = {};
  const keys = ['client', 'server', 'studioPanel', 'llmsDoc'] as const;
  for (const key of keys) {
    const val = readOptionalString(rawExports, key);
    if (val !== undefined) {
      exportsObj[key] = val;
    }
  }

  if (Object.keys(exportsObj).length === 0) {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: `Plugin manifest (${name}) "exports" must specify at least one surface.`,
      hint: `Provide "client", "server", "studioPanel", or "llmsDoc" inside "exports".`,
    });
  }
  return exportsObj;
}

/**
 * Validates raw JSON or object data into a strict {@link PluginManifest}.
 * Throws {@link MochiError} (`MOCHI_P001_INVALID_MANIFEST`) with remediation hints on failure.
 */
export function validatePluginManifest(raw: unknown): PluginManifest {
  if (!isRecord(raw)) {
    throw new MochiError({
      code: 'MOCHI_P001_INVALID_MANIFEST',
      message: 'Plugin manifest must be a JSON object.',
      hint: 'Check mochi-plugin.json syntax and ensure the root value is an object.',
    });
  }

  const name = readNonEmptyString(raw, 'name');
  const version = readNonEmptyString(raw, 'version', name);
  const description = readNonEmptyString(raw, 'description', name);
  const engineVersion = readNonEmptyString(raw, 'engineVersion', name);
  const tier = validateTier(raw['tier'], name);
  const permissions = validatePermissions(raw['permissions'], name);
  const exportsObj = validateExports(raw['exports'], name);

  const displayName = readOptionalString(raw, 'displayName');
  const author = readOptionalString(raw, 'author');
  const repository = readOptionalString(raw, 'repository');

  let keywords: readonly string[] | undefined;
  if (raw['keywords'] !== undefined) {
    if (!Array.isArray(raw['keywords']) || raw['keywords'].some((k) => typeof k !== 'string')) {
      throw new MochiError({
        code: 'MOCHI_P001_INVALID_MANIFEST',
        message: `Plugin manifest (${name}) field "keywords" must be an array of strings.`,
        hint: 'Provide string tags such as ["ui", "text", "animation"].',
      });
    }
    keywords = [...(raw['keywords'] as string[])];
  }

  return {
    name,
    version,
    description,
    tier,
    engineVersion,
    permissions,
    exports: exportsObj,
    ...(displayName !== undefined ? { displayName } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(repository !== undefined ? { repository } : {}),
    ...(keywords !== undefined ? { keywords } : {}),
  };
}
