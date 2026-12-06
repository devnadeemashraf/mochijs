import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Flex,
  Heading,
  ScrollArea,
  Separator,
  Tabs,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  AlertCircle,
  ArrowLeft,
  Box as BoxIcon,
  Camera,
  CheckCircle2,
  Clapperboard,
  Code2,
  Download,
  DownloadCloud,
  ExternalLink,
  Globe,
  Image,
  Layout,
  Lightbulb,
  Loader2,
  Map as MapIcon,
  Monitor,
  Play,
  Plug,
  RefreshCw,
  Rocket,
  Search,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Volume2,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type {
  StudioHubEntry,
  StudioProgressEvent,
  StudioReleaseReport,
  StudioSceneNodeKind,
  StudioSceneNodeSummary,
  StudioTaskScope,
  StudioWorkspaceDetail,
} from '../../shared/contracts.js';
import {
  fetchWorkspaceDetail,
  getProjectAssetUrl,
  installHubPlugin,
  openInVsCode,
  playProject,
  prepareProjectRelease,
  reloadProject,
  searchHubCatalog,
  stopProject,
  StudioApiError,
} from '../api.js';
import { ReleaseModal } from './ReleaseModal.js';
import { StudioProgressBar } from './StudioProgressBar.js';

export interface WorkspaceViewProps {
  readonly projectId: string;
  readonly activeTasks: readonly StudioProgressEvent[];
  readonly progressByScope: Partial<Record<StudioTaskScope, StudioProgressEvent>>;
  readonly onBackToLauncher: () => void;
  readonly onOpenUpdates: () => void;
}

type StageSize = 'fit' | '960x640' | '640x480';

function renderSceneNodeIcon(kind: StudioSceneNodeKind): ReactElement {
  switch (kind) {
    case 'world':
      return <Globe size={14} color="var(--crimson-11)" />;
    case 'scene':
      return <Clapperboard size={14} color="var(--sky-11)" />;
    case 'camera':
      return <Camera size={14} color="var(--amber-11)" />;
    case 'environment':
      return <Sun size={14} color="var(--amber-10)" />;
    case 'shader':
      return <Sparkles size={14} color="var(--violet-11)" />;
    case 'light':
      return <Lightbulb size={14} color="var(--yellow-10)" />;
    case 'sprite':
      return <Image size={14} color="var(--mint-11)" />;
    case 'audio':
      return <Volume2 size={14} color="var(--sky-11)" />;
    case 'ui':
      return <Layout size={14} color="var(--crimson-10)" />;
    case 'entity':
    default:
      return <BoxIcon size={14} color="var(--indigo-11)" />;
  }
}

function findNodeById(
  nodes: readonly StudioSceneNodeSummary[],
  id: string | null,
): StudioSceneNodeSummary | undefined {
  if (!id) return undefined;
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findNodeById(node.children, id);
    if (child) return child;
  }
  return undefined;
}

function flattenFirstSelectable(
  nodes: readonly StudioSceneNodeSummary[],
): StudioSceneNodeSummary | undefined {
  for (const node of nodes) {
    if (node.kind === 'scene' && node.children.length > 0) return node.children[0];
    if (node.children.length > 0) {
      const nested = flattenFirstSelectable(node.children);
      if (nested) return nested;
    }
    return node;
  }
  return undefined;
}

interface HierarchyTreeListProps {
  readonly nodes: readonly StudioSceneNodeSummary[];
  readonly depth: number;
  readonly selectedId: string | null;
  readonly onSelect: (node: StudioSceneNodeSummary) => void;
}

