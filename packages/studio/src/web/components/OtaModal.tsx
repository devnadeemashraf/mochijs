import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Dialog,
  Flex,
  Heading,
  Text,
  TextField,
} from '@radix-ui/themes';
import {
  AlertCircle,
  CheckCircle2,
  DownloadCloud,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';
import type { StudioOtaStatus, StudioProgressEvent } from '../../shared/contracts.js';
import {
  applyOtaUpdate,
  checkOtaUpdates,
  cleanOtaJunk,
  fetchOtaStatus,
  StudioApiError,
} from '../api.js';
import { StudioProgressBar } from './StudioProgressBar.js';

export interface OtaModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly otaProgress?: StudioProgressEvent;
  readonly onStatusUpdated?: (status: StudioOtaStatus) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function OtaModal({
  open,
  onOpenChange,
  otaProgress,
  onStatusUpdated,
}: OtaModalProps): ReactElement {
  const [status, setStatus] = useState<StudioOtaStatus | null>(null);
  const [feedOverride, setFeedOverride] = useState('');
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [notice, setNotice] = useState<{
    color: 'green' | 'blue' | 'amber' | 'red';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setNotice(null);
    void fetchOtaStatus()
      .then((s) => {
        setStatus(s);
        if (!feedOverride) setFeedOverride(s.feedUrl);
        onStatusUpdated?.(s);
      })
      .catch(() => {});
  }, [open, feedOverride, onStatusUpdated]);

  const handleCheck = async (): Promise<void> => {
    setNotice(null);
    setChecking(true);
    try {
      const next = await checkOtaUpdates(feedOverride.trim() || undefined);
      setStatus(next);
      onStatusUpdated?.(next);
      setNotice(
        next.updateAvailable
          ? {
              color: 'blue',
              text: `Mochi Studio v${next.updateAvailable.version} is available (${formatBytes(next.updateAvailable.sizeBytes)} verified delta).`,
            }
          : {
              color: 'green',
              text: `Mochi Studio v${next.currentVersion} is up to date.`,
            },
      );
    } catch (err) {
      setNotice({
        color: 'red',
        text: err instanceof StudioApiError ? `${err.code}: ${err.message}` : String(err),
      });
    } finally {
      setChecking(false);
    }
  };

  const handleApply = async (): Promise<void> => {
    setNotice(null);
    setApplying(true);
    try {
      const res = await applyOtaUpdate({
        ...(feedOverride.trim() ? { feedUrl: feedOverride.trim() } : {}),
        ...(status?.updateAvailable ? { manifest: status.updateAvailable } : {}),
        restart: true,
      });
      setStatus(res.status);
      onStatusUpdated?.(res.status);
      setNotice({
        color: res.restartRequired ? 'amber' : 'green',
        text: res.restartRequired
          ? `Staged v${res.appliedVersion} cleanly (${res.updatedFiles} files). Studio will swap locked binaries on exit.`
          : `Updated cleanly to v${res.appliedVersion} (${res.updatedFiles} files patched, ${res.removedObsolete} obsolete paths removed, ${formatBytes(res.cleanedBytes)} junk purged).`,
      });
    } catch (err) {
      setNotice({
        color: 'red',
        text: err instanceof StudioApiError ? `${err.code}: ${err.message}` : String(err),
      });
    } finally {
      setApplying(false);
    }
  };

  const handleCleanJunk = async (): Promise<void> => {
    setNotice(null);
    setCleaning(true);
    try {
      const res = await cleanOtaJunk();
      setStatus(res.status);
      onStatusUpdated?.(res.status);
      setNotice({
        color: 'green',
        text:
          res.cleanedBytes > 0
            ? `Cleaned ${res.removedPaths.length} staging/cache items (${formatBytes(res.cleanedBytes)} reclaimed).`
            : 'Studio installation directory is already clean and optimized (0 bytes junk).',
      });
    } catch (err) {
      setNotice({
        color: 'red',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCleaning(false);
    }
  };

  const busy = checking || applying || cleaning;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !applying && onOpenChange(next)}>
      <Dialog.Content maxWidth="640px" data-studio-modal="ota">
        <Dialog.Title>
          <Flex align="center" gap="2">
            <DownloadCloud size={18} color="var(--crimson-11)" />
            <span>Mochi Studio OTA Updates &amp; Clean Patcher</span>
          </Flex>
        </Dialog.Title>
        <Dialog.Description size="2" color="gray" mb="4">
          Downloads SHA-256 verified delta packages, prunes obsolete engine artifacts, and keeps
          your Studio installation junk-free.
        </Dialog.Description>

        <Flex direction="column" gap="3">
          <Card variant="surface" size="2">
            <Flex justify="between" align="center" wrap="wrap" gap="2">
              <Flex align="center" gap="2">
                <ShieldCheck size={16} color="var(--green-10)" />
                <Heading size="3">Installed Version: v{status?.currentVersion ?? '0.1.0'}</Heading>
              </Flex>
              <Flex gap="2">
                <Badge color={status?.supported ? 'green' : 'gray'} variant="soft">
                  {status?.supported ? 'Desktop Patching Active' : 'Browser/Dev Mode'}
                </Badge>
                {status?.cleanedBytes ? (
                  <Badge color="sky" variant="soft">
                    Reclaimed {formatBytes(status.cleanedBytes)}
                  </Badge>
                ) : null}
              </Flex>
            </Flex>
            {status?.installRoot ? (
              <Text
                size="1"
                color="gray"
                mt="2"
                style={{ display: 'block', wordBreak: 'break-all' }}
              >
                Install root: <code>{status.installRoot}</code>
              </Text>
            ) : null}
          </Card>

          <Box>
            <Text as="label" size="2" weight="bold" mb="1" style={{ display: 'block' }}>
              Release Feed Manifest URL
            </Text>
            <TextField.Root
              data-studio-field="ota-feed-url"
              value={feedOverride}
              onChange={(e) => setFeedOverride(e.target.value)}
              disabled={busy}
            />
          </Box>

          {otaProgress?.active ? <StudioProgressBar event={otaProgress} /> : null}

          {status?.updateAvailable ? (
            <Card variant="surface" size="2">
              <Flex direction="column" gap="2">
                <Flex justify="between" align="center">
                  <Flex align="center" gap="2">
                    <Sparkles size={15} color="var(--amber-10)" />
                    <Text weight="bold" size="2">
                      Update Ready: v{status.updateAvailable.version}
                    </Text>
                  </Flex>
                  <Badge color="amber" variant="soft">
                    {status.updateAvailable.packageKind}
                  </Badge>
                </Flex>
                {status.updateAvailable.releaseNotes ? (
                  <Text size="1" color="gray">
                    {status.updateAvailable.releaseNotes}
                  </Text>
                ) : null}
                <Text size="1" color="gray">
                  SHA-256: <code>{status.updateAvailable.sha256.slice(0, 16)}...</code>
                </Text>
              </Flex>
            </Card>
          ) : null}

          {notice ? (
            <Callout.Root color={notice.color} variant="surface">
              <Callout.Icon>
                {notice.color === 'green' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              </Callout.Icon>
              <Callout.Text>{notice.text}</Callout.Text>
            </Callout.Root>
          ) : null}

          <Flex justify="between" align="center" wrap="wrap" gap="2" mt="2">
            <Button
              variant="soft"
              color="gray"
              disabled={busy || !status?.supported}
              onClick={() => void handleCleanJunk()}
              data-studio-action="ota-clean"
            >
              <Trash2 size={14} />
              Sweep Junk &amp; Caches
            </Button>

            <Flex gap="2">
              <Button
                variant="soft"
                color="sky"
                disabled={busy}
                onClick={() => void handleCheck()}
                data-studio-action="ota-check"
              >
                <RefreshCw size={14} className={checking ? 'mochi-spin' : undefined} />
                Check for Updates
              </Button>
              {status?.updateAvailable ? (
                <Button
                  disabled={busy || !status.supported}
                  onClick={() => void handleApply()}
                  data-studio-action="ota-apply"
                >
                  <DownloadCloud size={14} />
                  Install Clean Update
                </Button>
              ) : null}
              <Dialog.Close>
                <Button variant="ghost" color="gray" disabled={applying}>
                  Close
                </Button>
              </Dialog.Close>
            </Flex>
          </Flex>
        </Flex>
      </Dialog.Content>
    </Dialog.Root>
  );
}
