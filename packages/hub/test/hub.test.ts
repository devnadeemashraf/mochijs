import { MochiError } from '@mochi/plugin-sdk';
import { describe, expect, it } from 'vitest';
import {
  HttpRegistryAdapter,
  LocalCatalogAdapter,
  resolvePluginInstallPlan,
  searchHubPlugins,
} from '../src/index.js';

describe('@mochi/hub seam', () => {
  it('discovers the animated text community plugin in the local catalog', async () => {
    const registry = new LocalCatalogAdapter();
    const matches = await searchHubPlugins(registry, 'animate');

    expect(matches.length).toBeGreaterThanOrEqual(1);
    expect(matches[0]?.manifest.name).toBe('@community/mochi-animated-text');
    expect(matches[0]?.manifest.tier).toBe('community');
    expect(matches[0]?.manifest.permissions).toEqual(['ui:overlay', 'runtime:hooks']);
  });

  it('resolves an install plan by short name or full scoped name and checks engine compatibility', async () => {
    const registry = new LocalCatalogAdapter();
    const plan = await resolvePluginInstallPlan(registry, 'animated-text', '0.1.0');

    expect(plan.manifest.name).toBe('@community/mochi-animated-text');
    expect(plan.compatible).toBe(true);
    expect(plan.permissions).toEqual(['ui:overlay', 'runtime:hooks']);
  });

  it('throws MOCHI_H001_PLUGIN_NOT_FOUND with fuzzy suggestions for typos', async () => {
    const registry = new LocalCatalogAdapter();
    let caught: unknown;
    try {
      await resolvePluginInstallPlan(registry, 'animted-txt', '0.1.0');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(MochiError);
    const err = caught as MochiError;
    expect(err.code).toBe('MOCHI_H001_PLUGIN_NOT_FOUND');
    expect(err.availableOptions).toContain('@community/mochi-animated-text');
  });

  it('queries a remote registry via injected fetch port', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            manifest: {
              name: '@community/remote-fx',
              version: '1.2.0',
              description: 'Remote VFX shader pack',
              tier: 'verified',
              engineVersion: '^0.1.0',
              permissions: ['render:pass'],
              exports: { client: './dist/index.js' },
            },
            summary: 'Remote VFX shader pack',
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const remote = new HttpRegistryAdapter('https://hub.mochijs.dev/index.json', mockFetch);
    const results = await searchHubPlugins(remote, 'shader');
    expect(results).toHaveLength(1);
    expect(results[0]?.manifest.name).toBe('@community/remote-fx');
  });
});
