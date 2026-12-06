import type { StudioSceneNodeKind, StudioSceneNodeSummary } from '@mochi/studio';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const TAG_TO_KIND: Readonly<Record<string, StudioSceneNodeKind>> = {
  World: 'world',
  Scene: 'scene',
  Camera2D: 'camera',
  Camera: 'camera',
  Environment: 'environment',
  ShaderPass: 'shader',
  PointLight: 'light',
  DirectionalLight: 'light',
  Entity: 'entity',
  Player: 'entity',
  Npc: 'entity',
  Sprite: 'sprite',
  AnimatedSprite: 'sprite',
  TileMap: 'sprite',
  AudioSource: 'audio',
  Sound: 'audio',
  MenuHud: 'ui',
  Text: 'ui',
  Rect: 'ui',
  Circle: 'ui',
  AnimatedText: 'ui',
};

const ROOT_GAME_TAGS = new Set(['World', 'Scene']);

interface MutableNode {
  readonly id: string;
  readonly kind: StudioSceneNodeKind;
  readonly tag: string;
  readonly label: string;
  readonly sourceFile: string;
  readonly line: number;
  readonly props: Record<string, string>;
  readonly children: MutableNode[];
}

function classifyNodeKind(tag: string): StudioSceneNodeKind {
  return TAG_TO_KIND[tag] ?? 'entity';
}

function parseTagAttributes(rawAttrs: string): Record<string, string> {
  const props: Record<string, string> = {};
  let i = 0;
  const n = rawAttrs.length;

  while (i < n) {
    while (i < n && /\s/.test(rawAttrs[i]!)) i++;
    if (i >= n) break;

    if (rawAttrs[i] === '{' && rawAttrs.slice(i, i + 4) === '{...') {
      let depth = 1;
      i++;
      while (i < n && depth > 0) {
        if (rawAttrs[i] === '{') depth++;
        else if (rawAttrs[i] === '}') depth--;
        i++;
      }
      continue;
    }

    const keyStart = i;
    while (i < n && /[A-Za-z0-9_$-]/.test(rawAttrs[i]!)) i++;
    const key = rawAttrs.slice(keyStart, i);
    if (!key) {
      i++;
      continue;
    }

    while (i < n && /\s/.test(rawAttrs[i]!)) i++;
    if (rawAttrs[i] !== '=') {
      props[key] = 'true';
      continue;
    }
    i++; // '='
    while (i < n && /\s/.test(rawAttrs[i]!)) i++;
    if (i >= n) break;

    const quote = rawAttrs[i]!;
    if (quote === '"' || quote === "'") {
      i++;
      const valStart = i;
      while (i < n && rawAttrs[i] !== quote) {
        if (rawAttrs[i] === '\\') i += 2;
        else i++;
      }
      props[key] = rawAttrs.slice(valStart, i);
      if (i < n) i++;
    } else if (quote === '{') {
      i++;
      const valStart = i;
      let braceDepth = 1;
      let activeQuote: string | null = null;
      while (i < n && braceDepth > 0) {
        const ch = rawAttrs[i]!;
        if (activeQuote) {
          if (ch === '\\') i += 2;
          else {
            if (ch === activeQuote) activeQuote = null;
            i++;
          }
          continue;
        }
        if (ch === '"' || ch === "'" || ch === '`') {
          activeQuote = ch;
        } else if (ch === '{') {
          braceDepth++;
        } else if (ch === '}') {
          braceDepth--;
          if (braceDepth === 0) break;
        }
        i++;
      }
      const rawExpr = rawAttrs.slice(valStart, i).trim().replace(/\s+/g, ' ');
      props[key] = rawExpr.length > 48 ? `${rawExpr.slice(0, 45)}...` : rawExpr;
      if (i < n && rawAttrs[i] === '}') i++;
    }
  }

  return props;
}

function buildNodeLabel(tag: string, props: Readonly<Record<string, string>>): string {
  return (
    props['name'] ||
    props['id'] ||
    props['title'] ||
    props['shader'] ||
    props['preset'] ||
    props['asset'] ||
    props['src'] ||
    tag
  );
}

function isLikelyJsxContext(source: string, ltIndex: number): boolean {
  let back = ltIndex - 1;
  while (back >= 0 && /\s/.test(source[back]!)) back--;
  if (back < 0) return true;
  const prev = source[back]!;
  if (
    prev === '(' ||
    prev === '{' ||
    prev === '>' ||
    prev === '[' ||
    prev === ',' ||
    prev === '?' ||
    prev === ':' ||
    prev === ';' ||
    prev === '='
  ) {
    return true;
  }
  const tail = source.slice(Math.max(0, back - 8), back + 1);
  return /\breturn$/.test(tail);
}

