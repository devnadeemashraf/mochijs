import type { SourceLocation } from '@mochi/plugin-sdk';
import type { EngineSnapshot, MochiEngine } from './engine.js';
import type { SerializedSceneNode } from './scene-graph.js';

/** Metadata surfaced inside the in-browser Mochi Hub Explorer tab. */
export interface DevToolsHubListing {
  readonly name: string;
  readonly description: string;
  readonly tier: 'official' | 'verified' | 'community';
  readonly permissions: readonly string[];
  readonly installCommand: string;
}

const DEFAULT_HUB_LISTINGS: readonly DevToolsHubListing[] = [
  {
    name: '@community/mochi-animated-text',
    description:
      'Smooth wave, typewriter, bounce, and rainbow animated text for Mochi worlds and HUDs.',
    tier: 'community',
    permissions: ['ui:overlay', 'runtime:hooks'],
    installCommand: 'npx mochi add @community/mochi-animated-text',
  },
];

function formatVscodeUri(source: SourceLocation): string {
  const normalized = source.file.replace(/\\/g, '/');
  const line = source.line ?? 1;
  const col = source.column ?? 1;
  return `vscode://file/${normalized}:${line}:${col}`;
}

function renderSceneTreeHtml(nodes: readonly SerializedSceneNode[], depth = 0): string {
  return nodes
    .map((node) => {
      const pad = depth * 12;
      const label = node.label
        ? ` <span style="color:#38bdf8">"${escapeHtml(node.label)}"</span>`
        : '';
      const sourceLink = node.source
        ? ` <a href="${escapeHtml(formatVscodeUri(node.source))}" style="color:#94a3b8;text-decoration:none;font-size:11px">[${escapeHtml(shortPath(node.source.file))}:${node.source.line ?? 1}]</a>`
        : '';
      const children = renderSceneTreeHtml(node.children, depth + 1);
      return `<div style="padding-left:${pad}px;line-height:1.5">&lt;${escapeHtml(node.tag)}${label}&gt;${sourceLink}</div>${children}`;
    })
    .join('');
}

