import { MochiError, findClosestMatches } from '@mochi/plugin-sdk';
import { existsSync, watch } from 'node:fs';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, relative, resolve } from 'node:path';

/** Indexed sprite asset metadata surfaced in `@mochi/workspace`. */
export interface IndexedSprite {
  readonly key: string;
  readonly path: string;
  readonly format: string;
  readonly width?: number;
  readonly height?: number;
}

/** Indexed map asset metadata surfaced in `@mochi/workspace`. */
export interface IndexedMap {
  readonly key: string;
  readonly path: string;
  readonly width?: number;
  readonly height?: number;
  readonly spawns: readonly string[];
  readonly zones: readonly string[];
}

/** Indexed audio asset metadata surfaced in `@mochi/workspace`. */
export interface IndexedAudio {
  readonly key: string;
  readonly path: string;
  readonly format: string;
}

/** Indexed scene metadata surfaced in `@mochi/workspace`. */
export interface IndexedScene {
  readonly key: string;
  readonly name: string;
  readonly file: string;
}

/** Complete generated workspace metadata stored in `.mochi/workspace.json`. */
export interface WorkspaceIndex {
  readonly generatedAt: string;
  readonly rootDir: string;
  readonly sprites: Record<string, IndexedSprite>;
  readonly maps: Record<string, IndexedMap>;
  readonly audio: Record<string, IndexedAudio>;
  readonly scenes: Record<string, IndexedScene>;
}

/** Options accepted by {@link generateWorkspaceIndex}. */
export interface TypegenOptions {
  readonly rootDir: string;
  readonly outDir?: string;
}

/** Result returned by {@link generateWorkspaceIndex}. */
export interface WorkspaceIndexResult {
  readonly index: WorkspaceIndex;
  readonly tsFilePath: string;
  readonly jsonFilePath: string;
  readonly durationMs: number;
  readonly changed: boolean;
}

/** Active file watcher handle returned by {@link watchWorkspaceIndex}. */
export interface WorkspaceWatcher {
  close(): Promise<void>;
}

function toPascalIdentifier(fileName: string): string {
  const stem = basename(fileName, extname(fileName));
  const parts = stem
    .split(/[^a-zA-Z0-9]+/)
    .filter((p) => p.length > 0)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  const joined = parts.join('') || 'Asset';
  return /^[0-9]/.test(joined) ? `Asset${joined}` : joined;
}

function toUnixRelative(rootDir: string, absPath: string): string {
  return relative(rootDir, absPath).replace(/\\/g, '/');
}

async function listFilesRecursive(dir: string): Promise<string[]> {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(full)));
    } else if (entry.isFile()) {
      files.push(full);
    }
  }
  return files.sort();
}

