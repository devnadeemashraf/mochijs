import { createCliStudioWorkspacePort } from '@mochi/cli';
import { OtaUpdateService, startStudioServer, type StudioServerHandle } from '@mochi/studio';
import { spawn } from 'node:child_process';
import { BrowserWindow, Menu, app, dialog, shell, type MenuItemConstructorOptions } from 'electron';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function resolvePackagedInstallRoot(): string | undefined {
  if (process.env['MOCHI_OTA_INSTALL_ROOT']) {
    return resolve(process.env['MOCHI_OTA_INSTALL_ROOT']);
  }
  const exeDir = dirname(process.execPath);
  if (existsSync(join(exeDir, 'resources', 'app', 'package.json'))) {
    return exeDir;
  }
  return undefined;
}

function resolveBundledEngineRoot(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    process.env['MOCHI_ENGINE_ROOT'],
    join(here, '../engine'),
    join(process.resourcesPath ?? here, 'engine'),
    resolve(here, '../../..'),
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    if (
      existsSync(join(candidate, 'engine-manifest.json')) ||
      existsSync(join(candidate, 'packages/core/package.json'))
    ) {
      return resolve(candidate);
    }
  }
  return undefined;
}

function buildDesktopMenu(
  mainWindow: BrowserWindow,
  studioUrl: string,
  workspacesDir: string,
): Menu {
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'File',
      submenu: [
        {
          label: 'New Project',
          accelerator: 'CmdOrCtrl+N',
          click: () => {
            void mainWindow.loadURL(studioUrl);
          },
        },
        {
          label: 'Open Workspaces Folder',
          click: () => {
            void shell.openPath(workspacesDir);
          },
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit Mochi Studio' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About Mochi Studio',
          click: () => {
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Mochi Studio',
              message: 'Mochi Studio v0.1.0',
              detail: 'Declarative 2D & 2.5D Web Game Engine — Windows Native Desktop Shell + CLI.',
            });
          },
        },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

async function bootstrapDesktopStudio(): Promise<void> {
  const isSmokeTest = process.argv.includes('--smoke-test');
  const dirArgIdx = process.argv.findIndex((a) => a === '--dir');
  const explicitDir =
    dirArgIdx !== -1 && process.argv[dirArgIdx + 1] ? process.argv[dirArgIdx + 1] : undefined;
  const projArgIdx = process.argv.findIndex((a) => a === '--project');
  const initialProjectDir =
    projArgIdx !== -1 && process.argv[projArgIdx + 1]
      ? resolve(process.argv[projArgIdx + 1]!)
      : undefined;

  const bundledEngineRoot = resolveBundledEngineRoot();
  if (bundledEngineRoot && !process.env['MOCHI_ENGINE_ROOT']) {
    process.env['MOCHI_ENGINE_ROOT'] = bundledEngineRoot;
  }

  const installRoot = resolvePackagedInstallRoot();
  const otaService = new OtaUpdateService({
    currentVersion: app.getVersion() || '0.1.0',
    ...(installRoot ? { installRoot } : {}),
  });
  otaService.cleanupJunk();

  const defaultWorkspacesRoot = explicitDir
    ? resolve(explicitDir)
    : join(homedir(), 'mochi-projects');

  let mainWindow: BrowserWindow | null = null;

  const studio: StudioServerHandle = await startStudioServer({
    port: createCliStudioWorkspacePort({
      defaultWorkspacesRoot,
      directoryPicker: async (opts) => {
        const dialogOpts: Electron.OpenDialogOptions = {
          title: opts?.title ?? 'Select Mochi Workspace Directory',
          properties: ['openDirectory', 'createDirectory'],
          ...(opts?.defaultPath && existsSync(opts.defaultPath)
            ? { defaultPath: opts.defaultPath }
            : {}),
        };
        const result = mainWindow
          ? await dialog.showOpenDialog(mainWindow, dialogOpts)
          : await dialog.showOpenDialog(dialogOpts);
        if (result.canceled || result.filePaths.length === 0) return null;
        return result.filePaths[0] ?? null;
      },
    }),
    serverPort: 0,
    host: '127.0.0.1',
    ...(initialProjectDir ? { initialProjectDir } : {}),
    otaService,
    onOtaRestartRequested: (helperScriptPath) => {
      if (helperScriptPath && existsSync(helperScriptPath) && process.platform === 'win32') {
        const helper = spawn(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-WindowStyle',
            'Hidden',
            '-ExecutionPolicy',
            'Bypass',
            '-File',
            helperScriptPath,
          ],
          { detached: true, stdio: 'ignore', windowsHide: true },
        );
        helper.unref();
      }
      app.relaunch();
      app.exit(0);
    },
  });

  let shuttingDown = false;
  const shutdownStudio = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    await studio.close();
  };

  app.on('before-quit', () => {
    void shutdownStudio();
  });

  app.on('window-all-closed', () => {
    void shutdownStudio().finally(() => {
      app.quit();
    });
  });

  mainWindow = new BrowserWindow({
    width: 1420,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    backgroundColor: '#0b0e14',
    title: 'Mochi Studio — Game Engine Workspace',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  Menu.setApplicationMenu(buildDesktopMenu(mainWindow, studio.url, defaultWorkspacesRoot));

  // Route external links ("Open Tab", "Preview Production Build") to the user's system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('vscode://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  if (isSmokeTest) {
    mainWindow.webContents.once('did-finish-load', () => {
      void (async () => {
        try {
          const title = mainWindow.getTitle();
          const tplRes = await fetch(`${studio.url}api/templates`);
          const ok = tplRes.status === 200;
          console.info(
            JSON.stringify({
              smokeTest: true,
              ok,
              title,
              studioUrl: studio.url,
              status: tplRes.status,
            }),
          );
          await shutdownStudio();
          app.exit(ok ? 0 : 1);
        } catch (err) {
          console.error(err);
          await shutdownStudio();
          app.exit(1);
        }
      })();
    });
  } else {
    mainWindow.once('ready-to-show', () => {
      mainWindow.show();
    });
  }

  await mainWindow.loadURL(studio.url);
}

if (process.argv.includes('--smoke-test')) {
  process.on('uncaughtException', (err) => {
    console.error(err);
    process.exit(1);
  });
}

void app
  .whenReady()
  .then(bootstrapDesktopStudio)
  .catch((err: unknown) => {
    console.error(err);
    app.exit(1);
  });
