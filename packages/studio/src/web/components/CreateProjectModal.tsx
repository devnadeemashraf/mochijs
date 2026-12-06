import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Checkbox,
  Dialog,
  Flex,
  Grid,
  Heading,
  Separator,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  AlertCircle,
  Check,
  FolderOpen,
  FolderPlus,
  Gamepad2,
  Loader2,
  Music,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactElement } from 'react';
import type {
  StudioProgressEvent,
  StudioProjectSummary,
  StudioTemplateMeta,
} from '../../shared/contracts.js';
import { createProject, pickDirectory, StudioApiError } from '../api.js';
import { StudioProgressBar } from './StudioProgressBar.js';

export interface CreateProjectModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly templates: readonly StudioTemplateMeta[];
  readonly initialTemplateId?: string;
  readonly defaultParentDir: string;
  readonly monorepoMode: boolean;
  readonly createProgress?: StudioProgressEvent;
  readonly onCreated: (project: StudioProjectSummary) => void;
}

function sanitizePreviewName(raw: string): string {
  return (
    raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'my-mochi-game'
  );
}

export function CreateProjectModal({
  open,
  onOpenChange,
  templates,
  initialTemplateId,
  defaultParentDir,
  monorepoMode,
  createProgress,
  onCreated,
}: CreateProjectModalProps): ReactElement {
  const [name, setName] = useState('my-mochi-game');
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [pickingDir, setPickingDir] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(initialTemplateId ?? 'grid-4dir');
  const [useLocalPackages, setUseLocalPackages] = useState(monorepoMode);
  const [installDeps, setInstallDeps] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
      if (initialTemplateId) setSelectedTemplate(initialTemplateId);
      else if (templates.length > 0 && !templates.some((t) => t.id === selectedTemplate)) {
        setSelectedTemplate(templates[0]!.id);
      }
      if (defaultParentDir) setParentDir(defaultParentDir);
      setUseLocalPackages(monorepoMode);
    }
  }, [open, initialTemplateId, defaultParentDir, monorepoMode, templates, selectedTemplate]);

  const sanitized = sanitizePreviewName(name);
  const resolvedPreview = parentDir.replace(/[\\/]+$/, '') + '/' + sanitized;
  const activeTemplate = templates.find((t) => t.id === selectedTemplate) ?? templates[0];

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await createProject({
        name: sanitized,
        parentDir,
        template: selectedTemplate,
        local: useLocalPackages,
        install: installDeps,
      });
      onCreated(created);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof StudioApiError) {
        setError({
          message: `${err.code}: ${err.message}`,
          ...(err.hint !== undefined ? { hint: err.hint } : {}),
        });
      } else {
        setError({ message: err instanceof Error ? err.message : String(err) });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <Dialog.Content maxWidth="820px" data-studio-modal="create-project">
        <Dialog.Title>
          <Flex align="center" gap="2">
            <FolderPlus size={18} />
            <span>Create New MochiJS Project</span>
          </Flex>
        </Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          Choose a curated starter template with strongly typed <code>@mochi/workspace</code>{' '}
          symbols, VS Code IntelliSense, and hot reload pre-wired.
        </Dialog.Description>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <Flex direction="column" gap="4">
            <Grid columns={{ initial: '1', sm: '2' }} gap="3">
              <Box>
                <Text as="label" size="2" weight="bold" mb="1" style={{ display: 'block' }}>
                  Project Title
                </Text>
                <TextField.Root
                  data-studio-field="project-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="my-rpg-adventure"
                  disabled={submitting}
                  required
                />
              </Box>
              <Box>
                <Text as="label" size="2" weight="bold" mb="1" style={{ display: 'block' }}>
                  Workspace Parent Directory
                </Text>
                <Flex gap="2" align="center">
                  <Box style={{ flex: 1 }}>
                    <TextField.Root
                      data-studio-field="parent-dir"
                      value={parentDir}
                      onChange={(e) => setParentDir(e.target.value)}
                      disabled={submitting || pickingDir}
                      required
                    />
                  </Box>
                  <Button
                    type="button"
                    variant="soft"
                    color="gray"
                    disabled={submitting || pickingDir}
                    data-studio-action="browse-parent-dir"
                    onClick={() => {
                      void (async () => {
                        setPickingDir(true);
                        try {
                          const picked = await pickDirectory(
                            'Choose Workspace Parent Directory',
                            parentDir,
                          );
                          if (picked) setParentDir(picked);
                        } catch (err) {
                          setError({
                            message: err instanceof Error ? err.message : String(err),
                          });
                        } finally {
                          setPickingDir(false);
                        }
                      })();
                    }}
                  >
                    <FolderOpen size={14} />
                    {pickingDir ? 'Opening...' : 'Browse'}
                  </Button>
                </Flex>
              </Box>
            </Grid>

            <Text size="1" color="gray">
              Output path: <code>{resolvedPreview}</code>
            </Text>

            <Box>
              <Flex justify="between" align="center" mb="2">
                <Text size="2" weight="bold">
                  Starter Template ({templates.length} available)
                </Text>
                {activeTemplate ? (
                  <Badge color="crimson" variant="soft">
                    Selected: {activeTemplate.title}
                  </Badge>
                ) : null}
              </Flex>

              <Grid columns={{ initial: '1', md: '3' }} gap="3">
                {templates.map((tpl) => {
                  const isSelected = tpl.id === selectedTemplate;
                  return (
                    <Card
                      key={tpl.id}
                      asChild
                      className="mochi-template-card"
                      data-selected={isSelected ? 'true' : 'false'}
                      data-studio-template={tpl.id}
                    >
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setSelectedTemplate(tpl.id)}
                      >
                        <Flex direction="column" gap="2" style={{ height: '100%' }}>
                          <Flex justify="between" align="center" gap="2">
                            <Badge
                              color={isSelected ? 'crimson' : 'gray'}
                              variant={isSelected ? 'solid' : 'soft'}
                            >
                              {tpl.badge}
                            </Badge>
                            {tpl.recommended ? (
                              <Badge color="amber" variant="outline" size="1">
                                Recommended
                              </Badge>
                            ) : null}
                          </Flex>

                          <Flex align="center" justify="between">
                            <Heading size="3">{tpl.title}</Heading>
                            {isSelected ? <Check size={16} color="var(--crimson-11)" /> : null}
                          </Flex>

                          <Text size="1" color="gray" style={{ lineHeight: 1.45 }}>
                            {tpl.description}
                          </Text>

                          <Separator size="4" my="1" />

                          <Flex direction="column" gap="1">
                            <Flex align="center" gap="1">
                              <Gamepad2 size={12} color="var(--sky-11)" />
                              <Text size="1" color="gray">
                                {tpl.movementModel}
                              </Text>
                            </Flex>
                            <Flex align="center" gap="1">
                              <Sparkles size={12} color="var(--pink-11)" />
                              <Text size="1" color="gray">
                                {tpl.visualsAndShaders}
                              </Text>
                            </Flex>
                            <Flex align="center" gap="1">
                              {tpl.id === 'blank' ? (
                                <Music size={12} color="var(--gray-10)" />
                              ) : (
                                <Volume2 size={12} color="var(--amber-11)" />
                              )}
                              <Text size="1" color="gray">
                                {tpl.audioAndHud}
                              </Text>
                            </Flex>
                          </Flex>
                        </Flex>
                      </button>
                    </Card>
                  );
                })}
              </Grid>
            </Box>

            <Flex gap="4" wrap="wrap" align="center">
              <Text as="label" size="2">
                <Flex align="center" gap="2">
                  <Checkbox
                    checked={installDeps}
                    onCheckedChange={(checked) => setInstallDeps(checked === true)}
                    disabled={submitting}
                  />
                  Install npm dependencies immediately
                </Flex>
              </Text>
              <Text as="label" size="2">
                <Flex align="center" gap="2">
                  <Checkbox
                    checked={useLocalPackages}
                    onCheckedChange={(checked) => setUseLocalPackages(checked === true)}
                    disabled={submitting}
                  />
                  Use portable local engine packages
                </Flex>
              </Text>
            </Flex>

            {submitting ? (
              <StudioProgressBar
                event={
                  createProgress ?? {
                    taskId: 'pending-create',
                    scope: 'create',
                    phase: 'scaffold',
                    percent: 12,
                    message: 'Preparing Mochi workspace...',
                    active: true,
                  }
                }
              />
            ) : null}

            {error ? (
              <Callout.Root color="red" variant="surface">
                <Callout.Icon>
                  <AlertCircle size={16} />
                </Callout.Icon>
                <Callout.Text>
                  <strong>{error.message}</strong>
                  {error.hint ? (
                    <Box mt="1">
                      <Text size="1">{error.hint}</Text>
                    </Box>
                  ) : null}
                </Callout.Text>
              </Callout.Root>
            ) : null}

            <Flex justify="end" gap="3" mt="2">
              <Dialog.Close>
                <Button variant="soft" color="gray" disabled={submitting} type="button">
                  Cancel
                </Button>
              </Dialog.Close>
              <Button
                type="submit"
                disabled={submitting}
                data-studio-action="submit-create-project"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="mochi-spin" />
                    Creating ({Math.round(createProgress?.percent ?? 12)}%)...
                  </>
                ) : (
                  'Create & Open Studio'
                )}
              </Button>
            </Flex>
          </Flex>
        </form>
      </Dialog.Content>
    </Dialog.Root>
  );
}
