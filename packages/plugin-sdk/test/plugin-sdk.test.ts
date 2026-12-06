import { describe, expect, it } from 'vitest';
import {
  MochiError,
  PLUGIN_PERMISSIONS,
  defineMochiPlugin,
  findClosestMatches,
  validatePluginManifest,
} from '../src/index.js';

describe('@mochi/plugin-sdk seam', () => {
  it('validates a complete plugin manifest and preserves metadata', () => {
    const manifest = validatePluginManifest({
      name: '@community/mochi-animated-text',
      version: '0.1.0',
      displayName: 'Animated Text',
      description: 'Wave, typewriter, and bounce text animations for MochiJS.',
      tier: 'community',
      engineVersion: '^0.1.0',
      permissions: ['ui:overlay', 'runtime:hooks'],
      exports: {
        client: './dist/index.js',
        llmsDoc: './docs/llms.txt',
      },
    });

    expect(manifest.name).toBe('@community/mochi-animated-text');
    expect(manifest.tier).toBe('community');
    expect(manifest.permissions).toEqual(['ui:overlay', 'runtime:hooks']);
  });

  it('rejects unknown permissions with a prescriptive MochiError and valid options', () => {
    let caught: unknown;
    try {
      validatePluginManifest({
        name: '@community/bad-plugin',
        version: '1.0.0',
        description: 'Invalid permission sample',
        tier: 'community',
        engineVersion: '^0.1.0',
        permissions: ['ui:overly'],
        exports: { client: './dist/index.js' },
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(MochiError);
    const mochiErr = caught as MochiError;
    expect(mochiErr.code).toBe('MOCHI_P001_INVALID_MANIFEST');
    expect(mochiErr.hint).toContain('ui:overlay');
    expect(PLUGIN_PERMISSIONS).toContain('ui:overlay');
  });

  it('defineMochiPlugin validates manifest eagerly at plugin definition time', () => {
    expect(() =>
      defineMochiPlugin({
        manifest: {
          name: '',
          version: '0.1.0',
          description: 'Bad',
          tier: 'community',
          engineVersion: '^0.1.0',
          permissions: [],
          exports: {},
        },
      }),
    ).toThrowError(MochiError);
  });

  it('suggests closest identifiers using edit distance', () => {
    expect(findClosestMatches('HarborTwn', ['HarborTown', 'NorthernIsles', 'InnRoom'])).toEqual([
      'HarborTown',
    ]);
  });
});
