import { describe, expect, it } from 'vitest';
import {
  AudioSource,
  Camera2D,
  Entity,
  HeadlessAudioAdapter,
  HeadlessOverlayAdapter,
  HeadlessRenderBackend,
  ManualClock,
  Rect,
  VirtualInputAdapter,
  World,
  createEngine,
  createGridMovement,
  normalizeInputAxes,
  useAudio,
  useEngine,
  useFrame,
  useGridMovement,
} from '../src/index.js';
import { jsx } from '../src/jsx-runtime.js';

describe('Audio port & useEngine / useAudio seams', () => {
  it('mounts <AudioSource>, toggles mute/pause via useAudio and useEngine, and stops on unmount', async () => {
    let pauseFn: (() => void) | undefined;
    let resumeFn: (() => void) | undefined;
    let toggleMuteFn: (() => void) | undefined;

    function MenuControls() {
      const engine = useEngine();
      const audio = useAudio();
      pauseFn = () => engine.pause();
      resumeFn = () => engine.resume();
      toggleMuteFn = () => audio.setMuted(!audio.isMuted());
      return null;
    }

    const clock = new ManualClock();
    const audio = new HeadlessAudioAdapter();
    const engine = createEngine({
      clock,
      renderer: new HeadlessRenderBackend(320, 240),
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
      audio,
    });

    await engine.start();
    engine.mount(
      jsx(World, {
        children: [
          jsx(AudioSource, { src: '/assets/audio/theme.wav', loop: true, volume: 0.5 }),
          jsx(MenuControls, {}),
        ],
      }),
    );

    expect(audio.getActiveMusic()).toEqual({
      src: '/assets/audio/theme.wav',
      loop: true,
      volume: 0.5,
    });
    expect(audio.isMuted()).toBe(false);

    toggleMuteFn?.();
    expect(audio.isMuted()).toBe(true);
    expect(engine.inspect().audio.muted).toBe(true);

    pauseFn?.();
    expect(engine.inspect().running).toBe(false);
    resumeFn?.();
    expect(engine.inspect().running).toBe(true);

    await engine.dispose();
    expect(audio.getActiveMusic()).toBeUndefined();
  });
});