function HierarchyTreeList({
  nodes,
  depth,
  selectedId,
  onSelect,
}: HierarchyTreeListProps): ReactElement {
  return (
    <Flex direction="column" gap="1">
      {nodes.map((node) => (
        <Box key={node.id}>
          <button
            type="button"
            className="mochi-tree-node"
            data-selected={selectedId === node.id ? 'true' : 'false'}
            data-studio-hierarchy-node={node.tag}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={() => onSelect(node)}
          >
            {renderSceneNodeIcon(node.kind)}
            <Text
              size="1"
              weight={selectedId === node.id ? 'bold' : 'regular'}
              style={{
                flex: 1,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {node.label}
            </Text>
            <Badge color="gray" variant="soft" size="1">
              {node.tag}
            </Badge>
          </button>
          {node.children.length > 0 ? (
            <HierarchyTreeList
              nodes={node.children}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
            />
          ) : null}
        </Box>
      ))}
    </Flex>
  );
}

export function WorkspaceView({
  projectId,
  activeTasks,
  progressByScope,
  onBackToLauncher,
  onOpenUpdates,
}: WorkspaceViewProps): ReactElement {
  const [detail, setDetail] = useState<StudioWorkspaceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    color: 'green' | 'blue' | 'amber' | 'red';
    title: string;
    detail?: string;
  } | null>(null);

  const [stageSize, setStageSize] = useState<StageSize>('fit');
  const [iframeNonce, setIframeNonce] = useState(1);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  // Hub explorer state
  const [hubQuery, setHubQuery] = useState('');
  const [hubResults, setHubResults] = useState<readonly StudioHubEntry[]>([]);
  const [installingPlugin, setInstallingPlugin] = useState<string | null>(null);

  // Release modal state
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [releaseRunning, setReleaseRunning] = useState(false);
  const [releaseReport, setReleaseReport] = useState<StudioReleaseReport | null>(null);
  const [releaseError, setReleaseError] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWorkspaceDetail(projectId);
      setDetail(data);
      if (data.lastRelease) setReleaseReport(data.lastRelease);
      setSelectedNodeId((prev) => {
        if (prev && findNodeById(data.hierarchy, prev)) return prev;
        return flattenFirstSelectable(data.hierarchy)?.id ?? null;
      });
    } catch (err) {
      setBanner({
        color: 'red',
        title: 'Failed to load Game Editor',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadWorkspace();
    void searchHubCatalog('')
      .then(setHubResults)
      .catch(() => {});
  }, [loadWorkspace]);

  const handlePlay = async (): Promise<void> => {
    setBusyAction('play');
    setBanner(null);
    try {
      const runtime = await playProject(projectId);
      setDetail((prev) => (prev ? { ...prev, runtime } : prev));
      setIframeNonce((n) => n + 1);
      setBanner({
        color: 'green',
        title: `Game running in Viewport (${runtime.url ?? ''})`,
        detail: 'Focus the Game Viewport stage to test controls, lighting, shaders, and audio.',
      });
    } catch (err) {
      setBanner({
        color: 'red',
        title: 'Failed to launch game runtime',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleStop = async (): Promise<void> => {
    setBusyAction('stop');
    try {
      const runtime = await stopProject(projectId);
      setDetail((prev) => (prev ? { ...prev, runtime } : prev));
      setBanner({ color: 'blue', title: 'Stopped game preview runtime.' });
    } catch (err) {
      setBanner({
        color: 'red',
        title: 'Failed to stop runtime',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefresh = async (): Promise<void> => {
    setBusyAction('refresh');
    setBanner(null);
    try {
      const reloaded = await reloadProject(projectId);
      const refreshedDetail = await fetchWorkspaceDetail(projectId);
      setDetail({ ...refreshedDetail, runtime: reloaded.runtime });
      setIframeNonce((n) => n + 1);
      setBanner({
        color: 'green',
        title: `Hot reloaded game scene (@mochi/workspace synced in ${reloaded.typegenDurationMs}ms)`,
        detail:
          reloaded.runtime.status === 'running'
            ? 'Hierarchy, assets, and running viewport synced cleanly.'
            : 'Scene hierarchy and game assets synced. Press Play to test.',
      });
    } catch (err) {
      setBanner({
        color: 'red',
        title: 'Hot reload failed',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenVsCode = async (filePath?: string, line?: number): Promise<void> => {
    setBusyAction('vscode');
    try {
      const res = await openInVsCode(projectId, filePath, line);
      setBanner({
        color: res.launched ? 'blue' : 'amber',
        title: res.launched ? 'Opened project in VS Code' : 'VS Code CLI unavailable on PATH',
        detail: res.launched
          ? `${res.detail} (edit code, folders, and @mochi/workspace scripts there)`
          : `${res.detail}${res.fallbackHint ? ` — ${res.fallbackHint}` : ''}`,
      });
    } catch (err) {
      setBanner({
        color: 'red',
        title: 'Failed to launch VS Code',
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunRelease = async (): Promise<void> => {
    setReleaseOpen(true);
    setReleaseRunning(true);
    setReleaseError(null);
    try {
      const report = await prepareProjectRelease(projectId);
      setReleaseReport(report);
      setDetail((prev) => (prev ? { ...prev, lastRelease: report } : prev));
    } catch (err) {
      setReleaseError(
        err instanceof StudioApiError
          ? `${err.code}: ${err.message}${err.hint ? ` (${err.hint})` : ''}`
          : String(err),
      );
    } finally {
      setReleaseRunning(false);
    }
  };

  const handleSearchHub = async (query: string): Promise<void> => {
    setHubQuery(query);
    try {
      const list = await searchHubCatalog(query);
      setHubResults(list);
    } catch {
      // Non-fatal search failure
    }
  };

  const handleInstallPlugin = async (pluginName: string): Promise<void> => {
    setInstallingPlugin(pluginName);
    try {
      const installed = await installHubPlugin(projectId, pluginName);
      await loadWorkspace();
      setBanner({
        color: 'green',
        title: `Installed ${installed.pluginName}@${installed.version}`,
        detail: 'Plugin registered cleanly; open VS Code to wire its hooks into your scenes.',
      });
    } catch (err) {
      setBanner({
        color: 'red',
        title: `Plugin install failed for ${pluginName}`,
        detail:
          err instanceof StudioApiError
            ? `${err.code}: ${err.message}`
            : err instanceof Error
              ? err.message
              : String(err),
      });
    } finally {
      setInstallingPlugin(null);
    }
  };

  if (loading && !detail) {
    return (
      <Flex align="center" justify="center" gap="3" style={{ minHeight: '100vh' }}>
        <Loader2 size={20} className="mochi-spin" color="var(--crimson-11)" />
        <Text size="3" color="gray">
          Loading Game Editor...
        </Text>
      </Flex>
    );
  }

  if (!detail) {
    return (
      <Flex direction="column" align="center" gap="3" p="6">
        <Callout.Root color="red">
          <Callout.Icon>
            <AlertCircle size={16} />
          </Callout.Icon>
          <Callout.Text>{banner?.detail ?? 'Workspace could not be loaded.'}</Callout.Text>
        </Callout.Root>
        <Button onClick={onBackToLauncher}>Back to All Projects</Button>
      </Flex>
    );
  }

  const runtime = detail.runtime;
  const sprites = Object.values(detail.workspace.sprites);
  const maps = Object.values(detail.workspace.maps);
  const audioTracks = Object.values(detail.workspace.audio);
  const scenes = Object.values(detail.workspace.scenes);
  const selectedNode = findNodeById(detail.hierarchy, selectedNodeId);
  const primaryActiveTask = activeTasks[0];

  return (
    <Box
      data-studio-view="workspace"
      style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}
    >
      {/* Top Unity/Godot-Style Game Editor Toolbar */}
      <Box
        px="4"
        py="2"
        style={{
          borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
          background: 'rgba(11, 14, 20, 0.96)',
        }}
      >
        <Flex justify="between" align="center" wrap="wrap" gap="3">
          <Flex align="center" gap="3">
            <Button
              size="1"
              variant="soft"
              color="gray"
              onClick={onBackToLauncher}
              data-studio-action="back-launcher"
            >
              <ArrowLeft size={13} />
              Projects
            </Button>
            <Separator orientation="vertical" size="1" />
            <Flex align="center" gap="2">
              <Heading size="3" data-studio-project-title>
                {detail.project.name}
              </Heading>
              <Badge color="crimson" variant="soft">
                {detail.project.template}
              </Badge>
              <Badge
                color={
                  runtime.status === 'running'
                    ? 'green'
                    : runtime.status === 'error'
                      ? 'red'
                      : 'gray'
                }
                variant="surface"
              >
                {runtime.status === 'running' ? `Playing :${runtime.port}` : runtime.status}
              </Badge>
            </Flex>

            {primaryActiveTask ? (
              <Badge
                color="sky"
                variant="soft"
                data-studio-indicator="background-task"
                style={{ maxWidth: 280 }}
              >
                <Loader2 size={12} className="mochi-spin" />
                <span
                  style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {primaryActiveTask.message} ({Math.round(primaryActiveTask.percent)}%)
                </span>
              </Badge>
            ) : null}
          </Flex>

          <Flex align="center" gap="2" wrap="wrap">
            {runtime.status === 'running' ? (
              <Button
                size="2"
                color="red"
                variant="soft"
                disabled={busyAction !== null}
                onClick={() => void handleStop()}
                data-studio-action="stop"
              >
                <Square size={13} />
                Stop
              </Button>
            ) : (
              <Button
                size="2"
                color="green"
                disabled={busyAction !== null}
                onClick={() => void handlePlay()}
                data-studio-action="play"
              >
                <Play size={14} />
                {busyAction === 'play' ? 'Starting...' : 'Play'}
              </Button>
            )}

            <Button
              size="2"
              variant="soft"
              color="sky"
              disabled={busyAction !== null}
              onClick={() => void handleRefresh()}
              data-studio-action="refresh"
            >
              <RefreshCw
                size={14}
                className={busyAction === 'refresh' ? 'mochi-spin' : undefined}
              />
              {busyAction === 'refresh' ? 'Syncing...' : 'Hot Reload'}
            </Button>

            {runtime.status === 'running' && runtime.url ? (
              <Button asChild size="2" variant="soft" color="gray">
                <a href={runtime.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={14} />
                  Stage Tab
                </a>
              </Button>
            ) : null}

            <Button
              size="2"
              variant="soft"
              color="indigo"
              disabled={busyAction !== null}
              onClick={() => void handleOpenVsCode()}
              data-studio-action="open-vscode"
              title="All code files, shaders, and folder architecture are edited in VS Code"
            >
              <Code2 size={14} />
              Open VSCode
            </Button>

            <Button
              size="2"
              variant="soft"
              color="gray"
              onClick={onOpenUpdates}
              data-studio-action="open-ota"
            >
              <DownloadCloud size={14} />
              Updates
            </Button>

            <Button
              size="2"
              variant="solid"
              disabled={busyAction !== null}
              onClick={() => void handleRunRelease()}
              data-studio-action="prepare-release"
            >
              <Rocket size={14} />
              Prepare for Release
            </Button>
          </Flex>
        </Flex>
      </Box>

      {banner ? (
        <Box px="4" pt="2">
          <Callout.Root color={banner.color} variant="surface" size="1">
            <Callout.Icon>
              <AlertCircle size={15} />
            </Callout.Icon>
            <Callout.Text>
              <strong>{banner.title}</strong>
              {banner.detail ? ` — ${banner.detail}` : ''}
            </Callout.Text>
          </Callout.Root>
        </Box>
      ) : null}

      {/* Main 3-Column Game Editor Dock (No File Tree / No Code Editor in Studio) */}
      <Flex style={{ flex: 1, minHeight: 0 }} gap="3" p="3">
        {/* Left Dock: Scene Hierarchy, Game Assets & Mochi Hub */}
        <Card
          variant="surface"
          size="1"
          style={{ width: 290, display: 'flex', flexDirection: 'column', minHeight: 0 }}
        >
          <Tabs.Root
            defaultValue="hierarchy"
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
          >
            <Tabs.List size="1">
              <Tabs.Trigger value="hierarchy" data-studio-tab="hierarchy">
                Hierarchy ({detail.hierarchy.length})
              </Tabs.Trigger>
              <Tabs.Trigger value="assets" data-studio-tab="assets">
                Assets ({sprites.length + maps.length + audioTracks.length})
              </Tabs.Trigger>
              <Tabs.Trigger value="hub" data-studio-tab="hub">
                Hub ({hubResults.length})
              </Tabs.Trigger>
            </Tabs.List>

            <Box style={{ flex: 1, minHeight: 0, marginTop: 8 }}>
              <Tabs.Content value="hierarchy" style={{ height: '100%' }}>
                <ScrollArea style={{ height: '100%' }}>
                  {detail.hierarchy.length === 0 ? (
                    <Card variant="surface" size="1">
                      <Text size="1" color="gray">
                        No declarative scene nodes detected yet. Open VS Code to compose{' '}
                        <code>&lt;World&gt;</code> &amp; <code>&lt;Scene&gt;</code> entities, then
                        click Hot Reload.
                      </Text>
                    </Card>
                  ) : (
                    <HierarchyTreeList
                      nodes={detail.hierarchy}
                      depth={0}
                      selectedId={selectedNodeId}
                      onSelect={(node) => setSelectedNodeId(node.id)}
                    />
                  )}
                </ScrollArea>
              </Tabs.Content>

              <Tabs.Content value="assets" style={{ height: '100%' }}>
                <ScrollArea style={{ height: '100%' }}>
                  <Flex direction="column" gap="3" pr="1">
                    <Box>
                      <Flex align="center" gap="2" mb="2">
                        <Image size={13} color="var(--mint-11)" />
                        <Text size="1" weight="bold" color="gray">
                          SPRITES ({sprites.length})
                        </Text>
                      </Flex>
                      {sprites.length === 0 ? (
                        <Text size="1" color="gray">
                          No sprite assets indexed.
                        </Text>
                      ) : (
                        <Flex direction="column" gap="2">
                          {sprites.map((sp) => (
                            <Card key={sp.key} variant="surface" size="1">
                              <Flex align="center" gap="2">
                                <Box
                                  style={{
                                    width: 34,
                                    height: 34,
                                    borderRadius: 6,
                                    background: 'rgba(15, 23, 42, 0.9)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    overflow: 'hidden',
                                    flexShrink: 0,
                                  }}
                                >
                                  <img
                                    src={getProjectAssetUrl(projectId, sp.path)}
                                    alt={sp.key}
                                    style={{
                                      maxWidth: 30,
                                      maxHeight: 30,
                                      imageRendering: 'pixelated',
                                    }}
                                  />
                                </Box>
                                <Box style={{ minWidth: 0, flex: 1 }}>
                                  <Text size="1" weight="bold" style={{ display: 'block' }}>
                                    {sp.key}
                                  </Text>
                                  <Text size="1" color="gray">
                                    {sp.width && sp.height ? `${sp.width}×${sp.height} · ` : ''}
                                    {sp.format.toUpperCase()}
                                  </Text>
                                </Box>
                              </Flex>
                            </Card>
                          ))}
                        </Flex>
                      )}
                    </Box>

                    <Box>
                      <Flex align="center" gap="2" mb="2">
                        <MapIcon size={13} color="var(--amber-11)" />
                        <Text size="1" weight="bold" color="gray">
                          TILE MAPS ({maps.length})
                        </Text>
                      </Flex>
                      {maps.length === 0 ? (
                        <Text size="1" color="gray">
                          No tile maps indexed.
                        </Text>
                      ) : (
                        <Flex direction="column" gap="2">
                          {maps.map((mp) => (
                            <Card key={mp.key} variant="surface" size="1">
                              <Text size="1" weight="bold" style={{ display: 'block' }}>
                                {mp.key}
                              </Text>
                              <Text size="1" color="gray">
                                {mp.width && mp.height ? `${mp.width}×${mp.height} tiles · ` : ''}
                                {mp.spawns.length} spawns · {mp.zones.length} zones
                              </Text>
                            </Card>
                          ))}
                        </Flex>
                      )}
                    </Box>

                    <Box>
                      <Flex align="center" gap="2" mb="2">
                        <Volume2 size={13} color="var(--sky-11)" />
                        <Text size="1" weight="bold" color="gray">
                          AUDIO TRACKS ({audioTracks.length})
                        </Text>
                      </Flex>
                      {audioTracks.length === 0 ? (
                        <Text size="1" color="gray">
                          No audio files indexed.
                        </Text>
                      ) : (
                        <Flex direction="column" gap="2">
                          {audioTracks.map((track) => (
                            <Card key={track.key} variant="surface" size="1">
                              <Flex direction="column" gap="1">
                                <Flex justify="between" align="center">
                                  <Text size="1" weight="bold">
                                    {track.key}
                                  </Text>
                                  <Badge size="1" variant="soft" color="sky">
                                    {track.format.toUpperCase()}
                                  </Badge>
                                </Flex>
                                <audio
                                  controls
                                  preload="none"
                                  src={getProjectAssetUrl(projectId, track.path)}
                                  style={{ width: '100%', height: 28 }}
                                />
                              </Flex>
                            </Card>
                          ))}
                        </Flex>
                      )}
                    </Box>

                    <Callout.Root color="indigo" variant="surface" size="1">
                      <Callout.Icon>
                        <Code2 size={14} />
                      </Callout.Icon>
                      <Callout.Text>
                        <Text size="1">
                          Scripts, folders, and TypeScript components live exclusively in VS Code.
                        </Text>
                        <Box mt="1">
                          <Button
                            size="1"
                            variant="soft"
                            color="indigo"
                            onClick={() => void handleOpenVsCode()}
                          >
                            Edit Project in VS Code
                          </Button>
                        </Box>
                      </Callout.Text>
                    </Callout.Root>
                  </Flex>
                </ScrollArea>
              </Tabs.Content>

              <Tabs.Content value="hub" style={{ height: '100%' }}>
                <Flex direction="column" gap="2" style={{ height: '100%' }}>
                  <TextField.Root
                    size="1"
                    placeholder="Search community plugins..."
                    value={hubQuery}
                    onChange={(e) => void handleSearchHub(e.target.value)}
                  >
                    <TextField.Slot>
                      <Search size={13} />
                    </TextField.Slot>
                  </TextField.Root>

                  {progressByScope.plugin?.active ? (
                    <StudioProgressBar event={progressByScope.plugin} compact />
                  ) : null}

                  <ScrollArea style={{ flex: 1 }}>
                    <Flex direction="column" gap="2" pr="1">
                      {hubResults.map((entry) => {
                        const alreadyInstalled = detail.plugins.some((p) => p.name === entry.name);
                        const isBusy = installingPlugin === entry.name;
                        return (
                          <Card key={entry.name} variant="surface" size="1">
                            <Flex direction="column" gap="2">
                              <Flex justify="between" align="center" gap="1">
                                <Text size="1" weight="bold">
                                  {entry.name}
                                </Text>
                                <Badge color="crimson" variant="soft" size="1">
                                  v{entry.version}
                                </Badge>
                              </Flex>
                              <Text size="1" color="gray">
                                {entry.summary}
                              </Text>
                              <Flex gap="1" wrap="wrap">
                                {entry.permissions.map((perm) => (
                                  <Badge key={perm} size="1" variant="outline" color="gray">
                                    {perm}
                                  </Badge>
                                ))}
                              </Flex>
                              <Button
                                size="1"
                                variant={alreadyInstalled ? 'soft' : 'solid'}
                                disabled={alreadyInstalled || isBusy || installingPlugin !== null}
                                onClick={() => void handleInstallPlugin(entry.name)}
                              >
                                {isBusy ? (
                                  <Loader2 size={12} className="mochi-spin" />
                                ) : (
                                  <Download size={12} />
                                )}
                                {alreadyInstalled
                                  ? 'Installed'
                                  : isBusy
                                    ? 'Installing silently...'
                                    : 'Install Plugin'}
                              </Button>
                            </Flex>
                          </Card>
                        );
                      })}
                    </Flex>
                  </ScrollArea>
                </Flex>
              </Tabs.Content>
            </Box>
          </Tabs.Root>
        </Card>

        {/* Center Dock: Game Play Viewport + Engine Output Console */}
        <Flex direction="column" gap="3" style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <Card
            variant="surface"
            size="1"
            style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
          >
            <Flex justify="between" align="center" mb="2" wrap="wrap" gap="2">
              <Flex align="center" gap="2">
                <Monitor size={15} color="var(--crimson-11)" />
                <Heading size="2">Game Viewport</Heading>
                {runtime.status === 'running' && runtime.url ? (
                  <Text size="1" color="gray">
                    <code>{runtime.url}</code>
                  </Text>
                ) : null}
              </Flex>

              <Flex gap="1">
                {(['fit', '960x640', '640x480'] as const).map((sz) => (
                  <Button
                    key={sz}
                    size="1"
                    variant={stageSize === sz ? 'solid' : 'soft'}
                    color="gray"
                    onClick={() => setStageSize(sz)}
                  >
                    {sz === 'fit' ? 'Fit Stage' : sz}
                  </Button>
                ))}
              </Flex>
            </Flex>

            <Box
              className="mochi-stage-frame"
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 0,
              }}
            >
              {runtime.status === 'running' && runtime.url ? (
                <iframe
                  key={`${runtime.url}-${iframeNonce}`}
                  src={runtime.url}
                  title={`${detail.project.name} Game Viewport`}
                  data-studio-iframe="game-stage"
                  style={{
                    border: 'none',
                    width: stageSize === 'fit' ? '100%' : `${stageSize.split('x')[0]}px`,
                    height: stageSize === 'fit' ? '100%' : `${stageSize.split('x')[1]}px`,
                    maxWidth: '100%',
                    maxHeight: '100%',
                    background: '#050814',
                  }}
                />
              ) : (
                <Flex direction="column" align="center" gap="3" p="6">
                  <Monitor size={36} color="var(--gray-9)" />
                  <Heading size="4">Game Stage Ready</Heading>
                  <Text size="2" color="gray" align="center" style={{ maxWidth: 440 }}>
                    Press <strong>Play</strong> to boot the live WebGPU/WebGL2 game inside Studio,
                    or open VS Code to edit scene scripts and press <strong>Hot Reload</strong>.
                  </Text>
                  <Flex gap="2">
                    <Button color="green" onClick={() => void handlePlay()}>
                      <Play size={14} />
                      Play Game in Viewport
                    </Button>
                    <Button variant="soft" color="indigo" onClick={() => void handleOpenVsCode()}>
                      <Code2 size={14} />
                      Open VSCode
                    </Button>
                  </Flex>
                </Flex>
              )}
            </Box>
          </Card>

          {/* Compact Bottom Engine Console & Background Progress Strip */}
          <Card
            variant="surface"
            size="1"
            style={{ height: 150, display: 'flex', flexDirection: 'column' }}
          >
            <Flex justify="between" align="center" mb="2">
              <Flex align="center" gap="2">
                <Terminal size={14} color="var(--sky-11)" />
                <Text size="1" weight="bold" color="gray">
                  ENGINE CONSOLE &amp; BACKGROUND ACTIVITY
                </Text>
              </Flex>
              {activeTasks.length > 0 ? (
                <Badge size="1" color="sky" variant="soft">
                  {activeTasks.length} running silently
                </Badge>
              ) : (
                <Badge size="1" color="gray" variant="soft">
                  Idle
                </Badge>
              )}
            </Flex>

            {primaryActiveTask ? (
              <Box mb="2">
                <StudioProgressBar event={primaryActiveTask} compact />
              </Box>
            ) : null}

            <ScrollArea style={{ flex: 1 }}>
              <Box
                style={{
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
                  fontSize: 11,
                  lineHeight: 1.5,
                  color: '#cbd5e1',
                }}
              >
                {runtime.logs.length === 0
                  ? '[studio] Ready. Press Play to boot game viewport, or click Open VSCode to edit scene logic.'
                  : runtime.logs.map((line, i) => <div key={`${i}-${line}`}>{line}</div>)}
              </Box>
            </ScrollArea>
          </Card>
        </Flex>

        {/* Right Dock: Game Object Inspector, Composition & Health */}
        <Card
          variant="surface"
          size="1"
          style={{ width: 310, display: 'flex', flexDirection: 'column', minHeight: 0 }}
        >
          <Tabs.Root
            defaultValue="inspector"
            style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
          >
            <Tabs.List size="1">
              <Tabs.Trigger value="inspector" data-studio-tab="inspector">
                Inspector
              </Tabs.Trigger>
              <Tabs.Trigger value="health" data-studio-tab="health">
                Health &amp; Plugins
              </Tabs.Trigger>
            </Tabs.List>

            <Box style={{ flex: 1, minHeight: 0, marginTop: 8 }}>
              <Tabs.Content value="inspector" style={{ height: '100%' }}>
                <ScrollArea style={{ height: '100%' }}>
                  <Flex direction="column" gap="3" pr="1">
                    {selectedNode ? (
                      <Card variant="surface" size="1" data-studio-inspector="node">
                        <Flex direction="column" gap="2">
                          <Flex justify="between" align="center" gap="2">
                            <Flex align="center" gap="2">
                              {renderSceneNodeIcon(selectedNode.kind)}
                              <Heading size="3">{selectedNode.label}</Heading>
                            </Flex>
                            <Badge color="crimson" variant="soft" size="1">
                              &lt;{selectedNode.tag}&gt;
                            </Badge>
                          </Flex>
                          <Text size="1" color="gray">
                            Scene object type: <strong>{selectedNode.kind}</strong> ·{' '}
                            <code>
                              {selectedNode.sourceFile}:L{selectedNode.line}
                            </code>
                          </Text>

                          <Separator size="4" />

                          <Text size="1" weight="bold" color="gray">
                            SCENE PROPERTIES
                          </Text>
                          {Object.keys(selectedNode.props).length === 0 ? (
                            <Text size="1" color="gray">
                              Default component configuration.
                            </Text>
                          ) : (
                            <Flex direction="column" gap="1">
                              {Object.entries(selectedNode.props).map(([k, v]) => (
                                <Flex
                                  key={k}
                                  justify="between"
                                  align="center"
                                  gap="2"
                                  px="2"
                                  py="1"
                                  style={{
                                    background: 'rgba(15, 23, 42, 0.55)',
                                    borderRadius: 6,
                                  }}
                                >
                                  <Text size="1" weight="bold">
                                    {k}
                                  </Text>
                                  <code
                                    style={{
                                      fontSize: 11,
                                      color: '#cbd5e1',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      maxWidth: 165,
                                    }}
                                  >
                                    {v}
                                  </code>
                                </Flex>
                              ))}
                            </Flex>
                          )}

                          <Button
                            size="2"
                            variant="soft"
                            color="indigo"
                            mt="1"
                            data-studio-action="open-node-vscode"
                            onClick={() =>
                              void handleOpenVsCode(selectedNode.sourceFile, selectedNode.line)
                            }
                          >
                            <Code2 size={14} />
                            Edit Node in VS Code (Line {selectedNode.line})
                          </Button>
                        </Flex>
                      </Card>
                    ) : (
                      <Card variant="surface" size="1">
                        <Text size="1" color="gray">
                          Select any World, Camera, Shader, Light, Entity, Sprite, or Audio object
                          in the left Hierarchy outliner to inspect its properties.
                        </Text>
                      </Card>
                    )}

                    <Card variant="surface" size="1">
                      <Text size="1" weight="bold" color="gray" mb="2" style={{ display: 'block' }}>
                        WORLD COMPOSITION
                      </Text>
                      <Flex direction="column" gap="1">
                        <Flex justify="between">
                          <Text size="1" color="gray">
                            Scenes
                          </Text>
                          <Badge size="1" variant="soft">
                            {scenes.length}
                          </Badge>
                        </Flex>
                        <Flex justify="between">
                          <Text size="1" color="gray">
                            Sprites &amp; TileMaps
                          </Text>
                          <Badge size="1" variant="soft">
                            {sprites.length} / {maps.length}
                          </Badge>
                        </Flex>
                        <Flex justify="between">
                          <Text size="1" color="gray">
                            Audio Tracks
                          </Text>
                          <Badge size="1" variant="soft">
                            {audioTracks.length}
                          </Badge>
                        </Flex>
                        <Flex justify="between">
                          <Text size="1" color="gray">
                            Hub Plugins
                          </Text>
                          <Badge size="1" variant="soft">
                            {detail.plugins.length}
                          </Badge>
                        </Flex>
                      </Flex>
                    </Card>
                  </Flex>
                </ScrollArea>
              </Tabs.Content>

              <Tabs.Content value="health" style={{ height: '100%' }}>
                <ScrollArea style={{ height: '100%' }}>
                  <Flex direction="column" gap="3" pr="1">
                    <Box>
                      <Flex justify="between" align="center" mb="2">
                        <Text size="1" weight="bold" color="gray">
                          WORKSPACE HEALTH
                        </Text>
                        <Badge color={detail.doctor.ok ? 'green' : 'amber'} variant="soft">
                          {detail.doctor.ok ? 'Healthy' : 'Attention'}
                        </Badge>
                      </Flex>
                      <Flex direction="column" gap="2">
                        {detail.doctor.checks.map((chk) => (
                          <Card key={chk.id} variant="surface" size="1">
                            <Flex align="start" gap="2">
                              {chk.status === 'pass' ? (
                                <CheckCircle2 size={14} color="var(--green-10)" />
                              ) : chk.status === 'warn' ? (
                                <AlertCircle size={14} color="var(--amber-10)" />
                              ) : (
                                <XCircle size={14} color="var(--red-10)" />
                              )}
                              <Box>
                                <Text size="1" weight="bold">
                                  {chk.label}
                                </Text>
                                <Text size="1" color="gray" style={{ display: 'block' }}>
                                  {chk.detail}
                                </Text>
                              </Box>
                            </Flex>
                          </Card>
                        ))}
                      </Flex>
                    </Box>

                    <Separator size="4" />

                    <Box>
                      <Flex align="center" gap="2" mb="2">
                        <Plug size={13} color="var(--crimson-11)" />
                        <Text size="1" weight="bold" color="gray">
                          ACTIVE PLUGINS ({detail.plugins.length})
                        </Text>
                      </Flex>
                      {detail.plugins.length === 0 ? (
                        <Text size="1" color="gray">
                          Browse the Hub tab to install animated text, audio, or shader add-ons.
                        </Text>
                      ) : (
                        <Flex direction="column" gap="2">
                          {detail.plugins.map((pl) => (
                            <Card key={pl.name} variant="surface" size="1">
                              <Flex justify="between" align="center">
                                <Text size="1" weight="bold">
                                  {pl.name}
                                </Text>
                                <Badge size="1" color="crimson" variant="soft">
                                  {pl.version}
                                </Badge>
                              </Flex>
                              <Text
                                size="1"
                                color="gray"
                                style={{ display: 'block', marginTop: 4 }}
                              >
                                Permissions: {pl.permissions.join(', ') || 'none'}
                              </Text>
                            </Card>
                          ))}
                        </Flex>
                      )}
                    </Box>
                  </Flex>
                </ScrollArea>
              </Tabs.Content>
            </Box>
          </Tabs.Root>
        </Card>
      </Flex>

      <ReleaseModal
        open={releaseOpen}
        onOpenChange={setReleaseOpen}
        running={releaseRunning}
        {...(progressByScope.release ? { releaseProgress: progressByScope.release } : {})}
        report={releaseReport}
        error={releaseError}
        onRerun={() => void handleRunRelease()}
      />
    </Box>
  );
}
