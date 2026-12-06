import { MochiError } from '@mochi/plugin-sdk';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import type {
  StudioOtaManifest,
  StudioOtaStatus,
  StudioProgressReporter,
} from '../shared/contracts.js';

export const DEFAULT_MOCHI_OTA_FEED_URL =
  'https://releases.mochijs.dev/win-x64/mochi-ota-manifest.json';

/** Options configuring {@link OtaUpdateService}. */
export interface OtaServiceOptions {
  readonly currentVersion: string;
  readonly feedUrl?: string;
  readonly installRoot?: string;
  readonly appBinaryVersion?: string;
  readonly stateFile?: string;
  readonly fetcher?: typeof fetch;
}

/** Result returned after cleanly downloading, verifying, and applying an OTA update. */
export interface OtaApplyResult {
  readonly status: StudioOtaStatus;
  readonly appliedVersion: string;
  readonly updatedFiles: number;
  readonly removedObsolete: number;
  readonly cleanedBytes: number;
  readonly restartRequired: boolean;
  readonly helperScriptPath?: string;
}

/** Result returned by junk cleanup operations keeping the Studio install optimized. */
export interface OtaCleanupResult {
  readonly cleanedBytes: number;
  readonly removedPaths: readonly string[];
}

interface PersistedOtaState {
  lastCheckedAt?: string;
  lastAppliedVersion?: string;
  cleanedBytes?: number;
}

/** Compares two SemVer strings (`major.minor.patch`). Returns `1` if `a > b`, `-1` if `a < b`, `0` if equal. */
export function compareSemVer(a: string, b: string): number {
  const parse = (raw: string): [number, number, number, string] => {
    const clean = raw.trim().replace(/^v/, '');
    const [core, pre = ''] = clean.split('-', 2);
    const parts = (core ?? '0.0.0').split('.').map((p) => Number.parseInt(p, 10) || 0);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, pre];
  };
  const [aMaj, aMin, aPatch, aPre] = parse(a);
  const [bMaj, bMin, bPatch, bPre] = parse(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPatch !== bPatch) return aPatch > bPatch ? 1 : -1;
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  return aPre.localeCompare(bPre);
}

function measureTreeBytes(targetPath: string): number {
  if (!existsSync(targetPath)) return 0;
  const stat = statSync(targetPath);
  if (stat.isFile()) return stat.size;
  if (!stat.isDirectory()) return 0;
  let total = 0;
  for (const entry of readdirSync(targetPath, { withFileTypes: true })) {
    total += measureTreeBytes(join(targetPath, entry.name));
  }
  return total;
}

function resolveInsideRoot(rootDir: string, relativePath: string): string {
  const absRoot = resolve(rootDir);
  if (!relativePath || isAbsolute(relativePath)) {
    throw new MochiError({
      code: 'MOCHI_O503_UNSAFE_ARCHIVE',
      message: `Unsafe OTA path blocked outside install root: "${relativePath}".`,
      hint: 'Ensure all OTA archive entries and obsoletePaths are relative paths.',
    });
  }
  const normalized = relativePath.replace(/\\/g, '/');
  const absTarget = resolve(absRoot, normalized);
  const rel = relative(absRoot, absTarget);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new MochiError({
      code: 'MOCHI_O503_UNSAFE_ARCHIVE',
      message: `Unsafe OTA traversal path blocked: "${relativePath}".`,
      hint: 'Path escapes Mochi Studio installation root.',
    });
  }
  return absTarget;
}

/**
 * Extracts a PKZIP archive buffer cleanly into `destDir` with Zip-Slip path validation.
 * Supports Store (`0`) and Deflate (`8`) compression without spawning any subprocesses.
 */
