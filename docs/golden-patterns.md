# MochiJS Golden Patterns

Canonical, AI- and human-verified patterns for building games with MochiJS.

## 1. Movement & Per-Frame Animation (`Signal` + `useFrame`)

Keep structural tree declarations declarative, and mutate transient numbers (`x`, `y`, `rotation`, `alpha`) via `useSignal()` inside `useFrame()`:

```tsx
import { Entity, Sprite, useFrame, useInput, useSignal } from 'mochijs';
import { Sprites } from '@mochi/workspace';

export function Player() {
  const x = useSignal(0);
  const y = useSignal(0);
  const input = useInput();

  useFrame((dt) => {
    const speed = 180;
    const dir = normalizeInputAxes(input.getAxis('KeyA', 'KeyD'), input.getAxis('KeyW', 'KeyS'));
    x.value += dir.x * speed * dt;
    y.value += dir.y * speed * dt;
  });

  return (
    <Entity id="player" x={x} y={y}>
      <Sprite src={'/' + Sprites.Mochi.path} width={64} height={64} />
    </Entity>
  );
}
```

## 2. Pokemon-Style 4-Directional Grid Movement (`useGridMovement`)

Lock movement cleanly onto fixed tiles with turn-in-place delay, collision blocking, and audio SFX:

```tsx
const audio = useAudio();
const grid = useGridMovement({
  tileSize: 32,
  tilesPerSecond: 4.5,
  turnDelaySeconds: 0.08,
  canEnterTile: (tx, ty) => !isBlocked(tx, ty),
  onStepComplete: () => void audio.playSfx('/' + Audio.Step.path),
  onBump: () => void audio.playSfx('/' + Audio.Bump.path),
});
```

## 3. Lighting, Post-Processing, Audio, and Menu HUD

Pair declarative atmosphere (`<Environment>`, `<PointLight>`, `<ShaderPass>`, `<AudioSource>`) with an interactive `<Hud>` using `useEngine()` and `useAudio()` (setting `pointerEvents: 'auto'` on buttons):

```tsx
<Environment ambientColor="#0b1024" ambientIntensity={0.42} bloom={0.28} vignette={0.26} />
<ShaderPass preset="crt-retro" intensity={0.2} />
<AudioSource src={'/' + Audio.AmbientTheme.path} loop volume={0.35} />
```

## 4. Scene Transitions (`useScene`)

Switch scenes cleanly at frame boundaries via `useScene().transitionTo(name)`:

```tsx
const scene = useScene();
useFrame(() => {
  if (input.wasKeyPressed('Enter')) {
    scene.transitionTo('overworld');
  }
});
```

## 5. Deterministic Headless Testing

Test game logic across public engine ports with `ManualClock`, `HeadlessRenderBackend`, `VirtualInputAdapter`, and `HeadlessOverlayAdapter`:

```ts
const clock = new ManualClock();
const renderer = new HeadlessRenderBackend(640, 480);
const input = new VirtualInputAdapter();
const engine = createEngine({ clock, renderer, input, overlay: new HeadlessOverlayAdapter() });
engine.mount(jsx(App, {}));
input.pressKey('KeyD');
clock.step(0.5);
```
