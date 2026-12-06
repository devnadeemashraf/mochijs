import { MochiError, findClosestMatches } from '@mochi/plugin-sdk';
import { generateWorkspaceIndex } from '@mochi/typegen';
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { findMonorepoRoot, runPackageInstall, stageLocalPackages } from './local-packages.js';
import { resolveCanonicalPath } from './vite-plugin.js';

import {
  AVAILABLE_TEMPLATES,
  TEMPLATE_DESCRIPTIONS,
  type TemplateId,
  getTemplateOverlayFiles,
} from './templates/index.js';

export { AVAILABLE_TEMPLATES, TEMPLATE_DESCRIPTIONS, type TemplateId };

/** Progress notification callback emitted during scaffolding and silent package installation. */
export type ScaffoldProgressCallback = (update: {
  readonly phase: string;
  readonly percent: number;
  readonly message: string;
}) => void;

/** Options accepted by {@link scaffoldProject}. */
export interface ScaffoldOptions {
  readonly targetDir: string;
  readonly template?: string;
  readonly install?: boolean;
  readonly local?: boolean;
  readonly packageManager?: 'npm' | 'pnpm';
  readonly silentInstall?: boolean;
  readonly onProgress?: ScaffoldProgressCallback;
}

/** Result returned by {@link scaffoldProject}. */
export interface ScaffoldResult {
  readonly projectDir: string;
  readonly projectName: string;
  readonly template: TemplateId;
  readonly filesCreated: readonly string[];
  readonly localMode: boolean;
}

const MOCHI_MASCOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <defs>
    <radialGradient id="bodyGrad" cx="40%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#fdf2f8"/>
      <stop offset="70%" stop-color="#fbcfe8"/>
      <stop offset="100%" stop-color="#f472b6"/>
    </radialGradient>
  </defs>
  <ellipse cx="32" cy="54" rx="20" ry="5" fill="#0f172a" fill-opacity="0.35"/>
  <path d="M12 38c0-14 9-24 20-24s20 10 20 24c0 9-8 14-20 14S12 47 12 38z" fill="url(#bodyGrad)"/>
  <circle cx="24" cy="34" r="3" fill="#1e293b"/>
  <circle cx="40" cy="34" r="3" fill="#1e293b"/>
  <circle cx="23" cy="33" r="1" fill="#ffffff"/>
  <circle cx="39" cy="33" r="1" fill="#ffffff"/>
  <path d="M28 40q4 3 8 0" stroke="#1e293b" stroke-width="2" fill="none" stroke-linecap="round"/>
  <circle cx="19" cy="38" r="2.5" fill="#fb7185" fill-opacity="0.5"/>
  <circle cx="45" cy="38" r="2.5" fill="#fb7185" fill-opacity="0.5"/>
