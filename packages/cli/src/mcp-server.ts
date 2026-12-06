import { LocalCatalogAdapter, searchHubPlugins } from '@mochi/hub';
import { generateWorkspaceIndex } from '@mochi/typegen';
import {
  Camera2D,
  Circle,
  Entity,
  HeadlessOverlayAdapter,
  HeadlessRenderBackend,
  ManualClock,
  Scene,
  Sprite,
  Text,
  VirtualInputAdapter,
  World,
  createEngine,
  jsx,
  useFrame,
  useSignal,
} from 'mochijs';
import { createInterface } from 'node:readline';
import { runDoctor } from './commands/doctor.js';

/** Minimal JSON-RPC 2.0 request envelope handled by the Mochi MCP server. */
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

/** Minimal JSON-RPC 2.0 response envelope emitted by the Mochi MCP server. */
export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

const MCP_TOOLS = [
  {
    name: 'mochi_get_workspace',
    description: 'Inspect indexed sprites, maps, audio, and scenes in @mochi/workspace.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'mochi_run_typegen',
    description: 'Regenerate .mochi/workspace.ts and return duration and symbol counts.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'mochi_search_hub',
    description: 'Search Mochi Hub community and official plugins with permissions.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
    },
  },
  {
    name: 'mochi_doctor',
    description: 'Run Mochi workspace, TypeScript, plugin, and VS Code integration checks.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'mochi_simulate_scene',
    description: 'Run deterministic headless engine steps and return scene/render telemetry.',
    inputSchema: {
      type: 'object',
      properties: {
        frames: { type: 'number' },
        dt: { type: 'number' },
      },
    },
  },
] as const;

function textResult(payload: unknown): { content: Array<{ type: 'text'; text: string }> } {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

/** Handles one MCP JSON-RPC request against a target Mochi workspace directory. */
export async function handleMcpJsonRpc(
  req: JsonRpcRequest,
  rootDir: string,
): Promise<JsonRpcResponse | undefined> {
  if (req.id === undefined) {
    // JSON-RPC notifications require no response
    return undefined;
  }

  const id = req.id;

  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'mochi-mcp', version: '0.1.0' },
      },
    };
  }

  if (req.method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: { tools: MCP_TOOLS },
    };
  }

  if (req.method === 'tools/call') {
    const params = req.params ?? {};
    const toolName = typeof params['name'] === 'string' ? params['name'] : '';
    const args = (
      typeof params['arguments'] === 'object' && params['arguments'] !== null
        ? params['arguments']
        : {}
    ) as Record<string, unknown>;

    switch (toolName) {
      case 'mochi_get_workspace':
      case 'mochi_run_typegen': {
        const res = await generateWorkspaceIndex({ rootDir });
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({ durationMs: res.durationMs, index: res.index }),
        };
      }
      case 'mochi_search_hub': {
        const q = typeof args['query'] === 'string' ? args['query'] : '';
        const matches = await searchHubPlugins(new LocalCatalogAdapter(), q);
        return { jsonrpc: '2.0', id, result: textResult(matches) };
      }
      case 'mochi_doctor': {
        const report = await runDoctor(rootDir);
        return { jsonrpc: '2.0', id, result: textResult(report) };
      }
      case 'mochi_simulate_scene': {
        const frames =
          typeof args['frames'] === 'number' ? Math.max(1, Math.min(args['frames'], 600)) : 5;
        const dt = typeof args['dt'] === 'number' ? args['dt'] : 1 / 60;
        const ws = await generateWorkspaceIndex({ rootDir });
        const sceneEntries = Object.values(ws.index.scenes);
        const spriteEntries = Object.values(ws.index.sprites);
        const targetScene =
          typeof args['scene'] === 'string' ? args['scene'] : (sceneEntries[0]?.name ?? 'default');

        const clock = new ManualClock();
        const renderer = new HeadlessRenderBackend(640, 480);
        const engine = createEngine({
          clock,
          renderer,
          input: new VirtualInputAdapter(),
          overlay: new HeadlessOverlayAdapter(),
        });
        function SimulatedWorkspaceActor() {
          const x = useSignal(0);
          useFrame((stepDt) => {
            x.value += 60 * stepDt;
          });
          const primarySprite = spriteEntries[0];
          return jsx(Entity, {
            id: primarySprite ? primarySprite.key.toLowerCase() : 'actor',
            x,
            y: 0,
            children: primarySprite
              ? jsx(Sprite, {
                  src: '/' + primarySprite.path,
                  width: primarySprite.width ?? 64,
                  height: primarySprite.height ?? 64,
                })
              : jsx(Circle, { radius: 16, color: '#f472b6' }),
          });
        }
        engine.mount(
          jsx(World, {
            initialScene: targetScene,
            children: jsx(Scene, {
              name: targetScene,
              children: [
                jsx(Camera2D, { x: 0, y: 0 }),
                jsx(SimulatedWorkspaceActor, {}),
                jsx(Text, { text: `Scene: ${targetScene}`, x: 0, y: -80 }),
              ],
            }),
          }),
        );
        for (let i = 0; i < frames; i++) clock.step(dt);
        const snapshot = engine.inspect();
        const lastCommands = renderer.lastFrame?.commands ?? [];
        await engine.dispose();
        return {
          jsonrpc: '2.0',
          id,
          result: textResult({
            workspace: {
              scenes: sceneEntries.map((s) => s.name),
              sprites: spriteEntries.map((s) => s.path),
              maps: Object.values(ws.index.maps).map((m) => m.path),
              audio: Object.values(ws.index.audio).map((a) => a.path),
            },
            snapshot,
            lastCommands,
          }),
        };
      }
      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown MCP tool "${toolName}"` },
        };
    }
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Unsupported MCP method "${req.method}"` },
  };
}

/** Starts a newline-delimited stdio MCP server for AI coding agents. */
export function startStdioMcpServer(rootDir: string): () => void {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    void (async () => {
      try {
        const req = JSON.parse(trimmed) as JsonRpcRequest;
        const resp = await handleMcpJsonRpc(req, rootDir);
        if (resp) {
          process.stdout.write(`${JSON.stringify(resp)}\n`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        process.stdout.write(
          `${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: msg } })}\n`,
        );
      }
    })();
  });
  return () => rl.close();
}
