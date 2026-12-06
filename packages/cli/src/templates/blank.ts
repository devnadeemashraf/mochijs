/** Bare-minimum Hello World `MainScene.tsx` generator for the `blank` template. */
export function renderBlankMainSceneSource(projectName: string): string {
  return `import {
  Camera2D,
  Circle,
  Entity,
  Hud,
  type MochiElement,
  Rect,
  Scene,
  Sprite,
  Text,
} from 'mochijs';
import { Sprites } from '@mochi/workspace';

export function MainScene(): MochiElement {
  return (
    <Scene name="main">
      <Camera2D x={0} y={0} />

      <Rect width={260} height={150} color="#16213e" zIndex={0} />
      <Circle radius={56} color="#1e293b" y={4} zIndex={1} />

      <Entity id="mochi-mascot" x={0} y={0}>
        <Sprite src={'/' + Sprites.Mochi.path} width={64} height={64} zIndex={2} />
      </Entity>

      <Text
        text="Hello, MochiJS!"
        x={0}
        y={-110}
        color="#f8fafc"
        fontSize={24}
        zIndex={5}
      />
      <Text
        text="Edit src/scenes/MainScene.tsx or try --template grid-4dir / 8dir"
        x={0}
        y={104}
        color="#94a3b8"
        fontSize={13}
        zIndex={5}
      />

      <Hud>
        <div
          style={{
            padding: '12px 16px',
            color: '#e2e8f0',
            fontFamily: 'Inter, system-ui, sans-serif',
            fontSize: '13px',
          }}
        >
          <strong>${projectName}</strong> — Minimal Hello World (blank)
        </div>
      </Hud>
    </Scene>
  );
}
`;
}

/** README generator for the `blank` minimal Hello World template. */
export function renderBlankReadmeSource(projectName: string): string {
  return `# ${projectName}

Bare-minimum **Hello World** workspace scaffolded with **MochiJS** (\`--template blank\`).

## Commands

- \`npm run dev\` — Start Vite dev server with stateful HMR and live \`@mochi/workspace\` typegen
- \`npm run typecheck\` — Validate scene and asset references with TypeScript
- \`npm run lint\` — Check Mochi state-separation rules with ESLint
- \`npm run doctor\` — Run workspace health diagnostics
- \`npm run build\` — Produce optimized static web bundle in \`dist/\`

Want movement demos with default audio, shaders, lighting, and Menu HUD?
Try \`npx create-mochi-app my-rpg --template grid-4dir\` or \`--template 8dir\`.
`;
}
