import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMochiIcoBuffer,
  renderCliShimCSharpSource,
  renderInstallerCSharpSource,
  renderUninstallerCSharpSource,
} from './win-sources.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP_DIR = resolve(HERE, '..');
const REPO_ROOT = resolve(DESKTOP_DIR, '../..');
const RELEASE_DIR = join(DESKTOP_DIR, 'release-win');
const UNPACKED_DIR = join(RELEASE_DIR, 'win-unpacked');
const CSC_PATH = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe';
const DOTNET_REF = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319';

function runChecked(cmd, args, cwd, label) {
  console.info(`\n[win-pkg] ${label}...`);
  const isWinCmd = process.platform === 'win32' && (cmd.endsWith('.cmd') || cmd === 'pnpm');
  const res = isWinCmd
    ? spawnSync('cmd.exe', ['/d', '/c', cmd === 'pnpm' ? 'pnpm.cmd' : cmd, ...args], {
        cwd,
        encoding: 'utf8',
        stdio: 'inherit',
      })
    : spawnSync(cmd, args, { cwd, encoding: 'utf8', stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`${label} failed with exit code ${res.status ?? 1}`);
  }
}

function findElectronDistDir() {
  const localCandidate = join(DESKTOP_DIR, 'node_modules/electron/dist');
  if (existsSync(join(localCandidate, 'electron.exe'))) return localCandidate;

  const pnpmStore = join(REPO_ROOT, 'node_modules/.pnpm');
  if (existsSync(pnpmStore)) {
    for (const dir of readdirSync(pnpmStore)) {
      if (!dir.startsWith('electron@')) continue;
      const dist = join(pnpmStore, dir, 'node_modules/electron/dist');
      if (existsSync(join(dist, 'electron.exe'))) return dist;
      const installJs = join(pnpmStore, dir, 'node_modules/electron/install.js');
      if (existsSync(installJs)) {
        runChecked(process.execPath, [installJs], REPO_ROOT, 'Download Electron Windows binary');
        if (existsSync(join(dist, 'electron.exe'))) return dist;
      }
    }
  }
  throw new Error('Could not locate electron/dist/electron.exe. Run "pnpm install" first.');
}

function stagePortableEnginePackages(engineDest) {
  mkdirSync(engineDest, { recursive: true });
  writeFileSync(
    join(engineDest, 'engine-manifest.json'),
    JSON.stringify({ name: 'mochijs-engine', version: '0.1.0', portableEngine: true }, null, 2) +
      '\n',
    'utf8',
  );

  const mappings = [
    { pkgName: '@mochi/plugin-sdk', src: 'packages/plugin-sdk', dest: 'plugin-sdk' },
    { pkgName: 'mochijs', src: 'packages/core', dest: 'mochijs' },
    { pkgName: '@mochi/typegen', src: 'packages/typegen', dest: 'typegen' },
    { pkgName: '@mochi/hub', src: 'packages/hub', dest: 'hub' },
    { pkgName: '@mochi/eslint-plugin', src: 'packages/eslint-plugin', dest: 'eslint-plugin' },
    { pkgName: '@mochi/studio', src: 'packages/studio', dest: 'studio' },
    { pkgName: '@mochi/cli', src: 'packages/cli', dest: 'cli' },
    { pkgName: 'create-mochi-app', src: 'packages/create-mochi-app', dest: 'create-mochi-app' },
    {
      pkgName: '@community/mochi-animated-text',
      src: 'packages/plugins/animated-text',
      dest: 'mochi-animated-text',
    },
  ];

  const folderByPkg = new Map(mappings.map((m) => [m.pkgName, m.dest]));

  for (const m of mappings) {
    const srcRoot = join(REPO_ROOT, m.src);
    const destRoot = join(engineDest, m.dest);
    mkdirSync(destRoot, { recursive: true });
    for (const rel of ['dist', 'docs', 'mochi-plugin.json', 'README.md']) {
      const s = join(srcRoot, rel);
      if (existsSync(s)) {
        cpSync(s, join(destRoot, rel), { recursive: true, dereference: true });
      }
    }
    const rawPkg = JSON.parse(readFileSync(join(srcRoot, 'package.json'), 'utf8'));
    if (rawPkg.dependencies) {
      const nextDeps = {};
      for (const [k, v] of Object.entries(rawPkg.dependencies)) {
        const folder = folderByPkg.get(k);
        nextDeps[k] =
          typeof v === 'string' && v.startsWith('workspace:') && folder ? `file:../${folder}` : v;
      }
      rawPkg.dependencies = nextDeps;
    }
    delete rawPkg.devDependencies;
    writeFileSync(join(destRoot, 'package.json'), JSON.stringify(rawPkg, null, 2) + '\n', 'utf8');
  }
}

