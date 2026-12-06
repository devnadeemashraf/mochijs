import { LocalCatalogAdapter, searchHubPlugins } from '@mochi/hub';
import { type WorkspaceIndex, generateWorkspaceIndex } from '@mochi/typegen';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import {
  findMochiCodeLenses,
  getHoverCardForSymbol,
  validateWorkspaceReferences,
} from './workspace-service.js';

function getPrimaryWorkspaceRoot(): string | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function loadIndexFromDisk(rootDir: string): WorkspaceIndex | undefined {
  const jsonPath = join(rootDir, '.mochi/workspace.json');
  if (!existsSync(jsonPath)) return undefined;
  try {
    return JSON.parse(readFileSync(jsonPath, 'utf8')) as WorkspaceIndex;
  } catch {
    return undefined;
  }
}

/** Activates Mochi for VS Code workspace watchers, Hover previews, CodeLens, and Hub commands. */
export function activate(context: vscode.ExtensionContext): void {
  const rootDir = getPrimaryWorkspaceRoot();
  if (!rootDir) return;

  const diagnosticCollection = vscode.languages.createDiagnosticCollection('mochi');
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 50);
  statusBar.command = 'mochi.regenerateWorkspaceTypes';
  statusBar.text = '$(game) Mochi: Ready';
  statusBar.tooltip = 'Click to regenerate @mochi/workspace types';
  statusBar.show();

  let currentIndex: WorkspaceIndex | undefined = loadIndexFromDisk(rootDir);

  const refreshDiagnosticsForDoc = (doc: vscode.TextDocument): void => {
    if (!currentIndex) return;
    if (doc.languageId !== 'typescriptreact' && doc.languageId !== 'typescript') return;
    const found = validateWorkspaceReferences(doc.getText(), currentIndex);
    const vsDiagnostics = found.map((item) => {
      const range = new vscode.Range(item.line, item.startColumn, item.line, item.endColumn);
      const diag = new vscode.Diagnostic(range, item.message, vscode.DiagnosticSeverity.Error);
      diag.code = item.code;
      diag.source = 'MochiJS';
      return diag;
    });
    diagnosticCollection.set(doc.uri, vsDiagnostics);
  };

  const regenerateTypes = async (): Promise<void> => {
    const result = await generateWorkspaceIndex({ rootDir });
    currentIndex = result.index;
    statusBar.text = `$(check) Mochi: ${result.durationMs}ms`;
    for (const doc of vscode.workspace.textDocuments) {
      refreshDiagnosticsForDoc(doc);
    }
  };

  void regenerateTypes();

  const watcher = vscode.workspace.createFileSystemWatcher(
    new vscode.RelativePattern(rootDir, '{assets,src/scenes}/**/*'),
  );
  const watchCreate = watcher.onDidCreate(() => void regenerateTypes());
  const watchChange = watcher.onDidChange(() => void regenerateTypes());
  const watchDelete = watcher.onDidDelete(() => void regenerateTypes());

  const hoverProvider = vscode.languages.registerHoverProvider(
    [{ language: 'typescriptreact' }, { language: 'typescript' }],
    {
      provideHover(document, position) {
        if (!currentIndex) return undefined;
        const range = document.getWordRangeAtPosition(
          position,
          /\b(?:Sprites|Maps|Audio|Scenes)\.[A-Z][A-Za-z0-9_]*\b/,
        );
        if (!range) return undefined;
        const expr = document.getText(range);
        const card = getHoverCardForSymbol(currentIndex, rootDir, expr);
        if (!card) return undefined;
        const md = new vscode.MarkdownString(card.markdown);
        md.isTrusted = true;
        return new vscode.Hover(md, range);
      },
    },
  );

  const codeLensProvider = vscode.languages.registerCodeLensProvider(
    [{ language: 'typescriptreact' }],
    {
      provideCodeLenses(document) {
        return findMochiCodeLenses(document.getText()).map(
          (lens) =>
            new vscode.CodeLens(new vscode.Range(lens.line, 0, lens.line, 0), {
              title: lens.title,
              command: lens.command,
              tooltip: lens.tooltip,
            }),
        );
      },
    },
  );

  const runInTerminal = (label: string, cmd: string): void => {
    const existing = vscode.window.terminals.find((t) => t.name === label);
    const terminal = existing ?? vscode.window.createTerminal(label);
    terminal.show();
    terminal.sendText(cmd);
  };

  context.subscriptions.push(
    diagnosticCollection,
    statusBar,
    watcher,
    watchCreate,
    watchChange,
    watchDelete,
    hoverProvider,
    codeLensProvider,
    vscode.workspace.onDidChangeTextDocument((e) => refreshDiagnosticsForDoc(e.document)),
    vscode.workspace.onDidOpenTextDocument((doc) => refreshDiagnosticsForDoc(doc)),
    vscode.commands.registerCommand('mochi.startDevServer', () => {
      runInTerminal('Mochi Dev', 'npx mochi dev');
    }),
    vscode.commands.registerCommand('mochi.regenerateWorkspaceTypes', async () => {
      await regenerateTypes();
      void vscode.window.showInformationMessage('Regenerated @mochi/workspace types.');
    }),
    vscode.commands.registerCommand('mochi.runDoctor', () => {
      runInTerminal('Mochi Doctor', 'npx mochi doctor');
    }),
    vscode.commands.registerCommand('mochi.exploreHub', async () => {
      const registry = new LocalCatalogAdapter();
      const entries = await searchHubPlugins(registry, '');
      const picked = await vscode.window.showQuickPick(
        entries.map((entry) => ({
          label: entry.manifest.name,
          description: `[${entry.manifest.tier}] ${entry.manifest.permissions.join(', ')}`,
          detail: entry.summary,
          entry,
        })),
        { placeHolder: 'Search Mochi Hub community & official plugins to install' },
      );
      if (!picked) return;
      runInTerminal('Mochi Hub', `npx mochi add ${picked.entry.manifest.name}`);
    }),
  );
}

/** Deactivates the Mochi for VS Code extension cleanly. */
export function deactivate(): void {}
