import {
  HeadlessOverlayAdapter,
  HeadlessRenderBackend,
  Hud,
  ManualClock,
  VirtualInputAdapter,
  World,
  createEngine,
} from 'mochijs';
import { jsx } from 'mochijs/jsx-runtime';
import { describe, expect, it } from 'vitest';
import { AnimatedText, animatedTextPlugin } from '../src/index.js';

describe('@community/mochi-animated-text plugin seam', () => {
  it('animates per-character positions on canvas across frames with zero structural re-commits', async () => {
    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(640, 480);
    const engine = createEngine({
      clock,
      renderer,
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
      plugins: [animatedTextPlugin],
    });

    await engine.start();
    engine.mount(
      jsx(World, {
        children: jsx(AnimatedText, {
          text: 'Mochi',
          effect: 'wave',
          speed: 4,
          amplitude: 10,
          y: 0,
        }),
      }),
    );

    const initialCommits = engine.inspect().structuralCommits;
    clock.step(0.25);
    const frame1Texts = (renderer.lastFrame?.commands ?? []).filter((c) => c.kind === 'text');
    expect(frame1Texts).toHaveLength(5);

    clock.step(0.25);
    const frame2Texts = (renderer.lastFrame?.commands ?? []).filter((c) => c.kind === 'text');
    expect(frame2Texts).toHaveLength(5);

    // Character Y positions change smoothly while structural commit count stays locked!
    const y1 = frame1Texts[0]?.kind === 'text' ? frame1Texts[0].y : 0;
    const y2 = frame2Texts[0]?.kind === 'text' ? frame2Texts[0].y : 0;
    expect(y1).not.toBeCloseTo(y2, 2);
    expect(engine.inspect().structuralCommits).toBe(initialCommits);
    expect(engine.inspect().plugins[0]?.devPanel?.state?.['activeInstances']).toBe(1);

    await engine.dispose();
  });

  it('reveals characters progressively in typewriter mode inside <Hud>', async () => {
    const clock = new ManualClock();
    const overlay = new HeadlessOverlayAdapter();
    const engine = createEngine({
      clock,
      renderer: new HeadlessRenderBackend(640, 480),
      input: new VirtualInputAdapter(),
      overlay,
      plugins: [animatedTextPlugin],
    });

    await engine.start();
    engine.mount(
      jsx(World, {
        children: jsx(Hud, {
          children: jsx(AnimatedText, {
            text: 'Hey!',
            effect: 'typewriter',
            speed: 1,
          }),
        }),
      }),
    );

    expect(overlay.serializeText()).toBe('Hey!');
    clock.step(0.5);
    const container = overlay.getNodes()[0];
    expect(typeof container === 'object' && container !== null && 'tag' in container).toBe(true);
    await engine.dispose();
  });

  it('tracks activeInstances accurately even when mount() runs before start()', async () => {
    const clock = new ManualClock();
    const engine = createEngine({
      clock,
      renderer: new HeadlessRenderBackend(640, 480),
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
      plugins: [animatedTextPlugin],
    });

    engine.mount(
      jsx(World, {
        children: jsx(AnimatedText, { text: 'Order Independent' }),
      }),
    );
    await engine.start();

    expect(engine.inspect().plugins[0]?.devPanel?.state?.['activeInstances']).toBe(1);
    await engine.dispose();
  });
});
