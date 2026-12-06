import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const E2E_ROOT = join(REPO_ROOT, '.tmp-e2e');
const PROJECT_DIR = join(E2E_ROOT, 'hello-mochi');

function assert(condition, message) {
  if (!condition) {
    throw new Error(`E2E assertion failed: ${message}`);
  }
}

function runCmd(cmd, args, cwd, label) {
  console.info(`\n[E2E] ${label}: ${cmd} ${args.join(' ')}`);
  const isWinCmd = process.platform === 'win32' && cmd.endsWith('.cmd');
  const res = isWinCmd
    ? spawnSync('cmd.exe', ['/d', '/c', cmd, ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    : spawnSync(cmd, args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
  if (res.status !== 0) {
    throw new Error(
      `${label} failed (exit ${res.status}):\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`,
    );
  }
  return res;
}

function findFreePort() {
  return new Promise((resolvePort, rejectPort) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', rejectPort);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 5199;
      srv.close(() => resolvePort(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function testMcpStdioBridge(cwd) {
  console.info('\n[E2E] Verifying `mochi dev --mcp` JSON-RPC stdio bridge...');
  const binPath = join(cwd, 'node_modules/@mochi/cli/dist/bin.js');
  const child = spawn(process.execPath, [binPath, 'dev', '--mcp'], {
    cwd,
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  const responses = [];
  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.trim()) responses.push(JSON.parse(line));
    }
  });

  child.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) + '\n',
  );
  child.stdin.write(
    JSON.stringify({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'mochi_simulate_scene', arguments: { frames: 4 } },
    }) + '\n',
  );

  const deadline = Date.now() + 8000;
  while (responses.length < 2 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }

  child.kill();
  assert(responses.length >= 2, 'Expected 2 JSON-RPC responses from mochi dev --mcp');
  const sim = responses.find((r) => r.id === 2);
  const simText = sim?.result?.content?.[0]?.text ?? '';
  assert(simText.includes('"frameCount": 4'), 'MCP simulation should report frameCount: 4');
}

async function main() {
  rmSync(E2E_ROOT, { recursive: true, force: true });
  mkdirSync(E2E_ROOT, { recursive: true });

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const createCli = join(REPO_ROOT, 'packages/create-mochi-app/dist/cli.js');

  try {
    // 1. Scaffold bare-minimum blank template (including boolean flag before positional arg)
    runCmd(
      process.execPath,
      [createCli, '--local', 'hello-mochi', '--template', 'blank', '--yes'],
      E2E_ROOT,
      'Scaffold bare-minimum blank workspace',
    );

    assert(existsSync(join(PROJECT_DIR, '.vscode/settings.json')), 'Missing .vscode/settings.json');
    assert(existsSync(join(PROJECT_DIR, '.mochi/workspace.ts')), 'Missing .mochi/workspace.ts');
    assert(existsSync(join(PROJECT_DIR, 'node_modules/mochijs')), 'Missing installed mochijs');

    // 2. Typecheck, lint, doctor, and production build
    runCmd(npmCmd, ['run', 'typecheck'], PROJECT_DIR, 'Initial typecheck');
    runCmd(npmCmd, ['run', 'lint'], PROJECT_DIR, 'Initial ESLint check');
    runCmd(npmCmd, ['run', 'doctor'], PROJECT_DIR, 'Initial mochi doctor');
    runCmd(npmCmd, ['run', 'build'], PROJECT_DIR, 'Initial production build');
    assert(existsSync(join(PROJECT_DIR, 'dist/index.html')), 'Missing built dist/index.html');
    assert(
      existsSync(join(PROJECT_DIR, 'dist/assets/sprites/mochi.svg')),
      'Missing copied dist/assets/sprites/mochi.svg in production bundle',
    );

    // Verify VS Code extension VSIX packaging
    const vscodePkg = JSON.parse(
      readFileSync(join(REPO_ROOT, 'packages/vscode-extension/package.json'), 'utf8'),
    );
    const expectedVsix = `mochi-vscode-${vscodePkg.version}.vsix`;
    runCmd(
      process.execPath,
      [join(REPO_ROOT, 'scripts/package-vsix.mjs')],
      join(REPO_ROOT, 'packages/vscode-extension'),
      'Package mochi-vscode VSIX archive',
    );
    assert(
      existsSync(join(REPO_ROOT, 'packages/vscode-extension', expectedVsix)),
      `Missing ${expectedVsix}`,
    );

    // 3. Verify compile-time @mochi/workspace safety catches typos
    const mainScenePath = join(PROJECT_DIR, 'src/scenes/MainScene.tsx');
    const originalScene = readFileSync(mainScenePath, 'utf8');
    writeFileSync(
      mainScenePath,
      originalScene.replace('Sprites.Mochi.path', 'Sprites.Mochii.path'),
      'utf8',
    );
    const badTypecheck =
      process.platform === 'win32'
        ? spawnSync('cmd.exe', ['/d', '/c', npmCmd, 'run', 'typecheck'], {
            cwd: PROJECT_DIR,
            encoding: 'utf8',
          })
        : spawnSync(npmCmd, ['run', 'typecheck'], {
            cwd: PROJECT_DIR,
            encoding: 'utf8',
          });
    assert(badTypecheck.status !== 0, 'Expected typecheck to catch invalid Sprites.Mochii ref');
    writeFileSync(mainScenePath, originalScene, 'utf8');
    runCmd(npmCmd, ['run', 'typecheck'], PROJECT_DIR, 'Restored scene typecheck');

    // 4. Explore Mochi Hub & install @community/mochi-animated-text
    const searchRes = runCmd(
      npxCmd,
      ['mochi', 'hub', 'search', 'animate', '--json'],
      PROJECT_DIR,
      'Search Mochi Hub for text animation plugin',
    );
    const catalog = JSON.parse(searchRes.stdout);
    assert(
      Array.isArray(catalog) &&
        catalog.some((p) => p.manifest?.name === '@community/mochi-animated-text'),
      'Mochi Hub search must return @community/mochi-animated-text',
    );

    runCmd(
      npxCmd,
      ['mochi', 'add', '@community/mochi-animated-text', '--local'],
      PROJECT_DIR,
      'Install @community/mochi-animated-text',
    );
    assert(
      readFileSync(join(PROJECT_DIR, 'mochi.config.ts'), 'utf8').includes('animatedTextPlugin'),
      'mochi.config.ts must register animatedTextPlugin',
    );
    assert(
      existsSync(join(PROJECT_DIR, '.mochi/llms-plugins.txt')),
      'mochi add must emit .mochi/llms-plugins.txt',
    );

    // 5. Edit scene code to use <AnimatedText /> & verify compile + build + live dev server
    const updatedScene = originalScene
      .replace(
        "import { Sprites } from '@mochi/workspace';",
        "import { AnimatedText } from '@community/mochi-animated-text';\nimport { Sprites } from '@mochi/workspace';",
      )
      .replace(
        `<Text
        text="Hello, MochiJS!"
        x={0}
        y={-110}
        color="#f8fafc"
        fontSize={24}
        zIndex={5}
      />`,
        `<AnimatedText
        text="Hello, Animated Mochi!"
        effect="wave"
        speed={4}
        amplitude={6}
        x={0}
        y={-110}
        color="#f472b6"
        fontSize={24}
        zIndex={5}
      />`,
      );
    writeFileSync(mainScenePath, updatedScene, 'utf8');

    runCmd(npmCmd, ['run', 'typecheck'], PROJECT_DIR, 'Typecheck after adding AnimatedText');
    runCmd(npmCmd, ['run', 'lint'], PROJECT_DIR, 'Lint after adding AnimatedText');
    runCmd(npmCmd, ['run', 'doctor'], PROJECT_DIR, 'Doctor after adding plugin');
    runCmd(npmCmd, ['run', 'build'], PROJECT_DIR, 'Build after adding AnimatedText');

    // 6. Start live Vite dev server and verify live transformed code + dev middleware
    const port = await findFreePort();
    console.info(`\n[E2E] Starting live Vite dev server on port ${port}...`);
    const devProc = spawn(
      process.execPath,
      [join(PROJECT_DIR, 'node_modules/@mochi/cli/dist/bin.js'), 'dev', '--port', String(port)],
      { cwd: PROJECT_DIR, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let devLogs = '';
    devProc.stdout?.on('data', (chunk) => {
      devLogs += String(chunk);
    });
    devProc.stderr?.on('data', (chunk) => {
      devLogs += String(chunk);
    });

    try {
      let htmlRes;
      try {
        htmlRes = await waitForHttp(`http://127.0.0.1:${port}/`);
      } catch (err) {
        throw new Error(`${err.message}\nDev server logs:\n${devLogs}`);
      }
      const html = await htmlRes.text();
      assert(html.includes('/src/main.tsx'), 'Dev server HTML must load /src/main.tsx');

      const hubRes = await fetch(`http://127.0.0.1:${port}/__mochi/hub.json`);
      const hubJson = await hubRes.json();
      assert(Array.isArray(hubJson) && hubJson.length >= 1, 'Dev /__mochi/hub.json must respond');

      const wsRes = await fetch(`http://127.0.0.1:${port}/__mochi/workspace.json`);
      const wsJson = await wsRes.json();
      assert(
        wsJson.sprites?.Mochi?.path === 'assets/sprites/mochi.svg',
        'Workspace endpoint ready',
      );

      const sceneRes = await fetch(`http://127.0.0.1:${port}/src/scenes/MainScene.tsx`);
      const compiledSceneJs = await sceneRes.text();
      assert(
        compiledSceneJs.includes('Hello, Animated Mochi!'),
        'Dev server must serve compiled MainScene.tsx with AnimatedText',
      );
      assert(
        compiledSceneJs.includes('jsxDEV'),
        'Dev server must compile JSX in dev mode with source locations for Mochi DevTools',
      );

      // Verify live code edit reflects immediately on dev server
      const hmrUpdated = updatedScene.replace('Hello, Animated Mochi!', 'Live Edited Mochi!');
      writeFileSync(mainScenePath, hmrUpdated, 'utf8');
      await new Promise((r) => setTimeout(r, 250));
      const sceneAfterEditRes = await fetch(`http://127.0.0.1:${port}/src/scenes/MainScene.tsx`);
      const compiledAfterEdit = await sceneAfterEditRes.text();
      assert(
        compiledAfterEdit.includes('Live Edited Mochi!'),
        'Dev server must reflect code edits immediately',
      );
    } finally {
      devProc.kill();
    }

    // 7. Verify MCP bridge
    await testMcpStdioBridge(PROJECT_DIR);

    // 8. Verify split movement templates (`grid-4dir` and `8dir`) compile, lint, pass doctor & bundle audio/maps
    for (const tpl of ['grid-4dir', '8dir']) {
      const tplDir = join(E2E_ROOT, `demo-${tpl}`);
      runCmd(
        process.execPath,
        [createCli, '--local', `demo-${tpl}`, '--template', tpl, '--yes'],
        E2E_ROOT,
        `Scaffold ${tpl} workspace`,
      );
      runCmd(npmCmd, ['run', 'typecheck'], tplDir, `Typecheck ${tpl}`);
      runCmd(npmCmd, ['run', 'lint'], tplDir, `ESLint ${tpl}`);
      runCmd(npmCmd, ['run', 'doctor'], tplDir, `mochi doctor ${tpl}`);
      runCmd(npmCmd, ['run', 'build'], tplDir, `Production build ${tpl}`);
      assert(existsSync(join(tplDir, 'dist/index.html')), `${tpl}: missing dist/index.html`);
      assert(
        existsSync(join(tplDir, 'dist/assets/audio/ambient-theme.wav')),
        `${tpl}: missing bundled dist/assets/audio/ambient-theme.wav`,
      );
      if (tpl === 'grid-4dir') {
        assert(
          existsSync(join(tplDir, 'dist/assets/audio/step.wav')),
          'grid-4dir: missing bundled dist/assets/audio/step.wav',
        );
        assert(
          existsSync(join(tplDir, 'dist/assets/audio/bump.wav')),
          'grid-4dir: missing bundled dist/assets/audio/bump.wav',
        );
        assert(
          existsSync(join(tplDir, 'dist/assets/maps/starter-town.json')),
          'grid-4dir: missing bundled dist/assets/maps/starter-town.json',
        );
      }
    }

    // 9. Verify full Mochi Studio end-to-end loop (UI + Create + Play + VS Code seam + Reload + Release Preview)
    console.info('\n[E2E] Verifying Mochi Studio complete core loop...');
    const { startStudioServer } = await import(
      new URL('../packages/studio/dist/index.js', import.meta.url).href
    );
    const { createCliStudioWorkspacePort } = await import(
      new URL('../packages/cli/dist/index.js', import.meta.url).href
    );
    const studioWorkspacesRoot = join(E2E_ROOT, 'studio-workspaces');
    mkdirSync(studioWorkspacesRoot, { recursive: true });
    let vsCodeLaunchedFor = '';
    const studioServer = await startStudioServer({
      port: createCliStudioWorkspacePort({
        defaultWorkspacesRoot: studioWorkspacesRoot,
        editorLauncher: async (opts) => {
          vsCodeLaunchedFor = opts.projectDir;
          return {
            launched: true,
            editor: 'vscode',
            command: `code "${opts.projectDir}"`,
            targetPath: opts.filePath ?? opts.projectDir,
            detail: 'Verified Studio VS Code launch hook',
          };
        },
      }),
      serverPort: 0,
      registryFile: join(E2E_ROOT, 'studio-registry.json'),
    });

    try {
      const studioHtml = await (await fetch(studioServer.url)).text();
      assert(studioHtml.includes('Mochi Studio'), 'Studio SPA must serve Mochi Studio HTML');

      const studioCreateRes = await fetch(`${studioServer.url}api/projects`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'studio-release-game',
          template: 'grid-4dir',
          local: true,
          install: true,
        }),
      });
      assert(studioCreateRes.status === 201, 'Studio project creation must succeed');
      const { project: studioProj } = await studioCreateRes.json();

      const playJson = await (
        await fetch(`${studioServer.url}api/projects/${encodeURIComponent(studioProj.id)}/play`, {
          method: 'POST',
          body: '{}',
        })
      ).json();
      assert(playJson.runtime?.status === 'running', 'Studio Play must start runtime server');
      const liveGameHtml = await (await fetch(playJson.runtime.url)).text();
      assert(liveGameHtml.includes('/src/main.tsx'), 'Studio runtime URL must serve game index');

      await fetch(`${studioServer.url}api/projects/${encodeURIComponent(studioProj.id)}/vscode`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ filePath: 'src/scenes/MainScene.tsx' }),
      });
      assert(
        vsCodeLaunchedFor === studioProj.projectDir,
        'Studio Open VSCode must target created workspace dir',
      );

      const studioScenePath = join(studioProj.projectDir, 'src/scenes/MainScene.tsx');
      writeFileSync(
        studioScenePath,
        readFileSync(studioScenePath, 'utf8').replace('Starter Courtyard', 'Studio E2E Courtyard'),
        'utf8',
      );
      await fetch(`${studioServer.url}api/projects/${encodeURIComponent(studioProj.id)}/reload`, {
        method: 'POST',
        body: '{}',
      });
      const reloadedSceneJs = await (
        await fetch(`${playJson.runtime.url}src/scenes/MainScene.tsx`)
      ).text();
      assert(
        reloadedSceneJs.includes('Studio E2E Courtyard'),
        'Studio hot reload must serve updated VS Code edits',
      );

      const releaseReport = await (
        await fetch(
          `${studioServer.url}api/projects/${encodeURIComponent(studioProj.id)}/release`,
          {
            method: 'POST',
            body: '{}',
          },
        )
      ).json();
      assert(
        releaseReport.ok === true && releaseReport.steps.length === 5,
        'Studio Prepare for Release must pass all 5 verification steps',
      );
      assert(Boolean(releaseReport.previewUrl), 'Studio Release must emit live previewUrl');
      const previewHtmlRes = await fetch(releaseReport.previewUrl);
      assert(previewHtmlRes.status === 200, 'Production preview server must serve dist/index.html');
      const previewAudioRes = await fetch(
        `${releaseReport.previewUrl}assets/audio/ambient-theme.wav`,
      );
      assert(previewAudioRes.status === 200, 'Production preview must serve bundled WAV audio');
    } finally {
      await studioServer.close();
    }

    console.info('\n[E2E] Full end-to-end MochiJS loop passed cleanly!');
  } finally {
    rmSync(E2E_ROOT, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