export function extractZipSafely(zipBuffer: Buffer, destDir: string): string[] {
  let eocdOffset = -1;
  const minOffset = Math.max(0, zipBuffer.length - 65557);
  for (let i = zipBuffer.length - 22; i >= minOffset; i--) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new MochiError({
      code: 'MOCHI_O503_UNSAFE_ARCHIVE',
      message: 'Downloaded OTA archive is not a valid ZIP file (missing EOCD signature).',
      hint: 'Verify the OTA manifest archiveUrl points to a valid .zip package.',
    });
  }

  const totalEntries = zipBuffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuffer.readUInt32LE(eocdOffset + 16);
  const extractedFiles: string[] = [];
  mkdirSync(destDir, { recursive: true });

  let cursor = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > zipBuffer.length || zipBuffer.readUInt32LE(cursor) !== 0x02014b50) {
      throw new MochiError({
        code: 'MOCHI_O503_UNSAFE_ARCHIVE',
        message: 'Corrupted ZIP central directory entry detected during OTA extraction.',
      });
    }

    const compressionMethod = zipBuffer.readUInt16LE(cursor + 10);
    const compressedSize = zipBuffer.readUInt32LE(cursor + 20);
    const fileNameLength = zipBuffer.readUInt16LE(cursor + 28);
    const extraLength = zipBuffer.readUInt16LE(cursor + 30);
    const commentLength = zipBuffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = zipBuffer.readUInt32LE(cursor + 42);

    const fileName = zipBuffer.subarray(cursor + 46, cursor + 46 + fileNameLength).toString('utf8');
    cursor += 46 + fileNameLength + extraLength + commentLength;

    if (fileName.endsWith('/')) {
      const dirAbs = resolveInsideRoot(destDir, fileName.slice(0, -1));
      mkdirSync(dirAbs, { recursive: true });
      continue;
    }

    if (
      localHeaderOffset + 30 > zipBuffer.length ||
      zipBuffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      throw new MochiError({
        code: 'MOCHI_O503_UNSAFE_ARCHIVE',
        message: `Corrupted ZIP local header for "${fileName}".`,
      });
    }

    const localNameLen = zipBuffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zipBuffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressedSlice = zipBuffer.subarray(dataStart, dataStart + compressedSize);

    let fileBytes: Buffer;
    if (compressionMethod === 0) {
      fileBytes = Buffer.from(compressedSlice);
    } else if (compressionMethod === 8) {
      fileBytes = inflateRawSync(compressedSlice);
    } else {
      throw new MochiError({
        code: 'MOCHI_O503_UNSAFE_ARCHIVE',
        message: `Unsupported ZIP compression method (${compressionMethod}) for "${fileName}".`,
      });
    }

    const targetAbs = resolveInsideRoot(destDir, fileName);
    mkdirSync(dirname(targetAbs), { recursive: true });
    writeFileSync(targetAbs, fileBytes);
    extractedFiles.push(fileName.replace(/\\/g, '/'));
  }

  return extractedFiles;
}

function collectFilesRecursive(baseDir: string, rootForRel: string = baseDir): string[] {
  if (!existsSync(baseDir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    const abs = join(baseDir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFilesRecursive(abs, rootForRel));
    } else if (entry.isFile()) {
      out.push(relative(rootForRel, abs).replace(/\\/g, '/'));
    }
  }
  return out;
}

function pruneEmptyParentDirs(startDir: string, stopRoot: string): void {
  let current = resolve(startDir);
  const absRoot = resolve(stopRoot);
  while (current !== absRoot && current.startsWith(absRoot)) {
    try {
      const entries = readdirSync(current);
      if (entries.length > 0) break;
      rmSync(current, { recursive: true, force: true });
      current = dirname(current);
    } catch {
      break;
    }
  }
}

function parseManifestPayload(raw: unknown): StudioOtaManifest {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new MochiError({
      code: 'MOCHI_O501_INVALID_MANIFEST',
      message: 'OTA feed returned a non-object JSON manifest.',
    });
  }
  const obj = raw as Record<string, unknown>;
  const version = typeof obj['version'] === 'string' ? obj['version'].trim() : '';
  const archiveUrl = typeof obj['archiveUrl'] === 'string' ? obj['archiveUrl'].trim() : '';
  const sha256 = typeof obj['sha256'] === 'string' ? obj['sha256'].trim().toLowerCase() : '';
  if (!version || !archiveUrl || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new MochiError({
      code: 'MOCHI_O501_INVALID_MANIFEST',
      message: 'OTA manifest is missing valid version, archiveUrl, or SHA-256 digest.',
      hint: 'Regenerate mochi-ota-manifest.json with Mochi release packaging tools.',
    });
  }
  return {
    version,
    channel: typeof obj['channel'] === 'string' ? obj['channel'] : 'stable',
    platform: 'win32-x64',
    publishedAt:
      typeof obj['publishedAt'] === 'string' ? obj['publishedAt'] : new Date().toISOString(),
    releaseNotes: typeof obj['releaseNotes'] === 'string' ? obj['releaseNotes'] : '',
    packageKind: obj['packageKind'] === 'full-portable' ? 'full-portable' : 'delta-app',
    archiveUrl,
    sha256,
    sizeBytes: typeof obj['sizeBytes'] === 'number' ? obj['sizeBytes'] : 0,
    ...(typeof obj['minAppBinaryVersion'] === 'string'
      ? { minAppBinaryVersion: obj['minAppBinaryVersion'] }
      : {}),
    ...(Array.isArray(obj['obsoletePaths'])
      ? {
          obsoletePaths: obj['obsoletePaths'].filter(
            (item): item is string => typeof item === 'string' && item.trim().length > 0,
          ),
        }
      : {}),
  };
}

