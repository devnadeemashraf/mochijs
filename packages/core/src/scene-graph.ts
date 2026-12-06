import type { SourceLocation } from '@mochi/plugin-sdk';
import {
  DEFAULT_FRAME_LIGHTING,
  type DrawCommand,
  type FrameLightingState,
  type OverlayChild,
  type PointLightState,
  type RenderBackend,
  type RenderViewport,
  type ShaderPreset,
} from './ports.js';
import { resolveSignal } from './signals.js';

/** Internal intrinsic host node tags emitted by Mochi built-in components. */
export const HOST_TAGS = {
  world: '__mochi_world',
  scene: '__mochi_scene',
  camera: '__mochi_camera',
  environment: '__mochi_environment',
  light: '__mochi_light',
  shader: '__mochi_shader',
  entity: '__mochi_entity',
  rect: '__mochi_rect',
  circle: '__mochi_circle',
  sprite: '__mochi_sprite',
  text: '__mochi_text',
  hud: '__mochi_hud',
} as const;

export type HostTag = (typeof HOST_TAGS)[keyof typeof HOST_TAGS];

const HOST_TAG_SET = new Set<string>(Object.values(HOST_TAGS));

/** Returns `true` when `tag` is one of Mochi's built-in scene host nodes. */
export function isHostTag(tag: unknown): tag is HostTag {
  return typeof tag === 'string' && HOST_TAG_SET.has(tag);
}

/** Materialized scene graph node produced by the reconciler. */
export interface SceneGraphNode {
  readonly id: number;
  readonly tag: HostTag;
  readonly name?: string;
  readonly props: Record<string, unknown>;
  readonly source?: SourceLocation;
  readonly children: SceneGraphNode[];
  readonly overlayChildren: OverlayChild[];
}

interface Transform2D {
  x: number;
  y: number;
  rotation: number;
  scale: number;
}

function readNum(props: Record<string, unknown>, key: string, fallback: number): number {
  const raw = resolveSignal(props[key]);
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
}

function readStr(props: Record<string, unknown>, key: string, fallback: string): string {
  const raw = resolveSignal(props[key]);
  return typeof raw === 'string' ? raw : fallback;
}

function readOptStr(props: Record<string, unknown>, key: string): string | undefined {
  const raw = resolveSignal(props[key]);
  return typeof raw === 'string' ? raw : undefined;
}

function readLightingAndCamera(
  nodes: readonly SceneGraphNode[],
  fallbackWidth: number,
  fallbackHeight: number,
  elapsedSeconds: number,
): {
  viewport: RenderViewport;
  clearColor: string;
  lighting: FrameLightingState;
  tileSize: number;
} {
  const viewport: RenderViewport = {
    width: fallbackWidth,
    height: fallbackHeight,
    cameraX: 0,
    cameraY: 0,
    zoom: 1,
  };
  let clearColor = '#0b1020';
  let tileSize = 32;
  let ambientColor = DEFAULT_FRAME_LIGHTING.ambientColor;
  let ambientIntensity = DEFAULT_FRAME_LIGHTING.ambientIntensity;
  let bloom = DEFAULT_FRAME_LIGHTING.bloom;
  let vignette = DEFAULT_FRAME_LIGHTING.vignette;
  let shaderPreset: ShaderPreset = DEFAULT_FRAME_LIGHTING.shaderPreset;
  let shaderIntensity = DEFAULT_FRAME_LIGHTING.shaderIntensity;

  const walk = (node: SceneGraphNode): void => {
    if (node.tag === HOST_TAGS.world) {
      clearColor = readStr(node.props, 'background', clearColor);
      tileSize = Math.max(8, readNum(node.props, 'tileSize', tileSize));
    } else if (node.tag === HOST_TAGS.camera) {
      viewport.cameraX = readNum(node.props, 'x', viewport.cameraX);
      viewport.cameraY = readNum(node.props, 'y', viewport.cameraY);
      viewport.zoom = Math.max(0.1, readNum(node.props, 'zoom', viewport.zoom));
    } else if (node.tag === HOST_TAGS.environment) {
      ambientColor = readStr(node.props, 'ambientColor', ambientColor);
      ambientIntensity = readNum(node.props, 'ambientIntensity', ambientIntensity);
      bloom = readNum(node.props, 'bloom', bloom);
      vignette = readNum(node.props, 'vignette', vignette);
    } else if (node.tag === HOST_TAGS.shader) {
      const preset = readOptStr(node.props, 'preset');
      if (
        preset === 'none' ||
        preset === 'diorama-glow' ||
        preset === 'crt-retro' ||
        preset === 'aurora-ripple'
      ) {
        shaderPreset = preset;
      }
      shaderIntensity = readNum(node.props, 'intensity', 0.35);
    }
    for (const child of node.children) {
      walk(child);
    }
  };

  for (const node of nodes) walk(node);

  return {
    viewport,
    clearColor,
    tileSize,
    lighting: {
      ambientColor,
      ambientIntensity,
      bloom,
      vignette,
      shaderPreset,
      shaderIntensity,
      elapsedSeconds,
      lights: [],
    },
  };
}

