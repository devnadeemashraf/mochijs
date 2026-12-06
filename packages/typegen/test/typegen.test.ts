import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateWorkspaceIndex, watchWorkspaceIndex } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('@mochi/typegen seam', () => {
  it('indexes sprites, maps, audio, and scenes into .mochi/workspace.ts and .mochi/workspace.json under 150ms', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mochi-typegen-'));
    tempDirs.push(dir);

    mkdirSync(join(dir, 'assets/sprites'), { recursive: true });
    mkdirSync(join(dir, 'assets/maps'), { recursive: true });
    mkdirSync(join(dir, 'assets/audio'), { recursive: true });
    mkdirSync(join(dir, 'src/scenes'), { recursive: true });

    writeFileSync(
      join(dir, 'assets/sprites/hero.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="14"/></svg>',
    );
    writeFileSync(
      join(dir, 'assets/maps/harbor-town.json'),
      JSON.stringify({
        width: 30,
        height: 20,
        spawns: { SouthPier: { x: 4, y: 12 }, InnDoor: { x: 18, y: 7 } },
        zones: { DockCaptain: { x: 8, y: 12, width: 3, height: 2 } },
      }),
    );
    writeFileSync(join(dir, 'assets/audio/town-theme.ogg'), 'fake-audio-header');
    writeFileSync(
      join(dir, 'src/scenes/HarborScene.tsx'),
      `export function HarborTownScene() { return <Scene name="harbor-town" />; }`,
    );

    const result = await generateWorkspaceIndex({ rootDir: dir });

    expect(result.durationMs).toBeLessThan(150);
    expect(result.index.sprites['Hero']).toMatchObject({
      key: 'Hero',
      path: 'assets/sprites/hero.svg',
      width: 32,
      height: 32,
    });
    expect(result.index.maps['HarborTown']?.spawns).toEqual(['SouthPier', 'InnDoor']);
    expect(result.index.audio['TownTheme']?.path).toBe('assets/audio/town-theme.ogg');
    expect(result.index.scenes['HarborTown']).toBeDefined();

    const tsOut = readFileSync(join(dir, '.mochi/workspace.ts'), 'utf8');
    expect(tsOut).toContain('export const Sprites =');
    expect(tsOut).toContain('export const Maps =');
    expect(tsOut).toContain('"SouthPier": "SouthPier"');

    const jsonOut = JSON.parse(readFileSync(join(dir, '.mochi/workspace.json'), 'utf8')) as {
      sprites: Record<string, unknown>;
    };
    expect(jsonOut.sprites['Hero']).toBeDefined();
  });

  it('closes watchWorkspaceIndex cleanly without dangling teardown rejections', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mochi-typegen-watch-'));
    tempDirs.push(dir);

    mkdirSync(join(dir, 'src/scenes'), { recursive: true });
    writeFileSync(
      join(dir, 'src/scenes/InitialScene.tsx'),
      `export function InitialScene() { return <Scene name="init" />; }`,
    );

    const watcher = await watchWorkspaceIndex({ rootDir: dir, debounceMs: 5 });
    writeFileSync(
      join(dir, 'src/scenes/NextScene.tsx'),
      `export function NextScene() { return <Scene name="next" />; }`,
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    await watcher.close();
    rmSync(dir, { recursive: true, force: true });
    expect(true).toBe(true);
  });
});