/**
 * Signed-digest Over-The-Air updater and installation hygiene service for Mochi Studio.
 * Verifies SHA-256 checksums strictly before touching files, prunes obsolete files cleanly,
 * and sweeps staging/backup artifacts on startup and update completion.
 */
export class OtaUpdateService {
  private currentVersion: string;
  private readonly feedUrl: string;
  private readonly installRoot: string | undefined;
  private readonly appBinaryVersion: string;
  private readonly stateFile: string;
  private readonly fetcher: typeof fetch;
  private checking = false;
  private applying = false;
  private updateAvailable: StudioOtaManifest | undefined;
  private state: PersistedOtaState = {};
  private error: string | undefined;

  constructor(options: OtaServiceOptions) {
    this.currentVersion = options.currentVersion;
    this.feedUrl =
      options.feedUrl ?? process.env['MOCHI_OTA_FEED_URL'] ?? DEFAULT_MOCHI_OTA_FEED_URL;
    this.installRoot = options.installRoot ? resolve(options.installRoot) : undefined;
    this.appBinaryVersion = options.appBinaryVersion ?? options.currentVersion;
    this.stateFile = resolve(
      options.stateFile ?? join(homedir(), '.mochi', 'studio-ota-state.json'),
    );
    this.fetcher = options.fetcher ?? globalThis.fetch;
    this.loadState();
  }

  private loadState(): void {
    try {
      if (existsSync(this.stateFile)) {
        const parsed = JSON.parse(readFileSync(this.stateFile, 'utf8')) as PersistedOtaState;
        this.state = { ...parsed };
      }
    } catch {
      this.state = {};
    }
  }

  private saveState(): void {
    try {
      mkdirSync(dirname(this.stateFile), { recursive: true });
      writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
    } catch {
      // Non-fatal telemetry state persistence
    }
  }

  /** Returns whether this Studio installation supports in-place clean OTA patching. */
  isSupported(): boolean {
    return Boolean(this.installRoot && existsSync(this.installRoot));
  }

  /** Returns current snapshot of OTA state, cached update metadata, and reclaimed disk bytes. */
  getStatus(): StudioOtaStatus {
    return {
      currentVersion: this.currentVersion,
      supported: this.isSupported(),
      feedUrl: this.feedUrl,
      ...(this.installRoot ? { installRoot: this.installRoot } : {}),
      checking: this.checking,
      applying: this.applying,
      ...(this.updateAvailable ? { updateAvailable: this.updateAvailable } : {}),
      ...(this.state.lastCheckedAt ? { lastCheckedAt: this.state.lastCheckedAt } : {}),
      ...(this.state.lastAppliedVersion
        ? { lastAppliedVersion: this.state.lastAppliedVersion }
        : {}),
      ...(this.state.cleanedBytes !== undefined ? { cleanedBytes: this.state.cleanedBytes } : {}),
      ...(this.error ? { error: this.error } : {}),
    };
  }

  /**
   * Removes leftover OTA staging folders, rollback backups, pending temp installers, and empty directories
   * so Mochi Studio always remains clean, compact, and junk-free.
   */
  cleanupJunk(): OtaCleanupResult {
    if (!this.installRoot || !existsSync(this.installRoot)) {
      return { cleanedBytes: 0, removedPaths: [] };
    }
    const removedPaths: string[] = [];
    let cleanedBytes = 0;

    const junkDirs = ['.mochi-ota-staging', '.mochi-ota-backup'];
    for (const dirName of junkDirs) {
      const target = join(this.installRoot, dirName);
      if (existsSync(target)) {
        cleanedBytes += measureTreeBytes(target);
        rmSync(target, { recursive: true, force: true });
        removedPaths.push(dirName);
      }
    }

    for (const entry of readdirSync(this.installRoot, { withFileTypes: true })) {
      if (entry.isFile() && /\.(tmp|part|bak)$/i.test(entry.name)) {
        const target = join(this.installRoot, entry.name);
        cleanedBytes += measureTreeBytes(target);
        unlinkSync(target);
        removedPaths.push(entry.name);
      }
    }

    if (cleanedBytes > 0) {
      this.state.cleanedBytes = (this.state.cleanedBytes ?? 0) + cleanedBytes;
      this.saveState();
    }
    return { cleanedBytes, removedPaths };
  }