function shortPath(file: string): string {
  const parts = file.replace(/\\/g, '/').split('/');
  return parts.slice(-2).join('/');
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Attaches the live Mochi DevTools overlay to a running browser game container.
 * Toggleable via `F2`, backtick (`` ` ``), or clicking the status pill.
 */
export function attachDevToolsOverlay(
  engine: MochiEngine,
  container: HTMLElement,
  hubListings: readonly DevToolsHubListing[] = DEFAULT_HUB_LISTINGS,
): () => void {
  const root = document.createElement('div');
  root.setAttribute('data-mochi-devtools', 'true');
  root.style.position = 'absolute';
  root.style.right = '12px';
  root.style.bottom = '12px';
  root.style.zIndex = '99999';
  root.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  root.style.fontSize = '12px';
  root.style.color = '#e2e8f0';
  root.style.pointerEvents = 'auto';

  let open = false;
  let activeTab: 'overview' | 'tree' | 'plugins' | 'diagnostics' = 'overview';

  const pill = document.createElement('button');
  pill.type = 'button';
  pill.style.background = 'rgba(15, 23, 42, 0.88)';
  pill.style.color = '#e2e8f0';
  pill.style.border = '1px solid rgba(148, 163, 184, 0.35)';
  pill.style.borderRadius = '999px';
  pill.style.padding = '6px 12px';
  pill.style.cursor = 'pointer';
  pill.style.backdropFilter = 'blur(8px)';
  pill.style.fontFamily = 'inherit';
  pill.style.fontSize = '11px';

  const panel = document.createElement('div');
  panel.style.display = 'none';
  panel.style.width = '400px';
  panel.style.maxHeight = '440px';
  panel.style.overflow = 'auto';
  panel.style.marginBottom = '8px';
  panel.style.background = 'rgba(15, 23, 42, 0.94)';
  panel.style.border = '1px solid rgba(148, 163, 184, 0.35)';
  panel.style.borderRadius = '12px';
  panel.style.padding = '12px';
  panel.style.boxShadow = '0 12px 32px rgba(0, 0, 0, 0.45)';
  panel.style.backdropFilter = 'blur(12px)';

  root.append(panel, pill);
  container.appendChild(root);

  const renderPanel = (snap: EngineSnapshot): void => {
    const commitWarn = snap.structuralCommits > 5 && snap.frameCount > 30;
    const errCount = engine.diagnostics.getEvents({ severity: 'error' }).length;
    pill.textContent = `Mochi DevTools · ${snap.fps} FPS · ${snap.renderStats.backend.toUpperCase()}${errCount > 0 ? ` · ${errCount} err` : ''} [F2]`;
    pill.style.borderColor =
      errCount > 0 ? '#f87171' : commitWarn ? '#fbbf24' : 'rgba(148, 163, 184, 0.35)';

    if (!open) {
      panel.style.display = 'none';
      return;
    }
    panel.style.display = 'block';

    const tabButton = (id: typeof activeTab, label: string): string => {
      const active = activeTab === id;
      return `<button data-tab="${id}" style="background:${active ? '#38bdf8' : 'rgba(30,41,59,0.9)'};color:${active ? '#0f172a' : '#cbd5e1'};border:none;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:11px;font-family:inherit;font-weight:600">${label}</button>`;
    };

    let bodyHtml: string;
    if (activeTab === 'overview') {
      bodyHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:10px">
          <div>Backend: <strong>${snap.renderStats.backend}</strong></div>
          <div>FPS: <strong>${snap.fps}</strong> (${snap.lastFrameMs.toFixed(2)} ms)</div>
          <div>Frame: <strong>#${snap.frameCount}</strong></div>
          <div>Draw Calls: <strong>${snap.renderStats.drawCalls}</strong></div>
          <div>Commits: <strong style="color:${commitWarn ? '#fbbf24' : '#4ade80'}">${snap.structuralCommits}</strong></div>
          <div>Audio: <strong>${snap.audio.muted ? 'Muted' : 'Active'}</strong></div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button data-action="toggle-run" style="background:#334155;color:#f8fafc;border:none;border-radius:6px;padding:5px 9px;cursor:pointer;font-family:inherit">${snap.running ? 'Pause' : 'Resume'}</button>
          <button data-action="step" style="background:#334155;color:#f8fafc;border:none;border-radius:6px;padding:5px 9px;cursor:pointer;font-family:inherit">Step +1 Frame</button>
          <button data-action="toggle-mute" style="background:${snap.audio.muted ? '#b45309' : '#334155'};color:#f8fafc;border:none;border-radius:6px;padding:5px 9px;cursor:pointer;font-family:inherit">${snap.audio.muted ? 'Unmute Audio' : 'Mute Audio'}</button>
          <button data-action="toggle-gizmos" style="background:${snap.showGizmos ? '#0284c7' : '#334155'};color:#f8fafc;border:none;border-radius:6px;padding:5px 9px;cursor:pointer;font-family:inherit">Gizmos: ${snap.showGizmos ? 'ON' : 'OFF'}</button>
        </div>
      `;
    } else if (activeTab === 'tree') {
      bodyHtml = renderSceneTreeHtml(snap.sceneTree) || '<div>(empty scene tree)</div>';
    } else if (activeTab === 'plugins') {
      const activeHtml =
        snap.plugins.length === 0
          ? '<div style="color:#94a3b8;margin-bottom:8px">No active plugins installed in this project yet.</div>'
          : snap.plugins
              .map((p) => {
                const panelInfo = p.devPanel
                  ? `<div style="color:#cbd5e1;font-size:11px;margin-top:3px">${escapeHtml(p.devPanel.title)}: ${escapeHtml(p.devPanel.summary)}${p.devPanel.state ? ` · <code>${escapeHtml(JSON.stringify(p.devPanel.state))}</code>` : ''}</div>`
                  : '';
                return `<div style="padding:6px;border:1px solid #334155;border-radius:6px;margin-bottom:6px">
                    <div><strong>${escapeHtml(p.name)}</strong> <span style="color:#38bdf8">@${escapeHtml(p.version)}</span> [${escapeHtml(p.tier)}]</div>
                    <div style="color:#94a3b8;font-size:11px">Permissions: ${escapeHtml(p.permissions.join(', ') || 'none')} · Hook: ${p.lastHookMs}ms</div>
                    ${panelInfo}
                  </div>`;
              })
              .join('');

      const hubHtml = hubListings
        .map(
          (
            item,
          ) => `<div style="padding:6px;border:1px dashed #475569;border-radius:6px;margin-top:6px">
            <div><strong>${escapeHtml(item.name)}</strong> <span style="color:#a78bfa">[${item.tier}]</span></div>
            <div style="color:#cbd5e1;font-size:11px;margin:2px 0">${escapeHtml(item.description)}</div>
            <code style="display:block;background:#020617;padding:4px 6px;border-radius:4px;font-size:11px;color:#4ade80">${escapeHtml(item.installCommand)}</code>
          </div>`,
        )
        .join('');

      bodyHtml = `<div style="font-weight:600;margin-bottom:4px">Active Plugins</div>${activeHtml}<div style="font-weight:600;margin-top:8px">Explore Mochi Hub</div>${hubHtml}`;
    } else {
      const events = engine.diagnostics.getEvents().slice(-15).reverse();
      bodyHtml =
        events.length === 0
          ? '<div style="color:#94a3b8">No diagnostics recorded.</div>'
          : events
              .map((ev) => {
                const color =
                  ev.severity === 'error'
                    ? '#f87171'
                    : ev.severity === 'warn'
                      ? '#fbbf24'
                      : '#94a3b8';
                return `<div style="padding:4px 0;border-bottom:1px solid #1e293b">
                  <div style="color:${color}">[${escapeHtml(ev.code)}] ${escapeHtml(ev.message)}</div>
                  ${ev.hint ? `<div style="color:#38bdf8;font-size:11px">Hint: ${escapeHtml(ev.hint)}</div>` : ''}
                </div>`;
              })
              .join('');
    }

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <strong style="color:#f8fafc">Mochi DevTools</strong>
        <span style="color:#94a3b8;font-size:11px">v${escapeHtml(snap.version)}</span>
      </div>
      <div style="display:flex;gap:4px;margin-bottom:10px">
        ${tabButton('overview', 'Stats')}
        ${tabButton('tree', 'Scene')}
        ${tabButton('plugins', 'Plugins')}
        ${tabButton('diagnostics', `Logs (${engine.diagnostics.getEvents().length})`)}
      </div>
      <div>${bodyHtml}</div>
    `;
  };

  panel.addEventListener('click', (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const tab = target.getAttribute('data-tab') as typeof activeTab | null;
    if (tab) {
      activeTab = tab;
      renderPanel(engine.inspect());
      return;
    }
    const action = target.getAttribute('data-action');
    if (action === 'toggle-run') {
      if (engine.inspect().running) engine.pause();
      else engine.resume();
      renderPanel(engine.inspect());
    } else if (action === 'step') {
      engine.step(1 / 60);
      renderPanel(engine.inspect());
    } else if (action === 'toggle-mute') {
      engine.audio.setMuted(!engine.audio.isMuted());
      renderPanel(engine.inspect());
    } else if (action === 'toggle-gizmos') {
      engine.setGizmos(!engine.inspect().showGizmos);
      renderPanel(engine.inspect());
    }
  });

  const toggleOpen = (): void => {
    open = !open;
    renderPanel(engine.inspect());
  };

  pill.addEventListener('click', toggleOpen);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'F2' || event.key === '`') {
      toggleOpen();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  let tickCounter = 0;
  const unsubFrame = engine.subscribeFrame((snap) => {
    tickCounter++;
    if (tickCounter % 6 === 0) {
      renderPanel(snap);
    }
  });
  renderPanel(engine.inspect());

  return () => {
    unsubFrame();
    window.removeEventListener('keydown', onKeyDown);
    root.remove();
  };
}
