import { describe, expect, it } from 'vitest';
import {
  Camera2D,
  Entity,
  HeadlessOverlayAdapter,
  HeadlessRenderBackend,
  Hud,
  ManualClock,
  Rect,
  Scene,
  Text,
  VirtualInputAdapter,
  World,
  createEngine,
  defineMochiPlugin,
  useEffect,
  useFrame,
  useInput,
  useScene,
  useSignal,
  useState,
} from '../src/index.js';
import { Fragment, jsx, jsxDEV } from '../src/jsx-runtime.js';

describe('mochijs Engine + Reconciler + Signal seams', () => {
  it('moves an entity using Signals across stepped frames with zero structural re-commits', async () => {
    let renderCount = 0;

    function Player() {
      renderCount++;
      const x = useSignal(10);
      const input = useInput();

      useFrame((dt) => {
        if (input.isKeyDown('ArrowRight')) {
          x.value += 100 * dt;
        }
      });

      return jsx(Entity, {
        id: 'player',
        x,
        y: 20,
        children: jsx(Rect, { width: 16, height: 16, color: '#ff6b9d' }),
      });
    }

    function Game() {
      return jsx(World, {
        children: [jsx(Camera2D, { x: 0, y: 0 }), jsx(Player, {})],
      });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const input = new VirtualInputAdapter();
    const overlay = new HeadlessOverlayAdapter();

    const engine = createEngine({ clock, renderer, input, overlay });
    engine.mount(jsx(Game, {}));

    expect(renderCount).toBe(1);
    const initialSnap = engine.inspect();
    expect(initialSnap.structuralCommits).toBe(1);

    input.pressKey('ArrowRight');
    clock.step(0.5);
    clock.step(0.5);

    // Zero structural re-renders occurred while moving!
    expect(renderCount).toBe(1);
    expect(engine.inspect().structuralCommits).toBe(1);
    expect(engine.inspect().frameCount).toBe(2);

    const rectCmd = renderer.lastFrame?.commands.find((c) => c.kind === 'rect');
    expect(rectCmd).toMatchObject({ kind: 'rect', x: 110, y: 20, width: 16, height: 16 });

    await engine.dispose();
  });

  it('detects structural setState calls inside useFrame and emits MOCHI_E201_STRUCTURAL_STATE_IN_FRAME', async () => {
    function BadCounter() {
      const [count, setCount] = useState(0);
      useFrame(() => {
        setCount(count + 1);
      });
      return jsx(Entity, { id: `bad-${count}` });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const engine = createEngine({
      clock,
      renderer,
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
    });

    engine.mount(jsx(World, { children: jsx(BadCounter, {}) }));
    clock.step(0.016);

    const errors = engine.diagnostics
      .getEvents()
      .filter((e) => e.code === 'MOCHI_E201_STRUCTURAL_STATE_IN_FRAME');
    expect(errors.length).toBeGreaterThanOrEqual(1);
    expect(errors[0]?.hint).toContain('useSignal');

    await engine.dispose();
  });

  it('supports declarative scene switching via useScene and runs useEffect cleanups', async () => {
    const lifecycleLog: string[] = [];

    function IntroScene() {
      const scene = useScene();
      useEffect(() => {
        lifecycleLog.push('mount:intro');
        return () => lifecycleLog.push('unmount:intro');
      }, []);

      useFrame(() => {
        if (scene.current === 'intro') {
          scene.transitionTo('overworld');
        }
      });

      return jsx(Text, { text: 'Press Start', x: 10, y: 10 });
    }

    function OverworldScene() {
      useEffect(() => {
        lifecycleLog.push('mount:overworld');
        return () => lifecycleLog.push('unmount:overworld');
      }, []);
      return jsx(Rect, { width: 32, height: 32, color: '#4ade80' });
    }

    function App() {
      return jsx(World, {
        initialScene: 'intro',
        children: [
          jsx(Scene, { name: 'intro', children: jsx(IntroScene, {}) }),
          jsx(Scene, { name: 'overworld', children: jsx(OverworldScene, {}) }),
        ],
      });
    }

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const engine = createEngine({
      clock,
      renderer,
      input: new VirtualInputAdapter(),
      overlay: new HeadlessOverlayAdapter(),
    });

    engine.mount(jsx(App, {}));
    expect(lifecycleLog).toEqual(['mount:intro']);

    clock.step(0.016);
    expect(lifecycleLog).toEqual(['mount:intro', 'unmount:intro', 'mount:overworld']);
    expect(renderer.lastFrame?.commands.some((c) => c.kind === 'rect')).toBe(true);

    await engine.dispose();
    expect(lifecycleLog).toEqual([
      'mount:intro',
      'unmount:intro',
      'mount:overworld',
      'unmount:overworld',
    ]);
  });

  it('runs plugin init, preUpdate, postUpdate, and dispose hooks and supports HUD overlay + HMR', async () => {
    const hookOrder: string[] = [];
    const samplePlugin = defineMochiPlugin({
      manifest: {
        name: '@community/test-plugin',
        version: '0.1.0',
        description: 'Test plugin',
        tier: 'community',
        engineVersion: '^0.1.0',
        permissions: ['runtime:hooks', 'ui:overlay'],
        exports: { client: './dist/index.js' },
      },
      hooks: {
        init: (ctx) => {
          ctx.setState('ready', true);
          hookOrder.push('init');
        },
        preUpdate: () => hookOrder.push('preUpdate'),
        postUpdate: () => hookOrder.push('postUpdate'),
        dispose: () => {
          hookOrder.push('dispose');
        },
      },
    });

    function AppV1() {
      return jsx(World, {
        children: jsx(Hud, {
          children: jsx('div', { id: 'banner', children: 'Hello V1' }),
        }),
      });
    }

    function AppV2() {
      return jsx(World, {
        children: jsx(Hud, {
          children: jsx('div', { id: 'banner', children: 'Hello V2' }),
        }),
      });
    }

    const clock = new ManualClock();
    const overlay = new HeadlessOverlayAdapter();
    const engine = createEngine({
      clock,
      renderer: new HeadlessRenderBackend(320, 240),
      input: new VirtualInputAdapter(),
      overlay,
      plugins: [samplePlugin],
    });

    await engine.start();
    engine.mount(jsx(AppV1, {}));
    clock.step(0.016);

    expect(hookOrder).toEqual(['init', 'preUpdate', 'postUpdate']);
    expect(overlay.serializeText()).toContain('Hello V1');

    engine.hotUpdate(jsx(AppV2, {}));
    expect(overlay.serializeText()).toContain('Hello V2');

    await engine.dispose();
    expect(hookOrder).toEqual(['init', 'preUpdate', 'postUpdate', 'dispose']);
  });

  it('propagates jsxDEV source locations onto scene tree nodes and preserves Signal state across HMR', async () => {
    function Player(props: { label: string }) {
      const x = useSignal(5);
      useFrame((dt) => {
        x.value += 10 * dt;
      });
      return jsxDEV(
        Entity,
        {
          id: 'player',
          x,
          children: jsx(Text, { text: props.label }),
        },
        undefined,
        false,
        { fileName: 'src/MainScene.tsx', lineNumber: 42, columnNumber: 7 },
      );
    }

    function makeApp(label: string) {
      return function App() {
        return jsx(World, {
          children: [
            jsx(Player, { label }),
            jsx(Hud, {
              children: jsx(Fragment, {
                children: [
                  jsx('span', { children: `A:${label}` }),
                  jsx('span', { children: `B:${label}` }),
                ],
              }),
            }),
          ],
        });
      };
    }

    const AppV1 = makeApp('V1');
    const AppV2 = makeApp('V2');

    const clock = new ManualClock();
    const renderer = new HeadlessRenderBackend(320, 240);
    const overlay = new HeadlessOverlayAdapter();
    const engine = createEngine({
      clock,
      renderer,
      input: new VirtualInputAdapter(),
      overlay,
    });

    engine.mount(jsx(AppV1, {}));
    clock.step(1.0); // x becomes 15
    expect(overlay.serializeText()).toBe('A:V1B:V1');

    const worldNode = engine.inspect().sceneTree[0];
    const entityNode = worldNode?.children[0];
    expect(entityNode?.source).toEqual({ file: 'src/MainScene.tsx', line: 42, column: 7 });

    // Simulate Vite HMR module replacement: preserves Player Signal x === 15!
    engine.hotUpdate(jsx(AppV2, {}));
    expect(overlay.serializeText()).toBe('A:V2B:V2');
    clock.step(0);
    const textCmd = renderer.lastFrame?.commands.find((c) => c.kind === 'text');
    expect(textCmd).toMatchObject({ kind: 'text', text: 'V2', x: 15 });

    await engine.dispose();
  });
});