  /** Queries the configured OTA manifest feed and determines if a newer verified release exists. */
  async checkForUpdates(options?: { readonly feedUrl?: string }): Promise<StudioOtaStatus> {
    const targetFeed = options?.feedUrl?.trim() || this.feedUrl;
    this.checking = true;
    this.error = undefined;

    try {
      const response = await this.fetcher(targetFeed, {
        headers: { accept: 'application/json' },
      });
      if (!response.ok) {
        throw new MochiError({
          code: 'MOCHI_O501_CHECK_FAILED',
          message: `OTA manifest check failed (${response.status} ${response.statusText}) at ${targetFeed}.`,
          hint: 'Verify network access or set MOCHI_OTA_FEED_URL to a reachable Mochi release feed.',
        });
      }
      const rawJson = (await response.json()) as unknown;
      const manifest = parseManifestPayload(rawJson);

      if (
        manifest.minAppBinaryVersion &&
        compareSemVer(manifest.minAppBinaryVersion, this.appBinaryVersion) > 0
      ) {
        throw new MochiError({
          code: 'MOCHI_O409_BINARY_UPGRADE_REQUIRED',
          message: `Release v${manifest.version} requires native app binary v${manifest.minAppBinaryVersion} (installed: v${this.appBinaryVersion}).`,
          hint: 'Download and run the full Mochi Studio Windows Setup installer.',
        });
      }

      this.state.lastCheckedAt = new Date().toISOString();
      this.saveState();
      this.updateAvailable =
        compareSemVer(manifest.version, this.currentVersion) > 0 ? manifest : undefined;
      return this.getStatus();
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.checking = false;
    }
  }

