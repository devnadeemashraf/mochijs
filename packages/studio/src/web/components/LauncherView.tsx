import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Container,
  Flex,
  Grid,
  Heading,
  Separator,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  AlertCircle,
  Code2,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Layers,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useState, type FormEvent, type ReactElement } from 'react';
import type { StudioProjectSummary, StudioTemplateMeta } from '../../shared/contracts.js';
import { openExistingProject, openInVsCode, pickDirectory, StudioApiError } from '../api.js';

export interface LauncherViewProps {
  readonly templates: readonly StudioTemplateMeta[];
  readonly projects: readonly StudioProjectSummary[];
  readonly monorepoMode: boolean;
  readonly version?: string;
  readonly onOpenCreateModal: (templateId?: string) => void;
  readonly onOpenWorkspace: (project: StudioProjectSummary) => void;
  readonly onRemoveProject: (projectId: string) => void;
}

export function LauncherView({
  templates,
  projects,
  monorepoMode,
  version = '0.1.0',
  onOpenCreateModal,
  onOpenWorkspace,
  onRemoveProject,
}: LauncherViewProps): ReactElement {
  const [existingPath, setExistingPath] = useState('');
  const [pickingDir, setPickingDir] = useState(false);
  const [openingExisting, setOpeningExisting] = useState(false);
  const [notice, setNotice] = useState<{ color: 'red' | 'blue'; text: string } | null>(null);

  const handleOpenExisting = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!existingPath.trim()) return;
    setNotice(null);
    setOpeningExisting(true);
    try {
      const opened = await openExistingProject(existingPath.trim());
      onOpenWorkspace(opened);
    } catch (err) {
      const msg =
        err instanceof StudioApiError
          ? `${err.code}: ${err.message}${err.hint ? ` (${err.hint})` : ''}`
          : String(err);
      setNotice({ color: 'red', text: msg });
    } finally {
      setOpeningExisting(false);
    }
  };

  const handleQuickVsCode = async (projectId: string): Promise<void> => {
    try {
      const res = await openInVsCode(projectId);
      setNotice({
        color: res.launched ? 'blue' : 'red',
        text: res.launched
          ? `${res.detail}`
          : `${res.detail}${res.fallbackHint ? ` — ${res.fallbackHint}` : ''}`,
      });
    } catch (err) {
      setNotice({ color: 'red', text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <Container size="4" py="6" px="4">
      <Flex direction="column" gap="6">
        {/* Studio Hero */}
        <Card variant="surface" size="3">
          <Flex
            justify="between"
            align={{ initial: 'start', sm: 'center' }}
            direction={{ initial: 'column', sm: 'row' }}
            gap="4"
          >
            <Box>
              <Flex align="center" gap="2" mb="2">
                <Badge color="crimson" variant="solid">
                  Mochi Studio v{version}
                </Badge>
                {monorepoMode ? (
                  <Badge color="sky" variant="soft">
                    Portable Local Engine Mode
                  </Badge>
                ) : null}
              </Flex>
              <Heading size="7" mb="2">
                Build 2D &amp; 2.5D Web Games Declaratively
              </Heading>
              <Text size="2" color="gray" style={{ maxWidth: 640, display: 'block' }}>
                Text-first TypeScript scenes, zero-stall Signals, strongly typed{' '}
                <code>@mochi/workspace</code> IntelliSense, instant VS Code &amp; hot reload loop,
                and one-click release packaging.
              </Text>
            </Box>

            <Button
              size="3"
              onClick={() => onOpenCreateModal('grid-4dir')}
              data-studio-action="create-project"
            >
              <FolderPlus size={16} />
              Create New Project
            </Button>
          </Flex>
        </Card>

        {notice ? (
          <Callout.Root color={notice.color} variant="surface">
            <Callout.Icon>
              <AlertCircle size={16} />
            </Callout.Icon>
            <Callout.Text>{notice.text}</Callout.Text>
          </Callout.Root>
        ) : null}

        {/* Open Existing Project Folder */}
        <Card variant="surface" size="2">
          <form onSubmit={(e) => void handleOpenExisting(e)}>
            <Flex
              gap="3"
              align={{ initial: 'stretch', sm: 'center' }}
              direction={{ initial: 'column', sm: 'row' }}
            >
              <Flex align="center" gap="2" style={{ minWidth: 200 }}>
                <FolderOpen size={16} color="var(--sky-11)" />
                <Text size="2" weight="bold">
                  Open Existing Workspace
                </Text>
              </Flex>
              <Box style={{ flex: 1 }}>
                <TextField.Root
                  data-studio-field="open-existing-dir"
                  placeholder="Select or enter path to a Mochi workspace directory..."
                  value={existingPath}
                  onChange={(e) => setExistingPath(e.target.value)}
                />
              </Box>
              <Button
                type="button"
                variant="soft"
                color="gray"
                disabled={pickingDir || openingExisting}
                data-studio-action="browse-existing-dir"
                onClick={() => {
                  void (async () => {
                    setPickingDir(true);
                    setNotice(null);
                    try {
                      const picked = await pickDirectory(
                        'Select Existing Mochi Workspace Folder',
                        existingPath.trim() || undefined,
                      );
                      if (picked) setExistingPath(picked);
                    } catch (err) {
                      setNotice({
                        color: 'red',
                        text: err instanceof Error ? err.message : String(err),
                      });
                    } finally {
                      setPickingDir(false);
                    }
                  })();
                }}
              >
                <FolderOpen size={14} />
                {pickingDir ? 'Browsing...' : 'Browse'}
              </Button>
              <Button
                type="submit"
                variant="soft"
                color="sky"
                disabled={openingExisting || !existingPath.trim()}
              >
                Open Workspace
              </Button>
            </Flex>
          </form>
        </Card>

        {/* Recent Workspaces */}
        <Box>
          <Flex justify="between" align="center" mb="3">
            <Flex align="center" gap="2">
              <Layers size={16} color="var(--crimson-11)" />
              <Heading size="4">Your Workspaces</Heading>
            </Flex>
            <Text size="1" color="gray">
              {projects.length} {projects.length === 1 ? 'project' : 'projects'} registered
            </Text>
          </Flex>

          {projects.length === 0 ? (
            <Card variant="surface" size="3">
              <Flex direction="column" align="center" gap="3" py="4">
                <Gamepad2 size={28} color="var(--crimson-11)" />
                <Heading size="3">No Mochi projects opened yet</Heading>
                <Text size="2" color="gray" align="center" style={{ maxWidth: 480 }}>
                  Click <strong>Create New Project</strong> to pick between Blank, Pokémon-style
                  4-Directional Grid, or 8-Directional Smooth starter templates.
                </Text>
                <Button variant="soft" onClick={() => onOpenCreateModal('grid-4dir')}>
                  <FolderPlus size={15} />
                  Create New Project
                </Button>
              </Flex>
            </Card>
          ) : (
            <Grid columns={{ initial: '1', md: '2' }} gap="3">
              {projects.map((proj) => (
                <Card key={proj.id} variant="surface" size="2" data-studio-project={proj.id}>
                  <Flex direction="column" gap="3">
                    <Flex justify="between" align="start" gap="2">
                      <Box>
                        <Flex align="center" gap="2" mb="1">
                          <Heading size="3">{proj.name}</Heading>
                          <Badge color="crimson" variant="soft">
                            {proj.template}
                          </Badge>
                        </Flex>
                        <Text size="1" color="gray" style={{ wordBreak: 'break-all' }}>
                          {proj.projectDir}
                        </Text>
                      </Box>
                      <Button
                        size="1"
                        variant="ghost"
                        color="gray"
                        title="Remove from Studio recents"
                        onClick={() => onRemoveProject(proj.id)}
                      >
                        <Trash2 size={14} />
                      </Button>
                    </Flex>

                    <Flex gap="2" wrap="wrap">
                      <Button
                        size="2"
                        onClick={() => onOpenWorkspace(proj)}
                        data-studio-action="open-workspace"
                      >
                        Open Studio
                      </Button>
                      <Button
                        size="2"
                        variant="soft"
                        color="gray"
                        onClick={() => void handleQuickVsCode(proj.id)}
                      >
                        <Code2 size={14} />
                        Open VSCode
                      </Button>
                    </Flex>
                  </Flex>
                </Card>
              ))}
            </Grid>
          )}
        </Box>

        <Separator size="4" />

        {/* Starter Templates Showcase */}
        <Box>
          <Flex align="center" gap="2" mb="3">
            <Sparkles size={16} color="var(--amber-11)" />
            <Heading size="4">Available Starter Templates</Heading>
          </Flex>
          <Grid columns={{ initial: '1', md: '3' }} gap="3">
            {templates.map((tpl) => (
              <Card key={tpl.id} variant="surface" size="2">
                <Flex direction="column" gap="2" style={{ height: '100%' }}>
                  <Flex justify="between" align="center">
                    <Badge color="gray" variant="soft">
                      {tpl.badge}
                    </Badge>
                    {tpl.recommended ? (
                      <Badge color="amber" variant="outline">
                        Popular
                      </Badge>
                    ) : null}
                  </Flex>
                  <Heading size="3">{tpl.title}</Heading>
                  <Text size="1" color="gray" style={{ flex: 1, lineHeight: 1.5 }}>
                    {tpl.description}
                  </Text>
                  <Text size="1" color="sky">
                    {tpl.movementModel} · {tpl.visualsAndShaders}
                  </Text>
                  <Button mt="2" variant="soft" size="2" onClick={() => onOpenCreateModal(tpl.id)}>
                    Use {tpl.title} Template
                  </Button>
                </Flex>
              </Card>
            ))}
          </Grid>
        </Box>
      </Flex>
    </Container>
  );
}