function collectNodeCommands(
  node: SceneGraphNode,
  parent: Transform2D,
  out: DrawCommand[],
  lightsOut: PointLightState[],
  showGizmos: boolean,
  elapsedSeconds: number,
): void {
  const localX = readNum(node.props, 'x', 0);
  const localY = readNum(node.props, 'y', 0);
  const localRot = readNum(node.props, 'rotation', 0);
  const localScale = readNum(node.props, 'scale', 1);

  const cos = Math.cos(parent.rotation);
  const sin = Math.sin(parent.rotation);
  const scaledX = localX * parent.scale;
  const scaledY = localY * parent.scale;

  const world: Transform2D = {
    x: parent.x + (scaledX * cos - scaledY * sin),
    y: parent.y + (scaledX * sin + scaledY * cos),
    rotation: parent.rotation + localRot,
    scale: parent.scale * localScale,
  };

  const zIndex = readNum(node.props, 'zIndex', 0);
  const alpha = readNum(node.props, 'alpha', 1);

  switch (node.tag) {
    case HOST_TAGS.entity: {
      if (showGizmos) {
        out.push({
          kind: 'line',
          x1: world.x - 6,
          y1: world.y,
          x2: world.x + 6,
          y2: world.y,
          color: '#38bdf8',
          zIndex: 9999,
        });
        out.push({
          kind: 'line',
          x1: world.x,
          y1: world.y - 6,
          x2: world.x,
          y2: world.y + 6,
          color: '#38bdf8',
          zIndex: 9999,
        });
        const label = readOptStr(node.props, 'id');
        if (label) {
          out.push({
            kind: 'text',
            text: `${label} (${Math.round(world.x)}, ${Math.round(world.y)})`,
            x: world.x,
            y: world.y - 22,
            color: '#7dd3fc',
            fontSize: 11,
            zIndex: 9999,
          });
        }
      }
      break;
    }
    case HOST_TAGS.rect: {
      const width = readNum(node.props, 'width', 32) * world.scale;
      const height = readNum(node.props, 'height', 32) * world.scale;
      out.push({
        kind: 'rect',
        x: world.x,
        y: world.y,
        width,
        height,
        color: readStr(node.props, 'color', '#f472b6'),
        alpha,
        rotation: world.rotation,
        zIndex,
      });
      if (showGizmos) {
        const hw = width / 2;
        const hh = height / 2;
        out.push(
          {
            kind: 'line',
            x1: world.x - hw,
            y1: world.y - hh,
            x2: world.x + hw,
            y2: world.y - hh,
            color: '#22c55e',
            zIndex: 9998,
          },
          {
            kind: 'line',
            x1: world.x + hw,
            y1: world.y - hh,
            x2: world.x + hw,
            y2: world.y + hh,
            color: '#22c55e',
            zIndex: 9998,
          },
          {
            kind: 'line',
            x1: world.x + hw,
            y1: world.y + hh,
            x2: world.x - hw,
            y2: world.y + hh,
            color: '#22c55e',
            zIndex: 9998,
          },
          {
            kind: 'line',
            x1: world.x - hw,
            y1: world.y + hh,
            x2: world.x - hw,
            y2: world.y - hh,
            color: '#22c55e',
            zIndex: 9998,
          },
        );
      }
      break;
    }
    case HOST_TAGS.circle: {
      const radius = readNum(node.props, 'radius', 16) * world.scale;
      out.push({
        kind: 'circle',
        x: world.x,
        y: world.y,
        radius,
        color: readStr(node.props, 'color', '#a78bfa'),
        alpha,
        zIndex,
      });
      break;
    }
    case HOST_TAGS.sprite: {
      const width = readNum(node.props, 'width', 32) * world.scale;
      const height = readNum(node.props, 'height', 32) * world.scale;
      const tint = readOptStr(node.props, 'tint');
      out.push({
        kind: 'sprite',
        src: readStr(node.props, 'src', ''),
        x: world.x,
        y: world.y,
        width,
        height,
        ...(tint !== undefined ? { tint } : {}),
        alpha,
        rotation: world.rotation,
        zIndex,
      });
      break;
    }
    case HOST_TAGS.text: {
      const alignRaw = readOptStr(node.props, 'align');
      const align =
        alignRaw === 'left' || alignRaw === 'right' || alignRaw === 'center' ? alignRaw : 'center';
      const fontFamily = readOptStr(node.props, 'fontFamily');
      out.push({
        kind: 'text',
        text: readStr(node.props, 'text', ''),
        x: world.x,
        y: world.y,
        color: readStr(node.props, 'color', '#f8fafc'),
        fontSize: readNum(node.props, 'fontSize', 16),
        ...(fontFamily !== undefined ? { fontFamily } : {}),
        align,
        alpha,
        zIndex,
      });
      break;
    }
    case HOST_TAGS.light: {
      const baseRadius = readNum(node.props, 'radius', 160) * world.scale;
      const baseIntensity = readNum(node.props, 'intensity', 1);
      const flicker = readNum(node.props, 'flicker', 0);
      const pulse = flicker > 0 ? 1 + Math.sin(elapsedSeconds * 9 + world.x * 0.1) * flicker : 1;
      const color = readStr(node.props, 'color', '#fbbf24');
      lightsOut.push({
        x: world.x,
        y: world.y,
        radius: baseRadius * (1 + (pulse - 1) * 0.25),
        color,
        intensity: Math.max(0, baseIntensity * pulse),
      });
      if (showGizmos) {
        out.push({
          kind: 'line',
          x1: world.x - 8,
          y1: world.y,
          x2: world.x + 8,
          y2: world.y,
          color: '#fbbf24',
          zIndex: 9997,
        });
        out.push({
          kind: 'line',
          x1: world.x,
          y1: world.y - 8,
          x2: world.x,
          y2: world.y + 8,
          color: '#fbbf24',
          zIndex: 9997,
        });
      }
      break;
    }
    case HOST_TAGS.world:
    case HOST_TAGS.scene:
    case HOST_TAGS.camera:
    case HOST_TAGS.environment:
    case HOST_TAGS.shader:
    case HOST_TAGS.hud:
      break;
  }

  for (const child of node.children) {
    collectNodeCommands(child, world, out, lightsOut, showGizmos, elapsedSeconds);
  }
}

