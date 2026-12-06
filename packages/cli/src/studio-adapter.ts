import { validatePluginManifest } from '@mochi/plugin-sdk';
import { MochiError } from '@mochi/plugin-sdk';
import {
  buildStudioProjectId,
  type StudioCreateProjectInput,
  type StudioDoctorSummary,
  type StudioEditorLaunchResult,
  type StudioFileEntry,
  type StudioOpenEditorOptions,
  type StudioPickDirectoryOptions,
  type StudioPluginSummary,
  type StudioProgressReporter,
  type StudioProjectRuntimeHandle,
  type StudioProjectSummary,
  type StudioReleaseArtifact,
  type StudioReleaseReport,
  type StudioReleaseStep,
  type StudioSceneNodeSummary,
  type StudioTemplateMeta,
  type StudioWorkspacePort,
} from '@mochi/studio';
import { generateWorkspaceIndex } from '@mochi/typegen';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, isAbsolute, join, relative, resolve } from 'node:path';
import { installPluginInProject } from './commands/add.js';
import { runDoctor } from './commands/doctor.js';
import { findMonorepoRoot } from './local-packages.js';
import { inspectProjectGameHierarchy } from './scene-hierarchy.js';
import { scaffoldProject } from './templates.js';
import { TEMPLATE_STUDIO_META } from './templates/index.js';
import { runProductionBuild, resolveCanonicalPath, startDevServer } from './vite-plugin.js';

/** Signature accepted by injectable editor launchers for testing without popping GUI windows. */
export type EditorLauncherFn = (
  options: StudioOpenEditorOptions,
) => Promise<StudioEditorLaunchResult>;

/** Signature accepted by injectable OS directory pickers (e.g., Electron dialog or CLI fallback). */
export type DirectoryPickerFn = (options?: StudioPickDirectoryOptions) => Promise<string | null>;

/** Options configuring {@link createCliStudioWorkspacePort}. */
export interface CliStudioAdapterOptions {
  readonly defaultWorkspacesRoot?: string;
  readonly editorLauncher?: EditorLauncherFn;
  readonly directoryPicker?: DirectoryPickerFn;
}

function sanitizeFolderName(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'mochi-game'
  );
}

function classifyFileKind(relPath: string): StudioFileEntry['kind'] {
  if (relPath.startsWith('src/scenes/')) return 'scene';
  if (relPath.startsWith('src/components/')) return 'component';
  if (relPath.startsWith('assets/sprites/')) return 'sprite';
  if (relPath.startsWith('assets/maps/')) return 'map';
  if (relPath.startsWith('assets/audio/')) return 'audio';
  if (relPath.endsWith('.md')) return 'doc';
  return 'config';
}

