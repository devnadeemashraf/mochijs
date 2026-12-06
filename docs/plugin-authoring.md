# Authoring a MochiJS Plugin

Mochi plugins distribute as standard npm packages with a `mochi-plugin.json` manifest and typed exports built with `@mochi/plugin-sdk`.

## 1. Define `mochi-plugin.json`

Declare your plugin's name, verification tier, compatible `mochijs` semver range, and explicit permissions (`ui:overlay`, `runtime:hooks`, `render:pass`, `storage:local`, `network:outbound`, `server:routes`):

```json
{
  "name": "@community/mochi-animated-text",
  "version": "0.1.0",
  "tier": "community",
  "engineVersion": "^0.1.0",
  "permissions": ["ui:overlay", "runtime:hooks"],
  "exports": {
    "client": "./dist/index.js",
    "llmsDoc": "./docs/llms.txt"
  }
}
```

## 2. Export `defineMochiPlugin(...)` & Components

```ts
import { defineMochiPlugin } from '@mochi/plugin-sdk';

export const myPlugin = defineMochiPlugin({
  manifest: {/* validated eagerly */},
  hooks: {
    init(ctx) {
      /* setup */
    },
    preUpdate(ctx) {
      /* runs once per frame before useFrame */
    },
    postUpdate(ctx) {
      /* runs once per frame after useFrame */
    },
    dispose(ctx) {
      /* cleanup */
    },
  },
  devPanel: {
    title: 'My Plugin',
    summary: 'Live inspector metrics shown in Mochi DevTools',
    inspect: (ctx) => ({ ready: true }),
  },
});
```

## 3. Include `docs/llms.txt`

Provide concise usage examples in `docs/llms.txt`. When developers run `npx mochi add <your-plugin>`, the CLI automatically appends your `llms.txt` to `.mochi/llms-plugins.txt` so AI coding assistants immediately understand your plugin.