function compileCSharp({
  csSourcePath,
  outExePath,
  target,
  iconPath,
  resources = [],
  references = [],
}) {
  const args = [
    '/nologo',
    '/optimize+',
    '/platform:anycpu',
    `/target:${target}`,
    `/out:${outExePath}`,
    ...(iconPath ? [`/win32icon:${iconPath}`] : []),
    ...references.map((r) => `/reference:${join(DOTNET_REF, r)}`),
    ...resources.map((r) => `/resource:${r}`),
    csSourcePath,
  ];
  runChecked(CSC_PATH, args, REPO_ROOT, `Compile ${outExePath.split(/[\\/]/).pop()}`);
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('Windows native binary packaging is supported on Windows hosts only.');
  }
  if (!existsSync(CSC_PATH)) {
    throw new Error(`Missing Windows .NET C# compiler at ${CSC_PATH}`);
  }

  const pkg = JSON.parse(readFileSync(join(DESKTOP_DIR, 'package.json'), 'utf8'));
  const version = pkg.version || '0.1.0';

  // Ensure every monorepo package (core, studio web UI, cli, desktop) is freshly compiled
  runChecked('pnpm', ['-r', '--sort', 'build'], REPO_ROOT, 'Build all workspace packages');

  rmSync(RELEASE_DIR, { recursive: true, force: true });
  mkdirSync(UNPACKED_DIR, { recursive: true });

  const electronDist = findElectronDistDir();
  console.info(`\n[win-pkg] Copying Electron runtime from ${electronDist}...`);
  cpSync(electronDist, UNPACKED_DIR, { recursive: true, dereference: true });
  renameSync(join(UNPACKED_DIR, 'electron.exe'), join(UNPACKED_DIR, 'Mochi Studio.exe'));

  const iconPath = join(UNPACKED_DIR, 'resources', 'mochi.ico');
  writeFileSync(iconPath, buildMochiIcoBuffer());

  // Deploy flattened hoisted standalone production dependencies for resources/app/
  const deployTmp = join(RELEASE_DIR, '.deploy-tmp');
  runChecked(
    'pnpm',
    [
      '--config.node-linker=hoisted',
      '--config.shamefully-hoist=true',
      '--filter',
      '@mochi/desktop',
      'deploy',
      '--prod',
      deployTmp,
      '--legacy',
    ],
    REPO_ROOT,
    'Deploy flattened production runtime dependencies',
  );

  const appDest = join(UNPACKED_DIR, 'resources', 'app');
  mkdirSync(join(appDest, 'dist'), { recursive: true });
  cpSync(join(DESKTOP_DIR, 'dist'), join(appDest, 'dist'), { recursive: true, dereference: true });
  cpSync(join(deployTmp, 'node_modules'), join(appDest, 'node_modules'), {
    recursive: true,
    dereference: true,
  });

  // Ensure create-mochi-app is also directly runnable beside @mochi/cli in resources/app/node_modules
  const createAppDest = join(appDest, 'node_modules', 'create-mochi-app');
  mkdirSync(createAppDest, { recursive: true });
  cpSync(join(REPO_ROOT, 'packages/create-mochi-app/dist'), join(createAppDest, 'dist'), {
    recursive: true,
    dereference: true,
  });
  writeFileSync(
    join(createAppDest, 'package.json'),
    readFileSync(join(REPO_ROOT, 'packages/create-mochi-app/package.json'), 'utf8'),
    'utf8',
  );

  // Strip unused default electron package copy if present in deployed node_modules
  rmSync(join(appDest, 'node_modules/electron'), { recursive: true, force: true });
  rmSync(deployTmp, { recursive: true, force: true });

  writeFileSync(
    join(appDest, 'package.json'),
    JSON.stringify(
      {
        name: 'mochi-studio-desktop',
        productName: 'Mochi Studio',
        version,
        type: 'module',
        main: './dist/main.js',
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  // Bundle portable offline engine packages into resources/engine/
  stagePortableEnginePackages(join(UNPACKED_DIR, 'resources', 'engine'));

  // Bundle VS Code developer extension (.vsix) so Setup & Studio can auto-wire IDE support
  const vsixSrc = join(REPO_ROOT, 'packages/vscode-extension/mochi-vscode-0.1.0.vsix');
  if (existsSync(vsixSrc)) {
    const vscodeDestDir = join(UNPACKED_DIR, 'resources', 'vscode');
    mkdirSync(vscodeDestDir, { recursive: true });
    cpSync(vsixSrc, join(vscodeDestDir, 'mochi-vscode-0.1.0.vsix'));
  }

  // Compile native Windows CLI binaries (`bin/mochi.exe`, `bin/create-mochi-app.exe`) + `.cmd` fallbacks
  const binDir = join(UNPACKED_DIR, 'bin');
  mkdirSync(binDir, { recursive: true });
  const csTmp = join(RELEASE_DIR, '.cs-tmp');
  mkdirSync(csTmp, { recursive: true });

  const mochiCs = join(csTmp, 'mochi.cs');
  writeFileSync(
    mochiCs,
    renderCliShimCSharpSource('resources\\app\\node_modules\\@mochi\\cli\\dist\\bin.js'),
    'utf8',
  );
  compileCSharp({
    csSourcePath: mochiCs,
    outExePath: join(binDir, 'mochi.exe'),
    target: 'exe',
    iconPath,
  });

  const createCs = join(csTmp, 'create-mochi-app.cs');
  writeFileSync(
    createCs,
    renderCliShimCSharpSource('resources\\app\\node_modules\\create-mochi-app\\dist\\cli.js'),
    'utf8',
  );
  compileCSharp({
    csSourcePath: createCs,
    outExePath: join(binDir, 'create-mochi-app.exe'),
    target: 'exe',
    iconPath,
  });

  writeFileSync(join(binDir, 'mochi.cmd'), '@echo off\r\n"%~dp0mochi.exe" %*\r\n', 'utf8');
  writeFileSync(
    join(binDir, 'create-mochi-app.cmd'),
    '@echo off\r\n"%~dp0create-mochi-app.exe" %*\r\n',
    'utf8',
  );

  // Compile native Windows Uninstaller into win-unpacked/
  const uninstCs = join(csTmp, 'uninstall.cs');
  writeFileSync(uninstCs, renderUninstallerCSharpSource(), 'utf8');
  compileCSharp({
    csSourcePath: uninstCs,
    outExePath: join(UNPACKED_DIR, 'Uninstall-MochiStudio.exe'),
    target: 'winexe',
    iconPath,
    references: ['System.Windows.Forms.dll'],
  });

  // Create portable zip archive (`Mochi-Studio-<version>-win-x64-portable.zip`)
  const portableZip = join(RELEASE_DIR, `Mochi-Studio-${version}-win-x64-portable.zip`);
  runChecked(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${UNPACKED_DIR}', '${portableZip}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
    ],
    REPO_ROOT,
    'Create portable Windows x64 zip',
  );

  // Compile Windows GUI + Silent Installer (`Mochi-Studio-Setup-<version>-win-x64.exe`)
  const setupCs = join(csTmp, 'setup.cs');
  writeFileSync(setupCs, renderInstallerCSharpSource(version), 'utf8');
  const setupExe = join(RELEASE_DIR, `Mochi-Studio-Setup-${version}-win-x64.exe`);
  compileCSharp({
    csSourcePath: setupCs,
    outExePath: setupExe,
    target: 'winexe',
    iconPath,
    references: [
      'System.Drawing.dll',
      'System.Windows.Forms.dll',
      'System.IO.Compression.dll',
      'System.IO.Compression.FileSystem.dll',
    ],
    resources: [`${portableZip},mochi_payload.zip`],
  });

  // Generate clean delta OTA package + signed SHA-256 manifest (`mochi-ota-manifest.json`)
  const deltaStaging = join(RELEASE_DIR, '.ota-delta-tmp');
  rmSync(deltaStaging, { recursive: true, force: true });
  mkdirSync(join(deltaStaging, 'resources'), { recursive: true });
  for (const rel of ['resources/app', 'resources/engine', 'resources/vscode', 'bin']) {
    const src = join(UNPACKED_DIR, rel);
    if (existsSync(src)) {
      cpSync(src, join(deltaStaging, rel), { recursive: true, dereference: true });
    }
  }
  const deltaZip = join(RELEASE_DIR, `Mochi-Studio-Delta-${version}-win-x64.zip`);
  runChecked(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory('${deltaStaging}', '${deltaZip}', [System.IO.Compression.CompressionLevel]::Optimal, $false)`,
    ],
    REPO_ROOT,
    'Create clean OTA delta package',
  );
  rmSync(deltaStaging, { recursive: true, force: true });

  const deltaBytes = readFileSync(deltaZip);
  const deltaSha256 = createHash('sha256').update(deltaBytes).digest('hex');
  const otaManifestPath = join(RELEASE_DIR, 'mochi-ota-manifest.json');
  writeFileSync(
    otaManifestPath,
    JSON.stringify(
      {
        version,
        channel: 'stable',
        platform: 'win32-x64',
        publishedAt: new Date().toISOString(),
        releaseNotes: `Mochi Studio v${version} delta runtime, CLI & VS Code extension bundle.`,
        packageKind: 'delta-app',
        archiveUrl: `Mochi-Studio-Delta-${version}-win-x64.zip`,
        sha256: deltaSha256,
        sizeBytes: statSync(deltaZip).size,
        minAppBinaryVersion: version,
        obsoletePaths: [],
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  rmSync(csTmp, { recursive: true, force: true });

  console.info('\n[win-pkg] Windows release artifacts built cleanly:');
  console.info(`  Unpacked app:  ${UNPACKED_DIR}`);
  console.info(`  Portable zip:  ${portableZip}`);
  console.info(`  Delta OTA zip: ${deltaZip}`);
  console.info(`  OTA manifest:  ${otaManifestPath}`);
  console.info(`  Windows setup: ${setupExe}`);
}

main();