/** Collects all `<Hud>` overlay children from the mounted scene graph. */
export function collectHudOverlayNodes(nodes: readonly SceneGraphNode[]): OverlayChild[] {
  const result: OverlayChild[] = [];
  const visit = (node: SceneGraphNode): void => {
    if (node.tag === HOST_TAGS.hud) {
      result.push(...node.overlayChildren);
    }
    for (const child of node.children) {
      visit(child);
    }
  };
  for (const node of nodes) visit(node);
  return result;
}

/** Serializes the scene graph into lightweight tree nodes for DevTools and MCP inspection. */
export interface SerializedSceneNode {
  id: number;
  tag: string;
  label?: string;
  source?: SourceLocation;
  children: SerializedSceneNode[];
}

export function serializeSceneGraph(nodes: readonly SceneGraphNode[]): SerializedSceneNode[] {
  return nodes.map((node) => {
    const idAttr = node.props['id'] ?? node.props['name'];
    const label = typeof idAttr === 'string' ? idAttr : undefined;
    return {
      id: node.id,
      tag: node.tag.replace(/^__mochi_/, ''),
      ...(label !== undefined ? { label } : {}),
      ...(node.source !== undefined ? { source: node.source } : {}),
      children: serializeSceneGraph(node.children),
    };
  });
}

/** Renders the current {@link SceneGraphNode} tree to the injected {@link RenderBackend}. */
export function renderSceneGraph(
  nodes: readonly SceneGraphNode[],
  backend: RenderBackend,
  showGizmos: boolean,
  elapsedSeconds = 0,
): void {
  const stats = backend.getStats();
  const { viewport, clearColor, tileSize, lighting } = readLightingAndCamera(
    nodes,
    stats.width,
    stats.height,
    elapsedSeconds,
  );

  const commands: DrawCommand[] = [];
  if (showGizmos) {
    const step = tileSize;
    const halfW = viewport.width / 2 / viewport.zoom;
    const halfH = viewport.height / 2 / viewport.zoom;
    const startX = Math.floor((viewport.cameraX - halfW) / step) * step;
    const endX = viewport.cameraX + halfW;
    const startY = Math.floor((viewport.cameraY - halfH) / step) * step;
    const endY = viewport.cameraY + halfH;
    for (let x = startX; x <= endX; x += step) {
      commands.push({
        kind: 'line',
        x1: x,
        y1: viewport.cameraY - halfH,
        x2: x,
        y2: viewport.cameraY + halfH,
        color: x === 0 ? '#334155' : '#1e293b',
        zIndex: -1000,
      });
    }
    for (let y = startY; y <= endY; y += step) {
      commands.push({
        kind: 'line',
        x1: viewport.cameraX - halfW,
        y1: y,
        x2: viewport.cameraX + halfW,
        y2: y,
        color: y === 0 ? '#334155' : '#1e293b',
        zIndex: -1000,
      });
    }
  }

  const lights: PointLightState[] = [];
  const origin: Transform2D = { x: 0, y: 0, rotation: 0, scale: 1 };
  for (const node of nodes) {
    collectNodeCommands(node, origin, commands, lights, showGizmos, elapsedSeconds);
  }

  backend.beginFrame(viewport, clearColor, { ...lighting, lights });
  for (const cmd of commands) {
    backend.submit(cmd);
  }
  backend.endFrame();
}
