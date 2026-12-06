import { findClosestMatches } from '@mochi/plugin-sdk';
import type { WorkspaceIndex } from '@mochi/typegen';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Hover card markdown generated for a `@mochi/workspace` symbol reference. */
export interface HoverCardResult {
  readonly title: string;
  readonly markdown: string;
}

/** CodeLens descriptor extracted from a Mochi TSX scene file. */
export interface MochiCodeLensMatch {
  readonly line: number;
  readonly title: string;
  readonly command: string;
  readonly tooltip: string;
}

/** Diagnostic finding produced when a TSX file references an unknown workspace asset. */
export interface WorkspaceDiagnostic {
  readonly line: number;
  readonly startColumn: number;
  readonly endColumn: number;
  readonly code: string;
  readonly message: string;
}

/**
 * Generates rich Markdown (including base64 SVG sprite thumbnails) for hover previews
 * on `Sprites.*`, `Maps.*`, `Audio.*`, and `Scenes.*` inside VS Code.
 */
export function getHoverCardForSymbol(
  index: WorkspaceIndex,
  rootDir: string,
  dotExpression: string,
): HoverCardResult | undefined {
  const parts = dotExpression.split('.');
  const category = parts[0];
  const key = parts[1];
  if (!category || !key) return undefined;

  if (category === 'Sprites') {
    const sprite = index.sprites[key];
    if (!sprite) return undefined;
    const lines = [
      `### Mochi Sprite: \`Sprites.${key}\``,
      `- **Path:** \`${sprite.path}\``,
      `- **Format:** \`${sprite.format.toUpperCase()}\``,
    ];
    if (sprite.width !== undefined && sprite.height !== undefined) {
      lines.push(`- **Dimensions:** \`${sprite.width} x ${sprite.height}px\``);
    }
    const absPath = join(rootDir, sprite.path);
    if (sprite.format === 'svg' && existsSync(absPath)) {
      const svgBase64 = Buffer.from(readFileSync(absPath, 'utf8')).toString('base64');
      lines.push('', `![${key}](data:image/svg+xml;base64,${svgBase64})`);
    }
    return { title: `Sprites.${key}`, markdown: lines.join('\n') };
  }

  if (category === 'Maps') {
    const map = index.maps[key];
    if (!map) return undefined;
    const lines = [
      `### Mochi Map: \`Maps.${key}\``,
      `- **Path:** \`${map.path}\``,
      `- **Spawns:** ${map.spawns.length > 0 ? map.spawns.map((s) => `\`${s}\``).join(', ') : '_none_'}`,
      `- **Zones:** ${map.zones.length > 0 ? map.zones.map((z) => `\`${z}\``).join(', ') : '_none_'}`,
    ];
    return { title: `Maps.${key}`, markdown: lines.join('\n') };
  }

  if (category === 'Audio') {
    const track = index.audio[key];
    if (!track) return undefined;
    return {
      title: `Audio.${key}`,
      markdown: `### Mochi Audio: \`Audio.${key}\`\n- **Path:** \`${track.path}\`\n- **Format:** \`${track.format.toUpperCase()}\``,
    };
  }

  if (category === 'Scenes') {
    const scene = index.scenes[key];
    if (!scene) return undefined;
    return {
      title: `Scenes.${key}`,
      markdown: `### Mochi Scene: \`Scenes.${key}\`\n- **Scene ID:** \`"${scene.name}"\`\n- **Source:** \`${scene.file}\``,
    };
  }

  return undefined;
}

/** Finds `<World>` and `<Scene>` declarations (including multiline JSX tags) for CodeLens actions. */
export function findMochiCodeLenses(documentText: string): MochiCodeLensMatch[] {
  const matches: MochiCodeLensMatch[] = [];
  const lineStarts: number[] = [0];
  for (let i = 0; i < documentText.length; i++) {
    if (documentText[i] === '\n') lineStarts.push(i + 1);
  }
  const lineOfOffset = (offset: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if ((lineStarts[mid] ?? 0) <= offset) lo = mid + 1;
      else hi = mid - 1;
    }
    return Math.max(0, hi);
  };

  const worldRegex = /<World\b/g;
  let match: RegExpExecArray | null;
  while ((match = worldRegex.exec(documentText)) !== null) {
    matches.push({
      line: lineOfOffset(match.index),
      title: '$(play) Mochi: Start Dev Server',
      command: 'mochi.startDevServer',
      tooltip: 'Launch Mochi Vite dev server with live HMR and DevTools (F2)',
    });
  }

  const sceneRegex = /<Scene\b[^>]*?\bname\s*=\s*["']([^"']+)["']/gs;
  while ((match = sceneRegex.exec(documentText)) !== null) {
    if (match[1]) {
      matches.push({
        line: lineOfOffset(match.index),
        title: `$(symbol-class) Scene "${match[1]}" · Sync Workspace`,
        command: 'mochi.regenerateWorkspaceTypes',
        tooltip: 'Regenerate @mochi/workspace TypeScript definitions',
      });
    }
  }

  return matches;
}

/** Checks TSX expressions (`Sprites.Foo`, `Maps.Bar`) against the live {@link WorkspaceIndex}. */
export function validateWorkspaceReferences(
  documentText: string,
  index: WorkspaceIndex,
): WorkspaceDiagnostic[] {
  const diagnostics: WorkspaceDiagnostic[] = [];
  const lines = documentText.split(/\r?\n/);
  const refRegex = /\b(Sprites|Maps|Audio|Scenes)\.([A-Z][A-Za-z0-9_]*)\b/g;

  const collections: Record<string, Record<string, unknown>> = {
    Sprites: index.sprites,
    Maps: index.maps,
    Audio: index.audio,
    Scenes: index.scenes,
  };

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const lineText = lines[lineIdx] ?? '';
    refRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = refRegex.exec(lineText)) !== null) {
      const category = match[1]!;
      const symbol = match[2]!;
      const collection = collections[category];
      if (!collection || symbol in collection) continue;

      const available = Object.keys(collection);
      const suggestions = findClosestMatches(symbol, available);
      const hint =
        suggestions.length > 0
          ? ` Did you mean "${suggestions[0]}"?`
          : available.length > 0
            ? ` Available: ${available.join(', ')}.`
            : '';

      diagnostics.push({
        line: lineIdx,
        startColumn: match.index,
        endColumn: match.index + match[0].length,
        code: 'MOCHI_E102_INVALID_WORKSPACE_REF',
        message: `[MOCHI_E102_INVALID_WORKSPACE_REF] "${category}.${symbol}" is not indexed in @mochi/workspace.${hint}`,
      });
    }
  }

  return diagnostics;
}