</svg>
`;

function sanitizePackageName(dirName: string): string {
  const clean = dirName
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'mochi-game';
}

/**
 * Scaffolds a runnable MochiJS TypeScript game workspace with VS Code integration,
 * minimal Hello World scene, and immediate `@mochi/workspace` type generation.
 */
export async function scaffoldProject(options: ScaffoldOptions): Promise<ScaffoldResult> {
  const templateRaw = options.template ?? 'blank';
  if (!(AVAILABLE_TEMPLATES as readonly string[]).includes(templateRaw)) {
    const suggestions = findClosestMatches(templateRaw, AVAILABLE_TEMPLATES);
    throw new MochiError({
      code: 'MOCHI_C001_UNKNOWN_TEMPLATE',
      message: `Unknown project template "${templateRaw}".`,
      hint:
        suggestions.length > 0
          ? `Did you mean "${suggestions[0]}"? Available templates: ${AVAILABLE_TEMPLATES.join(', ')}.`
          : `Choose one of: ${AVAILABLE_TEMPLATES.join(', ')}.`,
      availableOptions: AVAILABLE_TEMPLATES,
    });
  }

  const template = templateRaw as TemplateId;
  const projectDir = resolveCanonicalPath(options.targetDir);
  const projectName = sanitizePackageName(basename(projectDir));

  const monorepoRoot = findMonorepoRoot();
  const useLocal = Boolean(options.local ?? monorepoRoot);
  if (useLocal && !monorepoRoot) {
    throw new MochiError({
      code: 'MOCHI_C002_LOCAL_ROOT_MISSING',
      message: 'Requested --local scaffolding outside a MochiJS source checkout.',
      hint: 'Omit --local or set MOCHI_MONOREPO_ROOT to your local mochi-js clone.',
    });
  }

  options.onProgress?.({
    phase: 'scaffold',
    percent: 15,
    message: `Scaffolding "${template}" game workspace...`,
  });

  mkdirSync(join(projectDir, '.vscode'), { recursive: true });
  mkdirSync(join(projectDir, 'assets/sprites'), { recursive: true });
  mkdirSync(join(projectDir, 'src/scenes'), { recursive: true });

  const localSpecs =
    useLocal && monorepoRoot
      ? stageLocalPackages(monorepoRoot, projectDir, [
          'mochijs',
          '@mochi/cli',
          '@mochi/plugin-sdk',
          '@mochi/typegen',
          '@mochi/hub',
          '@mochi/eslint-plugin',
        ])
      : {};

  const pkgJson = {
    name: projectName,
    version: '0.1.0',
    private: true,
    type: 'module',
    scripts: {
      dev: 'mochi dev',
      build: 'mochi build',
      typecheck: 'tsc --noEmit',
      lint: 'eslint .',
      typegen: 'mochi typegen',
      doctor: 'mochi doctor',
    },
    dependencies: {
      mochijs: localSpecs['mochijs'] ?? '^0.1.0',
    },
    devDependencies: {
      '@mochi/cli': localSpecs['@mochi/cli'] ?? '^0.1.0',
      '@mochi/eslint-plugin': localSpecs['@mochi/eslint-plugin'] ?? '^0.1.0',
      eslint: '^10.16.0',
      typescript: '^6.0.3',
      'typescript-eslint': '^8.74.0',
      vite: '^8.4.1',
    },
  };

  const files: Record<string, string> = {
    'package.json': JSON.stringify(pkgJson, null, 2) + '\n',
    '.gitignore': ['node_modules/', 'dist/', '.mochi/', '*.tsbuildinfo'].join('\n') + '\n',
    'tsconfig.json':
      JSON.stringify(
        {
          compilerOptions: {
            target: 'ES2023',
            module: 'ESNext',
            moduleResolution: 'Bundler',
            lib: ['ES2023', 'DOM', 'DOM.Iterable'],
            types: ['vite/client'],
            jsx: 'react-jsx',
            jsxImportSource: 'mochijs',
            strict: true,
            noUncheckedIndexedAccess: true,
            noEmit: true,
            skipLibCheck: true,
            paths: {
              '@mochi/workspace': ['./.mochi/workspace.ts'],
            },
          },
          include: ['src', 'mochi.config.ts', '.mochi/workspace.ts'],
        },
        null,
        2,
      ) + '\n',
    'eslint.config.mjs': `import mochi from '@mochi/eslint-plugin';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/**', '.mochi/**'] },
  ...tseslint.configs.recommended,
  mochi.configs.recommended,
);
`,
    'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${projectName} — MochiJS</title>
    <style>
      html, body, #app {
        margin: 0;
        width: 100%;
        height: 100%;
        background: #0b1020;
        overflow: hidden;
      }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
    'mochi.config.ts': `import type { MochiPlugin } from 'mochijs';

export interface MochiProjectConfig {
  title: string;
  template: 'blank' | 'grid-4dir' | '8dir';
  devtools: boolean;
  plugins: readonly MochiPlugin[];
}

const config: MochiProjectConfig = {
  title: '${projectName}',
  template: '${template}',
  devtools: true,
  plugins: [],
};

export default config;
`,
    'assets/sprites/mochi.svg': MOCHI_MASCOT_SVG,
    'src/scenes/MainScene.tsx': `import { Sprites } from '@mochi/workspace';
import {
  Camera2D,
  Entity,
  Hud,
  Scene,
  Sprite,
  Text,
  useFrame,
  useInput,
  useSignal,
} from 'mochijs';

export function MainScene() {
  const x = useSignal(0);
  const y = useSignal(0);
  const bobOffset = useSignal(0);
  const input = useInput();

  useFrame((dt, elapsed) => {
    const speed = 180;
    const dx =
      input.getAxis('ArrowLeft', 'ArrowRight') || input.getAxis('KeyA', 'KeyD');
    const dy =
      input.getAxis('ArrowUp', 'ArrowDown') || input.getAxis('KeyW', 'KeyS');

    x.value += dx * speed * dt;
    y.value += dy * speed * dt;
    bobOffset.value = Math.sin(elapsed * 4) * 3;
  });

  return (
    <Scene name="main">
      <Camera2D x={0} y={0} zoom={1} />

      <Entity id="player" x={x} y={y}>
        <Sprite
          src={'/' + Sprites.Mochi.path}
          y={bobOffset}
          width={64}
          height={64}
        />
      </Entity>

      <Text
        text="Hello, MochiJS!"
        x={0}
        y={-110}
        color="#f8fafc"
        fontSize={24}
        zIndex={5}
      />
      <Text
        text="Move with WASD or Arrow Keys  ·  Press F2 for DevTools"
        x={0}
        y={110}
        color="#94a3b8"
        fontSize={13}
        zIndex={5}
      />

      <Hud>
        <div
          style={{
            padding: '12px 16px',
            color: '#e2e8f0',
            fontFamily: 'ui-sans-serif, system-ui, sans-serif',
            fontSize: '13px',
          }}
        >
          <strong>${projectName}</strong> · Edit <code>src/scenes/MainScene.tsx</code> in VS Code
        </div>
      </Hud>
    </Scene>
  );
}
`,
    'src/App.tsx': `import { World } from 'mochijs';
import { MainScene } from './scenes/MainScene';

export function App() {
  return (
    <World background="#0b1020" initialScene="main">
      <MainScene />
    </World>
  );
}
`,
    'src/main.tsx': `import { attachDevToolsOverlay, mountGame } from 'mochijs';
import config from '../mochi.config';
import { App } from './App';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app mount container in index.html');
}

const handle = mountGame(root, <App />, {
  plugins: config.plugins,
  onDevToolsAttach: config.devtools ? attachDevToolsOverlay : undefined,
});

if (import.meta.hot) {
  import.meta.hot.accept('./App', (nextModule) => {
    if (nextModule && typeof nextModule.App === 'function') {
      handle.hotUpdate(<nextModule.App />);
    }
  });
}
`,
    '.vscode/extensions.json':
      JSON.stringify(
        {
          recommendations: [
            'mochijs.mochi-vscode',
            'dbaeumer.vscode-eslint',
            'esbenp.prettier-vscode',
          ],
        },
        null,
        2,
      ) + '\n',
    '.vscode/settings.json':
      JSON.stringify(
        {
          'typescript.tsdk': 'node_modules/typescript/lib',
          'typescript.enablePromptUseWorkspaceTsdk': true,
          'eslint.useFlatConfig': true,
          'editor.formatOnSave': true,
        },
        null,
        2,
      ) + '\n',
    '.vscode/tasks.json':
      JSON.stringify(
        {
          version: '2.0.0',
          tasks: [
            {
              label: 'Mochi: Dev Server',
              type: 'shell',
              command: 'npm run dev',
              isBackground: true,
            },
            {
              label: 'Mochi: Typecheck',
              type: 'shell',
              command: 'npm run typecheck',
              problemMatcher: ['$tsc'],
            },
            {
              label: 'Mochi: Doctor',
              type: 'shell',
              command: 'npm run doctor',
            },
          ],
        },
        null,
        2,
      ) + '\n',
    '.vscode/launch.json':
      JSON.stringify(
        {
          version: '0.2.0',
          configurations: [
            {
              name: 'Debug Mochi Game in Chrome',
              type: 'chrome',
              request: 'launch',
              url: 'http://localhost:5173',
              webRoot: '${workspaceFolder}',
            },
          ],
        },
        null,
        2,
      ) + '\n',
  };

  const allFiles: Record<string, string | Buffer> = {
    ...files,
    ...getTemplateOverlayFiles(template, projectName),
  };

  const filesCreated: string[] = [];
  for (const [relPath, content] of Object.entries(allFiles)) {
    const abs = join(projectDir, relPath);
    mkdirSync(join(abs, '..'), { recursive: true });
    if (typeof content === 'string') {
      writeFileSync(abs, content, 'utf8');
    } else {
      writeFileSync(abs, content);
    }
    filesCreated.push(relPath);
  }

  options.onProgress?.({
    phase: 'typegen',
    percent: 32,
    message: 'Generating @mochi/workspace type definitions...',
  });

  await generateWorkspaceIndex({ rootDir: projectDir });

  if (useLocal && monorepoRoot) {
    mkdirSync(join(projectDir, '.mochi'), { recursive: true });
    writeFileSync(
      join(projectDir, '.mochi', 'local-source.json'),
      JSON.stringify({ monorepoRoot }, null, 2) + '\n',
      'utf8',
    );
  }

  if (options.install !== false) {
    const pm = options.packageManager ?? 'npm';
    options.onProgress?.({
      phase: 'install',
      percent: 45,
      message: `Installing engine dependencies silently (${pm})...`,
    });
    let progressTick = 48;
    await runPackageInstall(projectDir, pm, {
      silent: options.silentInstall ?? false,
      onLog: (line) => {
        progressTick = Math.min(92, progressTick + 3);
        options.onProgress?.({
          phase: 'install',
          percent: progressTick,
          message: line.slice(0, 120),
        });
      },
    });
  }

  options.onProgress?.({
    phase: 'complete',
    percent: 100,
    message: `Workspace "${projectName}" ready.`,
  });

  return {
    projectDir,
    projectName,
    template,
    filesCreated,
    localMode: useLocal,
  };
}
