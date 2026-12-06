import { MochiError } from '@mochi/plugin-sdk';
import {
  DEFAULT_FRAME_LIGHTING,
  type DrawCommand,
  type FrameLightingState,
  type RenderBackend,
  type RenderStats,
  type RenderViewport,
} from '../ports.js';

/** Snapshot of one completed frame captured by {@link HeadlessRenderBackend}. */
export interface HeadlessFrameSnapshot {
  readonly viewport: RenderViewport;
  readonly clearColor: string;
  readonly lighting: FrameLightingState;
  readonly commands: readonly DrawCommand[];
}

function sortByZIndex(commands: readonly DrawCommand[]): DrawCommand[] {
  return [...commands].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
}

function resizeCanvasDpr(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): {
  dpr: number;
  width: number;
  height: number;
} {
  const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  canvas.width = Math.floor(safeW * dpr);
  canvas.height = Math.floor(safeH * dpr);
  canvas.style.width = `${safeW}px`;
  canvas.style.height = `${safeH}px`;
  return { dpr, width: safeW, height: safeH };
}

function parseColorRgba(color: string): [number, number, number, number] {
  const trimmed = color.trim().toLowerCase();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt((hex[0] ?? 'f') + (hex[0] ?? 'f'), 16) / 255;
      const g = parseInt((hex[1] ?? 'f') + (hex[1] ?? 'f'), 16) / 255;
      const b = parseInt((hex[2] ?? 'f') + (hex[2] ?? 'f'), 16) / 255;
      return [r, g, b, 1];
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      return [r, g, b, a];
    }
  }
  const rgbMatch =
    /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/.exec(trimmed);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]) / 255,
      Number(rgbMatch[2]) / 255,
      Number(rgbMatch[3]) / 255,
      rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1,
    ];
  }
  if (trimmed === 'white') return [1, 1, 1, 1];
  if (trimmed === 'black') return [0, 0, 0, 1];
  if (trimmed === 'transparent') return [0, 0, 0, 0];
  return [0.1, 0.11, 0.16, 1];
}

/**
 * Deterministic zero-DOM {@link RenderBackend} for automated tests and MCP playtest snapshots.
 */
export class HeadlessRenderBackend implements RenderBackend {
  readonly name = 'headless' as const;
  private width: number;
  private height: number;
  private pendingCommands: DrawCommand[] = [];
  private currentViewport: RenderViewport = {
    width: 320,
    height: 240,
    cameraX: 0,
    cameraY: 0,
    zoom: 1,
  };
  private currentClearColor = '#0f172a';
  private currentLighting: FrameLightingState = DEFAULT_FRAME_LIGHTING;
  private drawCalls = 0;

  /** Most recently finished frame commands sorted by zIndex. */
  lastFrame: HeadlessFrameSnapshot | undefined;

  constructor(width = 800, height = 600) {
    this.width = width;
    this.height = height;
  }

  beginFrame(
    viewport: RenderViewport,
    clearColor: string,
    lighting: FrameLightingState = DEFAULT_FRAME_LIGHTING,
  ): void {
    this.currentViewport = { ...viewport };
    this.currentClearColor = clearColor;
    this.currentLighting = lighting;
    this.pendingCommands = [];
    this.drawCalls = 0;
  }

  submit(command: DrawCommand): void {
    this.pendingCommands.push(command);
  }

