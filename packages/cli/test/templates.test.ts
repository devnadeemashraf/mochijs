import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateWorkspaceIndex } from '@mochi/typegen';
import { AVAILABLE_TEMPLATES, scaffoldProject } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Mochi CLI split starter templates', () => {
  it('exposes blank, grid-4dir, and 8dir templates', () => {
    expect([...AVAILABLE_TEMPLATES]).toEqual(['blank', 'grid-4dir', '8dir']);
  });

  it('keeps blank template as a minimal Hello World workspace', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-tpl-blank-'));
    tempDirs.push(base);
    const projectDir = join(base, 'blank-game');

    const result = await scaffoldProject({
      targetDir: projectDir,
      template: 'blank',
      install: false,
      local: true,
    });

    expect(result.template).toBe('blank');
    expect(existsSync(join(projectDir, 'src/scenes/MainScene.tsx'))).toBe(true);
    expect(existsSync(join(projectDir, 'src/components/MenuHud.tsx'))).toBe(false);
    expect(existsSync(join(projectDir, 'assets/audio/ambient-theme.wav'))).toBe(false);
  });

  it('scaffolds grid-4dir template with grid movement, lighting, shader pass, WAV audio, and menu HUD', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-tpl-grid-'));
    tempDirs.push(base);
    const projectDir = join(base, 'grid-game');

    const result = await scaffoldProject({
      targetDir: projectDir,
      template: 'grid-4dir',
      install: false,
      local: true,
    });

    expect(result.template).toBe('grid-4dir');
    for (const audioFile of [
      'assets/audio/ambient-theme.wav',
      'assets/audio/step.wav',
      'assets/audio/bump.wav',
    ]) {
      const buf = readFileSync(join(projectDir, audioFile));
      expect(buf.subarray(0, 4).toString('ascii')).toBe('RIFF');
      expect(buf.subarray(8, 12).toString('ascii')).toBe('WAVE');
    }

    expect(existsSync(join(projectDir, 'assets/maps/starter-town.json'))).toBe(true);
    expect(existsSync(join(projectDir, 'src/components/MenuHud.tsx'))).toBe(true);

    const hudSrc = readFileSync(join(projectDir, 'src/components/MenuHud.tsx'), 'utf8');
    expect(hudSrc).toContain('useEngine');
    expect(hudSrc).toContain('useAudio');
    expect(hudSrc).toContain("pointerEvents: 'auto'");
    expect(hudSrc).toContain('Play');
    expect(hudSrc).toContain('Pause');
    expect(hudSrc).toContain('Mute');

    const sceneSrc = readFileSync(join(projectDir, 'src/scenes/MainScene.tsx'), 'utf8');
    expect(sceneSrc).toContain('useGridMovement');
    expect(sceneSrc).toContain('<Environment');
    expect(sceneSrc).toContain('<PointLight');
    expect(sceneSrc).toContain('<ShaderPass');
    expect(sceneSrc).toContain('<AudioSource');
    expect(sceneSrc).toContain('Audio.AmbientTheme');
    expect(sceneSrc).toContain('Audio.Step');
    expect(sceneSrc).toContain('Audio.Bump');
    expect(sceneSrc).toContain('Maps.StarterTown');

    const ws = await generateWorkspaceIndex({ rootDir: projectDir });
    expect(Object.keys(ws.index.audio)).toEqual(
      expect.arrayContaining(['AmbientTheme', 'Step', 'Bump']),
    );
    expect(Object.keys(ws.index.maps)).toContain('StarterTown');
    expect(Object.keys(ws.index.scenes)).toContain('Main');
  });

  it('scaffolds 8dir template with normalized continuous movement, lighting, shader pass, WAV audio, and menu HUD', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-tpl-8dir-'));
    tempDirs.push(base);
    const projectDir = join(base, 'action-game');

    const result = await scaffoldProject({
      targetDir: projectDir,
      template: '8dir',
      install: false,
      local: true,
    });

    expect(result.template).toBe('8dir');
    const wavBuf = readFileSync(join(projectDir, 'assets/audio/ambient-theme.wav'));
    expect(wavBuf.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(existsSync(join(projectDir, 'src/components/MenuHud.tsx'))).toBe(true);

    const sceneSrc = readFileSync(join(projectDir, 'src/scenes/MainScene.tsx'), 'utf8');
    expect(sceneSrc).toContain('normalizeInputAxes');
    expect(sceneSrc).toContain('<Environment');
    expect(sceneSrc).toContain('<PointLight');
    expect(sceneSrc).toContain('<ShaderPass');
    expect(sceneSrc).toContain('<AudioSource');
    expect(sceneSrc).toContain('Audio.AmbientTheme');
    expect(sceneSrc).not.toContain('useGridMovement');

    const ws = await generateWorkspaceIndex({ rootDir: projectDir });
    expect(Object.keys(ws.index.audio)).toContain('AmbientTheme');
    expect(Object.keys(ws.index.sprites)).toContain('Mochi');
    expect(Object.keys(ws.index.scenes)).toContain('Main');
  });
});