async function readSpriteDimensions(
  filePath: string,
  ext: string,
): Promise<{ width?: number; height?: number }> {
  try {
    if (ext === '.png') {
      const buf = await readFile(filePath);
      if (buf.length >= 24 && buf.toString('ascii', 1, 4) === 'PNG') {
        return {
          width: buf.readUInt32BE(16),
          height: buf.readUInt32BE(20),
        };
      }
    } else if (ext === '.svg') {
      const text = await readFile(filePath, 'utf8');
      const vb = /viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(text);
      if (vb?.[1] && vb[2]) {
        return { width: Number(vb[1]), height: Number(vb[2]) };
      }
      const wMatch = /\bwidth\s*=\s*["'](\d+(?:\.\d+)?)["']/i.exec(text);
      const hMatch = /\bheight\s*=\s*["'](\d+(?:\.\d+)?)["']/i.exec(text);
      if (wMatch?.[1] && hMatch?.[1]) {
        return { width: Number(wMatch[1]), height: Number(hMatch[1]) };
      }
    }
  } catch {
    // Non-fatal metadata extraction failure; asset path remains indexed.
  }
  return {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readMapMetadata(
  filePath: string,
): Promise<{ width?: number; height?: number; spawns: string[]; zones: string[] }> {
  try {
    const raw = JSON.parse(await readFile(filePath, 'utf8')) as unknown;
    if (!isRecord(raw)) return { spawns: [], zones: [] };
    const width = typeof raw['width'] === 'number' ? raw['width'] : undefined;
    const height = typeof raw['height'] === 'number' ? raw['height'] : undefined;
    const spawns = isRecord(raw['spawns']) ? Object.keys(raw['spawns']) : [];
    const zones = isRecord(raw['zones']) ? Object.keys(raw['zones']) : [];
    return {
      ...(width !== undefined ? { width } : {}),
      ...(height !== undefined ? { height } : {}),
      spawns,
      zones,
    };
  } catch {
    return { spawns: [], zones: [] };
  }
}

function extractScenesFromTsx(content: string): string[] {
  const names = new Set<string>();
  const tagRegex = /<Scene\b[^>]*\bname\s*=\s*["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(content)) !== null) {
    if (match[1]) names.add(match[1]);
  }
  return [...names];
}

function formatRecordLiteral(entries: Record<string, unknown>): string {
  return JSON.stringify(entries, null, 2);
}

function buildWorkspaceTsContent(index: WorkspaceIndex): string {
  const mapsObj: Record<string, unknown> = {};
  for (const [key, map] of Object.entries(index.maps)) {
    const spawnsRecord: Record<string, string> = {};
    for (const sp of map.spawns) spawnsRecord[sp] = sp;
    const zonesRecord: Record<string, string> = {};
    for (const zn of map.zones) zonesRecord[zn] = zn;
    mapsObj[key] = {
      key: map.key,
      path: map.path,
      ...(map.width !== undefined ? { width: map.width } : {}),
      ...(map.height !== undefined ? { height: map.height } : {}),
      spawns: spawnsRecord,
      zones: zonesRecord,
    };
  }

  return `// AUTO-GENERATED BY @mochi/typegen — DO NOT EDIT BY HAND
/* eslint-disable */

/** Indexed sprite assets discovered in assets/sprites */
export const Sprites = ${formatRecordLiteral(index.sprites)} as const;

/** Indexed map assets, spawn points, and trigger zones discovered in assets/maps */
export const Maps = ${formatRecordLiteral(mapsObj)} as const;

/** Indexed audio tracks discovered in assets/audio */
export const Audio = ${formatRecordLiteral(index.audio)} as const;

/** Indexed scenes discovered in src/scenes */
export const Scenes = ${formatRecordLiteral(index.scenes)} as const;

export type WorkspaceSpriteKey = keyof typeof Sprites;
export type WorkspaceMapKey = keyof typeof Maps;
export type WorkspaceAudioKey = keyof typeof Audio;
export type WorkspaceSceneKey = keyof typeof Scenes;
`;
}

async function writeIfChanged(filePath: string, content: string): Promise<boolean> {
  try {
    const existing = await readFile(filePath, 'utf8');
    if (existing === content) return false;
  } catch {
    // File does not exist yet.
  }
  await writeFile(filePath, content, 'utf8');
  return true;
}

/**
 * Resolves a named workspace symbol or throws `MOCHI_E102_INVALID_WORKSPACE_REF`
 * with closest matching candidate hints.
 */
export function assertWorkspaceRef<T extends Record<string, unknown>>(
  category: string,
  collection: T,
  key: string,
): T[keyof T] {
  if (key in collection) {
    return collection[key as keyof T]!;
  }
  const available = Object.keys(collection);
  const suggestions = findClosestMatches(key, available);
  const hint =
    suggestions.length > 0
      ? `Did you mean "${suggestions[0]}"? Run "npx mochi typegen" after adding new assets.`
      : `Add the missing asset to your workspace or run "npx mochi typegen".`;
  throw new MochiError({
    code: 'MOCHI_E102_INVALID_WORKSPACE_REF',
    message: `${category} reference "${key}" does not exist in @mochi/workspace.`,
    hint,
    availableOptions: available,
  });
}

/**
 * Scans project assets and scene files to generate `.mochi/workspace.ts`
 * and `.mochi/workspace.json`.
 */
export async function generateWorkspaceIndex(
  options: TypegenOptions,
): Promise<WorkspaceIndexResult> {
  const start = performance.now();
  const rootDir = resolve(options.rootDir);
  const outDir = resolve(options.outDir ?? join(rootDir, '.mochi'));

  const sprites: Record<string, IndexedSprite> = {};
  const maps: Record<string, IndexedMap> = {};
  const audio: Record<string, IndexedAudio> = {};
  const scenes: Record<string, IndexedScene> = {};

  const spriteExts = new Set(['.png', '.webp', '.svg', '.aseprite']);
  const audioExts = new Set(['.ogg', '.mp3', '.wav', '.opus']);

  const [spriteFiles, mapFiles, audioFiles, sceneFiles] = await Promise.all([
    listFilesRecursive(join(rootDir, 'assets/sprites')),
    listFilesRecursive(join(rootDir, 'assets/maps')),
    listFilesRecursive(join(rootDir, 'assets/audio')),
    listFilesRecursive(join(rootDir, 'src/scenes')),
  ]);

  await Promise.all(
    spriteFiles.map(async (file) => {
      const ext = extname(file).toLowerCase();
      if (!spriteExts.has(ext)) return;
      const key = toPascalIdentifier(file);
      const dims = await readSpriteDimensions(file, ext);
      sprites[key] = {
        key,
        path: toUnixRelative(rootDir, file),
        format: ext.slice(1),
        ...dims,
      };
    }),
  );

  await Promise.all(
    mapFiles.map(async (file) => {
      if (extname(file).toLowerCase() !== '.json') return;
      const key = toPascalIdentifier(file);
      const meta = await readMapMetadata(file);
      maps[key] = {
        key,
        path: toUnixRelative(rootDir, file),
        ...meta,
      };
    }),
  );

  for (const file of audioFiles) {
    const ext = extname(file).toLowerCase();
    if (!audioExts.has(ext)) continue;
    const key = toPascalIdentifier(file);
    audio[key] = {
      key,
      path: toUnixRelative(rootDir, file),
      format: ext.slice(1),
    };
  }

  await Promise.all(
    sceneFiles.map(async (file) => {
      const ext = extname(file).toLowerCase();
      if (ext !== '.tsx' && ext !== '.ts') return;
      const text = await readFile(file, 'utf8');
      const sceneNames = extractScenesFromTsx(text);
      for (const name of sceneNames) {
        const key = toPascalIdentifier(name);
        scenes[key] = {
          key,
          name,
          file: toUnixRelative(rootDir, file),
        };
      }
    }),
  );

  const index: WorkspaceIndex = {
    generatedAt: new Date().toISOString(),
    rootDir: rootDir.replace(/\\/g, '/'),
    sprites,
    maps,
    audio,
    scenes,
  };

  await mkdir(outDir, { recursive: true });
  const tsFilePath = join(outDir, 'workspace.ts');
  const jsonFilePath = join(outDir, 'workspace.json');

  const tsChanged = await writeIfChanged(tsFilePath, buildWorkspaceTsContent(index));
  // Compare semantic payload excluding volatile timestamp when checking change
  const jsonText = JSON.stringify(index, null, 2);
  let jsonChanged = true;
  if (existsSync(jsonFilePath)) {
    try {
      const prev = JSON.parse(await readFile(jsonFilePath, 'utf8')) as Partial<WorkspaceIndex>;
      const prevWithoutTime = JSON.stringify({ ...prev, generatedAt: '' });
      const nextWithoutTime = JSON.stringify({ ...index, generatedAt: '' });
      if (prevWithoutTime === nextWithoutTime) {
        jsonChanged = false;
      }
    } catch {
      jsonChanged = true;
    }
  }
  if (jsonChanged) {
    await writeFile(jsonFilePath, jsonText, 'utf8');
  }

  const durationMs = Number((performance.now() - start).toFixed(2));
  return {
    index,
    tsFilePath,
    jsonFilePath,
    durationMs,
    changed: tsChanged || jsonChanged,
  };
}

/**
 * Watches `assets/` and `src/scenes/` and regenerates `@mochi/workspace` incrementally.
 */
export async function watchWorkspaceIndex(
  options: TypegenOptions & { debounceMs?: number },
  onUpdate?: (result: WorkspaceIndexResult) => void,
): Promise<WorkspaceWatcher> {
  const initial = await generateWorkspaceIndex(options);
  onUpdate?.(initial);

  const rootDir = resolve(options.rootDir);
  const dirsToWatch = [join(rootDir, 'assets'), join(rootDir, 'src/scenes')];
  const watchers: Array<ReturnType<typeof watch>> = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let inFlight: Promise<void> | undefined;

  const runRegen = async (): Promise<void> => {
    if (closed) return;
    try {
      const res = await generateWorkspaceIndex(options);
      if (!closed && res.changed) {
        onUpdate?.(res);
      }
    } catch {
      // Rapid edits or directory teardown during close() may race safely without crashing the watcher.
    }
  };

  const scheduleRegen = (): void => {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      if (closed) return;
      const prev = inFlight ?? Promise.resolve();
      const next = prev.then(runRegen, runRegen).finally(() => {
        if (inFlight === next) inFlight = undefined;
      });
      inFlight = next;
    }, options.debounceMs ?? 40);
  };

  for (const dir of dirsToWatch) {
    try {
      const st = await stat(dir);
      if (st.isDirectory()) {
        watchers.push(watch(dir, { recursive: true }, scheduleRegen));
      }
    } catch {
      // Directory doesn't exist yet; skip watching it.
    }
  }

  return {
    close: async () => {
      closed = true;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      for (const w of watchers) w.close();
      await inFlight?.catch(() => undefined);
    },
  };
}
