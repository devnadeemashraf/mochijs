import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateWorkspaceIndex } from '@mochi/typegen';
import { afterEach, describe, expect, it } from 'vitest';
import {
  findMochiCodeLenses,
  getHoverCardForSymbol,
  validateWorkspaceReferences,
} from '../src/workspace-service.js';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('mochi-vscode workspace service seam', () => {
  it('renders SVG base64 hover previews, CodeLens actions, and workspace ref diagnostics', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mochi-vscode-'));
    tempDirs.push(dir);

    mkdirSync(join(dir, 'assets/sprites'), { recursive: true });
    mkdirSync(join(dir, 'src/scenes'), { recursive: true });
    writeFileSync(
      join(dir, 'assets/sprites/mochi.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="20"/></svg>',
    );
    const sceneCode = `
      export function MainScene() {
        return (
          <World>
            <Scene
              name="main"
            >
              <Sprite src={Sprites.Mochi.path} />
              <Sprite src={Sprites.Mochii.path} />
            </Scene>
          </World>
        );
      }
    `;
    writeFileSync(join(dir, 'src/scenes/MainScene.tsx'), sceneCode);

    const { index } = await generateWorkspaceIndex({ rootDir: dir });

    const hover = getHoverCardForSymbol(index, dir, 'Sprites.Mochi');
    expect(hover?.markdown).toContain('64 x 64px');
    expect(hover?.markdown).toContain('data:image/svg+xml;base64,');

    const lenses = findMochiCodeLenses(sceneCode);
    expect(lenses.some((l) => l.command === 'mochi.startDevServer')).toBe(true);
    expect(lenses.some((l) => l.command === 'mochi.regenerateWorkspaceTypes')).toBe(true);

    const diagnostics = validateWorkspaceReferences(sceneCode, index);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.code).toBe('MOCHI_E102_INVALID_WORKSPACE_REF');
    expect(diagnostics[0]?.message).toContain('Did you mean "Mochi"');
  });
});
