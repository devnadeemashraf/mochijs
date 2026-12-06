import { generateAmbientThemeWav, generateBumpSfxWav, generateStepSfxWav } from '../audio-gen.js';
import { renderMenuHudSource } from './menu-hud.js';

const STARTER_TOWN_MAP = {
  name: 'StarterTown',
  tileSize: 32,
  width: 9,
  height: 7,
  spawns: {
    Center: { x: 4, y: 3 },
  },
  zones: {
    NorthLantern: { x: 1, y: 1, width: 2, height: 1 },
    SouthLantern: { x: 6, y: 5, width: 2, height: 1 },
  },
  obstacles: [
    { x: -2, y: -1 },
    { x: 2, y: -1 },
    { x: -2, y: 1 },
    { x: 2, y: 1 },
  ],
};

function renderGridMainSceneSource(projectName: string): string {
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
  type CardinalDirection,
  type MochiElement,
  useAudio,
  useFrame,
  useGridMovement,
  useSignal,
} from 'mochijs';
import { Audio, Maps, Sprites } from '@mochi/workspace';
import { MenuHud } from '../components/MenuHud';

const TILE_SIZE = 32;
const HALF_COLS = 4;
const HALF_ROWS = 3;

const BLOCKED_TILES = new Set<string>(['-2,-1', '2,-1', '-2,1', '2,1']);

