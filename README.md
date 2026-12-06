<div align="center">

<h1>MochiJS</h1>

<p>
  <strong>Your React brain already knows how to make games. Write declarative JSX scenes, drive lock-free 60 FPS Signals, and ship 2D &amp; 2.5D web games cleanly.</strong>
</p>

<p>
  <a href="https://github.com/devnadeemashraf/mochijs/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/devnadeemashraf/mochijs/ci.yml?branch=main&style=flat-square&label=CI" alt="CI" /></a>
  <a href="https://github.com/devnadeemashraf/mochijs/releases"><img src="https://img.shields.io/github/v/release/devnadeemashraf/mochijs?include_prereleases&style=flat-square&color=e11d48" alt="Release" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-f472b6?style=flat-square" alt="MIT License" /></a>
  <a href="./HANDBOOK.md"><img src="https://img.shields.io/badge/docs-Di%C3%A1taxis%20Handbook-0ea5e9?style=flat-square" alt="MochiJS Handbook" /></a>
  <img src="https://img.shields.io/badge/status-early%20development-f472b6?style=flat-square" alt="Early Development" />
  <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/contributions-welcomed-10b981?style=flat-square" alt="Contributions Welcomed" /></a>
  <a href="https://github.com/devnadeemashraf/mochijs/stargazers"><img src="https://img.shields.io/github/stars/devnadeemashraf/mochijs?style=flat-square&color=fb7185" alt="Star on GitHub" /></a>
</p>

> **Early Development Notice:** MochiJS is actively evolving toward `v1.0.0`. APIs may sharpen as features mature—bug reports, starter templates, community plugins, and pull requests are **warmly welcomed**! See [CONTRIBUTING.md](./CONTRIBUTING.md) to get started.

<p>
  <strong>If you understand JSX, props, and hooks, you already know how to build games in MochiJS. Creativity is the limit.</strong>
</p>

<p>
  <a href="./HANDBOOK.md">Read the Handbook</a> ·
  <a href="https://devnadeemashraf.github.io/mochijs/">Live Showcase</a> ·
  <a href="https://github.com/devnadeemashraf/mochijs/releases">Download Mochi Studio</a> ·
  <a href="https://github.com/devnadeemashraf/mochijs/stargazers">Star us on GitHub ★</a>
</p>

</div>

---

## Why MochiJS Exists

MochiJS started as a weekend engineering rabbit hole to deeply understand **how React works**—custom reconcilers, tree commits, props, hooks, and composition—by wiring React semantics to a 60 FPS canvas loop instead of the DOM.

Once `<Entity>` worked like `<div>`, the result turned out to be wildly expressive for building real games. No unfamiliar scripting language, no opaque binary scene files—if you know React and TypeScript, creativity is the limit.

```tsx
import {
  Camera2D,
  Entity,
  Hud,
  PointLight,
  Scene,
  Sprite,
  useFrame,
  useInput,
  useSignal,
} from 'mochijs';
import { Sprites } from '@mochi/workspace';

export function MainScene() {
  const x = useSignal(0);
  const y = useSignal(0);
  const input = useInput();

  // Structural JSX mounts once; per-frame motion updates lock-free Signals at 60-120 FPS
  useFrame((dt) => {
    x.value += input.getAxis('KeyA', 'KeyD') * 160 * dt;
    y.value += input.getAxis('KeyW', 'KeyS') * 160 * dt;
  });

  return (
    <Scene name="main">
      <Camera2D x={x} y={y} zoom={1.2} />
      <PointLight x={x} y={y} radius={160} color="#f472b6" intensity={0.9} />
      <Entity id="mochi" x={x} y={y}>
        <Sprite src={'/' + Sprites.Mochi.path} width={64} height={64} />
      </Entity>
      <Hud>
        <span>Press F2 anytime for live DevTools</span>
      </Hud>
    </Scene>
  );
}
```

- **Declarative Composition, Zero Reconciler Stalls:** Structural scene mounts stay React-clean while per-frame transforms, lights, and uniforms update via zero-allocation `Signal`s.
- **No Unfamiliar Language to Learn:** Write TypeScript, JSX, and CSS HUDs using tooling you already love.
- **Mochi Studio + VS Code Working Together:** Use **Mochi Studio** (inspired by Unity, Unreal & Godot—without cramming a second code editor inside it) to inspect Scene Hierarchy, preview sprites & audio, play/hot-reload your stage, install Hub plugins, check releases, and jump straight into **VS Code** at exact line numbers (`Edit Node in VS Code`).

---

## Quickstart (End-to-End Core Loop)

