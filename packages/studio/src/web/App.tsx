import { Box, Button, Flex, Heading, Text } from '@radix-ui/themes';
import { DownloadCloud, FolderPlus, Gamepad2, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type {
  StudioHealthInfo,
  StudioOtaStatus,
  StudioProgressEvent,
  StudioProjectSummary,
  StudioTaskScope,
  StudioTemplateMeta,
} from '../shared/contracts.js';
import {
  fetchHealth,
  fetchProjects,
  fetchTemplates,
  removeProjectFromRecents,
  subscribeStudioEvents,
} from './api.js';
import { CreateProjectModal } from './components/CreateProjectModal.js';
import { LauncherView } from './components/LauncherView.js';
import { OtaModal } from './components/OtaModal.js';
import { WorkspaceView } from './components/WorkspaceView.js';

function parseHashProjectId(): string | null {
  const hash = window.location.hash;
  const match = /^#\/studio\/([^/]+)$/.exec(hash);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function App(): ReactElement {
  const [health, setHealth] = useState<StudioHealthInfo | null>(null);
  const [templates, setTemplates] = useState<readonly StudioTemplateMeta[]>([]);
  const [projects, setProjects] = useState<readonly StudioProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() => parseHashProjectId());
  const [bootstrapped, setBootstrapped] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [preselectedTemplate, setPreselectedTemplate] = useState<string | undefined>(undefined);
  const [otaOpen, setOtaOpen] = useState(false);
  const [otaStatus, setOtaStatus] = useState<StudioOtaStatus | null>(null);

  const [progressByScope, setProgressByScope] = useState<
    Partial<Record<StudioTaskScope, StudioProgressEvent>>
  >({});

  const navigateToStudio = useCallback((projectId: string | null) => {
    setActiveProjectId(projectId);
    const targetHash = projectId ? `#/studio/${encodeURIComponent(projectId)}` : '#/';
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }, []);

  useEffect(() => {
    const onHashChange = (): void => {
      setActiveProjectId(parseHashProjectId());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    return subscribeStudioEvents((event) => {
      setProgressByScope((prev) => ({
        ...prev,
        [event.scope]: event,
      }));
    });
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const [h, tpls, projs] = await Promise.all([
          fetchHealth(),
          fetchTemplates(),
          fetchProjects(),
        ]);
        setHealth(h);
        setTemplates(tpls);
        setProjects(projs);
        if (!parseHashProjectId() && h.initialProject) {
          navigateToStudio(h.initialProject.id);
        }
      } finally {
        setBootstrapped(true);
      }
    })();
  }, [navigateToStudio]);

  const handleOpenCreateModal = (templateId?: string): void => {
    setPreselectedTemplate(templateId);
    setCreateOpen(true);
  };

  const handleCreatedProject = (created: StudioProjectSummary): void => {
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    navigateToStudio(created.id);
  };

  const handleRemoveProject = (projectId: string): void => {
    void (async () => {
      await removeProjectFromRecents(projectId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
    })();
  };

  const activeTasks = Object.values(progressByScope).filter((ev): ev is StudioProgressEvent =>
    Boolean(ev && ev.active),
  );

  // Never flash the Launcher landing page before initial health/initialProject resolution finishes
  if (!bootstrapped && !activeProjectId) {
    return (
      <Flex
        align="center"
        justify="center"
        direction="column"
        gap="3"
        style={{ minHeight: '100vh' }}
        data-studio-boot="loading"
      >
        <Loader2 size={24} className="mochi-spin" color="var(--crimson-11)" />
        <Text size="2" color="gray">
          Loading Mochi Studio...
        </Text>
      </Flex>
    );
  }

  return (
    <Box data-studio-mode={activeProjectId ? 'workspace' : 'launcher'}>
      {/* Hide Launcher landing chrome completely whenever a project workspace is open */}
      {!activeProjectId ? (
        <>
          <Box
            px="5"
            py="3"
            style={{
              borderBottom: '1px solid rgba(148, 163, 184, 0.16)',
              background: 'rgba(11, 14, 20, 0.9)',
            }}
          >
            <Flex justify="between" align="center" gap="3">
              <Flex align="center" gap="2">
                <Gamepad2 size={20} color="var(--crimson-11)" />
                <Heading size="3">Mochi Studio</Heading>
                <Text size="1" color="gray">
                  v{health?.version ?? '0.1.0'}
                </Text>
              </Flex>
              <Flex align="center" gap="2">
                <Button
                  size="2"
                  variant="soft"
                  color="gray"
                  onClick={() => setOtaOpen(true)}
                  data-studio-action="open-ota"
                >
                  <DownloadCloud size={14} />
                  {otaStatus?.updateAvailable
                    ? `Update v${otaStatus.updateAvailable.version}`
                    : 'Updates'}
                </Button>
                <Button
                  size="2"
                  onClick={() => handleOpenCreateModal('grid-4dir')}
                  data-studio-action="header-create-project"
                >
                  <FolderPlus size={14} />
                  Create New Project
                </Button>
              </Flex>
            </Flex>
          </Box>

          <LauncherView
            templates={templates}
            projects={projects}
            monorepoMode={health?.monorepoMode ?? false}
            version={health?.version ?? '0.1.0'}
            onOpenCreateModal={handleOpenCreateModal}
            onOpenWorkspace={(proj) => navigateToStudio(proj.id)}
            onRemoveProject={handleRemoveProject}
          />
        </>
      ) : (
        <WorkspaceView
          projectId={activeProjectId}
          activeTasks={activeTasks}
          progressByScope={progressByScope}
          onBackToLauncher={() => {
            void fetchProjects().then(setProjects);
            navigateToStudio(null);
          }}
          onOpenUpdates={() => setOtaOpen(true)}
        />
      )}

      <CreateProjectModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        templates={templates}
        {...(preselectedTemplate !== undefined ? { initialTemplateId: preselectedTemplate } : {})}
        defaultParentDir={health?.defaultWorkspacesRoot ?? '.'}
        monorepoMode={health?.monorepoMode ?? false}
        {...(progressByScope.create ? { createProgress: progressByScope.create } : {})}
        onCreated={handleCreatedProject}
      />

      <OtaModal
        open={otaOpen}
        onOpenChange={setOtaOpen}
        {...(progressByScope.ota ? { otaProgress: progressByScope.ota } : {})}
        onStatusUpdated={setOtaStatus}
      />
    </Box>
  );
}