function scanEndOfOpeningTag(source: string, start: number): { end: number; selfClosing: boolean } {
  const n = source.length;
  let i = start;
  let braceDepth = 0;
  let quote: string | null = null;

  while (i < n) {
    const ch = source[i]!;
    if (quote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
      i++;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      i++;
      continue;
    }
    if (ch === '{') {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === '}') {
      if (braceDepth > 0) braceDepth--;
      i++;
      continue;
    }
    if (braceDepth === 0 && ch === '/' && source[i + 1] === '>') {
      return { end: i + 2, selfClosing: true };
    }
    if (braceDepth === 0 && ch === '>') {
      return { end: i + 1, selfClosing: false };
    }
    i++;
  }

  return { end: n, selfClosing: true };
}

function buildLineOffsets(source: string): number[] {
  const offsets = [0];
  for (let i = 0; i < source.length; i++) {
    if (source[i] === '\n') offsets.push(i + 1);
  }
  return offsets;
}

function lineNumberAt(offsets: readonly number[], index: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid]! <= index) lo = mid + 1;
    else hi = mid - 1;
  }
  return hi + 1;
}

/**
 * Extracts a Unity/Unreal/Godot-style Game Scene Hierarchy from TSX scene files without exposing source code.
 */
export function parseSceneFileHierarchy(
  source: string,
  sourceFile: string,
): readonly StudioSceneNodeSummary[] {
  const roots: MutableNode[] = [];
  const stack: Array<{ tag: string; node?: MutableNode }> = [];
  const offsets = buildLineOffsets(source);

  let i = 0;
  let seq = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i]!;

    if (ch === '/' && source[i + 1] === '/' && (i === 0 || source[i - 1] !== ':')) {
      const nl = source.indexOf('\n', i);
      i = nl === -1 ? n : nl + 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const close = source.indexOf('*/', i + 2);
      i = close === -1 ? n : close + 2;
      continue;
    }

    if (ch === '<') {
      if (source[i + 1] === '/') {
        const closeMatch = /^<\/([A-Za-z][A-Za-z0-9_.]*)\s*>/.exec(source.slice(i));
        if (closeMatch) {
          const closingTag = closeMatch[1]!;
          for (let s = stack.length - 1; s >= 0; s--) {
            if (stack[s]!.tag === closingTag) {
              stack.length = s;
              break;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      }

      const openMatch = /^<([A-Z][A-Za-z0-9_.]*)(?=[\s/>])/.exec(source.slice(i));
      if (openMatch && isLikelyJsxContext(source, i)) {
        const tag = openMatch[1]!;
        const attrStart = i + openMatch[0].length;
        const { end, selfClosing } = scanEndOfOpeningTag(source, attrStart);
        const insideGameTree = stack.some((item) => item.node !== undefined);

        if (TAG_TO_KIND[tag] !== undefined || insideGameTree) {
          const rawAttrs = source.slice(attrStart, selfClosing ? end - 2 : end - 1);
          const props = parseTagAttributes(rawAttrs);
          const line = lineNumberAt(offsets, i);
          const node: MutableNode = {
            id: `${sourceFile}:${line}:${seq++}`,
            kind: classifyNodeKind(tag),
            tag,
            label: buildNodeLabel(tag, props),
            sourceFile,
            line,
            props,
            children: [],
          };

          let attached = false;
          for (let s = stack.length - 1; s >= 0; s--) {
            const parent = stack[s]!.node;
            if (parent) {
              parent.children.push(node);
              attached = true;
              break;
            }
          }
          if (!attached && (ROOT_GAME_TAGS.has(tag) || TAG_TO_KIND[tag] !== undefined)) {
            roots.push(node);
          }

          if (!selfClosing) {
            stack.push({ tag, node });
          }
        } else if (!selfClosing) {
          stack.push({ tag });
        }

        i = end;
        continue;
      }
    }

    i++;
  }

  return roots;
}

/** Collects and parses all scene TSX files in a Mochi workspace into a hierarchical game outliner. */
export function inspectProjectGameHierarchy(projectDir: string): readonly StudioSceneNodeSummary[] {
  const candidates: string[] = [];
  const scenesDir = join(projectDir, 'src/scenes');

  if (existsSync(scenesDir)) {
    const entries = readdirSync(scenesDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
      if (entry.isFile() && /\.(tsx|jsx)$/.test(entry.name)) {
        candidates.push(join(scenesDir, entry.name));
      }
    }
  }

  for (const fallback of ['src/App.tsx', 'src/main.tsx']) {
    const abs = join(projectDir, fallback);
    if (existsSync(abs)) candidates.push(abs);
  }

  const out: StudioSceneNodeSummary[] = [];
  for (const absFile of candidates) {
    try {
      const src = readFileSync(absFile, 'utf8');
      const rel = relative(projectDir, absFile).replace(/\\/g, '/');
      out.push(...parseSceneFileHierarchy(src, rel));
    } catch {
      // Skip unreadable file safely
    }
  }
  return out;
}