```bash
# Option 1: Launch Mochi Studio (Create Project, Native Folder Picker, Play, Open VSCode, Release)
npx mochi studio --open

# Option 2: Scaffold straight from the CLI
npx create-mochi-app my-first-game --template blank       # Minimal Hello World
npx create-mochi-app my-rpg --template grid-4dir          # Pokemon-style tile grid + lighting + shaders + audio
npx create-mochi-app my-action --template 8dir            # Smooth normalized 8-directional action starter
cd my-first-game

# 2. Run with Vite HMR, <150ms @mochi/workspace typegen & F2 DevTools
npm run dev

# 3. Explore community plugins on Mochi Hub & install animated text
npx mochi hub search animate
npx mochi add @community/mochi-animated-text
```

---

## What Ships Today (`v0.1.0`)

| Feature                                   | How It Works                                                                                                                                                                      |
| :---------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Declarative Runtime (`mochijs`)**       | Custom TSX reconciler, `Signal`s, WebGL2 FBO + Canvas2D + Headless backends, dynamic `<PointLight>`, `<Environment>`, `<ShaderPass preset="crt-retro" />`, Web Audio mixer        |
| **Starter Workspaces**                    | `blank`, `grid-4dir` (turn-in-place delay + continuous tile walking + audio/Menu HUD), and `8dir`                                                                                 |
| **Sub-150ms Typegen (`@mochi/typegen`)**  | Watches assets & scenes to generate strictly typed `Sprites`, `Maps`, `Audio`, and `Scenes` inside `@mochi/workspace`                                                             |
| **Mochi Studio (`@mochi/studio`)**        | Game-only editor: live Scene Hierarchy, sprite & audio previews, native directory picker, SSE background progress, Mochi Hub browser, 5-step release validator, clean OTA updater |
| **Windows Native App (`@mochi/desktop`)** | Standalone `Mochi Studio.exe` + `mochi.exe` CLI shim on `PATH`, auto VS Code detection & one-click silent VS Code setup                                                           |
| **VS Code Tooling (`mochi-vscode`)**      | Inline SVG sprite hover previews, live workspace diagnostics, CodeLens, and `vscode://file/...` DevTools jump links                                                               |
| **Built-In Debugging (`F2` / `` ` ``)**   | Live FPS, draw calls, structural commit monitor, **Pause & Step +1 Frame**, hitbox gizmos, MCP stdio server (`mochi dev --mcp`), and `npx mochi doctor`                           |

---

## Architecture at a Glance

```text
packages/
├── plugin-sdk/          Contracts, MochiError (MOCHI_*), permission validator
├── core/                TSX reconciler, Signal graph, Engine, WebGL2/Canvas2D/Headless ports
├── typegen/             Sub-150ms .mochi/workspace.ts indexer
├── hub/                 Curated & HTTP Mochi Hub plugin catalog + compatibility resolver
├── eslint-plugin/       Static guardrails (no structural useState inside useFrame)
├── studio/              Game-only visual Studio server, SSE progress, OTA & React UI
├── cli/                 npx mochi CLI (`studio`, `dev --mcp`, `add`, `doctor`, `build`)
├── desktop/             Windows x64 Mochi Studio.exe, mochi.exe, Setup.exe & OTA delta bundler
├── create-mochi-app/    npx create-mochi-app project initializer
├── vscode-extension/    mochi-vscode IntelliSense & preview extension (.vsix)
└── plugins/animated-text/  Community AnimatedText plugin example
```

Read the full breakdown in [docs/architecture.md](./docs/architecture.md) and [docs/roadmap-v1.0.0.md](./docs/roadmap-v1.0.0.md).

---

## Documentation & Handbook

- **[MochiJS Product Handbook (Diátaxis)](./HANDBOOK.md)** — Tutorials, How-To Guides, Conceptual Architecture, and full JSX/CLI/Error Reference ([`docs/handbook/README.md`](./docs/handbook/README.md))
- **[AI Engineering Workflow & Gortex Setup](./docs/ai-workflow.md)** — 10-step Frontier Core Loop, `.mcp.json`, and `.gortex.yaml` DAG guardrails
- **[Golden Patterns](./docs/golden-patterns.md)** — Canonical `Signal`, grid movement, lighting, and HUD idioms
- **[Plugin Authoring Guide](./docs/plugin-authoring.md)** — Build and publish typed Mochi Hub packages
- **[Changelog](./CHANGELOG.md)** · **[Contributing](./CONTRIBUTING.md)** · **[Support](./SUPPORT.md)** · **[Security](./SECURITY.md)**

---

## Contributing & Star on GitHub

Contributions, plugins, bug reports, and ideas are welcome! Follow [CONTRIBUTING.md](./CONTRIBUTING.md) and [AGENTS.md](./AGENTS.md), then run the full single-command verification gate locally:

```bash
pnpm install
pnpm verify
```

If MochiJS helps you learn React or sparks an idea for a web game, **please consider starring the repository on GitHub** to support ongoing open-source development!

[MIT License](./LICENSE) © MochiJS Contributors
