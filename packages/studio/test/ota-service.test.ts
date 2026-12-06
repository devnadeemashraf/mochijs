import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { OtaUpdateService, compareSemVer, extractZipSafely } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildTestZipBuffer(entries: Record<string, Buffer | string>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const [rawName, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(rawName, 'utf8');
    const rawBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compBuf = deflateRawSync(rawBuf);
    const sum = crc32(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(sum, 16);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    localParts.push(local, compBuf);
    cdParts.push(cd);
    offset += local.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe('@mochi/studio OTA updater & clean patcher', () => {
  it('compares SemVer versions accurately and blocks Zip-Slip archives', () => {
    expect(compareSemVer('0.2.0', '0.1.0')).toBe(1);
    expect(compareSemVer('0.1.0', '0.1.0')).toBe(0);
    expect(compareSemVer('0.1.0-rc1', '0.1.0')).toBe(-1);

    const base = mkdtempSync(join(tmpdir(), 'mochi-zipslip-'));
    tempDirs.push(base);
    const evilZip = buildTestZipBuffer({ '../escaped.txt': 'bad' });
    expect(() => extractZipSafely(evilZip, join(base, 'out'))).toThrow(/MOCHI_O503|Unsafe OTA/);
  });

  it('downloads OTA delta via HTTP, rejects tampered SHA-256 without leaving staging junk, and applies clean updates', async () => {
    const base = mkdtempSync(join(tmpdir(), 'mochi-ota-srv-'));
    tempDirs.push(base);

    const installRoot = join(base, 'installed');
    mkdirSync(join(installRoot, 'resources/app/dist'), { recursive: true });
    mkdirSync(join(installRoot, 'resources/legacy-unused'), { recursive: true });
    writeFileSync(join(installRoot, 'resources/app/dist/main.js'), 'export const v = "0.1.0";\n');
    writeFileSync(join(installRoot, 'resources/legacy-unused/old.js'), '// obsolete artifact');
    writeFileSync(join(installRoot, 'stale-download.tmp'), 'leftover junk bytes');

    const deltaZip = buildTestZipBuffer({
      'resources/app/dist/main.js': 'export const v = "0.2.0";\n',
      'resources/app/package.json': '{"name":"mochi-studio-desktop","version":"0.2.0"}\n',
    });
    const deltaSha = createHash('sha256').update(deltaZip).digest('hex');

    let serveBadSha = true;
    const server = createServer((req, res) => {
      if (req.url === '/manifest.json') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            version: '0.2.0',
            channel: 'stable',
            platform: 'win32-x64',
            publishedAt: new Date().toISOString(),
            releaseNotes: 'Performance boost + clean patch.',
            packageKind: 'delta-app',
            archiveUrl: '/delta-0.2.0.zip',
            sha256: serveBadSha ? '0'.repeat(64) : deltaSha,
            sizeBytes: deltaZip.length,
            obsoletePaths: ['resources/legacy-unused/old.js'],
          }),
        );
        return;
      }
      if (req.url === '/delta-0.2.0.zip') {
        res.writeHead(200, { 'content-type': 'application/zip' });
        res.end(deltaZip);
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const feedUrl = `http://127.0.0.1:${port}/manifest.json`;

    try {
      const ota = new OtaUpdateService({
        currentVersion: '0.1.0',
        feedUrl,
        installRoot,
        stateFile: join(base, 'ota-state.json'),
      });

      const status = await ota.checkForUpdates();
      expect(status.updateAvailable?.version).toBe('0.2.0');

      // 1. Tampered digest must reject and sweep staging directories cleanly
      await expect(ota.applyUpdate()).rejects.toThrow(/checksum mismatch/i);
      expect(existsSync(join(installRoot, '.mochi-ota-staging'))).toBe(false);
      expect(readFileSync(join(installRoot, 'resources/app/dist/main.js'), 'utf8')).toContain(
        '0.1.0',
      );

      // 2. Valid digest applies cleanly, prunes obsolete files & empty dirs, and sweeps junk
      serveBadSha = false;
      const progressPhases: string[] = [];
      await ota.checkForUpdates();
      const applied = await ota.applyUpdate({
        onProgress: (p) => progressPhases.push(p.phase),
      });

      expect(applied.appliedVersion).toBe('0.2.0');
      expect(applied.updatedFiles).toBe(2);
      expect(applied.removedObsolete).toBe(1);
      expect(applied.cleanedBytes).toBeGreaterThan(0);
      expect(progressPhases).toContain('verify');
      expect(progressPhases).toContain('cleanup');

      expect(readFileSync(join(installRoot, 'resources/app/dist/main.js'), 'utf8')).toContain(
        '0.2.0',
      );
      expect(existsSync(join(installRoot, 'resources/legacy-unused'))).toBe(false);
      expect(existsSync(join(installRoot, 'stale-download.tmp'))).toBe(false);
      expect(existsSync(join(installRoot, '.mochi-ota-staging'))).toBe(false);
      expect(existsSync(join(installRoot, '.mochi-ota-backup'))).toBe(false);
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});
