import { generateAmbientThemeWav, generateStepSfxWav } from '../audio-gen.js';
import { renderMenuHudSource } from './menu-hud.js';

function renderEightDirMainSceneSource(projectName: string): string {
  return `import {
  AudioSource,
  Camera2D,
  Circle,
  Entity,
  Environment,
  PointLight,
  Rect,
  Scene,
  ShaderPass,
  Sprite,
  Text,
  type MochiElement,
  normalizeInputAxes,
  useFrame,
  useInput,
  useSignal,
} from 'mochijs';
import { Audio, Sprites } from '@mochi/workspace';
import { MenuHud } from '../components/MenuHud';

const ARENA_HALF_W = 240;
const ARENA_HALF_H = 160;
const MOVE_SPEED = 190;

export function MainScene(): MochiElement {
  const input = useInput();
  const px = useSignal(0);
  const py = useSignal(0);
  const camX = useSignal(0);
  const camY = useSignal(0);
  const facingDx = useSignal(0);
  const facingDy = useSignal(18);
  const statusText = useSignal('Pos (0, 0)');

  useFrame((dt) => {
    const rawX =
      (input.isKeyDown('ArrowRight') || input.isKeyDown('KeyD') ? 1 : 0) -
      (input.isKeyDown('ArrowLeft') || input.isKeyDown('KeyA') ? 1 : 0);
    const rawY =
      (input.isKeyDown('ArrowDown') || input.isKeyDown('KeyS') ? 1 : 0) -
      (input.isKeyDown('ArrowUp') || input.isKeyDown('KeyW') ? 1 : 0);

    const dir = normalizeInputAxes(rawX, rawY);
    if (dir.x !== 0 || dir.y !== 0) {
      px.value = Math.max(-ARENA_HALF_W, Math.min(ARENA_HALF_W, px.value + dir.x * MOVE_SPEED * dt));
      py.value = Math.max(-ARENA_HALF_H, Math.min(ARENA_HALF_H, py.value + dir.y * MOVE_SPEED * dt));
      facingDx.value = dir.x * 20;
      facingDy.value = dir.y * 20;
    }
    const followAlpha = 1 - Math.exp(-8 * dt);
    camX.value += (px.value * 0.35 - camX.value) * followAlpha;
    camY.value += (py.value * 0.35 - camY.value) * followAlpha;
    statusText.value = \`Pos (\${Math.round(px.value)}, \${Math.round(py.value)})\`;
  });

  return (
    <Scene name="main">
      <Camera2D x={camX} y={camY} zoom={1.05} />

      <Environment ambientColor="#a5b4fc" ambientIntensity={0.6} bloom={0.32} vignette={0.2} />
      <ShaderPass preset="aurora-ripple" intensity={0.26} />
      <AudioSource src={'/' + Audio.AmbientTheme.path} loop volume={0.35} />

      {/* Arena backdrop & glowing perimeter */}
      <Rect width={560} height={400} color="#172033" zIndex={0} />
      <Rect width={520} height={360} color="#1e3a5f" zIndex={1} />
      <Circle radius={78} color="#312e81" zIndex={2} />

      {/* Dynamic twilight beacons */}
      <Entity id="beacon-cyan" x={-160} y={-95}>
        <Circle radius={8} color="#38bdf8" zIndex={3} />
        <PointLight x={0} y={0} radius={200} color="#38bdf8" intensity={0.95} flicker={0.07} />
      </Entity>
      <Entity id="beacon-coral" x={160} y={95}>
        <Circle radius={8} color="#f472b6" zIndex={3} />
        <PointLight x={0} y={0} radius={200} color="#f472b6" intensity={0.9} flicker={0.07} />
      </Entity>

      {/* Smooth 8-directional avatar with carrying lantern */}
      <Entity id="player" x={px} y={py}>
        <PointLight x={0} y={0} radius={150} color="#fde047" intensity={0.7} flicker={0.04} />
        <Sprite src={'/' + Sprites.Mochi.path} width={44} height={44} zIndex={4} />
        <Circle x={facingDx} y={facingDy} radius={4} color="#fde047" zIndex={5} />
      </Entity>

      <Text
        text="${projectName} — Twilight Arena"
        x={0}
        y={-212}
        color="#f8fafc"
        fontSize={18}
        zIndex={6}
      />

      <MenuHud
        title="${projectName}"
        modeBadge="8-DIR SMOOTH"
        controlsHint="WASD / Arrows — Normalized diagonal speed"
        statusSignal={statusText}
      />
    </Scene>
  );
}
`;
}

function renderEightDirReadmeSource(projectName: string): string {
  return `# ${projectName}

Smooth **8-Directional Normalized Movement** project scaffolded with **MochiJS** (\`--template 8dir\`).

## Included Capabilities

- Normalized diagonal movement via \`normalizeInputAxes\` + zero-GC \`Signal\` updates inside \`useFrame\`
- Workspace-indexed ambient PCM audio (\`<AudioSource src={'/' + Audio.AmbientTheme.path} />\`)
- Dynamic beacons & twilight ripple shader (\`<Environment />\`, \`<PointLight />\`, \`<ShaderPass preset="aurora-ripple" />\`)
- Interactive Menu HUD (\`Play/Pause\` and \`Mute/Unmute\` + live coordinate telemetry)
`;
}

/** Generates all extra/override files specific to the `8dir` template. */
export function buildEightDirFiles(projectName: string): Record<string, string | Buffer> {
  return {
    'assets/audio/ambient-theme.wav': generateAmbientThemeWav(),
    'assets/audio/step.wav': generateStepSfxWav(),
    'src/components/MenuHud.tsx': renderMenuHudSource(),
    'src/scenes/MainScene.tsx': renderEightDirMainSceneSource(projectName),
    'README.md': renderEightDirReadmeSource(projectName),
  };
}
