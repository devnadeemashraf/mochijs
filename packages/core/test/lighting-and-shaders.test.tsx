import { describe, expect, it } from 'vitest';
import {
  Camera2D,
  Entity,
  Environment,
  HeadlessOverlayAdapter,
  HeadlessRenderBackend,
  ManualClock,
  PointLight,
  Rect,
  ShaderPass,
  VirtualInputAdapter,
  World,
  createEngine,
  useSignal,
} from '../src/index.js';
import { jsx } from '../src/jsx-runtime.js';

describe('Level lighting & shader pipeline seam', () => {
  it('collects <Environment>, <ShaderPass>, and world-transformed <PointLight> into RenderBackend frame state', async () => {
    function LitScene() {
      const playerX = useSignal(40);
      const playerY = useSignal(-20);

      return jsx(World, {
        background: '#08101c',
        children: [
          jsx(Camera2D, { x: 0, y: 0, zoom: 1 }),
          jsx(Environment, {
            ambientColor: '#1e293b',
            ambientIntensity: 0.45,
            bloom: 0.35,
            vignette: 0.4,
          }),
          jsx(ShaderPass, { preset: 'diorama-glow', intensity: 0.3 }),
          jsx(PointLight, {
            x: -100,
            y: 50,
            radius: 180,
            color: '#f59e0b',
            intensity: 1.2,
          }),
          jsx(Entity, {
            id: 'player',
            x: playerX,
            y: playerY,
            children: [
              jsx(PointLight, {
                x: 0,
                y: -8,
                radius: 120,
                color: '#f472b6',
                intensity: 0.9,
              }),
              jsx(Rect, { width: 24, height: 24, color: '#fbcfe8' }),
            ],
          }),
        ],
      });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(640, 480);
    const engine = createEngine({
      clock,
      renderer,
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
    });

    engine.mount(jsx(LitScene, {}));

    const frame = renderer.lastFrame;
    expect(frame).toBeDefined();
    expect(frame?.lighting.ambientColor).toBe('#1e293b');
    expect(frame?.lighting.ambientIntensity).toBeCloseTo(0.45, 5);
    expect(frame?.lighting.bloom).toBeCloseTo(0.35, 5);
    expect(frame?.lighting.vignette).toBeCloseTo(0.4, 5);
    expect(frame?.lighting.shaderPreset).toBe('diorama-glow');
    expect(frame?.lighting.shaderIntensity).toBeCloseTo(0.3, 5);
    expect(frame?.lighting.lights).toHaveLength(2);
    expect(frame?.lighting.lights[0]).toMatchObject({
      x: -100,
      y: 50,
      radius: 180,
      color: '#f59e0b',
      intensity: 1.2,
    });
    // Nested PointLight inside Entity inherits Entity world coordinates (40, -20 + -8 = -28)!
    expect(frame?.lighting.lights[1]).toMatchObject({
      x: 40,
      y: -28,
      radius: 120,
      color: '#f472b6',
      intensity: 0.9,
    });

    await engine.dispose();
  });
});