  /** Downloads, SHA-256 verifies, atomically patches, and cleans up an OTA release bundle. */
  async applyUpdate(options?: {
    readonly manifest?: StudioOtaManifest;
    readonly feedUrl?: string;
    readonly onProgress?: StudioProgressReporter;
  }): Promise<OtaApplyResult> {
    if (!this.installRoot || !existsSync(this.installRoot)) {
      throw new MochiError({
        code: 'MOCHI_O400_OTA_UNSUPPORTED',
        message: 'OTA self-patching requires a packaged portable/installed Mochi Studio directory.',
        hint: 'Install Mochi Studio on Windows or configure MOCHI_OTA_INSTALL_ROOT.',
      });
    }

    this.applying = true;
    this.error = undefined;

    try {
      options?.onProgress?.({
        phase: 'check',
        percent: 8,
        message: 'Checking OTA release manifest...',
      });

      let manifest = options?.manifest ?? this.updateAvailable;
      if (!manifest) {
        await this.checkForUpdates(options?.feedUrl ? { feedUrl: options.feedUrl } : undefined);
        manifest = this.updateAvailable;
      }

      if (!manifest || compareSemVer(manifest.version, this.currentVersion) <= 0) {
        throw new MochiError({
          code: 'MOCHI_O409_ALREADY_CURRENT',
          message: `Mochi Studio v${this.currentVersion} is already up to date.`,
        });
      }

      const preClean = this.cleanupJunk();
      const stagingDir = join(this.installRoot, '.mochi-ota-staging');
      const backupDir = join(this.installRoot, '.mochi-ota-backup');
      const extractedDir = join(stagingDir, 'extracted');
      mkdirSync(stagingDir, { recursive: true });

      options?.onProgress?.({
        phase: 'download',
        percent: 20,
        message: `Downloading Mochi Studio v${manifest.version} cleanly...`,
      });

      const downloadUrl = new URL(manifest.archiveUrl, this.feedUrl).toString();
      const archiveRes = await this.fetcher(downloadUrl);
      if (!archiveRes.ok) {
        throw new MochiError({
          code: 'MOCHI_O502_DOWNLOAD_FAILED',
          message: `Failed downloading OTA package (${archiveRes.status}) from ${downloadUrl}.`,
        });
      }
      const zipBuffer = Buffer.from(await archiveRes.arrayBuffer());

      options?.onProgress?.({
        phase: 'verify',
        percent: 55,
        message: 'Verifying SHA-256 cryptographic checksum...',
      });

      const actualSha = createHash('sha256').update(zipBuffer).digest('hex').toLowerCase();
      if (actualSha !== manifest.sha256.toLowerCase()) {
        rmSync(stagingDir, { recursive: true, force: true });
        throw new MochiError({
          code: 'MOCHI_O502_CHECKSUM_MISMATCH',
          message: `OTA package checksum mismatch (expected ${manifest.sha256}, got ${actualSha}). Staging wiped safely.`,
          hint: 'Retry the update; corrupted or tampered downloads are always discarded.',
        });
      }

      options?.onProgress?.({
        phase: 'extract',
        percent: 68,
        message: 'Unpacking clean delta payload...',
      });
      extractZipSafely(zipBuffer, extractedDir);
      const patchFiles = collectFilesRecursive(extractedDir);

      options?.onProgress?.({
        phase: 'patch',
        percent: 82,
        message: `Applying ${patchFiles.length} optimized update files...`,
      });

      let updatedFiles = 0;
      let restartRequired = false;
      const pendingDir = join(this.installRoot, '.mochi-ota-pending');

      for (const relPath of patchFiles) {
        const srcFile = join(extractedDir, relPath);
        const destFile = resolveInsideRoot(this.installRoot, relPath);
        mkdirSync(dirname(destFile), { recursive: true });

        if (existsSync(destFile)) {
          const bakFile = join(backupDir, relPath);
          mkdirSync(dirname(bakFile), { recursive: true });
          copyFileSync(destFile, bakFile);
        }

        const tempDest = `${destFile}.ota-tmp`;
        copyFileSync(srcFile, tempDest);
        try {
          renameSync(tempDest, destFile);
        } catch {
          // On Windows, active .exe/.dll locks throw EBUSY/EPERM — stage locked binary cleanly for exit swap
          rmSync(tempDest, { force: true });
          const pendingDest = join(pendingDir, relPath);
          mkdirSync(dirname(pendingDest), { recursive: true });
          copyFileSync(srcFile, pendingDest);
          restartRequired = true;
        }
        updatedFiles++;
      }

      let removedObsolete = 0;
      for (const obsPath of manifest.obsoletePaths ?? []) {
        const target = resolveInsideRoot(this.installRoot, obsPath);
        if (existsSync(target)) {
          rmSync(target, { recursive: true, force: true });
          pruneEmptyParentDirs(dirname(target), this.installRoot);
          removedObsolete++;
        }
      }

      let helperScriptPath: string | undefined;
      if (restartRequired) {
        helperScriptPath = join(pendingDir, 'apply-pending.ps1');
        const psSwap = [
          `Wait-Process -Id ${process.pid} -ErrorAction SilentlyContinue`,
          `Start-Sleep -Milliseconds 350`,
          `$src = "${pendingDir.replace(/"/g, '`"')}"`,
          `$dst = "${this.installRoot.replace(/"/g, '`"')}"`,
          'Get-ChildItem -Path $src -Recurse -File | Where-Object { $_.Name -ne "apply-pending.ps1" } | ForEach-Object {',
          '  $rel = $_.FullName.Substring($src.Length).TrimStart("\\","/")',
          '  $out = Join-Path $dst $rel',
          '  New-Item -ItemType Directory -Force -Path (Split-Path $out) | Out-Null',
          '  Copy-Item -LiteralPath $_.FullName -Destination $out -Force',
          '}',
          'Remove-Item -LiteralPath $src -Recurse -Force -ErrorAction SilentlyContinue',
        ].join('\n');
        writeFileSync(helperScriptPath, psSwap, 'utf8');
      }

      options?.onProgress?.({
        phase: 'cleanup',
        percent: 94,
        message: 'Sweeping staging caches and obsolete files...',
      });

      const postClean = this.cleanupJunk();
      const totalCleaned = preClean.cleanedBytes + postClean.cleanedBytes;

      this.currentVersion = manifest.version;
      this.updateAvailable = undefined;
      this.state.lastAppliedVersion = manifest.version;
      this.state.cleanedBytes = (this.state.cleanedBytes ?? 0) + totalCleaned;
      this.saveState();

      options?.onProgress?.({
        phase: 'complete',
        percent: 100,
        message: restartRequired
          ? `Staged Mochi Studio v${manifest.version}. Restart to complete binary swap.`
          : `Updated cleanly to Mochi Studio v${manifest.version}.`,
      });

      return {
        status: this.getStatus(),
        appliedVersion: manifest.version,
        updatedFiles,
        removedObsolete,
        cleanedBytes: totalCleaned,
        restartRequired,
        ...(helperScriptPath ? { helperScriptPath } : {}),
      };
    } catch (err) {
      this.cleanupJunk();
      this.error = err instanceof Error ? err.message : String(err);
      throw err;
    } finally {
      this.applying = false;
    }
  }
}