describe('Pokemon-style 4-directional grid movement seam', () => {
  it('turns in place on brief tap, walks tile-by-tile on hold, and emits bump on blocked tiles', async () => {
    const bumps: Array<{ dir: string; tx: number; ty: number }> = [];
    const stepsCompleted: Array<{ tx: number; ty: number }> = [];

    const grid = createGridMovement({
      tileSize: 32,
      initialTileX: 0,
      initialTileY: 0,
      initialFacing: 'down',
      tilesPerSecond: 4, // 0.25s per tile
      turnDelaySeconds: 0.08,
      canEnterTile: (tx, ty) => !(tx === 2 && ty === 0),
      onBump: (dir, tx, ty) => bumps.push({ dir, tx, ty }),
      onStepComplete: (tx, ty) => stepsCompleted.push({ tx, ty }),
    });

    // Brief tap Right (0.04s + 0.02s < 0.08s turnDelay) turns in place without stepping
    grid.step(0.04, 'right');
    grid.step(0.02, 'right');
    expect(grid.facing.peek()).toBe('right');
    expect(grid.tileX.peek()).toBe(0);
    expect(grid.pixelX.peek()).toBe(0);
    expect(grid.isMoving.peek()).toBe(false);

    // Continue holding Right past turnDelay (0.06 + 0.03 = 0.09s) -> commits step to tile (1, 0)
    grid.step(0.03, 'right');
    expect(grid.isMoving.peek()).toBe(true);
    expect(grid.pixelX.peek()).toBeGreaterThan(0);
    expect(grid.pixelX.peek()).toBeLessThan(32);

    // Release input mid-step -> finishes stepping cleanly onto tile center (32, 0)
    grid.step(0.25, null);
    expect(grid.isMoving.peek()).toBe(false);
    expect(grid.tileX.peek()).toBe(1);
    expect(grid.pixelX.peek()).toBe(32);
    expect(stepsCompleted).toEqual([{ tx: 1, ty: 0 }]);

    // Holding Right into blocked tile (2, 0) -> stays at (1, 0) and fires onBump once
    grid.step(0.1, 'right');
    grid.step(0.1, 'right');
    expect(grid.tileX.peek()).toBe(1);
    expect(grid.pixelX.peek()).toBe(32);
    expect(bumps).toEqual([{ dir: 'right', tx: 2, ty: 0 }]);
  });

  it('integrates useGridMovement inside <World> with Signals and zero structural re-commits', async () => {
    let renders = 0;

    function GridPlayer() {
      renders++;
      const move = useGridMovement({
        tileSize: 32,
        tilesPerSecond: 4,
        turnDelaySeconds: 0.05,
      });
      return jsx(Entity, {
        id: 'grid-player',
        x: move.pixelX,
        y: move.pixelY,
        children: jsx(Rect, { width: 24, height: 24, color: '#f472b6' }),
      });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const input = new VirtualInputAdapter();
    const engine = createEngine({
      clock,
      renderer,
      input,
      overlay: new HeadlessOverlayAdapter(),
    });

    engine.mount(
      jsx(World, {
        tileSize: 32,
        children: [jsx(Camera2D, {}), jsx(GridPlayer, {})],
      }),
    );

    input.pressKey('ArrowRight');
    clock.step(0.06); // passes turn delay from default 'down' -> starts step right
    input.releaseKey('ArrowRight');
    clock.step(0.25); // completes single tile-locked step cleanly to center x = 32

    expect(renders).toBe(1);
    expect(engine.inspect().structuralCommits).toBe(1);
    const rectCmd = renderer.lastFrame?.commands.find((c) => c.kind === 'rect');
    expect(rectCmd).toMatchObject({ kind: 'rect', x: 32, y: 0 });

    await engine.dispose();
  });

  it('changes direction without pause while walking continuously (up -> right)', () => {
    const grid = createGridMovement({
      tileSize: 32,
      initialFacing: 'up',
      tilesPerSecond: 4, // 0.25s per tile
      turnDelaySeconds: 0.08,
    });

    // Step 1 tile up and complete onto (0, -1)
    grid.step(0.26, 'up');
    expect(grid.tileY.peek()).toBe(-1);

    // Immediately switch direction to Right while chaining -> 0ms pause!
    grid.step(0.016, 'right');
    expect(grid.facing.peek()).toBe('right');
    expect(grid.isMoving.peek()).toBe(true);
    expect(grid.tileX.peek()).toBe(1);
    expect(grid.pixelX.peek()).toBeGreaterThan(0);
  });

  it('rotates facing on a fast click and steps immediately on the next press', async () => {
    let lastFacing = '';
    function QuickTapPlayer() {
      const move = useGridMovement({
        tileSize: 32,
        initialFacing: 'up',
        tilesPerSecond: 4,
        turnDelaySeconds: 0.055,
      });
      useFrame(() => {
        lastFacing = move.facing.peek();
      });
      return jsx(Entity, {
        id: 'tap-player',
        x: move.pixelX,
        y: move.pixelY,
        children: jsx(Rect, { width: 24, height: 24, color: '#38bdf8' }),
      });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const input = new VirtualInputAdapter();
    const engine = createEngine({
      clock,
      renderer,
      input,
      overlay: new HeadlessOverlayAdapter(),
    });
    engine.mount(jsx(World, { tileSize: 32, children: jsx(QuickTapPlayer, {}) }));

    // Sub-frame fast click (pressed + released before frame runs): rotates facing only
    input.pressKey('ArrowRight');
    input.releaseKey('ArrowRight');
    clock.step(0.016);
    expect(lastFacing).toBe('right');
    expect(renderer.lastFrame?.commands.find((c) => c.kind === 'rect')).toMatchObject({
      x: 0,
      y: 0,
    });

    // Second quick click right -> already facing right, so steps 1 full tile immediately!
    input.pressKey('ArrowRight');
    input.releaseKey('ArrowRight');
    clock.step(0.016);
    clock.step(0.25);
    expect(renderer.lastFrame?.commands.find((c) => c.kind === 'rect')).toMatchObject({
      x: 32,
      y: 0,
    });

    await engine.dispose();
  });
});

describe('8-directional normalized input vector helper', () => {
  it('normalizes diagonal movement so diagonal speed equals cardinal speed', () => {
    const diag = normalizeInputAxes(1, 1);
    expect(Math.hypot(diag.x, diag.y)).toBeCloseTo(1, 5);
    expect(diag.x).toBeCloseTo(Math.SQRT1_2, 5);
    expect(diag.y).toBeCloseTo(Math.SQRT1_2, 5);

    const idle = normalizeInputAxes(0, 0);
    expect(idle).toEqual({ x: 0, y: 0 });
  });
});