function collectProjectFiles(projectDir: string): StudioFileEntry[] {
  const results: StudioFileEntry[] = [];
  const rootFiles = ['mochi.config.ts', 'package.json', 'tsconfig.json', 'index.html', 'README.md'];
  for (const rel of rootFiles) {
    if (existsSync(join(projectDir, rel))) {
      results.push({ path: rel, name: rel, kind: classifyFileKind(rel) });
    }
  }

  const walk = (dirRel: string): void => {
    const absDir = join(projectDir, dirRel);
    if (!existsSync(absDir)) return;
    const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const nextRel = `${dirRel}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(nextRel);
      } else if (entry.isFile()) {
        results.push({ path: nextRel, name: entry.name, kind: classifyFileKind(nextRel) });
      }
    }
  };

  walk('src');
  walk('assets');
  return results;
}

function readInstalledPlugins(projectDir: string): StudioPluginSummary[] {
  const pkgPath = join(projectDir, 'package.json');
  if (!existsSync(pkgPath)) return [];
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const out: StudioPluginSummary[] = [];
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      const manifestCandidates = [
        join(projectDir, 'node_modules', dep, 'mochi-plugin.json'),
        join(projectDir, '.mochi', 'vendor', dep.replace(/^@[^/]+\//, ''), 'mochi-plugin.json'),
      ];
      for (const candidate of manifestCandidates) {
        if (!existsSync(candidate)) continue;
        try {
          const parsed = validatePluginManifest(JSON.parse(readFileSync(candidate, 'utf8')));
          out.push({
            name: parsed.name,
            version: parsed.version,
            tier: parsed.tier,
            permissions: [...parsed.permissions],
          });
          break;
        } catch {
          // Skip invalid third-party manifests safely
        }
      }
    }
    return out;
  } catch {
    return [];
  }
}

function collectReleaseArtifacts(distDir: string): StudioReleaseArtifact[] {
  const artifacts: StudioReleaseArtifact[] = [];
  if (!existsSync(distDir)) return artifacts;

  const walk = (absDir: string): void => {
    const entries = readdirSync(absDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      const abs = join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.isFile()) {
        artifacts.push({
          path: relative(distDir, abs).replace(/\\/g, '/'),
          bytes: statSync(abs).size,
        });
      }
    }
  };
  walk(distDir);
  return artifacts;
}

async function runNodeScriptCheck(
  projectDir: string,
  scriptRelativePath: string,
  args: readonly string[],
  onLine?: (line: string) => void,
): Promise<{ ok: boolean; output: string; skipped?: boolean }> {
  const scriptAbs = join(projectDir, scriptRelativePath);
  if (!existsSync(scriptAbs)) {
    return {
      ok: false,
      skipped: true,
      output: `${scriptRelativePath} not found (install project dependencies first).`,
    };
  }
  return new Promise((resolveCheck) => {
    const child = spawn(process.execPath, [scriptAbs, ...args], {
      cwd: projectDir,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ...('electron' in process.versions ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
      },
    });
    const lines: string[] = [];
    let buffer = '';
    const ingest = (chunk: Buffer): void => {
      buffer += chunk.toString('utf8');
      const parts = buffer.split(/\r?\n/);
      buffer = parts.pop() ?? '';
      for (const raw of parts) {
        const clean = raw.trim();
        if (!clean) continue;
        lines.push(clean);
        onLine?.(clean);
      }
    };
    child.stdout?.on('data', ingest);
    child.stderr?.on('data', ingest);
    child.once('error', (err) => {
      resolveCheck({ ok: false, output: err.message });
    });
    child.once('exit', (code) => {
      if (buffer.trim().length > 0) lines.push(buffer.trim());
      resolveCheck({
        ok: code === 0,
        output: lines.join('\n').trim(),
      });
    });
  });
}

function findWindowsCodeExe(): string | null {
  if (process.platform !== 'win32') return null;
  const candidates = [
    process.env['LOCALAPPDATA']
      ? join(process.env['LOCALAPPDATA'], 'Programs', 'Microsoft VS Code', 'Code.exe')
      : '',
    process.env['ProgramFiles']
      ? join(process.env['ProgramFiles'], 'Microsoft VS Code', 'Code.exe')
      : '',
    process.env['ProgramFiles(x86)']
      ? join(process.env['ProgramFiles(x86)'], 'Microsoft VS Code', 'Code.exe')
      : '',
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

async function defaultOpenInVsCode(
  options: StudioOpenEditorOptions,
): Promise<StudioEditorLaunchResult> {
  const absDir = resolve(options.projectDir);
  const absFile = options.filePath ? resolve(absDir, options.filePath) : undefined;
  const targetLine = options.line && options.line > 0 ? Math.trunc(options.line) : 1;
  const args =
    absFile && existsSync(absFile) ? [absDir, '-g', `${absFile}:${targetLine}`] : [absDir];
  const commandStr = ['code', ...args.map((a) => `"${a}"`)].join(' ');

  const probeCmd = process.platform === 'win32' ? 'where.exe' : 'which';
  const probe = spawnSync(probeCmd, ['code'], {
    encoding: 'utf8',
    stdio: 'pipe',
    windowsHide: true,
  });
  const directCodeExe = probe.status === 0 ? null : findWindowsCodeExe();

  if (probe.status !== 0 && !directCodeExe) {
    return {
      launched: false,
      editor: 'vscode',
      command: commandStr,
      targetPath: absFile ?? absDir,
      detail: 'VS Code CLI ("code") was not found in system PATH.',
      fallbackHint: `Open VS Code manually or enable "Shell Command: Install 'code' command in PATH", then run: ${commandStr}`,
    };
  }

  await new Promise<void>((resolveSpawn) => {
    const child = directCodeExe
      ? spawn(directCodeExe, args, {
          cwd: absDir,
          detached: true,
          stdio: 'ignore',
        })
      : process.platform === 'win32'
        ? spawn('cmd.exe', ['/d', '/c', 'code', ...args], {
            cwd: absDir,
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          })
        : spawn('code', args, {
            cwd: absDir,
            detached: true,
            stdio: 'ignore',
            windowsHide: true,
          });
    child.unref();
    child.once('error', () => resolveSpawn());
    setTimeout(resolveSpawn, 120);
  });

  return {
    launched: true,
    editor: 'vscode',
    command: commandStr,
    targetPath: absFile ?? absDir,
    detail: `Launched VS Code on ${absFile ? `${relative(absDir, absFile).replace(/\\/g, '/')}:${targetLine}` : absDir}`,
  };
}

async function runHiddenCommandCapture(
  command: string,
  args: readonly string[],
  envExtras?: Readonly<Record<string, string>>,
): Promise<{ status: number; stdout: string }> {
  return new Promise((resolveCmd) => {
    const child = spawn(command, [...args], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: envExtras ? { ...process.env, ...envExtras } : process.env,
    });
    let stdout = '';
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.once('error', () => resolveCmd({ status: 1, stdout: '' }));
    child.once('exit', (code) => resolveCmd({ status: code ?? 1, stdout: stdout.trim() }));
  });
}

async function defaultPickDirectory(
  options: StudioPickDirectoryOptions = {},
): Promise<string | null> {
  if (process.platform === 'win32') {
    const psScript = [
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
      '$dlg.ShowNewFolderButton = $true',
      'if ($env:MOCHI_PICKER_TITLE) { $dlg.Description = $env:MOCHI_PICKER_TITLE }',
      'if ($env:MOCHI_PICKER_DEFAULT -and (Test-Path -LiteralPath $env:MOCHI_PICKER_DEFAULT)) { $dlg.SelectedPath = $env:MOCHI_PICKER_DEFAULT }',
      '$owner = New-Object System.Windows.Forms.Form',
      '$owner.TopMost = $true',
      '$owner.ShowInTaskbar = $false',
      '$owner.Opacity = 0',
      '$res = $dlg.ShowDialog($owner)',
      '$owner.Dispose()',
      'if ($res -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.SelectedPath) }',
    ].join('; ');
    const res = await runHiddenCommandCapture(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', psScript],
      {
        MOCHI_PICKER_TITLE: options.title ?? 'Select Mochi Workspace Directory',
        MOCHI_PICKER_DEFAULT: options.defaultPath ?? '',
      },
    );
    return res.status === 0 && res.stdout ? res.stdout : null;
  }

  if (process.platform === 'darwin') {
    const prompt = (options.title ?? 'Select Mochi Workspace Directory').replace(/"/g, '\\"');
    const res = await runHiddenCommandCapture('osascript', [
      '-e',
      `POSIX path of (choose folder with prompt "${prompt}")`,
    ]);
    return res.status === 0 && res.stdout ? res.stdout.replace(/\/$/, '') : null;
  }

  const zenity = await runHiddenCommandCapture('zenity', [
    '--file-selection',
    '--directory',
    `--title=${options.title ?? 'Select Mochi Workspace Directory'}`,
    ...(options.defaultPath ? [`--filename=${options.defaultPath}/`] : []),
  ]);
  if (zenity.status === 0 && zenity.stdout) return zenity.stdout;
  return null;
}

/**
 * Concrete {@link StudioWorkspacePort} implementation connecting Mochi Studio
 * to `@mochi/cli` scaffolding, `@mochi/typegen`, Vite HMR, VS Code, and release builds.
 */
export function createCliStudioWorkspacePort(
  adapterOptions: CliStudioAdapterOptions = {},
): StudioWorkspacePort {
  const defaultRoot = resolveCanonicalPath(
    adapterOptions.defaultWorkspacesRoot ?? join(homedir(), 'mochi-projects'),
  );
  const editorLauncher = adapterOptions.editorLauncher ?? defaultOpenInVsCode;
  const directoryPicker = adapterOptions.directoryPicker ?? defaultPickDirectory;

  return {
    listTemplates(): readonly StudioTemplateMeta[] {
      return TEMPLATE_STUDIO_META;
    },

    getDefaultWorkspacesRoot(): string {
      return defaultRoot;
    },

    isLocalMonorepoAvailable(): boolean {
      return Boolean(findMonorepoRoot());
    },

    async createProject(
      input: StudioCreateProjectInput,
      onProgress?: StudioProgressReporter,
    ): Promise<StudioProjectSummary> {
      const parent = resolveCanonicalPath(input.parentDir ?? defaultRoot);
      const targetDir = input.targetDir
        ? resolveCanonicalPath(input.targetDir)
        : join(parent, sanitizeFolderName(input.name));
      const res = await scaffoldProject({
        targetDir,
        template: input.template,
        install: input.install ?? true,
        silentInstall: true,
        ...(input.local !== undefined ? { local: input.local } : {}),
        packageManager: input.packageManager ?? 'npm',
        ...(onProgress ? { onProgress } : {}),
      });
      const canonicalProjectDir = resolveCanonicalPath(res.projectDir);
      const now = new Date().toISOString();
      return {
        id: buildStudioProjectId(canonicalProjectDir, res.projectName),
        name: res.projectName,
        projectDir: canonicalProjectDir,
        template: res.template,
        createdAt: now,
        lastOpenedAt: now,
      };
    },

    async inspectProjectMetadata(projectDirInput: string): Promise<StudioProjectSummary> {
      const projectDir = resolveCanonicalPath(projectDirInput);
      const configPath = join(projectDir, 'mochi.config.ts');
      if (!existsSync(configPath)) {
        throw new MochiError({
          code: 'MOCHI_S402_INVALID_PROJECT_DIR',
          message: `Directory "${projectDir}" does not contain a mochi.config.ts workspace.`,
          hint: 'Select a folder created with Mochi Studio or "npx create-mochi-app".',
        });
      }
      let name = sanitizeFolderName(projectDir.split(/[\\/]/).pop() ?? 'mochi-game');
      const pkgPath = join(projectDir, 'package.json');
      if (existsSync(pkgPath)) {
        try {
          const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { name?: string };
          if (pkg.name?.trim()) name = pkg.name.trim();
        } catch {
          // Keep folder-derived name
        }
      }
      const configSrc = readFileSync(configPath, 'utf8');
      const tplMatch = /template:\s*'([^']+)'/.exec(configSrc);
      const template = tplMatch?.[1] ?? 'blank';
      await generateWorkspaceIndex({ rootDir: projectDir });
      const now = new Date().toISOString();
      return {
        id: buildStudioProjectId(projectDir, name),
        name,
        projectDir,
        template,
        createdAt: now,
        lastOpenedAt: now,
      };
    },

    async inspectWorkspace(project: StudioProjectSummary) {
      const ws = await generateWorkspaceIndex({ rootDir: project.projectDir });
      const report = await runDoctor(project.projectDir);
      const doctor: StudioDoctorSummary = {
        ok: report.ok,
        checks: report.checks.map((c) => ({ ...c })),
      };
      return {
        workspace: ws.index,
        files: collectProjectFiles(project.projectDir),
        doctor,
        plugins: readInstalledPlugins(project.projectDir),
      };
    },

    inspectHierarchy(projectDir: string): Promise<readonly StudioSceneNodeSummary[]> {
      return Promise.resolve(inspectProjectGameHierarchy(projectDir));
    },

    pickDirectory(options?: StudioPickDirectoryOptions): Promise<string | null> {
      return directoryPicker(options);
    },

    async readProjectFile(projectDir: string, relativePath: string): Promise<string> {
      const absRoot = resolve(projectDir);
      const absTarget = resolve(absRoot, relativePath);
      const rel = relative(absRoot, absTarget);
      if (rel.startsWith('..') || isAbsolute(rel)) {
        throw new MochiError({
          code: 'MOCHI_S402_INVALID_PROJECT_DIR',
          message: 'Blocked path traversal outside Mochi Studio project workspace.',
        });
      }
      if (!existsSync(absTarget)) {
        throw new MochiError({
          code: 'MOCHI_S404_FILE_NOT_FOUND',
          message: `Project file "${relativePath}" does not exist.`,
        });
      }
      const ext = extname(absTarget).toLowerCase();
      if (ext === '.wav' || ext === '.png' || ext === '.webp' || ext === '.mp3' || ext === '.ogg') {
        const bytes = statSync(absTarget).size;
        return `[Binary media asset: ${relativePath} (${bytes} bytes)]`;
      }
      return Promise.resolve(readFileSync(absTarget, 'utf8'));
    },

    async startRuntime(
      projectDirInput: string,
      onLog: (line: string) => void,
    ): Promise<StudioProjectRuntimeHandle> {
      const projectDir = resolveCanonicalPath(projectDirInput);
      const dev = await startDevServer({
        rootDir: projectDir,
        port: 0,
        host: '127.0.0.1',
        silent: true,
        onLog,
      });
      const parsedPort = Number(new URL(dev.url).port || 5173);
      onLog(`[vite] Serving ${projectDir} at ${dev.url}`);
      return {
        url: dev.url,
        port: parsedPort,
        triggerReload: async () => {
          const idx = await generateWorkspaceIndex({ rootDir: projectDir });
          dev.server.ws.send({ type: 'full-reload', path: '*' });
          onLog(`[vite] Reloaded browser stage (@mochi/workspace ${idx.durationMs}ms)`);
        },
        stop: async () => {
          await dev.close();
          onLog('[vite] Runtime server closed.');
        },
      };
    },

    async syncWorkspaceTypes(projectDir: string): Promise<{ readonly durationMs: number }> {
      const res = await generateWorkspaceIndex({ rootDir: projectDir });
      return { durationMs: res.durationMs };
    },

    openInVsCode(options: StudioOpenEditorOptions): Promise<StudioEditorLaunchResult> {
      return editorLauncher(options);
    },

    async prepareRelease(
      project: StudioProjectSummary,
      onProgress?: StudioProgressReporter,
    ): Promise<StudioReleaseReport> {
      const steps: StudioReleaseStep[] = [];
      let allOk = true;

      // Step 1: @mochi/typegen
      onProgress?.({
        phase: 'typegen',
        percent: 10,
        stepId: 'typegen',
        stepStatus: 'running',
        message: 'Generating @mochi/workspace type definitions...',
      });
      const t0 = performance.now();
      const ws = await generateWorkspaceIndex({ rootDir: project.projectDir });
      const typegenStep: StudioReleaseStep = {
        id: 'typegen',
        label: 'Workspace Typegen Sync',
        status: 'pass',
        durationMs: Math.round(performance.now() - t0),
        detail: `Indexed ${Object.keys(ws.index.sprites).length} sprites, ${Object.keys(ws.index.maps).length} maps, ${Object.keys(ws.index.audio).length} audio, ${Object.keys(ws.index.scenes).length} scenes.`,
      };
      steps.push(typegenStep);
      onProgress?.({
        phase: 'typegen',
        percent: 22,
        stepId: 'typegen',
        stepStatus: 'pass',
        message: typegenStep.detail,
      });

      // Step 2: TypeScript check
      onProgress?.({
        phase: 'typecheck',
        percent: 30,
        stepId: 'typecheck',
        stepStatus: 'running',
        message: 'Running strict TypeScript check silently...',
      });
      const t1 = performance.now();
      const tsCheck = await runNodeScriptCheck(
        project.projectDir,
        'node_modules/typescript/bin/tsc',
        ['--noEmit'],
      );
      if (tsCheck.skipped) {
        allOk = false;
        steps.push({
          id: 'typecheck',
          label: 'Strict TypeScript Verification',
          status: 'fail',
          durationMs: Math.round(performance.now() - t1),
          detail: tsCheck.output,
          fixHint: 'Run "npm install" inside the workspace before preparing release.',
        });
      } else {
        if (!tsCheck.ok) allOk = false;
        steps.push({
          id: 'typecheck',
          label: 'Strict TypeScript Verification',
          status: tsCheck.ok ? 'pass' : 'fail',
          durationMs: Math.round(performance.now() - t1),
          detail: tsCheck.ok
            ? 'All scene files and @mochi/workspace references compiled cleanly.'
            : tsCheck.output.slice(0, 600),
          ...(!tsCheck.ok
            ? { fixHint: 'Fix the TypeScript errors reported above in VS Code and retry.' }
            : {}),
        });
      }
      onProgress?.({
        phase: 'typecheck',
        percent: 48,
        stepId: 'typecheck',
        stepStatus: tsCheck.ok && !tsCheck.skipped ? 'pass' : 'fail',
        message:
          tsCheck.ok && !tsCheck.skipped
            ? 'TypeScript verification passed.'
            : 'TypeScript verification reported issues.',
      });

      // Step 3: Mochi ESLint check
      onProgress?.({
        phase: 'lint',
        percent: 55,
        stepId: 'lint',
        stepStatus: 'running',
        message: 'Checking Mochi frame-state & lint guardrails...',
      });
      const t2 = performance.now();
      const lintCheck = await runNodeScriptCheck(
        project.projectDir,
        'node_modules/eslint/bin/eslint.js',
        ['.'],
      );
      if (lintCheck.skipped) {
        allOk = false;
        steps.push({
          id: 'lint',
          label: 'ESLint & Mochi Architecture Guardrails',
          status: 'fail',
          durationMs: Math.round(performance.now() - t2),
          detail: lintCheck.output,
          fixHint: 'Run "npm install" inside the workspace.',
        });
      } else {
        if (!lintCheck.ok) allOk = false;
        steps.push({
          id: 'lint',
          label: 'ESLint & Mochi Architecture Guardrails',
          status: lintCheck.ok ? 'pass' : 'fail',
          durationMs: Math.round(performance.now() - t2),
          detail: lintCheck.ok
            ? 'Zero frame-state or lint violations detected.'
            : lintCheck.output.slice(0, 600),
          ...(!lintCheck.ok
            ? { fixHint: 'Resolve lint violations (such as useState inside useFrame) in VS Code.' }
            : {}),
        });
      }
      onProgress?.({
        phase: 'lint',
        percent: 70,
        stepId: 'lint',
        stepStatus: lintCheck.ok && !lintCheck.skipped ? 'pass' : 'fail',
        message:
          lintCheck.ok && !lintCheck.skipped
            ? 'ESLint guardrails passed.'
            : 'ESLint guardrails reported violations.',
      });

      // Step 4: Mochi Doctor
      onProgress?.({
        phase: 'doctor',
        percent: 76,
        stepId: 'doctor',
        stepStatus: 'running',
        message: 'Auditing engine & workspace health...',
      });
      const t3 = performance.now();
      const doctor = await runDoctor(project.projectDir);
      if (!doctor.ok) allOk = false;
      steps.push({
        id: 'doctor',
        label: 'Mochi Doctor Health Audit',
        status: doctor.ok ? 'pass' : 'fail',
        durationMs: Math.round(performance.now() - t3),
        detail: `${doctor.checks.filter((c) => c.status === 'pass').length}/${doctor.checks.length} workspace checks passed.`,
        ...(!doctor.ok ? { fixHint: 'Review Workspace Health inspector warnings in Studio.' } : {}),
      });
      onProgress?.({
        phase: 'doctor',
        percent: 84,
        stepId: 'doctor',
        stepStatus: doctor.ok ? 'pass' : 'fail',
        message: doctor.ok ? 'Doctor audit passed.' : 'Doctor audit reported warnings.',
      });

      // Step 5: Vite Production Bundle (`dist/`)
      onProgress?.({
        phase: 'build',
        percent: 90,
        stepId: 'build',
        stepStatus: 'running',
        message: 'Bundling production game into dist/...',
      });
      const t4 = performance.now();
      const distDir = join(project.projectDir, 'dist');
      let artifacts: StudioReleaseArtifact[] = [];
      if (allOk) {
        try {
          await runProductionBuild(project.projectDir, { silent: true });
          artifacts = collectReleaseArtifacts(distDir);
          const hasHtml = artifacts.some((a) => a.path === 'index.html');
          if (!hasHtml) allOk = false;
          steps.push({
            id: 'build',
            label: 'Production Vite Bundle (dist/)',
            status: hasHtml ? 'pass' : 'fail',
            durationMs: Math.round(performance.now() - t4),
            detail: hasHtml
              ? `Generated ${artifacts.length} deployable files in dist/.`
              : 'Build completed without dist/index.html.',
          });
        } catch (err) {
          allOk = false;
          steps.push({
            id: 'build',
            label: 'Production Vite Bundle (dist/)',
            status: 'fail',
            durationMs: Math.round(performance.now() - t4),
            detail: err instanceof Error ? err.message : String(err),
            fixHint: 'Check asset imports and run "npm run build" in workspace.',
          });
        }
      } else {
        steps.push({
          id: 'build',
          label: 'Production Vite Bundle (dist/)',
          status: 'skipped',
          durationMs: 0,
          detail: 'Skipped production bundle until validation checks above pass.',
        });
      }
      onProgress?.({
        phase: 'complete',
        percent: 100,
        stepId: 'build',
        stepStatus: allOk ? 'pass' : 'fail',
        message: allOk ? 'Release bundle ready in dist/.' : 'Release verification requires fixes.',
      });

      const totalBytes = artifacts.reduce((sum, a) => sum + a.bytes, 0);
      return {
        ok: allOk,
        projectName: project.name,
        projectDir: project.projectDir,
        distDir,
        generatedAt: new Date().toISOString(),
        totalBytes,
        assetCount: artifacts.length,
        steps,
        artifacts,
        deployCommands: [
          { target: 'Netlify', command: 'npx netlify-cli deploy --prod --dir=dist' },
          { target: 'Cloudflare Pages', command: 'npx wrangler pages deploy dist' },
          { target: 'Vercel', command: 'npx vercel --prod dist' },
          { target: 'Static Preview', command: 'npx vite preview --outDir dist' },
        ],
      };
    },

    async installPlugin(
      projectDir: string,
      pluginQuery: string,
      onProgress?: StudioProgressReporter,
    ): Promise<{ readonly pluginName: string; readonly version: string }> {
      const local = Boolean(findMonorepoRoot(projectDir));
      const res = await installPluginInProject({
        rootDir: projectDir,
        pluginQuery,
        local,
        silentInstall: true,
        ...(onProgress ? { onProgress } : {}),
      });
      onProgress?.({
        phase: 'complete',
        percent: 100,
        message: `Installed ${res.pluginName}@${res.version}`,
      });
      return { pluginName: res.pluginName, version: res.version };
    },
  };
}
