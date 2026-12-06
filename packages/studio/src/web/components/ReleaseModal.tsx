import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Dialog,
  Flex,
  Heading,
  ScrollArea,
  Separator,
  Text,
} from '@radix-ui/themes';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  PackageCheck,
  RefreshCw,
  Rocket,
  XCircle,
} from 'lucide-react';
import type { ReactElement } from 'react';
import type { StudioProgressEvent, StudioReleaseReport } from '../../shared/contracts.js';
import { StudioProgressBar } from './StudioProgressBar.js';

export interface ReleaseModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly running: boolean;
  readonly releaseProgress?: StudioProgressEvent;
  readonly report: StudioReleaseReport | null;
  readonly error: string | null;
  readonly onRerun: () => void;
}

const RELEASE_PIPELINE_STEPS: ReadonlyArray<{ readonly id: string; readonly label: string }> = [
  { id: 'typegen', label: 'Workspace Typegen Sync' },
  { id: 'typecheck', label: 'Strict TypeScript Verification' },
  { id: 'lint', label: 'ESLint & Mochi Architecture Guardrails' },
  { id: 'doctor', label: 'Mochi Doctor Health Audit' },
  { id: 'build', label: 'Production Vite Bundle (dist/)' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function ReleaseModal({
  open,
  onOpenChange,
  running,
  releaseProgress,
  report,
  error,
  onRerun,
}: ReleaseModalProps): ReactElement {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <Dialog.Content maxWidth="720px" data-studio-modal="release">
        <Dialog.Title>
          <Flex align="center" gap="2">
            <Rocket size={18} />
            <span>Prepare for Public Release</span>
          </Flex>
        </Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          Validates <code>@mochi/workspace</code>, strict TypeScript, ESLint,{' '}
          <code>mochi doctor</code>, and compiles an optimized production bundle into{' '}
          <code>dist/</code>.
        </Dialog.Description>

        {running ? (
          <Flex direction="column" gap="3">
            <StudioProgressBar
              event={
                releaseProgress ?? {
                  taskId: 'pending-release',
                  scope: 'release',
                  phase: 'typegen',
                  percent: 8,
                  message: 'Running pre-release verification pipeline silently...',
                  active: true,
                }
              }
            />
            <Card variant="surface" size="2">
              <Flex direction="column" gap="2">
                {RELEASE_PIPELINE_STEPS.map((step, idx) => {
                  const activeIndex = RELEASE_PIPELINE_STEPS.findIndex(
                    (s) => s.id === (releaseProgress?.stepId ?? 'typegen'),
                  );
                  const isCurrent = releaseProgress?.stepId === step.id;
                  const isDone =
                    activeIndex > idx || (isCurrent && releaseProgress?.stepStatus === 'pass');
                  const isFail = isCurrent && releaseProgress?.stepStatus === 'fail';
                  return (
                    <Flex key={step.id} justify="between" align="center" gap="2">
                      <Flex align="center" gap="2">
                        {isDone ? (
                          <CheckCircle2 size={14} color="var(--green-10)" />
                        ) : isFail ? (
                          <XCircle size={14} color="var(--red-10)" />
                        ) : isCurrent ? (
                          <Loader2 size={14} className="mochi-spin" color="var(--crimson-11)" />
                        ) : (
                          <Box
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: 999,
                              border: '1px solid rgba(148,163,184,0.3)',
                            }}
                          />
                        )}
                        <Text size="2" color={isCurrent ? 'crimson' : isDone ? 'green' : 'gray'}>
                          {step.label}
                        </Text>
                      </Flex>
                      <Badge
                        size="1"
                        variant="soft"
                        color={isDone ? 'green' : isFail ? 'red' : isCurrent ? 'crimson' : 'gray'}
                      >
                        {isDone ? 'pass' : isFail ? 'fail' : isCurrent ? 'running' : 'queued'}
                      </Badge>
                    </Flex>
                  );
                })}
              </Flex>
            </Card>
          </Flex>
        ) : null}

        {error ? (
          <Callout.Root color="red" mb="3">
            <Callout.Icon>
              <AlertTriangle size={16} />
            </Callout.Icon>
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
        ) : null}

        {report && !running ? (
          <Flex direction="column" gap="4">
            <Callout.Root color={report.ok ? 'green' : 'red'} variant="surface">
              <Callout.Icon>
                {report.ok ? <PackageCheck size={18} /> : <XCircle size={18} />}
              </Callout.Icon>
              <Callout.Text>
                <Flex justify="between" align="center" gap="3" wrap="wrap">
                  <Text weight="bold">
                    {report.ok
                      ? `Release bundle ready! ${report.assetCount} files (${formatBytes(report.totalBytes)}) verified.`
                      : 'Release checks found issues — inspect steps below before publishing.'}
                  </Text>
                  {report.ok && report.previewUrl ? (
                    <Button asChild size="1" variant="solid" color="green">
                      <a href={report.previewUrl} target="_blank" rel="noreferrer">
                        <ExternalLink size={13} />
                        Preview Production Build
                      </a>
                    </Button>
                  ) : null}
                </Flex>
              </Callout.Text>
            </Callout.Root>

            <Box>
              <Heading size="2" mb="2">
                Verification Gate Steps
              </Heading>
              <Flex direction="column" gap="2">
                {report.steps.map((step) => (
                  <Card key={step.id} variant="surface" size="1">
                    <Flex justify="between" align="start" gap="3">
                      <Flex align="start" gap="2">
                        {step.status === 'pass' ? (
                          <CheckCircle2 size={16} color="var(--green-10)" />
                        ) : (
                          <XCircle size={16} color="var(--red-10)" />
                        )}
                        <Box>
                          <Text size="2" weight="bold">
                            {step.label}
                          </Text>
                          <Text as="p" size="1" color="gray" style={{ margin: '2px 0 0' }}>
                            {step.detail}
                          </Text>
                          {step.fixHint ? (
                            <Text as="p" size="1" color="amber" style={{ margin: '4px 0 0' }}>
                              Hint: {step.fixHint}
                            </Text>
                          ) : null}
                        </Box>
                      </Flex>
                      <Badge color="gray" variant="soft">
                        {step.durationMs}ms
                      </Badge>
                    </Flex>
                  </Card>
                ))}
              </Flex>
            </Box>

            {report.artifacts.length > 0 ? (
              <Box>
                <Heading size="2" mb="2">
                  Generated Bundle Artifacts (<code>dist/</code>)
                </Heading>
                <ScrollArea style={{ maxHeight: 150 }}>
                  <Flex direction="column" gap="1">
                    {report.artifacts.map((art) => (
                      <Flex
                        key={art.path}
                        justify="between"
                        px="2"
                        py="1"
                        style={{
                          background: 'rgba(15, 23, 42, 0.55)',
                          borderRadius: '6px',
                        }}
                      >
                        <Text size="1" style={{ fontFamily: 'ui-monospace, monospace' }}>
                          {art.path}
                        </Text>
                        <Badge color="gray" variant="soft" size="1">
                          {formatBytes(art.bytes)}
                        </Badge>
                      </Flex>
                    ))}
                  </Flex>
                </ScrollArea>
              </Box>
            ) : null}

            <Separator size="4" />

            <Box>
              <Heading size="2" mb="2">
                Deploy Anywhere (Static Host Ready)
              </Heading>
              <Flex direction="column" gap="2">
                {report.deployCommands.map((d) => (
                  <Flex
                    key={d.target}
                    justify="between"
                    align="center"
                    p="2"
                    style={{
                      background: 'rgba(15, 23, 42, 0.5)',
                      borderRadius: '6px',
                    }}
                  >
                    <Badge color="indigo" variant="soft">
                      {d.target}
                    </Badge>
                    <code style={{ fontSize: '12px', color: '#cbd5e1' }}>{d.command}</code>
                  </Flex>
                ))}
              </Flex>
            </Box>
          </Flex>
        ) : null}

        <Flex justify="end" gap="3" mt="4">
          <Button variant="soft" color="gray" disabled={running} onClick={onRerun}>
            <RefreshCw size={14} />
            Re-run Checks
          </Button>
          <Dialog.Close>
            <Button variant="solid" disabled={running}>
              Done
            </Button>
          </Dialog.Close>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}