function isTileBlocked(tx: number, ty: number): boolean {
  if (Math.abs(tx) > HALF_COLS || Math.abs(ty) > HALF_ROWS) {
    return true;
  }
  return BLOCKED_TILES.has(\`\${tx},\${ty}\`);
}

function visorOffset(dir: CardinalDirection): { readonly x: number; readonly y: number } {
  switch (dir) {
    case 'up':
      return { x: 0, y: -12 };
    case 'down':
      return { x: 0, y: 12 };
    case 'left':
      return { x: -12, y: 0 };
    case 'right':
      return { x: 12, y: 0 };
  }
}

interface CourtyardTile {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly color: string;
}

const COURTYARD_TILES: readonly CourtyardTile[] = (() => {
  const tiles: CourtyardTile[] = [];
  for (let ty = -HALF_ROWS; ty <= HALF_ROWS; ty++) {
    for (let tx = -HALF_COLS; tx <= HALF_COLS; tx++) {
      const isObstacle = BLOCKED_TILES.has(\`\${tx},\${ty}\`);
      const isCrossPath = tx === 0 || ty === 0;
      const checker = (tx + ty) % 2 === 0;
      const color = isObstacle
        ? '#16a34a'
        : isCrossPath
          ? checker
            ? '#475569'
            : '#3b4a62'
          : checker
            ? '#2d3b55'
            : '#222e44';
      tiles.push({
        key: \`tile-\${tx}-\${ty}\`,
        x: tx * TILE_SIZE,
        y: ty * TILE_SIZE,
        color,
      });
    }
  }
  return tiles;
})();

export function MainScene(): MochiElement {
  const audio = useAudio();
  const statusText = useSignal('Tile (0, 0) • DOWN • ' + Maps.StarterTown.key);
  const camX = useSignal(0);
  const camY = useSignal(0);
  const visorX = useSignal(0);
  const visorY = useSignal(12);

  const grid = useGridMovement({
    tileSize: TILE_SIZE,
    initialTileX: 0,
    initialTileY: 0,
    initialFacing: 'down',
    tilesPerSecond: 5.2,
    turnDelaySeconds: 0.05,
    canEnterTile: (tx, ty) => !isTileBlocked(tx, ty),
    onStepComplete: (tx, ty, dir) => {
      statusText.value = \`Tile (\${tx}, \${ty}) • \${dir.toUpperCase()}\`;
      void audio.playSfx('/' + Audio.Step.path, { volume: 0.45 });
    },
    onBump: (dir) => {
      statusText.value = \`Tile (\${grid.tileX.peek()}, \${grid.tileY.peek()}) • BUMP \${dir.toUpperCase()}\`;
      void audio.playSfx('/' + Audio.Bump.path, { volume: 0.55 });
    },
  });

  useFrame((dt) => {
    const facing = grid.facing.peek();
    const offset = visorOffset(facing);
    visorX.value = offset.x;
    visorY.value = offset.y;
    const followAlpha = 1 - Math.exp(-8 * dt);
    camX.value += (grid.pixelX.peek() * 0.45 - camX.value) * followAlpha;
    camY.value += (grid.pixelY.peek() * 0.45 - camY.value) * followAlpha;
    if (!grid.isMoving.peek()) {
      statusText.value = \`Tile (\${grid.tileX.peek()}, \${grid.tileY.peek()}) • \${facing.toUpperCase()}\`;
    }
  });

  return (
    <Scene name="main">
      <Camera2D x={camX} y={camY} zoom={1.2} />

      <Environment ambientColor="#93c5fd" ambientIntensity={0.62} bloom={0.28} vignette={0.2} />
      <ShaderPass preset="crt-retro" intensity={0.18} />
      <AudioSource src={'/' + Audio.AmbientTheme.path} loop volume={0.35} />

      {/* Outer perimeter border & tiled courtyard */}
      <Rect width={340} height={276} color="#090d16" zIndex={0} />
      {COURTYARD_TILES.map((tile) => (
        <Rect
          key={tile.key}
          x={tile.x}
          y={tile.y}
          width={TILE_SIZE - 2}
          height={TILE_SIZE - 2}
          color={tile.color}
          zIndex={1}
        />
      ))}

      {/* Warm lantern posts emitting dynamic point lights */}
      <Entity id="lantern-west" x={-96} y={-88}>
        <Circle radius={6} color="#fbbf24" zIndex={4} />
        <PointLight x={0} y={0} radius={165} color="#fbbf24" intensity={0.9} flicker={0.08} />
      </Entity>
      <Entity id="lantern-east" x={96} y={88}>
        <Circle radius={6} color="#38bdf8" zIndex={4} />
        <PointLight x={0} y={0} radius={165} color="#38bdf8" intensity={0.85} flicker={0.06} />
      </Entity>

      {/* Tile-locked Pokemon-style player avatar */}
      <Entity id="player" x={grid.pixelX} y={grid.pixelY}>
        <PointLight x={0} y={0} radius={125} color="#f472b6" intensity={0.65} />
        <Sprite src={'/' + Sprites.Mochi.path} width={28} height={28} zIndex={3} />
        <Rect x={visorX} y={visorY} width={8} height={8} color="#fef08a" zIndex={5} />
      </Entity>

      <Text
        text="${projectName} — Starter Courtyard"
        x={0}
        y={-152}
        color="#f8fafc"
        fontSize={18}
        zIndex={6}
      />

      <MenuHud
        title="${projectName}"
        modeBadge="4-DIR GRID"
        controlsHint="Tap to turn • Hold WASD / Arrows to walk tile-by-tile"
        statusSignal={statusText}
      />
    </Scene>
  );
}
`;
}

function renderGridReadmeSource(projectName: string): string {
  return `# ${projectName}

Pokémon-inspired **4-Directional Grid Movement** project scaffolded with **MochiJS** (\`--template grid-4dir\`).

## Included Capabilities

- Tile-locked 4-directional movement via \`useGridMovement\` (turn-in-place delay, smooth tile interpolation, obstacle collision, and step/bump callbacks)
- Workspace-indexed PCM audio (\`<AudioSource src={'/' + Audio.AmbientTheme.path} />\` + step & bump SFX)
- Dynamic lighting & CRT-retro post-processing (\`<Environment />\`, flickering \`<PointLight />\`, \`<ShaderPass preset="crt-retro" />\`)
- Interactive Menu HUD (\`Play/Pause\` and \`Mute/Unmute\` + live tile/facing coordinates)
`;
}

/** Generates all extra/override files specific to the `grid-4dir` template. */
export function buildGrid4DirFiles(projectName: string): Record<string, string | Buffer> {
  return {
    'assets/audio/ambient-theme.wav': generateAmbientThemeWav(),
    'assets/audio/step.wav': generateStepSfxWav(),
    'assets/audio/bump.wav': generateBumpSfxWav(),
    'assets/maps/starter-town.json': `${JSON.stringify(STARTER_TOWN_MAP, null, 2)}\n`,
    'src/components/MenuHud.tsx': renderMenuHudSource(),
    'src/scenes/MainScene.tsx': renderGridMainSceneSource(projectName),
    'README.md': renderGridReadmeSource(projectName),
  };
}