  endFrame(): void {
    const sorted = sortByZIndex(this.pendingCommands);
    this.drawCalls = sorted.length;
    this.lastFrame = {
      viewport: this.currentViewport,
      clearColor: this.currentClearColor,
      lighting: this.currentLighting,
      commands: sorted,
    };
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  getStats(): RenderStats {
    return {
      backend: 'headless',
      drawCalls: this.drawCalls,
      width: this.width,
      height: this.height,
    };
  }

  dispose(): void {
    this.pendingCommands = [];
    this.lastFrame = undefined;
  }
}

/**
 * High-DPI HTML5 Canvas 2D {@link RenderBackend} used directly or as automatic fallback
 * when WebGL2 is unavailable.
 */
export class Canvas2DRenderBackend implements RenderBackend {
  readonly name = 'canvas2d' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly imageCache = new Map<string, HTMLImageElement>();
  private queue: DrawCommand[] = [];
  private viewport: RenderViewport = { width: 800, height: 600, cameraX: 0, cameraY: 0, zoom: 1 };
  private clearColor = '#0f172a';
  private lighting: FrameLightingState = DEFAULT_FRAME_LIGHTING;
  private drawCalls = 0;
  private dpr = 1;
  private width = 800;
  private height = 600;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'Failed to acquire CanvasRenderingContext2D.',
        hint: 'Pass HeadlessRenderBackend in Node tests or verify the canvas element is in a DOM environment.',
      });
    }
    this.canvas = canvas;
    this.ctx = ctx;
    this.resize(
      canvas.clientWidth || canvas.width || 800,
      canvas.clientHeight || canvas.height || 600,
    );
  }

  beginFrame(
    viewport: RenderViewport,
    clearColor: string,
    lighting: FrameLightingState = DEFAULT_FRAME_LIGHTING,
  ): void {
    this.viewport = viewport;
    this.clearColor = clearColor;
    this.lighting = lighting;
    this.queue = [];
    this.drawCalls = 0;
  }

  submit(command: DrawCommand): void {
    this.queue.push(command);
  }

  endFrame(): void {
    const { ctx, viewport, dpr } = this;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.clearColor;
    ctx.fillRect(0, 0, viewport.width, viewport.height);

    // Map world (cameraX, cameraY) to viewport center
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(viewport.zoom, viewport.zoom);
    ctx.translate(-viewport.cameraX, -viewport.cameraY);

    const sorted = sortByZIndex(this.queue);
    this.drawCalls = sorted.length;

    for (const cmd of sorted) {
      ctx.save();
      if ('alpha' in cmd && cmd.alpha !== undefined) {
        ctx.globalAlpha = cmd.alpha;
      }

      switch (cmd.kind) {
        case 'rect': {
          ctx.translate(cmd.x, cmd.y);
          if (cmd.rotation) ctx.rotate(cmd.rotation);
          ctx.fillStyle = cmd.color;
          ctx.fillRect(-cmd.width / 2, -cmd.height / 2, cmd.width, cmd.height);
          break;
        }
        case 'circle': {
          ctx.fillStyle = cmd.color;
          ctx.beginPath();
          ctx.arc(cmd.x, cmd.y, cmd.radius, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'sprite': {
          const img = this.getOrLoadImage(cmd.src);
          ctx.translate(cmd.x, cmd.y);
          if (cmd.rotation) ctx.rotate(cmd.rotation);
          if (img.complete && img.naturalWidth > 0) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, -cmd.width / 2, -cmd.height / 2, cmd.width, cmd.height);
          } else {
            ctx.fillStyle = cmd.tint ?? '#818cf8';
            ctx.fillRect(-cmd.width / 2, -cmd.height / 2, cmd.width, cmd.height);
          }
          break;
        }
        case 'text': {
          ctx.fillStyle = cmd.color ?? '#f8fafc';
          ctx.font = `${cmd.fontSize ?? 16}px ${cmd.fontFamily ?? 'ui-sans-serif, system-ui, sans-serif'}`;
          ctx.textAlign = cmd.align ?? 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(cmd.text, cmd.x, cmd.y);
          break;
        }
        case 'line': {
          ctx.strokeStyle = cmd.color;
          ctx.lineWidth = cmd.lineWidth ?? 1.5;
          ctx.beginPath();
          ctx.moveTo(cmd.x1, cmd.y1);
          ctx.lineTo(cmd.x2, cmd.y2);
          ctx.stroke();
          break;
        }
      }
      ctx.restore();
    }

    ctx.restore();
    this.applyCanvas2dLightingPass();
  }

  private applyCanvas2dLightingPass(): void {
    const { ctx, viewport, dpr, lighting } = this;
    const hasAmbientDarkening = lighting.ambientIntensity < 0.99;
    const hasLights = lighting.lights.length > 0;
    const hasVignette = lighting.vignette > 0.01;
    if (!hasAmbientDarkening && !hasLights && !hasVignette) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (hasAmbientDarkening) {
      const [ar, ag, ab] = parseColorRgba(lighting.ambientColor);
      const darkness = Math.max(0, Math.min(0.85, 1 - lighting.ambientIntensity));
      ctx.fillStyle = `rgba(${Math.round(ar * 255)}, ${Math.round(ag * 255)}, ${Math.round(ab * 255)}, ${darkness})`;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    if (hasLights) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(viewport.width / 2, viewport.height / 2);
      ctx.scale(viewport.zoom, viewport.zoom);
      ctx.translate(-viewport.cameraX, -viewport.cameraY);
      for (const light of lighting.lights) {
        const [lr, lg, lb] = parseColorRgba(light.color);
        const alpha = Math.min(0.85, light.intensity * 0.42);
        const grad = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, light.radius);
        grad.addColorStop(
          0,
          `rgba(${Math.round(lr * 255)}, ${Math.round(lg * 255)}, ${Math.round(lb * 255)}, ${alpha})`,
        );
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(light.x, light.y, light.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (hasVignette) {
      const cx = viewport.width / 2;
      const cy = viewport.height / 2;
      const outer = Math.hypot(cx, cy);
      const vig = ctx.createRadialGradient(cx, cy, outer * 0.45, cx, cy, outer);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, `rgba(2, 6, 23, ${Math.min(0.85, lighting.vignette * 0.85)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, viewport.width, viewport.height);
    }

    ctx.restore();
  }

  resize(width: number, height: number): void {
    const sized = resizeCanvasDpr(this.canvas, width, height);
    this.dpr = sized.dpr;
    this.width = sized.width;
    this.height = sized.height;
  }

  getStats(): RenderStats {
    return {
      backend: 'canvas2d',
      drawCalls: this.drawCalls,
      width: this.width,
      height: this.height,
    };
  }

  dispose(): void {
    this.queue = [];
    this.imageCache.clear();
  }

  private getOrLoadImage(src: string): HTMLImageElement {
    const existing = this.imageCache.get(src);
    if (existing) return existing;
    const img = new Image();
    img.src = src;
    this.imageCache.set(src, img);
    return img;
  }
}

const VERT_SHADER = `#version 300 es
in vec2 a_unitPos;
uniform vec2 u_resolution;
uniform vec2 u_camera;
uniform float u_zoom;
uniform vec2 u_center;
uniform vec2 u_size;
uniform float u_rotation;
out vec2 v_uv;

void main() {
  v_uv = a_unitPos + 0.5;
  float c = cos(u_rotation);
  float s = sin(u_rotation);
  vec2 scaled = a_unitPos * u_size;
  vec2 rotated = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 worldPos = u_center + rotated;
  vec2 viewPos = (worldPos - u_camera) * u_zoom + (u_resolution * 0.5);
  vec2 ndc = vec2(
    (viewPos.x / u_resolution.x) * 2.0 - 1.0,
    1.0 - (viewPos.y / u_resolution.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

const FRAG_SHADER = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform int u_mode; // 0 = rect, 1 = circle, 2 = texture
uniform vec4 u_color;
uniform sampler2D u_texture;
out vec4 outColor;

void main() {
  if (u_mode == 1) {
    float dist = distance(v_uv, vec2(0.5));
    if (dist > 0.5) discard;
    float edge = smoothstep(0.5, 0.46, dist);
    outColor = vec4(u_color.rgb, u_color.a * edge);
    return;
  }
  if (u_mode == 2) {
    vec4 tex = texture(u_texture, v_uv);
    outColor = tex * u_color;
    return;
  }
  outColor = u_color;
}
`;

const COMPOSITE_VERT_SHADER = `#version 300 es
in vec2 a_unitPos;
out vec2 v_uv;

void main() {
  v_uv = a_unitPos + 0.5;
  gl_Position = vec4(a_unitPos * 2.0, 0.0, 1.0);
}
`;

const COMPOSITE_FRAG_SHADER = `#version 300 es
precision mediump float;
in vec2 v_uv;
uniform sampler2D u_sceneTex;
uniform vec2 u_resolution;
uniform vec2 u_camera;
uniform float u_zoom;
uniform vec3 u_ambientColor;
uniform float u_ambientIntensity;
uniform float u_bloom;
uniform float u_vignette;
uniform int u_shaderMode;
uniform float u_shaderIntensity;
uniform float u_time;
uniform int u_lightCount;
uniform vec4 u_lightPosRadius[16];
uniform vec4 u_lightColorIntensity[16];
out vec4 outColor;

void main() {
  vec2 uv = v_uv;
  if (u_shaderMode == 3) {
    uv.x += sin(uv.y * 28.0 + u_time * 3.0) * 0.0022 * u_shaderIntensity;
  }

  vec4 baseSample = texture(u_sceneTex, uv);
  vec3 base = baseSample.rgb;

  vec2 viewPos = vec2(uv.x * u_resolution.x, (1.0 - uv.y) * u_resolution.y);
  vec2 worldPos = (viewPos - u_resolution * 0.5) / u_zoom + u_camera;

  vec3 lightAccum = u_ambientColor * u_ambientIntensity;
  for (int i = 0; i < 16; i++) {
    if (i >= u_lightCount) break;
    vec4 posR = u_lightPosRadius[i];
    vec4 colI = u_lightColorIntensity[i];
    float d = distance(worldPos, posR.xy);
    float r = max(posR.z, 1.0);
    float atten = pow(1.0 - clamp(d / r, 0.0, 1.0), 2.0);
    lightAccum += colI.rgb * (colI.a * atten);
  }

  vec3 lit = base * min(lightAccum, vec3(1.85));

  if (u_bloom > 0.001) {
    vec2 px = vec2(2.0) / max(u_resolution, vec2(1.0));
    vec3 blur =
      texture(u_sceneTex, uv + vec2(px.x, 0.0)).rgb +
      texture(u_sceneTex, uv - vec2(px.x, 0.0)).rgb +
      texture(u_sceneTex, uv + vec2(0.0, px.y)).rgb +
      texture(u_sceneTex, uv - vec2(0.0, px.y)).rgb;
    blur *= 0.25;
    float lum = dot(blur, vec3(0.2126, 0.7152, 0.0722));
    lit += blur * smoothstep(0.35, 0.95, lum) * u_bloom * 0.9;
  }

  if (u_shaderMode == 1) {
    float warmth = 1.0 + 0.05 * sin(u_time * 1.5);
    lit += vec3(0.04, 0.025, 0.06) * u_shaderIntensity * warmth;
  } else if (u_shaderMode == 2) {
    float scan = 0.5 + 0.5 * sin(viewPos.y * 1.6);
    lit *= mix(1.0, 0.84 + 0.16 * scan, u_shaderIntensity);
  } else if (u_shaderMode == 3) {
    float aurora = 0.5 + 0.5 * sin(worldPos.x * 0.015 + u_time * 1.6);
    lit += vec3(0.02, 0.06 * aurora, 0.09) * u_shaderIntensity;
  }

  if (u_vignette > 0.001) {
    float distCenter = distance(uv, vec2(0.5)) * 1.4142;
    float vig = 1.0 - smoothstep(0.45, 1.05, distCenter) * (u_vignette * 0.78);
    lit *= vig;
  }

  outColor = vec4(clamp(lit, 0.0, 1.0), baseSample.a);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new MochiError({
      code: 'MOCHI_E302_RENDERER_INIT',
      message: 'WebGL2 createShader failed.',
    });
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? 'unknown shader error';
    gl.deleteShader(shader);
    throw new MochiError({
      code: 'MOCHI_E302_RENDERER_INIT',
      message: `WebGL2 shader compile failed: ${log}`,
    });
  }
  return shader;
}

function linkProgramWithUnitAttrib(
  gl: WebGL2RenderingContext,
  vertSource: string,
  fragSource: string,
): WebGLProgram {
  const vert = compileShader(gl, gl.VERTEX_SHADER, vertSource);
  const frag = compileShader(gl, gl.FRAGMENT_SHADER, fragSource);
  const program = gl.createProgram();
  if (!program) {
    throw new MochiError({
      code: 'MOCHI_E302_RENDERER_INIT',
      message: 'WebGL2 createProgram failed.',
    });
  }
  gl.attachShader(program, vert);
  gl.attachShader(program, frag);
  gl.bindAttribLocation(program, 0, 'a_unitPos');
  gl.linkProgram(program);
  gl.deleteShader(vert);
  gl.deleteShader(frag);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) ?? 'link error';
    gl.deleteProgram(program);
    throw new MochiError({
      code: 'MOCHI_E302_RENDERER_INIT',
      message: `WebGL2 program link failed: ${info}`,
    });
  }
  return program;
}

function shaderModeNumber(preset: FrameLightingState['shaderPreset']): number {
  switch (preset) {
    case 'diorama-glow':
      return 1;
    case 'crt-retro':
      return 2;
    case 'aurora-ripple':
      return 3;
    default:
      return 0;
  }
}

/**
 * Hardware-accelerated WebGL2 {@link RenderBackend} with SDF circles, rotated rects,
 * pixel-snapped sprite textures, cached text textures, and Pass-2 lighting/shader pipeline.
 */
export class WebGL2RenderBackend implements RenderBackend {
  readonly name = 'webgl2' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly compositeProgram: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private sceneFbo: WebGLFramebuffer | null = null;
  private sceneTex: WebGLTexture | null = null;
  private fboWidth = 0;
  private fboHeight = 0;
  private readonly textTextures = new Map<string, { tex: WebGLTexture; w: number; h: number }>();
  private readonly imageTextures = new Map<string, { tex: WebGLTexture; ready: boolean }>();
  private readonly uniforms: {
    resolution: WebGLUniformLocation | null;
    camera: WebGLUniformLocation | null;
    zoom: WebGLUniformLocation | null;
    center: WebGLUniformLocation | null;
    size: WebGLUniformLocation | null;
    rotation: WebGLUniformLocation | null;
    mode: WebGLUniformLocation | null;
    color: WebGLUniformLocation | null;
    texture: WebGLUniformLocation | null;
  };
  private readonly compositeUniforms: {
    sceneTex: WebGLUniformLocation | null;
    resolution: WebGLUniformLocation | null;
    camera: WebGLUniformLocation | null;
    zoom: WebGLUniformLocation | null;
    ambientColor: WebGLUniformLocation | null;
    ambientIntensity: WebGLUniformLocation | null;
    bloom: WebGLUniformLocation | null;
    vignette: WebGLUniformLocation | null;
    shaderMode: WebGLUniformLocation | null;
    shaderIntensity: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    lightCount: WebGLUniformLocation | null;
    lightPosRadius: WebGLUniformLocation | null;
    lightColorIntensity: WebGLUniformLocation | null;
  };
  private readonly lightPosBuffer = new Float32Array(16 * 4);
  private readonly lightColorBuffer = new Float32Array(16 * 4);
  private queue: DrawCommand[] = [];
  private viewport: RenderViewport = { width: 800, height: 600, cameraX: 0, cameraY: 0, zoom: 1 };
  private clearColor = '#0f172a';
  private lighting: FrameLightingState = DEFAULT_FRAME_LIGHTING;
  private drawCalls = 0;
  private width = 800;
  private height = 600;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true });
    if (!gl) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'WebGL2RenderingContext unavailable in this environment.',
      });
    }
    this.canvas = canvas;
    this.gl = gl;

    this.program = linkProgramWithUnitAttrib(gl, VERT_SHADER, FRAG_SHADER);
    this.compositeProgram = linkProgramWithUnitAttrib(
      gl,
      COMPOSITE_VERT_SHADER,
      COMPOSITE_FRAG_SHADER,
    );

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'WebGL2 buffer allocation failed.',
      });
    }
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const quad = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.uniforms = {
      resolution: gl.getUniformLocation(this.program, 'u_resolution'),
      camera: gl.getUniformLocation(this.program, 'u_camera'),
      zoom: gl.getUniformLocation(this.program, 'u_zoom'),
      center: gl.getUniformLocation(this.program, 'u_center'),
      size: gl.getUniformLocation(this.program, 'u_size'),
      rotation: gl.getUniformLocation(this.program, 'u_rotation'),
      mode: gl.getUniformLocation(this.program, 'u_mode'),
      color: gl.getUniformLocation(this.program, 'u_color'),
      texture: gl.getUniformLocation(this.program, 'u_texture'),
    };

    this.compositeUniforms = {
      sceneTex: gl.getUniformLocation(this.compositeProgram, 'u_sceneTex'),
      resolution: gl.getUniformLocation(this.compositeProgram, 'u_resolution'),
      camera: gl.getUniformLocation(this.compositeProgram, 'u_camera'),
      zoom: gl.getUniformLocation(this.compositeProgram, 'u_zoom'),
      ambientColor: gl.getUniformLocation(this.compositeProgram, 'u_ambientColor'),
      ambientIntensity: gl.getUniformLocation(this.compositeProgram, 'u_ambientIntensity'),
      bloom: gl.getUniformLocation(this.compositeProgram, 'u_bloom'),
      vignette: gl.getUniformLocation(this.compositeProgram, 'u_vignette'),
      shaderMode: gl.getUniformLocation(this.compositeProgram, 'u_shaderMode'),
      shaderIntensity: gl.getUniformLocation(this.compositeProgram, 'u_shaderIntensity'),
      time: gl.getUniformLocation(this.compositeProgram, 'u_time'),
      lightCount: gl.getUniformLocation(this.compositeProgram, 'u_lightCount'),
      lightPosRadius: gl.getUniformLocation(this.compositeProgram, 'u_lightPosRadius'),
      lightColorIntensity: gl.getUniformLocation(this.compositeProgram, 'u_lightColorIntensity'),
    };

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.resize(
      canvas.clientWidth || canvas.width || 800,
      canvas.clientHeight || canvas.height || 600,
    );
  }

  beginFrame(
    viewport: RenderViewport,
    clearColor: string,
    lighting: FrameLightingState = DEFAULT_FRAME_LIGHTING,
  ): void {
    this.viewport = viewport;
    this.clearColor = clearColor;
    this.lighting = lighting;
    this.queue = [];
    this.drawCalls = 0;
  }

  submit(command: DrawCommand): void {
    this.queue.push(command);
  }

  endFrame(): void {
    const { gl, viewport, lighting } = this;
    const needsCompositePass =
      lighting.ambientIntensity < 0.999 ||
      lighting.lights.length > 0 ||
      lighting.bloom > 0.001 ||
      lighting.vignette > 0.001 ||
      lighting.shaderPreset !== 'none';

    const fboReady = needsCompositePass ? this.ensureSceneFramebuffer() : false;

    // Unbind any previously bound sceneTex before attaching sceneFbo to avoid WebGL2 feedback loops.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboReady ? this.sceneFbo : null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const [r, g, b, a] = parseColorRgba(this.clearColor);
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.uniform2f(this.uniforms.resolution, viewport.width, viewport.height);
    gl.uniform2f(this.uniforms.camera, viewport.cameraX, viewport.cameraY);
    gl.uniform1f(this.uniforms.zoom, viewport.zoom);

    const sorted = sortByZIndex(this.queue);
    this.drawCalls = sorted.length;

    for (const cmd of sorted) {
      switch (cmd.kind) {
        case 'rect': {
          const [cr, cg, cb, ca] = parseColorRgba(cmd.color);
          this.drawQuad(cmd.x, cmd.y, cmd.width, cmd.height, cmd.rotation ?? 0, 0, [
            cr,
            cg,
            cb,
            ca * (cmd.alpha ?? 1),
          ]);
          break;
        }
        case 'circle': {
          const [cr, cg, cb, ca] = parseColorRgba(cmd.color);
          const d = cmd.radius * 2;
          this.drawQuad(cmd.x, cmd.y, d, d, 0, 1, [cr, cg, cb, ca * (cmd.alpha ?? 1)]);
          break;
        }
        case 'sprite': {
          const entry = this.getOrCreateSpriteTexture(cmd.src, cmd.width, cmd.height);
          if (entry.ready) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, entry.tex);
            gl.uniform1i(this.uniforms.texture, 0);
            const [tr, tg, tb, ta] = parseColorRgba(cmd.tint ?? '#ffffff');
            this.drawQuad(cmd.x, cmd.y, cmd.width, cmd.height, cmd.rotation ?? 0, 2, [
              tr,
              tg,
              tb,
              ta * (cmd.alpha ?? 1),
            ]);
          } else {
            const [cr, cg, cb, ca] = parseColorRgba(cmd.tint ?? '#818cf8');
            this.drawQuad(cmd.x, cmd.y, cmd.width, cmd.height, cmd.rotation ?? 0, 0, [
              cr,
              cg,
              cb,
              ca * (cmd.alpha ?? 1),
            ]);
          }
          break;
        }
        case 'text': {
          const entry = this.getOrCreateTextTexture(cmd);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, entry.tex);
          gl.uniform1i(this.uniforms.texture, 0);
          const anchorOffset =
            cmd.align === 'left' ? entry.w / 2 : cmd.align === 'right' ? -entry.w / 2 : 0;
          this.drawQuad(cmd.x + anchorOffset, cmd.y, entry.w, entry.h, 0, 2, [
            1,
            1,
            1,
            cmd.alpha ?? 1,
          ]);
          break;
        }
        case 'line': {
          const dx = cmd.x2 - cmd.x1;
          const dy = cmd.y2 - cmd.y1;
          const len = Math.hypot(dx, dy);
          if (len > 0) {
            const [cr, cg, cb, ca] = parseColorRgba(cmd.color);
            this.drawQuad(
              (cmd.x1 + cmd.x2) / 2,
              (cmd.y1 + cmd.y2) / 2,
              len,
              cmd.lineWidth ?? 1.5,
              Math.atan2(dy, dx),
              0,
              [cr, cg, cb, ca],
            );
          }
          break;
        }
      }
    }
    if (fboReady && this.sceneTex) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.disable(gl.BLEND);

      gl.useProgram(this.compositeProgram);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.uniform1i(this.compositeUniforms.sceneTex, 0);
      gl.uniform2f(this.compositeUniforms.resolution, viewport.width, viewport.height);
      gl.uniform2f(this.compositeUniforms.camera, viewport.cameraX, viewport.cameraY);
      gl.uniform1f(this.compositeUniforms.zoom, viewport.zoom);

      const [ar, ag, ab] = parseColorRgba(lighting.ambientColor);
      gl.uniform3f(this.compositeUniforms.ambientColor, ar, ag, ab);
      gl.uniform1f(this.compositeUniforms.ambientIntensity, lighting.ambientIntensity);
      gl.uniform1f(this.compositeUniforms.bloom, lighting.bloom);
      gl.uniform1f(this.compositeUniforms.vignette, lighting.vignette);
      gl.uniform1i(this.compositeUniforms.shaderMode, shaderModeNumber(lighting.shaderPreset));
      gl.uniform1f(this.compositeUniforms.shaderIntensity, lighting.shaderIntensity);
      gl.uniform1f(this.compositeUniforms.time, lighting.elapsedSeconds);

      const count = Math.min(16, lighting.lights.length);
      gl.uniform1i(this.compositeUniforms.lightCount, count);
      for (let i = 0; i < count; i++) {
        const l = lighting.lights[i]!;
        const base = i * 4;
        this.lightPosBuffer[base] = l.x;
        this.lightPosBuffer[base + 1] = l.y;
        this.lightPosBuffer[base + 2] = l.radius;
        this.lightPosBuffer[base + 3] = 1;
        const [lr, lg, lb] = parseColorRgba(l.color);
        this.lightColorBuffer[base] = lr;
        this.lightColorBuffer[base + 1] = lg;
        this.lightColorBuffer[base + 2] = lb;
        this.lightColorBuffer[base + 3] = l.intensity;
      }
      gl.uniform4fv(this.compositeUniforms.lightPosRadius, this.lightPosBuffer);
      gl.uniform4fv(this.compositeUniforms.lightColorIntensity, this.lightColorBuffer);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindTexture(gl.TEXTURE_2D, null);
      this.drawCalls += 1;
    }

    gl.bindVertexArray(null);
  }

  private ensureSceneFramebuffer(): boolean {
    const { gl } = this;
    const targetW = Math.max(1, this.canvas.width);
    const targetH = Math.max(1, this.canvas.height);

    if (!this.sceneFbo) {
      this.sceneFbo = gl.createFramebuffer();
      this.sceneTex = gl.createTexture();
      if (!this.sceneFbo || !this.sceneTex) return false;
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }

    if (this.fboWidth !== targetW || this.fboHeight !== targetH) {
      this.fboWidth = targetW;
      this.fboHeight = targetH;
      gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        targetW,
        targetH,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null,
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        this.sceneTex,
        0,
      );
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        return false;
      }
    }

    return true;
  }

  resize(width: number, height: number): void {
    const sized = resizeCanvasDpr(this.canvas, width, height);
    this.width = sized.width;
    this.height = sized.height;
  }

  getStats(): RenderStats {
    return {
      backend: 'webgl2',
      drawCalls: this.drawCalls,
      width: this.width,
      height: this.height,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const item of this.textTextures.values()) {
      this.gl.deleteTexture(item.tex);
    }
    for (const item of this.imageTextures.values()) {
      this.gl.deleteTexture(item.tex);
    }
    this.textTextures.clear();
    this.imageTextures.clear();
    if (this.sceneTex) this.gl.deleteTexture(this.sceneTex);
    if (this.sceneFbo) this.gl.deleteFramebuffer(this.sceneFbo);
    this.gl.deleteBuffer(this.vbo);
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteProgram(this.program);
    this.gl.deleteProgram(this.compositeProgram);
  }

  private drawQuad(
    cx: number,
    cy: number,
    w: number,
    h: number,
    rotation: number,
    mode: number,
    color: [number, number, number, number],
  ): void {
    const { gl } = this;
    gl.uniform2f(this.uniforms.center, cx, cy);
    gl.uniform2f(this.uniforms.size, w, h);
    gl.uniform1f(this.uniforms.rotation, rotation);
    gl.uniform1i(this.uniforms.mode, mode);
    gl.uniform4f(this.uniforms.color, color[0], color[1], color[2], color[3]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private getOrCreateSpriteTexture(
    src: string,
    targetW: number,
    targetH: number,
  ): { tex: WebGLTexture; ready: boolean } {
    const existing = this.imageTextures.get(src);
    if (existing) return existing;

    const { gl } = this;
    const tex = gl.createTexture();
    if (!tex) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'Failed to create sprite WebGLTexture.',
      });
    }
    const entry = { tex, ready: false };
    this.imageTextures.set(src, entry);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (this.disposed) return;
      const w = Math.max(1, img.naturalWidth || Math.round(targetW) || 64);
      const h = Math.max(1, img.naturalHeight || Math.round(targetH) || 64);
      const offscreen = document.createElement('canvas');
      offscreen.width = w;
      offscreen.height = h;
      const ctx2d = offscreen.getContext('2d');
      if (!ctx2d) return;
      ctx2d.drawImage(img, 0, 0, w, h);

      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, offscreen);
      entry.ready = true;
    };
    img.src = src;
    return entry;
  }

  private getOrCreateTextTexture(cmd: Extract<DrawCommand, { kind: 'text' }>): {
    tex: WebGLTexture;
    w: number;
    h: number;
  } {
    const fontSize = cmd.fontSize ?? 16;
    const fontFamily = cmd.fontFamily ?? 'ui-sans-serif, system-ui, sans-serif';
    const color = cmd.color ?? '#f8fafc';
    const key = `${cmd.text}|${fontSize}|${fontFamily}|${color}`;
    const existing = this.textTextures.get(key);
    if (existing) return existing;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'Offscreen 2D canvas unavailable for text texture.',
      });
    }

    const font = `${fontSize}px ${fontFamily}`;
    ctx.font = font;
    const metrics = ctx.measureText(cmd.text);
    const w = Math.max(4, Math.ceil(metrics.width + 8));
    const h = Math.max(4, Math.ceil(fontSize * 1.5));
    canvas.width = w * 2;
    canvas.height = h * 2;

    ctx.scale(2, 2);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cmd.text, w / 2, h / 2);

    const { gl } = this;
    const tex = gl.createTexture();
    if (!tex) {
      throw new MochiError({
        code: 'MOCHI_E302_RENDERER_INIT',
        message: 'Failed to create text WebGLTexture.',
      });
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);

    const record = { tex, w, h };
    if (this.textTextures.size > 256) {
      const oldestKey = this.textTextures.keys().next().value;
      if (oldestKey !== undefined) {
        const old = this.textTextures.get(oldestKey);
        if (old) gl.deleteTexture(old.tex);
        this.textTextures.delete(oldestKey);
      }
    }
    this.textTextures.set(key, record);
    return record;
  }
}

/**
 * Selects WebGL2 by default and falls back cleanly to Canvas2D when WebGL2 is unavailable.
 */
export function createAutoRenderBackend(
  canvas: HTMLCanvasElement,
  preference: 'auto' | 'webgl2' | 'canvas2d' = 'auto',
): RenderBackend {
  if (preference === 'canvas2d') {
    return new Canvas2DRenderBackend(canvas);
  }
  try {
    return new WebGL2RenderBackend(canvas);
  } catch {
    return new Canvas2DRenderBackend(canvas);
  }
}
